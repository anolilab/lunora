/**
 * The per-upload state objects of the binding-backed upload provider: one JSON
 * object per upload in the bucket, written with conditional puts so two
 * isolates never both win a compare-and-swap.
 */
import type { File } from "@visulima/storage";
import { ERRORS, MetaStorage, throwErrorCode } from "@visulima/storage";

import type { FileRecord, R2UploadBucket, UploadState } from "./r2-upload-types";

/** Attempts at a compare-and-swap before giving up with a `409`. */
const CAS_ATTEMPTS = 5;

/**
 * Fields of the file record that track the upload's progress. Only the
 * provider writes them: a metadata `update()` never carries them into the
 * stored record.
 */
const PROVIDER_OWNED_FIELDS = ["bytesWritten", "ETag", "id", "name", "size", "status"] as const satisfies ReadonlyArray<keyof File>;

/** Two records that differ at most in `modifiedAt`, which every `update()` bumps. */
const sameRecord = (a: FileRecord, b: FileRecord): boolean =>
    JSON.stringify({ ...a, modifiedAt: undefined }) === JSON.stringify({ ...b, modifiedAt: undefined });

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/** A byte count or offset: the provider uses these as write offsets and length limits. */
const isCount = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;

/**
 * Whether stored JSON has the shape the current code reads. A state written before a deploy that
 * changed `UploadState` can parse cleanly and still lack a field the provider dereferences, which
 * would otherwise surface as a `TypeError` mid-upload rather than a resumable error.
 */
const isUploadState = (value: unknown): value is UploadState => {
    if (!isRecord(value) || !isRecord(value.file) || !isRecord(value.upload)) {
        return false;
    }

    const { file, upload } = value;
    const { createOnly, lock, parts, segments, uploadId } = upload;

    return (
        typeof file.id === "string" &&
        typeof file.name === "string" &&
        typeof file.status === "string" &&
        // `create` always declares a size, so a state without one was not written by it.
        isCount(file.size) &&
        isCount(file.bytesWritten) &&
        Array.isArray(parts) &&
        parts.every((part) => isRecord(part) && typeof part.etag === "string" && isCount(part.partNumber) && part.partNumber > 0) &&
        Array.isArray(segments) &&
        segments.every((segment) => isRecord(segment) && typeof segment.key === "string" && isCount(segment.size)) &&
        (uploadId === undefined || typeof uploadId === "string") &&
        (createOnly === undefined || typeof createOnly === "boolean") &&
        (lock === undefined || (isRecord(lock) && typeof lock.expiresAt === "number" && typeof lock.token === "string"))
    );
};

interface StoredState {
    etag: string;
    state: UploadState;
}

class R2UploadStateStore extends MetaStorage {
    private readonly bucket: R2UploadBucket;

    /** The scope a request reads its uploads under. Resolved per operation, so it follows the request's grant. */
    private readonly scope: () => string;

    public constructor(bucket: R2UploadBucket, statePrefix: string, scope: () => string = () => "") {
        super({ prefix: statePrefix, suffix: ".json" });

        this.bucket = bucket;
        this.scope = scope;
    }

    /**
     * The prefix this request's upload state lives under: the reserved root, then the caller's scope. A scope
     * must end in `/` (or be empty) so two scopes can never produce the same key.
     */
    public currentPrefix(): string {
        const scope = this.scope();

        if (scope !== "" && !scope.endsWith("/")) {
            throw new TypeError(`@lunora/storage: stateScope must end in "/" (got "${scope}")`);
        }

        return `${this.prefix}${scope}`;
    }

    public override getMetaName(id: string): string {
        return `${this.currentPrefix()}${id}${this.suffix}`;
    }

    /** Prefix of an upload's buffered segments. Never a prefix of another upload's keys. */
    public segmentPrefix(id: string): string {
        return `${this.currentPrefix()}${id}/`;
    }

    /**
     * The stored state, or `undefined` when there is none or it is unreadable (not JSON, not the
     * current shape, or carrying another upload's id). Unusable state is treated as absent so a
     * resume answers `FILE_NOT_FOUND` and the client restarts the upload, instead of continuing on a
     * shape the provider cannot trust.
     */
    public async read(id: string): Promise<StoredState | undefined> {
        const loaded = await this.load(id);

        return loaded?.state === undefined ? undefined : { etag: loaded.etag, state: loaded.state };
    }

    /**
     * Write a new upload's state, only if no readable state exists under its id yet. Answers whether it
     * did. An object that exists but is unreadable is replaced (on the etag read), so a named upload can
     * restart after its state was left unusable; a readable one is never overwritten.
     */
    public async create(id: string, state: UploadState): Promise<boolean> {
        const key = this.getMetaName(id);
        const body = JSON.stringify(state);

        for (let attempt = 0; attempt < CAS_ATTEMPTS; attempt += 1) {
            // eslint-disable-next-line no-await-in-loop -- each attempt re-reads what the previous one lost to
            const created = await this.bucket.put(key, body, { onlyIf: { etagDoesNotMatch: "*" } });

            if (created !== null) {
                return true;
            }

            // eslint-disable-next-line no-await-in-loop -- see above
            const existing = await this.load(id);

            // Gone between the two calls: the create-only put goes again.
            if (existing === undefined) {
                continue;
            }

            if (existing.state !== undefined) {
                return false;
            }

            // eslint-disable-next-line no-await-in-loop -- see above
            const replaced = await this.bucket.put(key, body, { onlyIf: { etagMatches: existing.etag } });

            if (replaced !== null) {
                return true;
            }
        }

        return false;
    }

    /** Write `state` only if the stored object still carries `etag`. Answers the new etag, or `undefined` when it lost. */
    public async write(id: string, state: UploadState, etag: string): Promise<string | undefined> {
        const stored = await this.bucket.put(this.getMetaName(id), JSON.stringify(state), { onlyIf: { etagMatches: etag } });

        return stored?.etag;
    }

    /**
     * Compare-and-swap loop: read, `change`, write on the etag read. `change`
     * may throw to give up (a lost lease, say), or answer the state it was
     * given to write nothing.
     */
    public async swap(id: string, change: (state: UploadState) => UploadState): Promise<UploadState> {
        for (let attempt = 0; attempt < CAS_ATTEMPTS; attempt += 1) {
            // eslint-disable-next-line no-await-in-loop -- each attempt re-reads what the previous one lost to
            const stored = await this.read(id);

            if (stored === undefined) {
                return throwErrorCode(ERRORS.FILE_NOT_FOUND);
            }

            const next = change(stored.state);

            if (next === stored.state) {
                return next;
            }

            // eslint-disable-next-line no-await-in-loop -- see above
            const etag = await this.write(id, next, stored.etag);

            if (etag !== undefined) {
                return next;
            }
        }

        return throwErrorCode(ERRORS.FILE_CONFLICT, "The upload kept changing while it was being written; resume from the current offset");
    }

    /** The public file record (what `getMeta` answers). Upstream reads only `FILE_NOT_FOUND` as "no upload"; any other error is a failing store. */
    public override async get(id: string): Promise<File> {
        const stored = await this.read(id);

        if (stored === undefined) {
            return throwErrorCode(ERRORS.FILE_NOT_FOUND);
        }

        return stored.state.file;
    }

    /**
     * Kept because the base class's `update()` persists through it: it merges
     * the caller's changes the base way, then saves. This lays that record over
     * the current state under a compare-and-swap, keeping the progress fields
     * from the stored record, so a metadata update can never rewind an upload.
     * A record that differs in nothing but `modifiedAt` is not written.
     */
    public override async save(id: string, file: File): Promise<File> {
        const next = await this.swap(id, (state) => {
            const saved: FileRecord = file;
            const record: FileRecord = { ...saved };

            for (const field of PROVIDER_OWNED_FIELDS) {
                (record as Record<string, unknown>)[field] = state.file[field];
            }

            if (sameRecord(record, state.file)) {
                return state;
            }

            return { ...state, file: record };
        });

        return next.file;
    }

    public override async delete(id: string): Promise<void> {
        await this.bucket.delete(this.getMetaName(id));
    }

    /** Delete the state only while the live lease still carries `token`. */
    public async deleteLeased(id: string, token: string): Promise<void> {
        const stored = await this.read(id);

        if (stored === undefined) {
            return;
        }

        const { lock } = stored.state.upload;

        if (lock?.token !== token || lock.expiresAt <= Date.now()) {
            throwErrorCode(ERRORS.FILE_CONFLICT, "This request's lease on the upload expired; resume from the current offset");
        }

        await this.bucket.delete(this.getMetaName(id));
    }

    private async load(id: string): Promise<{ etag: string; state: UploadState | undefined } | undefined> {
        const object = await this.bucket.get(this.getMetaName(id));

        if (object === null) {
            return undefined;
        }

        // Read outside the parse guard: a failed body read is a storage fault, not a missing upload.
        const body = await object.text();
        let parsed: unknown;

        try {
            parsed = JSON.parse(body);
        } catch {
            return { etag: object.etag, state: undefined };
        }

        // A state stored under another id would lease and write against a key it does not own.
        return { etag: object.etag, state: isUploadState(parsed) && parsed.file.id === id ? parsed : undefined };
    }
}

export type { StoredState };
export { PROVIDER_OWNED_FIELDS, R2UploadStateStore };
