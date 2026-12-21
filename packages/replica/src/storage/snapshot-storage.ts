import { fnv1a64Hex } from "../../../../shared/fnv1a";
import { randomId } from "../../../../shared/uuid";
import { LocalMirror, writeMirrorStamp } from "../local-mirror";
import { createMirrorFrameSink } from "../subscribe-mirror";
import { ClientReplica } from "./client-replica";
import type { ByteStore, PartitionEraser, ReplicaOpenOptions, ReplicaSession, ReplicaStorage, SnapshotDatabase, SnapshotEngine } from "./types";

/**
 * The longest `encodeURIComponent(identity)` that names a partition as it is. The longest name derived from a partition
 * (`<name>.retired.<process>-<sequence>.tmp`) adds about 40 bytes to it, and a file name holds 255.
 */
const MAX_ENCODED_IDENTITY = 128;

/**
 * File name of an identity's partition. `encodeURIComponent` keeps it valid on a file system and in OPFS. An identity
 * whose encoded form is longer than a file name allows is named by a digest instead: the `h-` prefix is one the encoded
 * form (`u-`) never produces, so the two cannot meet. Two identities that share a digest share a file, which the mirror's
 * stamp (the identity it was written for) then drops on open, so one never reads the other's rows. An identity that fits keeps
 * the name it always had: a store has no `list`, so a partition renamed by a later build could not be found to erase.
 */
const partitionName = (identity: string | null): string => {
    if (identity === null) {
        return "lunora-replica-anon.sqlite";
    }

    const encoded = encodeURIComponent(identity);

    return `lunora-replica-${encoded.length <= MAX_ENCODED_IDENTITY ? `u-${encoded}` : `h-${fnv1a64Hex(identity)}`}.sqlite`;
};

/**
 * The marker a partition carries while its erase may not have finished, a second tiny name in the same store. It is
 * written before the erase starts, so it survives the failure of the erase itself, and cleared only after the erase succeeded.
 * Its presence is the whole record, never its content: a marker that is unreadable as a database, or any other bytes, still owes the erase.
 */
const RETIRED_MARK = new Uint8Array([1]);

/** The name of the marker that says the erase of the partition `name` is unfinished. */
const retirementMarkerOf = (name: string): string => `${name}.retired`;

/**
 * The name of the blob that tells one retirement of the partition `name` from the next. Unlike the marker it is never
 * removed: a delete cannot stop a write that is already in flight, so the record that the partition was retired has to
 * outlive the erase for a late write to be recognised.
 */
const epochOf = (name: string): string => `${name}.epoch`;

/**
 * Replace the partition's epoch with a value no session has seen. A fresh random value, never a counter: two tabs that
 * retire at once each write one with no read-modify-write between them, and either is as good as the other.
 */
const advanceEpoch = async (store: ByteStore, name: string): Promise<void> => {
    await store.write(epochOf(name), new TextEncoder().encode(randomId()));
};

/** The epoch the partition is in, or `undefined` for one that was never retired. */
const readEpoch = async (store: ByteStore, name: string): Promise<string | undefined> => {
    const bytes = await store.read(epochOf(name));

    return bytes === undefined ? undefined : new TextDecoder().decode(bytes);
};

/**
 * Open the engine on what the store holds, or on nothing when there is no file or
 * it is not a database any more (truncated by a crashed write, or foreign bytes).
 * A bad file costs a refetch, never the session.
 */
const openDatabase = async (engine: SnapshotEngine, bytes: Uint8Array | undefined): Promise<{ database: SnapshotDatabase; fresh: boolean }> => {
    if (bytes !== undefined) {
        let opened: SnapshotDatabase | undefined;

        try {
            opened = await engine.open(bytes);

            // sql.js and better-sqlite3 open lazily: foreign bytes only fail at the first statement, so probe here.
            opened.adapter.query("SELECT count(*) FROM sqlite_master");

            return { database: opened, fresh: false };
        } catch {
            // Fall through to an empty database; the next write replaces the unreadable file. The handle that did open is
            // released: nothing else holds it.
            try {
                opened?.adapter.close();
            } catch {
                // Already unusable.
            }
        }
    }

    return { database: await engine.open(), fresh: true };
};

/**
 * Create a {@link ReplicaStorage} that keeps each identity's database as one blob
 * in a {@link ByteStore} and runs it in memory through a {@link SnapshotEngine}.
 *
 * Reads are synchronous against the in-memory database, which is why this is not
 * a SQLite VFS on OPFS: those are reachable only from a Worker. The cost is that
 * every write persists the **whole** database, coalesced to one write per burst of
 * changes, and that only the session marked `writer` persists. With several tabs
 * open, the cross-tab leader is that writer and the others read their own copy,
 * which they keep current from the frames they receive.
 *
 * The persisted file is plain SQLite, not encrypted.
 * @param options The engine that opens databases and the store that holds their bytes.
 * @param options.engine The SQLite engine (`createSqlJsEngine`, `createBetterSqlite3Engine`, `createSqliteWasmEngine`).
 * @param options.store Where the bytes live (`memoryByteStore`, `opfsByteStore`, `indexedDbByteStore`, `fileByteStore`).
 * @experimental
 */
const createSnapshotStorage = (options: { engine: SnapshotEngine; store: ByteStore }): ReplicaStorage => {
    const { engine, store } = options;

    /** Erases that failed in this page, by partition: the file may still hold rows its identity may no longer read. */
    const owed = new Map<string, PartitionEraser>();

    /**
     * The erase of one identity's partition, which needs no open session: only the store. It writes the retirement
     * marker, runs `settle` (a session's own writes land first there), then removes the file and clears the marker. It
     * never opens the engine or reads the partition, so an engine that cannot load or a store that cannot read it
     * leaves the erase possible. One that fails is kept here, and `open` runs it again first: when not even the marker
     * could be written, this storage is all that remembers it.
     */
    const eraserOf = (identity: string | null, settle?: () => Promise<void>): PartitionEraser => {
        const name = partitionName(identity);
        const retired = retirementMarkerOf(name);
        const unfinished = settle === undefined ? owed.get(name) : undefined;

        // A retry goes on with the eraser that failed: it knows its marker was down, and that a gone marker means another
        // session finished the erase. A new one would write the marker again and delete what that session published.
        if (unfinished !== undefined) {
            return unfinished;
        }

        // The marker is down, so a failed erase of it is on record in the store.
        let marked = false;
        let settled = false;
        let advanced = false;

        const run = async (): Promise<void> => {
            // First, so a failed erase leaves a durable record of it. If this write fails too the erase is still attempted:
            // only this storage's memory then remembers it.
            if (!marked) {
                marked = await store.write(retired, RETIRED_MARK).then(
                    () => true,
                    () => false,
                );
            }

            if (!settled) {
                settled = true;
                await settle?.();
            }

            if (marked) {
                // Atomic with the marker check, so a retry of an erase that failed after its marker was down never deletes the
                // fresh file another session published once it opened the partition and finished the erase (the marker is gone then).
                if (!(await store.removeIfMarked(name, retired))) {
                    return;
                }
            } else {
                await store.remove(name);
            }

            // After the delete and only for the erase that did it: a session that found the marker gone must not move the
            // epoch under the file another one published. An export of the retired claims that lands from here on is in the
            // old epoch and is dropped on open. A store that cannot take it leaves the marker standing and rejects, so the
            // erase is owed and runs again rather than being reported finished with the late export still unguarded.
            if (!advanced) {
                await advanceEpoch(store, name);
                advanced = true;
            }

            await store.remove(retired);
        };
        const eraser: PartitionEraser = {
            async erase(): Promise<void> {
                try {
                    await run();
                } catch (error) {
                    owed.set(name, eraser);

                    throw error;
                }

                // Any debt on the name is paid by a finished erase, this eraser's or another's.
                owed.delete(name);
            },
        };

        return eraser;
    };

    const open = async (identity: string | null, openOptions: ReplicaOpenOptions = {}): Promise<ReplicaSession> => {
        const name = partitionName(identity);
        const retired = retirementMarkerOf(name);

        // An erase that failed in this page is run again, whatever the store holds: it may have failed to leave a marker too.
        await owed.get(name)?.erase();

        // A partition retired by an earlier page whose erase did not finish is erased before a single byte of it is read. A
        // failure here rejects the open: the partition stays unreadable rather than serving what it may still hold. Another
        // tab may be finishing the same erase and publish a fresh file: the delete holds only while the marker does.
        if ((await store.read(retired)) !== undefined && (await store.removeIfMarked(name, retired))) {
            // As in `eraserOf`: only the erase that deleted moves the epoch, with the marker still standing if that fails.
            await advanceEpoch(store, name);
            await store.remove(retired);
        }

        // The file first, the epoch second: a late export that lands between the two reads is then read under the epoch
        // that retired it, and dropped, where the other order would pair its bytes with an epoch it never saw.
        const stored = await store.read(name);
        let epoch = await readEpoch(store, name);
        const stampFor = (current: string | undefined): string => JSON.stringify({ epoch: current, identity, version: openOptions.version });
        const stamp = stampFor(epoch);
        // The stamp ties the file to its owner, to the app build and to the retirements it has seen: a file for another
        // identity, one written by another `version` or schema version, or one a retired session exported after the
        // erase, is dropped by the mirror on open instead of being read. A partition never retired has no epoch, which
        // `JSON.stringify` leaves out, so the stamp of a file written before the epoch existed still matches.
        let { database, fresh } = await openDatabase(engine, stored);
        let mirror = new LocalMirror({ db: database.adapter, stamp, tables: openOptions.tables });

        // `DROP TABLE` leaves the rows in the file's free pages, and the file is written back as it is: a database the
        // stamp refused is replaced by an empty one, so the rows of a retired export do not stay on disk either.
        if (mirror.resetOnOpen && !fresh) {
            mirror.close();
            database = await engine.open();
            fresh = true;
            mirror = new LocalMirror({ db: database.adapter, stamp, tables: openOptions.tables });
        }

        // A function is the live role, asked again before every write: leadership moves with no frame to say so, and a
        // write issued after the move would overwrite the new leader's file.
        const requested = openOptions.writer ?? true;
        const liveWriter = typeof requested === "function" ? requested : undefined;
        let writer = typeof requested === "function" ? requested() : requested;
        // A dropped file is written back emptied, so the old rows do not stay on disk until some later change
        // happens to rewrite it.
        let dirty = fresh || mirror.resetOnOpen;
        // A follower that kept its session through a retirement (its rows emptied in place) and was then made the writer
        // adopts the epoch the retirement moved to: its rows were read under the new claims, so its file must not be
        // refused for carrying the old one. A session that is the writer from the open already read the current epoch.
        let adopting = false;
        let failure: Error | undefined;
        let ended = false;
        let writing: Promise<void> | undefined;

        const stillWriter = (): boolean => {
            // Only ever demotes: becoming the writer is `setWriter`'s moment, which also persists what the tab already holds.
            if (writer && liveWriter?.() === false) {
                writer = false;
                failure = undefined;
            }

            return writer;
        };

        const adoptEpoch = async (): Promise<void> => {
            const current = await readEpoch(store, name);

            if (current !== epoch) {
                epoch = current;
                writeMirrorStamp(database.adapter, stampFor(current));
            }
        };

        // One write in flight at a time; changes that land meanwhile ride the next lap, so a burst of frames is one
        // write of the final state and the store never sees two writes of one name overlap.
        const drain = async (): Promise<void> => {
            while (dirty && stillWriter() && !ended) {
                dirty = false;

                try {
                    if (adopting) {
                        // eslint-disable-next-line no-await-in-loop -- sequential by design: the epoch is read before the export it stamps
                        await adoptEpoch();
                        adopting = false;
                    }

                    // eslint-disable-next-line no-await-in-loop -- sequential by design: each lap exports the state after the previous write
                    await store.write(name, database.export());

                    // An erase of this partition (another tab's, or this one's) that is still marked may have run its delete before this
                    // write landed: the file this write just recreated is then the retired one, and goes again with the marker standing.
                    // eslint-disable-next-line no-await-in-loop -- sequential by design: the check follows the write it guards
                    if ((await store.read(retired)) !== undefined) {
                        // eslint-disable-next-line no-await-in-loop -- sequential by design: the delete follows the check
                        await store.removeIfMarked(name, retired);
                    }

                    // A retry that lands supersedes an earlier failure: `flush` and `close` report the last attempt.
                    failure = undefined;
                } catch (error) {
                    // A write that fails after the lead moved on is not this session's to report or retry: it was demoted
                    // while the write was in flight, and the new leader persists its own copy.
                    if (stillWriter()) {
                        // Kept for `flush` to report; the next change retries, a persistent failure does not spin.
                        dirty = true;
                        failure = error instanceof Error ? error : new Error(String(error));
                    }

                    return;
                }
            }
        };

        const schedule = (): void => {
            if (writing !== undefined || !writer || ended) {
                return;
            }

            // A microtask later, so every change of the current task is in the export.
            writing = Promise.resolve()
                .then(drain)
                .finally(() => {
                    writing = undefined;

                    // A change that landed while the last write finished.
                    if (dirty && failure === undefined) {
                        schedule();
                    }
                });
        };

        const flush = async (): Promise<void> => {
            // A failure from before this call is retried, not replayed: only the outcome of the last attempt is reported.
            if (writer && !ended) {
                failure = undefined;
            }

            schedule();

            // Re-read `writing` each lap: the `finally` above may start the next one.
            while (writing !== undefined) {
                // eslint-disable-next-line no-await-in-loop -- waits for the chain of coalesced writes to run dry
                await writing;
            }

            // Not cleared here: every caller that waited on the same attempt reports its failure. The next change, a
            // flush that retries, or a write that lands supersedes it.
            if (failure !== undefined) {
                throw failure;
            }
        };

        mirror.onChange(() => {
            dirty = true;
            failure = undefined;
            schedule();
        });

        if (dirty) {
            schedule();
        }

        const close = async (): Promise<void> => {
            try {
                await flush();
            } finally {
                ended = true;
                mirror.close();
            }
        };

        const eraser = eraserOf(identity, async () => {
            while (writing !== undefined) {
                // `drain` records a failed write instead of throwing it, so this never rejects.
                // eslint-disable-next-line no-await-in-loop -- a write in flight must land before the file is removed, or it would recreate it
                await writing;
            }

            mirror.close();
        });

        return {
            close,
            async destroy(): Promise<void> {
                ended = true;

                await eraser.erase();
            },
            flush,
            frameSink: (functionRef) => createMirrorFrameSink(mirror, functionRef),
            mirror,
            setWriter(next: boolean): void {
                const wasWriter = writer;

                writer = next;

                // A tab that just became the writer persists what it already holds.
                if (next && !wasWriter) {
                    adopting = true;
                    dirty = true;
                    schedule();
                }

                // A session that no longer writes owes no write: a failure it kept is not its to report.
                if (!next) {
                    failure = undefined;
                }
            },
        };
    };

    const storage: ReplicaStorage = { connect: (host, connectOptions) => new ClientReplica(open, eraserOf, host, connectOptions), open };

    return storage;
};

export { createSnapshotStorage };
