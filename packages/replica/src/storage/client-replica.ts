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

interface Registration {
    functionRef: { __lunoraRef: string };
    sink?: { apply: (data: unknown) => void; dispose: () => void };
}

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
    readonly #tables: ReplicaOpenOptions["tables"];
    readonly #version: string | undefined;
    readonly #keyByFunction = new Map<string, string>();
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
    #closed = false;

    public constructor(
        open: (identity: string | null, options: ReplicaOpenOptions) => Promise<ReplicaSession>,
        host: ClientReplicaHost,
        options: { tables?: ReplicaOpenOptions["tables"]; version?: string } = {},
    ) {
        // A Worker is a server, never a replica client.
        // eslint-disable-next-line n/no-unsupported-features/node-builtins -- a runtime sniff of the host, not a use of the Node `navigator`
        if ((globalThis as { navigator?: { userAgent?: string } }).navigator?.userAgent === "Cloudflare-Workers") {
            throw new Error("@lunora/replica: a local replica is a client feature and is not supported inside a Cloudflare Worker");
        }

        this.#open = open;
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
     * with a different argument set of the same function. `confirmedValue` is what the query already holds, if anything.
     */
    public register(key: string, functionRef: { __lunoraRef: string }, confirmedValue?: unknown): void {
        const existing = this.#keyByFunction.get(functionRef.__lunoraRef);

        if (existing !== undefined && existing !== key) {
            throw new Error(
                `@lunora/replica: '${functionRef.__lunoraRef}' is already mirrored with other arguments; a mirrored function holds one table, so mirror one argument set per function`,
            );
        }

        if (!this.#registrations.has(key)) {
            this.#registrations.set(key, { functionRef });
            this.#keyByFunction.set(functionRef.__lunoraRef, key);
            this.#attachSink(key);
        }

        if (confirmedValue !== undefined) {
            this.confirmed(key, confirmedValue);
        }
    }

    /** `key` no longer has a subscriber. Its persisted rows stay for offline reads. */
    public release(key: string): void {
        const registration = this.#registrations.get(key);

        registration?.sink?.dispose();
        this.#registrations.delete(key);
        this.#pending.delete(key);

        if (registration !== undefined) {
            this.#keyByFunction.delete(registration.functionRef.__lunoraRef);
        }
    }

    /** The server confirmed `value` as the full result of `key`. */
    public confirmed(key: string, value: unknown): void {
        // The identity may have settled without a `setAuthToken` (a session probe that answered); a frame is the signal.
        this.reconcile();

        const registration = this.#registrations.get(key);

        if (registration === undefined || value === undefined || this.#closed || this.#failure !== undefined) {
            return;
        }

        if (registration.sink !== undefined && this.#readable()) {
            // The write role is the cross-tab leader's, which moves between tabs: asked again on every frame.
            this.#session?.session.setWriter(this.#host.isWriter());
            ClientReplica.#apply(registration.sink, value);

            return;
        }

        // Latest only: a full frame supersedes every earlier one.
        this.#pending.set(key, value);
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

        if (this.#session?.identity === id || (this.#opening?.identity === id && this.#opening.generation === this.#generation)) {
            return;
        }

        if (this.#failure !== undefined && this.#failedFor === id) {
            return;
        }

        // Any session still open belongs to someone else.
        this.#discard();

        this.#generation += 1;
        this.#opening = { generation: this.#generation, identity: id };
        this.#failure = undefined;

        const generation = this.#generation;

        this.#chain = this.#chain.then(async () => this.#run(generation, id));
    }

    /**
     * The identity the client held was retired (a sign-out, a user switch, or a change of the same user's claims, which
     * changes what rows they may read): erase its replica and open the next one.
     */
    public identityRetired(): void {
        this.#failure = undefined;
        this.#pending.clear();
        this.#discard();
        this.reconcile();
    }

    /** Run `sql` against the replica of the identity the client holds now. */
    public query<T>(sql: string, params?: ReadonlyArray<unknown>): T[] {
        if (this.#failure !== undefined) {
            throw new LocalReplicaNotReadyError("@lunora/replica: the local replica could not be opened", { cause: this.#failure });
        }

        if (!this.#readable() || this.#session === undefined) {
            this.reconcile();

            throw new LocalReplicaNotReadyError("@lunora/replica: the local replica is not ready; await `whenLocalReady()` first");
        }

        return this.#session.session.mirror.query<T>(sql, params);
    }

    /** Resolves once a replica is open for the current identity; rejects when storage failed to open. */
    public async whenReady(): Promise<void> {
        if (this.#closed) {
            throw new LocalReplicaNotReadyError("@lunora/replica: closed");
        }

        if (this.#failure !== undefined) {
            throw this.#failure;
        }

        if (!this.#readable()) {
            this.reconcile();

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
        this.#listeners.clear();

        const error = new LocalReplicaNotReadyError("@lunora/replica: closed");

        for (const waiter of this.#waiters.splice(0)) {
            waiter.reject(error);
        }

        await current?.session.close().catch(() => undefined);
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

        // Frames held for the identity being left are not the next one's.
        if (current !== undefined || this.#opening !== undefined) {
            this.#pending.clear();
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
            this.#chain = this.#chain.then(async () => ClientReplica.#retire(current.session, true));
            this.#notify();
        }
    }

    /** Whether the open started under `generation` is still the one wanted. Read after an await, where the state may have moved. */
    #current(generation: number): boolean {
        return generation === this.#generation && !this.#closed;
    }

    /**
     * Feed one frame to its sink. The caller is the client committing that same frame, which a replica failure must not
     * abort: a frame the mirror cannot take is dropped, and the next full frame of the query replaces it.
     */
    static #apply(sink: { apply: (data: unknown) => void }, value: unknown): void {
        try {
            sink.apply(value);
        } catch {
            // The sink leaves its frame memory on the last applied frame, so the next frame is diffed against what the mirror holds.
        }
    }

    /** Erase a session's file (`erase`) or keep it, never rejecting: a failed teardown must not block the next open. */
    static async #retire(session: ReplicaSession, erase: boolean): Promise<void> {
        try {
            await (erase ? session.destroy() : session.close());
        } catch {
            // The file may be left behind; the next open under that identity reconciles it.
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

        // Held while the file was opening: applied now, after the persisted rows are in place.
        for (const [key, value] of this.#pending) {
            const sink = this.#registrations.get(key)?.sink;

            if (sink !== undefined) {
                ClientReplica.#apply(sink, value);
            }
        }

        this.#pending.clear();

        for (const waiter of this.#waiters.splice(0)) {
            waiter.resolve();
        }

        this.#notify();
    }

    async #run(generation: number, identity: string | null): Promise<void> {
        // Superseded while it waited its turn: nothing to open.
        if (!this.#current(generation)) {
            return;
        }

        try {
            const opened = await this.#open(identity, {
                tables: this.#tables,
                version: this.#version,
                writer: this.#host.isWriter(),
            });

            if (!this.#current(generation)) {
                // The identity moved on while the file was opening: it is not the one being served, and its data goes.
                await ClientReplica.#retire(opened, !this.#closed);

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
            }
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
export type { ClientReplicaHost };
