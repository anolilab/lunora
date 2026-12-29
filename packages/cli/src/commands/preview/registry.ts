/**
 * The account side of a preview: the record of what each preview owns, and the D1 / KV / R2 calls that make
 * and remove those resources.
 *
 * The record lives in the account, not the checkout, because the job that deletes a preview (a closed pull
 * request) runs on a fresh CI runner that never saw the deploy. It is a KV namespace of its own, one key per
 * preview, written right after each resource is created, so a deploy that fails halfway still leaves
 * everything it made on record. Deletion acts only on what a record lists.
 */
import { randomUUID } from "node:crypto";

import type { CloudflareRestOutcome } from "../../../../../shared/cloudflare-rest";
import { displaySafe } from "../../../../../shared/display-safe";
import { isMissingSubdomain, MISSING_SUBDOMAIN, registerSubdomainFix } from "../../util/workers-subdomain";
import type { PreviewResourceKind } from "./plan";
import { previewResourceName } from "./plan";

type Request = (path: string, init?: RequestInit) => Promise<CloudflareRestOutcome>;

/** The KV namespace holding the records. Never deleted by `preview delete`: it outlives every preview. */
const REGISTRY_TITLE = "lunora-preview-registry";

/** Pages after which a listing is given up on. */
const MAX_PAGES = 50;

interface RecordedResource {
    binding: string;
    /** The id the binding uses: a D1 uuid, a KV namespace id, an R2 bucket name. */
    id: string;
    kind: PreviewResourceKind;
    name: string;

    /**
     * Set while the resource is being made: the record names it before the create call, so a resource can never exist
     * unrecorded. `id` is empty for a D1 database or KV namespace until the create is confirmed; whoever finds the flag
     * looks the resource up by its name, and a name that finds nothing means the create never happened.
     */
    pending?: true;
}

interface PreviewOrigin {
    pullRequest: string;
    repository: string;
}

interface PreviewRecord {
    /** The project the preview belongs to; its records are keyed by it. Absent on a record from before app ids. */
    appId?: string;
    createdAt: string;
    environment: string;
    /** The preview's slug. */
    name: string;
    /** The pull or merge request this preview was deployed for, from the CI run that deployed it; absent for a local run. */
    origin?: PreviewOrigin;
    production: string;
    resources: RecordedResource[];
    /** The Wrangler environment the preview was planned from (`--env`), when it was: `delete` plans from it too. */
    sourceEnv?: string;
    updatedAt: string;
    url?: string;
    version: 1;
    worker: string;
}

/** What Cloudflare said went wrong, from its error envelope, without echoing the request. */
const describeFailure = (outcome: { status: number; text: string }): string => {
    try {
        const { errors } = JSON.parse(outcome.text) as { errors?: { message?: unknown }[] };
        const reasons = (errors ?? []).flatMap((error) => (typeof error.message === "string" ? [error.message] : [])).join("; ");

        return reasons === "" ? `HTTP ${String(outcome.status)}` : `HTTP ${String(outcome.status)}: ${displaySafe(reasons)}`;
    } catch {
        return `HTTP ${String(outcome.status)}`;
    }
};

const expectOk = (outcome: CloudflareRestOutcome, what: string): Record<string, unknown> => {
    if (!outcome.ok) {
        throw new Error(`${what} failed (${describeFailure(outcome)})`);
    }

    return outcome.body;
};

const resultObject = (body: Record<string, unknown>): Record<string, unknown> =>
    typeof body.result === "object" && body.result !== null ? (body.result as Record<string, unknown>) : {};

/** The first listed entry `match` accepts, following the listing's pages. Throws when absence cannot be shown. */
const findListed = async (
    request: Request,
    path: string,
    what: string,
    match: (entry: Record<string, unknown>) => boolean,
): Promise<Record<string, unknown> | undefined> => {
    const separator = path.includes("?") ? "&" : "?";

    for (let page = 1; page <= MAX_PAGES; page += 1) {
        // eslint-disable-next-line no-await-in-loop -- each page is only asked for if the previous one didn't have it
        const body = expectOk(await request(`${path}${separator}per_page=100&page=${String(page)}`), `listing ${what}`);

        // A reply that isn't a list can't show the name is absent, and absence is what permits a create.
        if (!Array.isArray(body.result)) {
            throw new TypeError(`the listing of ${what} had no result list`);
        }

        const found = (body.result as Record<string, unknown>[]).find((entry) => match(entry));
        const info = (typeof body.result_info === "object" && body.result_info !== null ? body.result_info : {}) as { total_pages?: unknown };

        if (found !== undefined || typeof info.total_pages !== "number" || page >= info.total_pages) {
            return found;
        }
    }

    throw new Error(`the listing of ${what} has more than ${String(MAX_PAGES)} pages`);
};

const findKvNamespace = async (request: Request, title: string): Promise<string | undefined> => {
    const found = await findListed(request, "/storage/kv/namespaces", "KV namespaces", (entry) => entry.title === title);

    return typeof found?.id === "string" ? found.id : undefined;
};

const createKvNamespace = async (request: Request, title: string): Promise<string> => {
    const { id } = resultObject(
        expectOk(await request("/storage/kv/namespaces", { body: JSON.stringify({ title }), method: "POST" }), `creating KV namespace "${title}"`),
    );

    if (typeof id !== "string") {
        throw new TypeError(`creating KV namespace "${title}" returned no id`);
    }

    return id;
};

/** The registry namespace's id; created only when `create` is set (a deploy), so list and delete never make one. */
const registryNamespace = async (request: Request, create: boolean): Promise<string | undefined> => {
    const existing = await findKvNamespace(request, REGISTRY_TITLE);

    if (existing !== undefined || !create) {
        return existing;
    }

    try {
        return await createKvNamespace(request, REGISTRY_TITLE);
    } catch (error) {
        // KV titles are unique per account: when two first deploys race, the loser's create is refused and
        // both must write to the namespace the winner made.
        const raced = await findKvNamespace(request, REGISTRY_TITLE);

        if (raced === undefined) {
            throw error;
        }

        return raced;
    }
};

/** `owner` is the app id, or for a record from before app ids the production Worker name. */
const recordKey = (owner: string, slug: string): string => `${owner}/${slug}`;

const valuePath = (namespace: string, key: string): string => `/storage/kv/namespaces/${encodeURIComponent(namespace)}/values/${encodeURIComponent(key)}`;

const RESOURCE_KINDS: ReadonlySet<unknown> = new Set<PreviewResourceKind>(["d1", "kv", "r2"]);

/**
 * A resource entry this CLI could have written for `worker`: a known kind, the name derived from the Worker and
 * binding, and for R2 the name as its id. Anything else in an account-editable record is not acted on.
 */
const isRecordedResource = (worker: string, value: unknown): value is RecordedResource => {
    const candidate = value as Partial<RecordedResource> | null;

    return (
        typeof candidate === "object" &&
        candidate !== null &&
        RESOURCE_KINDS.has(candidate.kind) &&
        typeof candidate.binding === "string" &&
        typeof candidate.id === "string" &&
        (candidate.pending === undefined || (candidate.pending as unknown) === true) &&
        candidate.name === previewResourceName(worker, candidate.binding) &&
        (candidate.kind !== "r2" || candidate.id === candidate.name)
    );
};

const isOrigin = (value: unknown): value is PreviewOrigin => {
    const candidate = value as Partial<PreviewOrigin> | null;

    return typeof candidate === "object" && candidate !== null && typeof candidate.repository === "string" && typeof candidate.pullRequest === "string";
};

const isRecord = (value: unknown): value is PreviewRecord => {
    const candidate = value as Partial<PreviewRecord> | null;

    return (
        typeof candidate === "object" &&
        candidate !== null &&
        candidate.version === 1 &&
        typeof candidate.worker === "string" &&
        typeof candidate.production === "string" &&
        (candidate.appId === undefined || typeof candidate.appId === "string") &&
        (candidate.sourceEnv === undefined || typeof candidate.sourceEnv === "string") &&
        (candidate.origin === undefined || isOrigin(candidate.origin)) &&
        Array.isArray(candidate.resources) &&
        candidate.resources.every((resource) => isRecordedResource(candidate.worker as string, resource))
    );
};

/** The record for one preview, or `undefined` when there is none. A value that is not a record is refused, not guessed at. */
const readRecord = async (request: Request, namespace: string, key: string): Promise<PreviewRecord | undefined> => {
    const outcome = await request(valuePath(namespace, key));

    if (!outcome.ok && outcome.status === 404) {
        return undefined;
    }

    // A KV value is returned raw, not in Cloudflare's envelope: the parsed body is the record itself.
    const body = expectOk(outcome, `reading the preview record "${key}"`);

    if (!isRecord(body)) {
        throw new TypeError(`the preview record "${key}" is not one this CLI wrote; refusing to act on it`);
    }

    return body;
};

const writeRecord = async (request: Request, namespace: string, record: PreviewRecord): Promise<void> => {
    expectOk(
        await request(valuePath(namespace, recordKey(record.appId ?? record.production, record.name)), { body: JSON.stringify(record), method: "PUT" }),
        "writing the preview record",
    );
};

const deleteRecord = async (request: Request, namespace: string, record: PreviewRecord): Promise<void> => {
    expectOk(
        await request(valuePath(namespace, recordKey(record.appId ?? record.production, record.name)), { method: "DELETE" }),
        "removing the preview record",
    );
};

/**
 * Every recorded preview keyed by `owner`, and the keys whose value is not a record this CLI wrote (listed, not
 * fatal: one bad key must not hide the rest). The keys listing is cursor-paged; a partial list is refused.
 */
const listRecords = async (request: Request, namespace: string, owner: string): Promise<{ records: PreviewRecord[]; unreadable: string[] }> => {
    const prefix = `${owner}/`;
    const names: string[] = [];
    let cursor = "";

    for (let page = 1; ; page += 1) {
        if (page > MAX_PAGES) {
            throw new Error(`the preview records of "${owner}" span more than ${String(MAX_PAGES)} pages`);
        }

        const query = `prefix=${encodeURIComponent(prefix)}${cursor === "" ? "" : `&cursor=${encodeURIComponent(cursor)}`}`;
        // eslint-disable-next-line no-await-in-loop -- each page's cursor comes from the previous page
        const body = expectOk(await request(`/storage/kv/namespaces/${encodeURIComponent(namespace)}/keys?${query}`), "listing preview records");

        names.push(
            ...(Array.isArray(body.result) ? (body.result as { name?: unknown }[]) : []).flatMap((entry) =>
                typeof entry.name === "string" ? [entry.name] : [],
            ),
        );

        const info = (typeof body.result_info === "object" && body.result_info !== null ? body.result_info : {}) as { cursor?: unknown };

        if (typeof info.cursor !== "string" || info.cursor === "") {
            break;
        }

        cursor = info.cursor;
    }

    const read = await Promise.all(
        names.map(async (key) => {
            try {
                return { key, record: await readRecord(request, namespace, key) };
            } catch (error) {
                if (error instanceof TypeError) {
                    return { key, unreadable: true };
                }

                throw error;
            }
        }),
    );

    return {
        records: read.flatMap((entry) => (entry.record === undefined ? [] : [entry.record])),
        unreadable: read.flatMap((entry) => (entry.unreadable === true ? [entry.key] : [])),
    };
};

/** The id of an existing resource of this kind and name, or `undefined` when there is none. */
const findResource = async (request: Request, kind: PreviewResourceKind, name: string): Promise<string | undefined> => {
    if (kind === "d1") {
        const found = await findListed(request, `/d1/database?name=${encodeURIComponent(name)}`, "D1 databases", (entry) => entry.name === name);

        return typeof found?.uuid === "string" ? found.uuid : undefined;
    }

    if (kind === "kv") {
        return findKvNamespace(request, name);
    }

    const outcome = await request(`/r2/buckets/${encodeURIComponent(name)}`);

    if (!outcome.ok && outcome.status === 404) {
        return undefined;
    }

    expectOk(outcome, `looking up R2 bucket "${name}"`);

    return name;
};

const createResource = async (request: Request, kind: PreviewResourceKind, name: string): Promise<string> => {
    if (kind === "kv") {
        return createKvNamespace(request, name);
    }

    if (kind === "r2") {
        expectOk(await request("/r2/buckets", { body: JSON.stringify({ name }), method: "POST" }), `creating R2 bucket "${name}"`);

        return name;
    }

    const { uuid } = resultObject(
        expectOk(await request("/d1/database", { body: JSON.stringify({ name }), method: "POST" }), `creating D1 database "${name}"`),
    );

    if (typeof uuid !== "string") {
        throw new TypeError(`creating D1 database "${name}" returned no id`);
    }

    return uuid;
};

/**
 * One run at a time per preview, across checkouts and machines. The hold is a row in a small D1 database the
 * preview tooling owns: D1 is one SQLite behind the account, so an INSERT that succeeds is the only way in, and a
 * stale row is taken over by an UPDATE that names the stale owner, which exactly one taker can satisfy. KV could
 * not do this: two locations can each read "no hold" and write their own. Any failure that is not a definite
 * "the row exists" is a refusal, never a free hold.
 */
const LOCK_DATABASE = "lunora-preview-locks";
const LOCK_SECONDS = 1800;
const UNIQUE_CONFLICT = /UNIQUE constraint failed|SQLITE_CONSTRAINT/iu;

const CREATE_LOCKS =
    "CREATE TABLE IF NOT EXISTS lunora_preview_locks (app_id TEXT NOT NULL, name TEXT NOT NULL, owner_token TEXT NOT NULL, expires_at INTEGER NOT NULL, PRIMARY KEY (app_id, name))";
const INSERT_LOCK = "INSERT INTO lunora_preview_locks (app_id, name, owner_token, expires_at) VALUES (?, ?, ?, unixepoch() + ?)";
const SELECT_LOCK = "SELECT owner_token, expires_at, unixepoch() AS now FROM lunora_preview_locks WHERE app_id = ? AND name = ?";
const TAKE_OVER_LOCK =
    "UPDATE lunora_preview_locks SET owner_token = ?, expires_at = unixepoch() + ? WHERE app_id = ? AND name = ? AND owner_token = ? AND expires_at <= unixepoch()";
const DELETE_LOCK = "DELETE FROM lunora_preview_locks WHERE app_id = ? AND name = ? AND owner_token = ?";

interface QueryResult {
    changes: number;
    rows: Record<string, unknown>[];
}

/** One statement against the lock database. `undefined` is a definite UNIQUE conflict; every other failure throws. */
const lockQuery = async (request: Request, database: string, sql: string, params: ReadonlyArray<number | string>): Promise<QueryResult | undefined> => {
    const outcome = await request(`/d1/database/${encodeURIComponent(database)}/query`, { body: JSON.stringify({ params, sql }), method: "POST" });

    if (!outcome.ok && UNIQUE_CONFLICT.test(outcome.text)) {
        return undefined;
    }

    const first = (expectOk(outcome, "using the preview lock database").result as { meta?: { changes?: unknown }; results?: unknown }[] | undefined)?.[0];

    return {
        changes: typeof first?.meta?.changes === "number" ? first.meta.changes : 0,
        rows: Array.isArray(first?.results) ? (first.results as Record<string, unknown>[]) : [],
    };
};

/** Extra looks at the marker of a lock database that was just made by another run, and the first pause between them. */
const MARKER_LOOKS = 4;
const MARKER_PAUSE_MS = 50;

const pause = async (ms: number): Promise<void> =>
    new Promise((resolve) => {
        setTimeout(resolve, ms);
    });

const OWNER_TABLE = "lunora_preview_lock_owner";
const OWNER_MARKER = "lunora-preview-locks/v1";
const CREATE_OWNER = `CREATE TABLE IF NOT EXISTS ${OWNER_TABLE} (marker TEXT NOT NULL)`;
const INSERT_OWNER = `INSERT INTO ${OWNER_TABLE} (marker) VALUES (?)`;
const FIND_OWNER_TABLE = "SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?";
const SELECT_OWNER = `SELECT marker FROM ${OWNER_TABLE}`;

/** Whether the database carries the marker only this tooling writes. Read-only: it changes nothing in a database it does not own. */
const ownsLockDatabase = async (request: Request, database: string): Promise<boolean> => {
    const table = await lockQuery(request, database, FIND_OWNER_TABLE, [OWNER_TABLE]);

    if ((table?.rows.length ?? 0) === 0) {
        return false;
    }

    const marker = await lockQuery(request, database, SELECT_OWNER, []);

    return marker?.rows.some((row) => row.marker === OWNER_MARKER) === true;
};

/**
 * The lock database's id. A database named like it is only used when it carries the marker this tooling writes right
 * after making it: a database this tooling did not create (production's, say) is never written to, whatever its name.
 * A first run racing the creator may look before the marker lands, so it looks a few times before refusing.
 */
const lockDatabase = async (request: Request): Promise<string> => {
    let id = await findResource(request, "d1", LOCK_DATABASE);
    let created = false;

    if (id === undefined) {
        try {
            id = await createResource(request, "d1", LOCK_DATABASE);
            created = true;
        } catch (error) {
            // Two first runs can race the create; the loser uses the database the winner made, once it is marked.
            id = await findResource(request, "d1", LOCK_DATABASE);

            if (id === undefined) {
                throw error;
            }
        }
    }

    if (created) {
        await lockQuery(request, id, CREATE_OWNER, []);
        await lockQuery(request, id, INSERT_OWNER, [OWNER_MARKER]);
    } else {
        // The creator writes the marker right after making the database. The milestone is that marker appearing: look,
        // and while it is absent give the creator a growing moment between looks, a few times, then refuse.
        let owned = await ownsLockDatabase(request, id);

        for (let attempt = 1; attempt <= MARKER_LOOKS && !owned; attempt += 1) {
            // eslint-disable-next-line no-await-in-loop -- see above
            await pause(MARKER_PAUSE_MS * attempt);
            // eslint-disable-next-line no-await-in-loop -- see above
            owned = await ownsLockDatabase(request, id);
        }

        if (!owned) {
            throw new Error(
                `a D1 database named "${LOCK_DATABASE}" exists but was not made by lunora preview (it has no ${OWNER_TABLE} marker), so it is not used or written to. Rename it, or delete it if it is an empty leftover, then run this again`,
            );
        }
    }

    await lockQuery(request, id, CREATE_LOCKS, []);

    return id;
};

/** `{ token }` when this run now holds the preview, else `{ held }` with when the hold lapses. */
const takeLease = async (
    request: Request,
    database: string,
    appId: string,
    slug: string,
): Promise<{ held?: never; token: string } | { held: string; token?: never }> => {
    const token = randomUUID();

    for (let attempt = 0; attempt < 2; attempt += 1) {
        // eslint-disable-next-line no-await-in-loop -- the second round only runs when the row vanished between the two statements
        if ((await lockQuery(request, database, INSERT_LOCK, [appId, slug, token, LOCK_SECONDS])) !== undefined) {
            return { token };
        }

        // eslint-disable-next-line no-await-in-loop -- see above
        const selected = await lockQuery(request, database, SELECT_LOCK, [appId, slug]);
        const row = selected?.rows[0];

        if (row === undefined) {
            continue;
        }

        const expires = Number(row.expires_at);

        const stale = Number.isFinite(expires) && expires <= Number(row.now);

        if (typeof row.owner_token !== "string" || !stale) {
            return { held: new Date(expires * 1000).toISOString() };
        }

        // Stale: only the taker whose UPDATE still finds the stale owner's row wins it.
        // eslint-disable-next-line no-await-in-loop -- see above
        const taken = await lockQuery(request, database, TAKE_OVER_LOCK, [token, LOCK_SECONDS, appId, slug, row.owner_token]);

        return taken?.changes === 1 ? { token } : { held: "just now" };
    }

    return { held: "just now" };
};

const RENEW_LOCK = "UPDATE lunora_preview_locks SET expires_at = unixepoch() + ? WHERE app_id = ? AND name = ? AND owner_token = ?";

/**
 * Keep this run's hold from lapsing while it works: a deploy with migrations and a seed, or a cleanup of a large
 * bucket, can outlast the hold's lifetime, and a lapsed hold is one another run may take over. Renews every third of
 * the lifetime; `onLost` is called if the row is no longer this run's. Returns the stop to call when the run ends.
 */
const keepLease = (
    request: Request,
    database: string,
    appId: string,
    slug: string,
    token: string,
    onLost: () => void,
    everyMs = (LOCK_SECONDS * 1000) / 3,
): (() => void) => {
    let lastRenewed = Date.now();
    const renew = async (): Promise<void> => {
        try {
            const result = await lockQuery(request, database, RENEW_LOCK, [LOCK_SECONDS, appId, slug, token]);

            if (result?.changes === 1) {
                lastRenewed = Date.now();
            } else {
                onLost();
            }
        } catch {
            // A renewal that fails to reach D1 is tried again next time. But two in a row missed leaves the hold within a
            // renewal of lapsing, after which another run may take it: from then on this one cannot say it still holds it.
            if (Date.now() - lastRenewed >= 2 * everyMs) {
                onLost();
            }
        }
    };
    const timer = setInterval(() => {
        renew().catch(() => undefined);
    }, everyMs);

    timer.unref();

    return () => {
        clearInterval(timer);
    };
};

/** Whether this run still holds the preview right now, extending the hold when it does. Asked of D1 itself, not remembered. */
const renewLease = async (request: Request, database: string, appId: string, slug: string, token: string): Promise<boolean> => {
    const result = await lockQuery(request, database, RENEW_LOCK, [LOCK_SECONDS, appId, slug, token]);

    return result?.changes === 1;
};

/** Let go of the preview if this run still holds it; a hold that cannot be released lapses by itself. */
const releaseLease = async (request: Request, database: string, appId: string, slug: string, token: string): Promise<void> => {
    try {
        await lockQuery(request, database, DELETE_LOCK, [appId, slug, token]);
    } catch {
        // The row lapses on its own.
    }
};

const RESOURCE_PATHS: Record<PreviewResourceKind, (id: string) => string> = {
    d1: (id) => `/d1/database/${encodeURIComponent(id)}`,
    kv: (id) => `/storage/kv/namespaces/${encodeURIComponent(id)}`,
    r2: (id) => `/r2/buckets/${encodeURIComponent(id)}`,
};

/**
 * Whether a recorded id still identifies the resource of the recorded name: `present`, `missing` (gone), or
 * `changed` (the id now names something else, so the record was edited or is stale and must not be acted on).
 */
const recordedResourceState = async (request: Request, resource: RecordedResource): Promise<"changed" | "missing" | "present"> => {
    // Named before it was made: there is no id to check yet, so callers find a pending resource by name.
    if (resource.pending === true) {
        return "present";
    }

    const outcome = await request(RESOURCE_PATHS[resource.kind](resource.id));

    if (!outcome.ok && outcome.status === 404) {
        return "missing";
    }

    const found = resultObject(expectOk(outcome, `looking up ${resource.kind} "${resource.name}"`));
    const name = { d1: found.name, kv: found.title, r2: found.name }[resource.kind];

    return name === resource.name ? "present" : "changed";
};

/** The most deletes in flight at once while emptying a bucket: fast enough for a large one, gentle on the REST API's rate limit. */
const DELETE_CONCURRENCY = 10;

/**
 * The REST path of one object, or why it cannot be addressed safely. A key's `.` and `..` segments are resolved by
 * the URL parser whether or not they are percent-encoded, so a key like `../../../d1/database/<id>` would address a
 * different resource than the object; anyone who can write an object into a preview bucket (an upload feature on
 * the public preview) chooses its key. Such a key is refused, and the path is checked to stay under the bucket.
 */
const objectPath = (bucket: string, key: string): { error: string; path?: never } | { error?: never; path: string } => {
    const prefix = `/r2/buckets/${encodeURIComponent(bucket)}/objects/`;
    const path = `${prefix}${key
        .split("/")
        .map((segment) => encodeURIComponent(segment))
        .join("/")}`;

    if (key.split("/").some((segment) => segment === "." || segment === "..")) {
        return { error: `the object key ${JSON.stringify(key)} has a "." or ".." segment, which cannot be addressed without leaving the bucket` };
    }

    // What the request resolves to, as the URL parser sees it: it must still be this bucket's own object.
    if (!new URL(`https://api.invalid/accounts/a${path}`).pathname.startsWith(`/accounts/a${prefix}`)) {
        return { error: `the object key ${JSON.stringify(key)} resolves outside bucket "${bucket}"` };
    }

    return { path };
};

const deleteObject = async (request: Request, bucket: string, key: string): Promise<void> => {
    const target = objectPath(bucket, key);

    if (target.error !== undefined) {
        throw new Error(`${target.error}; remove the object by hand, then delete the preview again`);
    }

    const outcome = await request(target.path, { method: "DELETE" });

    if (!outcome.ok && outcome.status !== 404) {
        throw new Error(`deleting object "${key}" failed (${describeFailure(outcome)})`);
    }
};

/** Delete every object in a preview bucket: R2 refuses to delete a bucket that still holds any. */
const emptyBucket = async (request: Request, bucket: string): Promise<void> => {
    let previous = "";

    // Each round lists what is left after the previous round's deletes, so no cursor is carried. A bucket of any size
    // empties; a round that leaves the same objects as the one before made no progress, and that is the failure.
    for (;;) {
        // eslint-disable-next-line no-await-in-loop -- a round lists what the previous one left
        const listed = await request(`/r2/buckets/${encodeURIComponent(bucket)}/objects?per_page=1000`);

        if (!listed.ok && listed.status === 404) {
            return;
        }

        const body = expectOk(listed, `listing the objects of R2 bucket "${bucket}"`);
        const keys = (Array.isArray(body.result) ? (body.result as { key?: unknown }[]) : []).flatMap((entry) =>
            typeof entry.key === "string" ? [entry.key] : [],
        );

        if (keys.length === 0) {
            return;
        }

        const signature = `${String(keys.length)}:${keys[0] ?? ""}:${keys.at(-1) ?? ""}`;

        if (signature === previous) {
            throw new Error(`R2 bucket "${bucket}" still holds the same ${String(keys.length)} objects after deleting them`);
        }

        previous = signature;

        for (let start = 0; start < keys.length; start += DELETE_CONCURRENCY) {
            // eslint-disable-next-line no-await-in-loop -- a small batch at a time stays under the REST API's rate limit
            await Promise.all(keys.slice(start, start + DELETE_CONCURRENCY).map(async (key) => deleteObject(request, bucket, key)));
        }
    }
};

/** Delete one recorded resource (an R2 bucket is emptied first); one already gone counts as deleted. */
const deleteResource = async (request: Request, resource: RecordedResource): Promise<void> => {
    if (resource.kind === "r2") {
        await emptyBucket(request, resource.id);
    }

    const outcome = await request(RESOURCE_PATHS[resource.kind](resource.id), { method: "DELETE" });

    if (outcome.ok || outcome.status === 404) {
        return;
    }

    throw new Error(describeFailure(outcome));
};

/** Delete the preview Worker (and with it its Durable Objects). One already gone counts as deleted. */
const deleteWorker = async (request: Request, worker: string): Promise<void> => {
    const outcome = await request(`/workers/scripts/${encodeURIComponent(worker)}?force=true`, { method: "DELETE" });

    if (!outcome.ok && outcome.status !== 404) {
        throw new Error(describeFailure(outcome));
    }
};

/**
 * Whether a Worker of this name exists, and the preview marker var it was deployed with. Read from the script's
 * settings, whose `bindings` list a plain-text var with its `text`.
 */
const workerMarker = async (request: Request, worker: string, variable: string): Promise<{ exists: boolean; marker?: string }> => {
    const outcome = await request(`/workers/scripts/${encodeURIComponent(worker)}/settings`);

    if (!outcome.ok && outcome.status === 404) {
        return { exists: false };
    }

    const { bindings } = resultObject(expectOk(outcome, `reading Worker "${worker}"`));
    const marker = (Array.isArray(bindings) ? (bindings as { name?: unknown; text?: unknown; type?: unknown }[]) : []).find(
        (binding) => binding.type === "plain_text" && binding.name === variable,
    )?.text;

    return typeof marker === "string" ? { exists: true, marker } : { exists: true };
};

/** The account's workers.dev subdomain, which the preview's URL is on. */
const workersSubdomain = async (request: Request): Promise<string> => {
    const outcome = await request("/workers/subdomain");

    if (isMissingSubdomain(outcome)) {
        throw new Error(`${MISSING_SUBDOMAIN} ${registerSubdomainFix()}`);
    }

    const { subdomain } = resultObject(expectOk(outcome, "reading the workers.dev subdomain"));

    if (typeof subdomain !== "string" || subdomain === "") {
        throw new TypeError("reading the workers.dev subdomain failed (the answer carried none)");
    }

    return subdomain;
};

export type { PreviewOrigin, PreviewRecord, RecordedResource, Request };
export {
    createResource,
    deleteRecord,
    deleteResource,
    deleteWorker,
    findResource,
    keepLease,
    listRecords,
    lockDatabase,
    pause,
    readRecord,
    recordedResourceState,
    recordKey,
    registryNamespace,
    releaseLease,
    renewLease,
    takeLease,
    workerMarker,
    workersSubdomain,
    writeRecord,
};
