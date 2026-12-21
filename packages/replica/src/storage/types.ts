import type { SqliteAdapter } from "../adapters/types";
import type { LocalMirror, LocalMirrorOptions } from "../local-mirror";
import type { MirrorFrameSink } from "../subscribe-mirror";
import type { ClientReplica, ClientReplicaHost } from "./client-replica";

/**
 * Where a database's bytes live between sessions. One named blob per partition
 * (identity), a one-byte `<name>.retired` marker while an erase of it is
 * unfinished, and a `<name>.epoch` blob the erase replaces and nothing removes: it lets an open refuse an export that a
 * retired session finished after the erase. The marker goes through this same `read` / `write` / `remove` and needs no open session, so a retirement
 * is recorded even when the partition cannot be read; a store has no `list`, so it is acted on when that identity is
 * next opened. The partition itself is deleted with `removeIfMarked`, so a stale erase never takes a newer file. The browser byte stores keep them in OPFS or IndexedDB, the Node one
 * in files, and a React Native app supplies its own over its file-system module.
 * @experimental
 */
export interface ByteStore {
    /** Bytes stored under `name`, or `undefined` when there are none. */
    read: (name: string) => Promise<Uint8Array | undefined>;

    /** Delete `name`; a missing name is not an error. */
    remove: (name: string) => Promise<void>;

    /**
     * Delete `name` only while `marker` exists, as one step with that check: nothing another session does can fall
     * between the two. Resolves `true` once `name` is gone (a missing `name` counts) and `false`, touching nothing, when
     * `marker` was already gone.
     *
     * This is how a retirement is erased: the marker is the record that the partition is still owed an erase, so a
     * session that finds it gone knows another one finished and may have published a fresh file under `name`, which a
     * delete must not take. A store that cannot make the check and the delete atomic **rejects**: refusing to delete
     * leaves the marker, so the partition stays refused rather than a fresh file being lost or a retired one kept.
     */
    removeIfMarked: (name: string, marker: string) => Promise<boolean>;

    /** Replace `name` with `bytes` in one step, so a reader never sees half a write. */
    write: (name: string, bytes: Uint8Array) => Promise<void>;
}

/**
 * One open in-memory SQLite database that can serialise itself. Each tab holds
 * its own: the OPFS-backed SQLite VFSes are reachable only from a Worker, and a
 * synchronous `query` on the main thread cannot wait on one.
 * @experimental
 */
export interface SnapshotDatabase {
    adapter: SqliteAdapter;

    /** The whole database file as bytes. */
    export: () => Uint8Array;
}

/**
 * A SQLite engine that opens a {@link SnapshotDatabase}, empty or from the bytes
 * of an earlier {@link SnapshotDatabase.export}.
 * @experimental
 */
export interface SnapshotEngine {
    open: (bytes?: Uint8Array) => Promise<SnapshotDatabase> | SnapshotDatabase;
}

/**
 * Options for {@link ReplicaStorage.open}.
 * @experimental
 */
export interface ReplicaOpenOptions {
    /** Mirrored table definitions, passed to the {@link LocalMirror}. */
    tables?: LocalMirrorOptions["tables"];

    /**
     * The app's persistence version. A database written under a different one is
     * dropped rather than read, so a build that changed what it mirrors never
     * serves rows shaped by the old build.
     */
    version?: string;

    /**
     * Whether this session writes the database back. Exactly one session per
     * origin should: the cross-tab leader. Defaults to `true`; change it later
     * with {@link ReplicaSession.setWriter}. A function is asked again before every
     * write, so a tab that lost the lead stops at once instead of finishing its backlog.
     */
    writer?: boolean | (() => boolean);
}

/**
 * One identity's open replica: the {@link LocalMirror} plus the means to write it
 * to storage and to erase it.
 * @experimental
 */
export interface ReplicaSession {
    /** Flush if this session is the writer, then close the database. */
    close: () => Promise<void>;

    /**
     * Delete the persisted database and close the session. This is what sign-out
     * and a user switch call. Never throws for a missing file.
     *
     * A `<name>.retired` marker is written first and removed after the delete, so
     * an erase that fails (it rejects) leaves the partition marked: the next
     * `open` of that identity, in this page or after a reload, erases it again
     * before reading and rejects if it cannot. When the marker cannot be written
     * either, only the page's own memory remembers the failure.
     *
     * Called again after such a failure, it retries only while the marker is still there: a marker that is gone means
     * another session finished the erase and may have published a fresh file under the same name, which is not this
     * session's to remove.
     */
    destroy: () => Promise<void>;

    /**
     * Resolves once the writes this session issued have landed, and rejects with the failure of the last attempt. Only
     * the writer issues writes: a session that is not (or stops being) the writer resolves without persisting, because
     * the writer persists its own copy of the same rows.
     */
    flush: () => Promise<void>;

    /**
     * The write side of one mirrored query: feed each full result frame to
     * `apply`, call `clear` when the server's value was withdrawn (every row of the table goes, un-keyed ones
     * included), and `dispose` when the query stops.
     */
    frameSink: (functionRef: { __lunoraRef: string }) => MirrorFrameSink;

    readonly mirror: LocalMirror;

    /**
     * Start or stop writing the database back. Turning it on writes the current
     * state at once, so a tab that just became the leader persists what it
     * received as a follower.
     */
    setWriter: (writer: boolean) => void;
}

/**
 * The erase of one identity's partition through the byte store alone, with no session to open: what a retirement can
 * still do when the engine or the store's reads are down.
 */
export interface PartitionEraser {
    /** Marker down, partition removed, marker cleared; rejects when the store cannot remove it. A repeat is a no-op once another session finished the erase. */
    erase: () => Promise<void>;
}

/**
 * Durable storage for the local replica, partitioned by identity. Build one with
 * `createSnapshotStorage`.
 * @experimental
 */
export interface ReplicaStorage {
    /**
     * Wire this storage into a client: the object `LunoraClient`'s `localReplica` option calls to feed the replica,
     * partition it by the client's identity, erase it on sign-out and leave the writing to the cross-tab leader.
     */
    connect: (host: ClientReplicaHost, options?: Pick<ReplicaOpenOptions, "tables" | "version">) => ClientReplica;

    /**
     * Open the replica of `identity` (`null` is the signed-out partition),
     * reading what an earlier session persisted. Two identities never share a
     * database.
     */
    open: (identity: string | null, options?: ReplicaOpenOptions) => Promise<ReplicaSession>;
}
