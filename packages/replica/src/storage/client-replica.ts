import { escapeIdentifier } from "../diff-applier";
import type { LocalMirror } from "../local-mirror";
import { deriveTableName } from "../subscribe-mirror";
import LocalReplicaNotReadyError from "./local-replica-not-ready-error";
import type { ReplicaOpenOptions, ReplicaSession } from "./types";

/** What a client lends its replica: its identity and its writer role. */
interface ClientReplicaHost {
    /** The identity the client holds now: a fingerprint, or `null` for signed out. */
    fingerprint: () => string | null;

    /** Whether this tab persists: the cross-tab leader, or any tab when tabs are not coordinated. */
    isWriter: () => boolean;

    /** Whether the identity may still change by an answer in flight: a `null` fingerprint is then not yet "signed out". */
    unresolved: () => boolean;
}

/**
 * The erase of one identity's partition through the byte store alone, with no session to open: what a retirement can
 * still do when the engine or the store's reads are down.
 */
interface PartitionEraser {
    /** Marker down, partition removed, marker cleared; rejects when the store cannot remove it. A repeat is a no-op once another session finished the erase. */
    erase: () => Promise<void>;
}

interface Registration {
    functionRef: { __lunoraRef: string };
    sink?: { apply: (data: unknown) => void; clear: () => void; dispose: () => void };
}

/** SQLite folds ASCII letter case in identifiers, so `fn_Todos` and `fn_todos` are one table: ownership is judged on the folded name. */
const ownershipKey = (table: string): string => table.replaceAll(/[A-Z]/g, (letter) => letter.toLowerCase());

/**
 * A client's local replica: one {@link ReplicaSession} per identity, fed the confirmed value of every
 * query that opted in with `mirror: true`.
 *
 * The session is opened for the identity the client advertises and for no other: on a sign-out or a user
 * switch it is destroyed (its file deleted) before the next identity's is opened, and `query` refuses to
 * answer unless the open session belongs to the identity the client holds right now. A frame that arrives
 * before the session is open is held (the latest per query) and applied after it, so the persisted rows are
 * in place first and the first frame can delete the ones the server dropped while the client was away.
 * @experimental
 */
class ClientReplica {
    readonly #host: ClientReplicaHost;
    readonly #open: (identity: string | null, options: ReplicaOpenOptions) => Promise<ReplicaSession>;
    readonly #eraserOf: (identity: string | null) => PartitionEraser;
    readonly #tables: ReplicaOpenOptions["tables"];
    readonly #version: string | undefined;
    /** The query that owns each mirrored table: two functions can derive one table name, and two argument sets share it. */
    readonly #keyByTable = new Map<string, string>();
    readonly #listeners = new Set<() => void>();
    readonly #registrations = new Map<string, Registration>();
    readonly #pending = new Map<string, unknown>();
    #waiters: { reject: (error: unknown) => void; resolve: () => void }[] = [];

    /**
     * Opens and teardowns run one after another: the next identity's file is opened only once the last session's has been
     * erased, so a quick sign-out and sign-in as the same user cannot read a file that is still being deleted.
     */
    #chain: Promise<void> = Promise.resolve();
    #session: { identity: string | null; session: ReplicaSession; unsubscribe: () => void } | undefined;
    #opening: { generation: number; identity: string | null } | undefined;
    #generation = 0;
    #failure: Error | undefined;
    /** The identity whose open failed: asked again only once the identity changes or is retired, not on every frame. */
    #failedFor: string | null | undefined;

    /**
     * Sessions whose erase failed, by identity: the rows are still on disk. Erased again before that identity is served,
     * so a retired scope is never read back from a file that was only meant to be gone.
     */
    readonly #unerased = new Map<string | null, Pick<ReplicaSession, "destroy">>();
    #closed = false;
    /** A follower's open was told the claims were retired: the file it reads is the writer's, so it is emptied in memory once in. */
    #clearOnInstall = false;
    /** Opens superseded by a retirement or an identity change: their file is erased when they finish, even if the client closed since. */
    readonly #doomed = new Set<number>();

    public constructor(
        open: (identity: string | null, options: ReplicaOpenOptions) => Promise<ReplicaSession>,
        eraserOf: (identity: string | null) => PartitionEraser,
        host: ClientReplicaHost,
        options: { tables?: ReplicaOpenOptions["tables"]; version?: string } = {},
    ) {
        // A Worker is a server, never a replica client.
        // eslint-disable-next-line n/no-unsupported-features/node-builtins -- a runtime sniff of the host, not a use of the Node `navigator`
        if ((globalThis as { navigator?: { userAgent?: string } }).navigator?.userAgent === "Cloudflare-Workers") {
            throw new Error("@lunora/replica: a local replica is a client feature and is not supported inside a Cloudflare Worker");
        }

        this.#open = open;
        this.#eraserOf = eraserOf;
        this.#host = host;
        this.#tables = options.tables;
        this.#version = options.version;

        // Opens for the identity the client already holds, once the caller has finished constructing around this.
        queueMicrotask(() => {
            this.reconcile();
        });
    }

    /**
     * Opt `key` (a subscription of `functionRef`) into the replica. Idempotent. Refused when `key` would share a table
     * with another mirrored query: a different argument set of the same function, or a different function that derives
     * the same table name. `confirmedValue` is what the query already holds, if anything.
     */
    public register(key: string, functionRef: { __lunoraRef: string }, confirmedValue?: unknown): void {
        this.#assertFree(key, functionRef);

        if (!this.#registrations.has(key)) {
            this.#registrations.set(key, { functionRef });
            this.#keyByTable.set(ownershipKey(deriveTableName(functionRef.__lunoraRef)), key);
            this.#attachSink(key);
        }

        if (confirmedValue !== undefined) {
            this.confirmed(key, confirmedValue);
        }
    }

    /** Throws when `key` would share a table with a query that is mirrored now: another argument set, or another function with the same table name. */
    #assertFree(key: string, functionRef: { __lunoraRef: string }): void {
        const table = deriveTableName(functionRef.__lunoraRef);
        const owner = this.#keyByTable.get(ownershipKey(table));

        if (owner !== undefined && owner !== key) {
            throw new Error(
                this.#registrations.get(owner)?.functionRef.__lunoraRef === functionRef.__lunoraRef
                    ? `@lunora/replica: '${functionRef.__lunoraRef}' is already mirrored with other arguments; a mirrored function holds one table, so mirror one argument set per function`
                    : `@lunora/replica: '${functionRef.__lunoraRef}' derives the table '${table}', which another mirrored function already holds; mirror one of them`,
            );
        }
    }

    /** `key` no longer has a subscriber. Its persisted rows stay for offline reads. */
    public release(key: string): void {
        const registration = this.#registrations.get(key);

        registration?.sink?.dispose();
        this.#registrations.delete(key);
        this.#pending.delete(key);

        if (registration !== undefined) {
            this.#keyByTable.delete(ownershipKey(deriveTableName(registration.functionRef.__lunoraRef)));
        }
    }

    /**
     * The server confirmed `value` as the full result of `key`, or `undefined` when the client no longer holds one (the
     * claims it was read under are gone): the table then holds no rows, so a read never outlives the value it mirrors.
     */
    public confirmed(key: string, value: unknown): void {
        // The identity may have settled without a `setAuthToken` (a session probe that answered); a frame is the signal.
        this.reconcile();

        const registration = this.#registrations.get(key);

        if (registration === undefined || this.#closed || this.#failure !== undefined) {
            return;
        }

        // An empty result is what a withdrawn value leaves: every row of the table goes. Held that way while the file
        // opens, where the fresh sink seeds every persisted key (un-keyed rows included) and the empty frame deletes them.
        const frame = value === undefined ? [] : value;

        if (registration.sink !== undefined && this.#readable()) {
            // The write role is the cross-tab leader's, which moves between tabs: asked again on every frame.
            this.#session?.session.setWriter(this.#host.isWriter());
            this.#write(key, registration, value !== undefined, () => {
                if (value === undefined) {
                    // Not an empty frame: the sink cannot name the un-keyed rows an earlier frame inserted.
                    registration.sink?.clear();
                } else {
                    registration.sink?.apply(frame);
                }
            });

            return;
        }

        // Latest only: a full frame supersedes every earlier one.
        this.#pending.set(key, frame);
    }

    /**
     * Bring the replica in line with the identity the client holds now: nothing while it is unknown, nothing when the
     * open (or opening) session is already its own, otherwise erase the previous identity's replica and open the next. It
     * runs when the client is built, and again on a frame, a read or a wait, so an identity that settles by any route is picked up.
     */
    public reconcile(): void {
        if (this.#closed) {
            return;
        }

        const id = this.#identity();

        if (id === undefined) {
            return;
        }

        if (this.#session?.identity === id) {
            // Frames held while the identity was unknown (a session probe over an open anonymous file) are this session's.
            if (this.#pending.size > 0) {
                this.#session.session.setWriter(this.#host.isWriter());
                this.#applyPending();
            }

            // The identity a wait was held for (it was unknown when the session installed) is now confirmed as this one.
            this.#settleWaiters();

            return;
        }

        if (this.#opening?.identity === id && this.#opening.generation === this.#generation) {
            return;
        }

        if (this.#failure !== undefined && this.#failedFor === id) {
            return;
        }

        // Any session still open belongs to someone else.
        this.#discard();

        this.#generation += 1;
        this.#opening = { generation: this.#generation, identity: id };
        this.#clearOnInstall = false;
        this.#failure = undefined;

        const generation = this.#generation;

        this.#chain = this.#chain.then(async () => this.#run(generation, id));
    }

    /**
     * The identity the client held was retired (a sign-out, a user switch, or a change of the same user's claims, which
     * changes what rows they may read): erase its replica and open the next one.
     *
     * A tab that is not the writer and still holds the same identity keeps the file: it is the writer's to erase and
     * rewrite under the new claims, and erasing it here would remove what the writer just persisted. Only this tab's
     * own tables, read under the old claims, are emptied.
     */
    public identityRetired(): void {
        this.#pending.clear();

        const id = this.#identity();

        if (id !== undefined && !this.#host.isWriter()) {
            if (this.#session?.identity === id) {
                this.#failure = undefined;
                this.#session.session.mirror.clearData();

                return;
            }

            // Still opening the same identity's file: the open goes on, and what it read is emptied once it is in.
            if (this.#opening?.identity === id && this.#opening.generation === this.#generation) {
                this.#failure = undefined;
                this.#clearOnInstall = true;

                return;
            }

            // The open of this identity failed: the file is the writer's to erase, so open it again and empty what is read.
            if (this.#failure !== undefined && this.#failedFor === id) {
                this.#failure = undefined;
                this.reconcile();

                // Set after `reconcile`, which resets it for the open it starts.
                this.#clearOnInstall = this.#opening?.identity === id;

                return;
            }
        }

        this.#discard();
        this.reconcile();
    }

    /** Run `sql`, one read-only statement, against the replica of the identity the client holds now. */
    public query<T>(sql: string, params?: ReadonlyArray<unknown>): T[] {
        return this.#readableMirror().readOnlyQuery<T>(sql, params);
    }

    /**
     * The rows the server confirmed for exactly the query `key`, or `undefined` when the replica holds none for it: another
     * argument set's rows are retained in the same table, and are not this query's. Throws like {@link ClientReplica.query}
     * while the replica cannot be read, and when the table is held by a query mirrored now that is not `key`.
     */
    public rows(key: string, functionRef: { __lunoraRef: string }): unknown[] | undefined {
        const table = deriveTableName(functionRef.__lunoraRef);

        this.#assertFree(key, functionRef);

        const mirror = this.#readableMirror();

        return mirror.ownerOf(table) === key ? mirror.query(`SELECT * FROM ${escapeIdentifier(table)}`) : undefined;
    }

    /** Resolves once a replica is open for the current identity; rejects when storage failed to open. */
    public async whenReady(): Promise<void> {
        if (this.#closed) {
            throw new LocalReplicaNotReadyError("@lunora/replica: closed");
        }

        // First, as in `query`: a failure on record is only reported for the identity it happened to.
        this.reconcile();

        if (this.#failure !== undefined) {
            throw this.#failure;
        }

        if (!this.#readable()) {
            await new Promise<void>((resolve, reject) => {
                this.#waiters.push({ reject, resolve });
            });
        }
    }

    /** Resolves once everything the open replica changed so far is persisted (a no-op while none is open). */
    public async flush(): Promise<void> {
        await this.#session?.session.flush();
    }

    /** `listener` runs after every change to the mirrored rows and whenever the replica opens or closes. */
    public subscribe(listener: () => void): () => void {
        this.#listeners.add(listener);

        return () => {
            this.#listeners.delete(listener);
        };
    }

    /** Persist what is pending and close. The client calls this from `close()`; the file is kept. */
    public async close(): Promise<void> {
        this.#closed = true;
        this.#generation += 1;
        this.#opening = undefined;

        const current = this.#session;

        this.#session = undefined;
        this.#pending.clear();

        for (const registration of this.#registrations.values()) {
            registration.sink?.dispose();
            registration.sink = undefined;
        }

        current?.unsubscribe();
        // The session is gone: a subscriber re-reads and finds it so, then is forgotten.
        this.#notify();
        this.#listeners.clear();

        const error = new LocalReplicaNotReadyError("@lunora/replica: closed");

        for (const waiter of this.#waiters.splice(0)) {
            waiter.reject(error);
        }

        await current?.session.close().catch(() => undefined);

        // An open still in flight finishes its teardown too: a retired partition is erased before the page can go away.
        await this.#chain;
    }

    /** The mirror of the open session, once that session serves the identity the client holds now. */
    #readableMirror(): LocalMirror {
        // First: the failure on record belongs to an identity, and the client may hold another one by now.
        this.reconcile();

        if (this.#failure !== undefined) {
            throw new LocalReplicaNotReadyError("@lunora/replica: the local replica could not be opened", { cause: this.#failure });
        }

        if (!this.#readable() || this.#session === undefined) {
            throw new LocalReplicaNotReadyError("@lunora/replica: the local replica is not ready; await `whenLocalReady()` first");
        }

        return this.#session.session.mirror;
    }

    /**
     * Write one frame of `key` to its table, recording whose rows they are. The table is `key`'s before the frame is
     * written, so the readers the frame wakes already find it so, and is nobody's again if the mirror cannot take the
     * frame: the rows left are another query's, and nobody reads them as its own. A withdrawal empties the table and
     * claims nothing.
     */
    #write(key: string, registration: Registration, claim: boolean, write: () => void): void {
        const mirror = this.#session?.session.mirror;

        if (mirror === undefined) {
            return;
        }

        ClientReplica.#guard(() => {
            const table = deriveTableName(registration.functionRef.__lunoraRef);
            const owned = mirror.ownerOf(table) === key;

            if (!owned) {
                mirror.setOwner(table, claim ? key : undefined);
            }

            try {
                write();
            } catch (error) {
                if (!owned) {
                    mirror.setOwner(table, undefined);
                }

                throw error;
            }
        });
    }

    /** The identity the client holds now, or `undefined` while a `null` fingerprint may still become a user. */
    #identity(): string | null | undefined {
        const id = this.#host.fingerprint();

        return id === null && this.#host.unresolved() ? undefined : id;
    }

    /** The open session is for the identity the client holds now, and that identity is known. */
    #readable(): boolean {
        const id = this.#identity();

        return id !== undefined && this.#session !== undefined && this.#session.identity === id;
    }

    /** Erase the open session's file and forget what it was fed. */
    #discard(): void {
        const current = this.#session;

        // An open that failed returned no session to erase, and the identity is being left or retired: its file is erased
        // through the store before anything is opened again, so the next open cannot read what it holds.
        if (this.#failure !== undefined) {
            // Always set together with `#failure`.
            const failedFor = this.#failedFor as string | null;

            this.#failure = undefined;
            this.#chain = this.#chain.then(async () => this.#eraseUnopened(failedFor));
        }

        // Frames held for the identity being left are not the next one's.
        if (current !== undefined || this.#opening !== undefined) {
            this.#pending.clear();
        }

        // An open still in flight belongs to the identity being left: closing the client before it lands is no reason to keep its file.
        if (this.#opening !== undefined && this.#opening.generation === this.#generation) {
            this.#doomed.add(this.#opening.generation);
        }

        this.#session = undefined;
        this.#opening = undefined;
        this.#generation += 1;

        for (const registration of this.#registrations.values()) {
            registration.sink?.dispose();
            registration.sink = undefined;
        }

        if (current !== undefined) {
            current.unsubscribe();
            this.#chain = this.#chain.then(async () => this.#retire(current.identity, current.session, true));
            this.#notify();
        }
    }

    /** `session` is the one being served: a listener woken while it installed may have retired it since. */
    #serves(session: ReplicaSession): boolean {
        return this.#session?.session === session;
    }

    /** Whether the open started under `generation` is still the one wanted. Read after an await, where the state may have moved. */
    #current(generation: number): boolean {
        return generation === this.#generation && !this.#closed;
    }

    /**
     * Run one write to a sink. The caller is the client committing that same frame, which a replica failure must not
     * abort: a frame the mirror cannot take is dropped, and the next full frame of the query replaces it.
     */
    static #guard(write: () => void): void {
        try {
            write();
        } catch {
            // The sink leaves its frame memory on the last applied frame, so the next frame is diffed against what the mirror holds.
        }
    }

    /**
     * Erase a session's file (`erase`) or keep it, never rejecting: a failed teardown must not block the next open. A
     * failed erase is remembered, because the file may still hold rows the identity is no longer allowed to read.
     */
    async #retire(identity: string | null, session: ReplicaSession, erase: boolean): Promise<void> {
        try {
            await (erase ? session.destroy() : session.close());

            if (erase) {
                this.#unerased.delete(identity);
            }
        } catch {
            if (erase) {
                this.#unerased.set(identity, session);
            }
        }
    }

    #attachSink(key: string): void {
        const registration = this.#registrations.get(key);

        if (registration === undefined || this.#session === undefined) {
            return;
        }

        registration.sink = this.#session.session.frameSink(registration.functionRef);
    }

    /** Make `opened` the served session: sinks first, then the frames held while it opened. */
    #install(identity: string | null, opened: ReplicaSession): void {
        this.#opening = undefined;

        // Before the sinks seed their memory from it: the rows were read under claims the writer has since retired.
        if (this.#clearOnInstall) {
            this.#clearOnInstall = false;
            opened.mirror.clearData();
        }

        this.#session = {
            identity,
            session: opened,
            unsubscribe: opened.mirror.onChange(() => {
                this.#notify();
            }),
        };

        for (const key of this.#registrations.keys()) {
            this.#attachSink(key);
        }

        // The role may have moved while the file opened, and the held frames below are the first changes it sees.
        opened.setWriter(this.#host.isWriter());

        // Held while the file was opening: applied now, after the persisted rows are in place.
        this.#applyPending();

        // Listeners first: one woken by the open (or by a held frame) may have moved the identity on, which retired this
        // session. Its waiters stay queued for the one that replaces it, so a resolved wait always means `query` can answer.
        this.#notify();

        if (this.#serves(opened)) {
            this.#settleWaiters();
        }
    }

    /** Feed the held frames to the sinks of the open session. */
    #applyPending(): void {
        // Taken first: a listener woken by one frame may read (`query` reconciles) or confirm a newer value, and neither
        // may find the frames still held and apply them again, or apply the older one over the newer.
        const held = [...this.#pending];

        this.#pending.clear();

        for (const [key, value] of held) {
            const registration = this.#registrations.get(key);

            if (registration?.sink !== undefined) {
                this.#write(key, registration, true, () => {
                    registration.sink?.apply(value);
                });
            }
        }
    }

    /** Release the waits once `query` can answer: not while the identity is unknown, where the open session is nobody's yet. */
    #settleWaiters(): void {
        if (this.#readable()) {
            for (const waiter of this.#waiters.splice(0)) {
                waiter.resolve();
            }
        }
    }

    async #eraseLeftover(identity: string | null): Promise<void> {
        const leftover = this.#unerased.get(identity);

        if (leftover !== undefined) {
            await leftover.destroy();
            this.#unerased.delete(identity);
        }
    }

    /**
     * Erase the partition of an open that failed after its retirement was decided. That open returned no session whose
     * `destroy` could: the rows read under the retired claims would be served by the next open of the identity. The erase
     * goes through the byte store alone, so it does not depend on the engine or on the reads that just failed. It writes
     * the retirement marker first (a reload then still erases before reading) and is remembered here when it fails.
     */
    async #eraseUnopened(identity: string | null): Promise<void> {
        if (this.#unerased.has(identity)) {
            return;
        }

        try {
            // Built inside the guard: the factory throws for an identity that cannot be named in a file, and that must not
            // reject the operation chain the next identity's open waits on.
            const eraser = this.#eraserOf(identity);
            // Recorded before the attempt: a retry runs on this eraser, which knows it marked the partition. Called as a
            // method of it, so one that relies on its receiver keeps it on the retry too.
            const owed = {
                destroy: async (): Promise<void> => {
                    await eraser.erase();
                },
            };

            this.#unerased.set(identity, owed);

            await owed.destroy();
            this.#unerased.delete(identity);
        } catch {
            // A recorded erase stays in `#unerased`: the next open of the identity erases it again first, and is refused if that fails too.
        }
    }

    /** The open of `generation` was decided to be retired: its partition is erased even though no session of it is served. */
    async #eraseIfOwed(generation: number, identity: string | null): Promise<void> {
        if (this.#doomed.delete(generation)) {
            await this.#eraseUnopened(identity);
        }
    }

    async #run(generation: number, identity: string | null): Promise<void> {
        // Superseded while it waited its turn: nothing to open. A retirement that decided it still owes the partition its erase.
        if (!this.#current(generation)) {
            await this.#eraseIfOwed(generation, identity);

            return;
        }

        try {
            // A partition erased by a failed attempt is erased again first; if that fails too it is not served.
            await this.#eraseLeftover(identity);

            const opened = await this.#open(identity, {
                tables: this.#tables,
                version: this.#version,
                // Live: the role moves between tabs with no frame to say so, and the session asks again before each write.
                writer: () => this.#host.isWriter(),
            });

            if (!this.#current(generation)) {
                // The identity moved on while the file was opening: it is not the one being served, and its data goes. A plain
                // `close()` of the client is the one reason to keep it, unless the retirement was already decided.
                await this.#retire(identity, opened, !this.#closed || this.#doomed.has(generation));

                return;
            }

            const now = this.#identity();

            if (now !== undefined && now !== identity) {
                // The identity changed with no `identityRetired` (a first sign-in): this open is for the one that was left.
                await this.#retire(identity, opened, true);

                // Not "still opening": the waiters are for the identity held now, which is opened next.
                this.#opening = undefined;
                this.reconcile();

                return;
            }

            this.#install(identity, opened);
        } catch (error) {
            if (generation === this.#generation) {
                this.#opening = undefined;
                this.#failure = error instanceof Error ? error : new Error(String(error));
                this.#failedFor = identity;
                this.#pending.clear();

                for (const waiter of this.#waiters.splice(0)) {
                    waiter.reject(this.#failure);
                }

                this.#notify();
            } else {
                await this.#eraseIfOwed(generation, identity);
            }
        } finally {
            this.#doomed.delete(generation);
        }
    }

    #notify(): void {
        for (const listener of this.#listeners) {
            try {
                listener();
            } catch {
                // A throwing listener must not starve the others.
            }
        }
    }
}

export { ClientReplica };
export type { ClientReplicaHost, PartitionEraser };
