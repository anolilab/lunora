/**
 * Writes from `lunora dev --remote-data <env> --allow-remote-writes` (plan 798 phase 2).
 *
 * A local mutation runs against the local mirror of a deployed shard inside a transaction that is always rolled
 * back. While it runs, the handler-facing `ctx.db` records the **logical** writes it makes (the `insert` /
 * `patch` / `delete`… calls, not the rows triggers, cascades and companions derive from them) and the shard records
 * the tables it read. The set ships to the deployed shard with the changelog position the mirror stood at, and the
 * deployed shard replays it through its own schema-aware writer, so its triggers, validators, changelog and live
 * queries run there, once.
 *
 * Validation is optimistic and table-grained: the deployed shard refuses the set when any changelog entry after the
 * position touches a table the mutation read or wrote, when the position is below the changelog's key floor (a
 * compacted log can no longer prove nothing changed), or when the changelog epoch differs (the shard was reset).
 * A refusal is a conflict: the local shard pulls and runs the mutation again, as a local OCC retry does.
 *
 * Table-grained is sound and coarse. The mirror pulls right before the mutation runs, so the window a concurrent
 * deployed write has to collide in is one round trip, and a collision costs a retry, never a lost update.
 * A read of something the changelog cannot see (a `.global()` table, a `.memory()` table, storage, the
 * scheduler) is not validated, exactly as such reads are not transactional with a shard write in production.
 */
import { LunoraError } from "@lunora/errors";
import { stableWireKey } from "@lunora/wire";

import type { SqlExec } from "./ctx-db";
import { COMMIT_SEQ_TABLE, readCommitSeq } from "./ctx-db-commit-seq";
import { RLS_UNWRAP_SYMBOL } from "./rls-guard";
import type { DatabaseWriterLike, MutationDelta, RowWriteDetail } from "./schema-types";
import type { WhereInput } from "./where-types";

/** One logical write, as the deployed writer replays it. Every member is plain data (wire-encoded on the way). */
type RemoteWrite =
    | { doc: Record<string, unknown>; id: string; op: "insert"; table: string }
    /** `set` and `unset`: the columns one update wrote on the mirror, as it stored them, and the ones it removed. */
    | { id: string; op: "update"; set: Record<string, unknown>; table: string; unset?: string[] }
    | { docs: Record<string, unknown>[]; limit?: number; op: "insertManyUnsafe"; table: string }
    | { hard?: boolean; id: string; op: "delete"; set?: never; skipOnDelete?: boolean; table: string }
    /** `set`: a soft delete's marker and update-hook columns, as the mirror stored them. */
    | { hard?: false; id: string; op: "delete"; set: Record<string, unknown>; skipOnDelete?: boolean; table: string }
    | { hard?: boolean; op: "deleteAll"; table: string }
    | { limit?: number; op: "deleteWhere"; table: string; where: WhereInput };

/** What a local mutation asks the deployed shard to commit. */
interface RemoteWriteSet {
    /** The deployed changelog position the mutation's reads were answered at. */
    baseSeq: number;
    /** The deployed changelog epoch at `baseSeq`; a different one means the deployed shard was reset since. */
    epoch: string;
    /** For the audit entry: the function whose `ctx.db` made the writes. */
    functionPath?: string;
    /** The local caller, so `.serverDefault()` columns stamp the same user deployed-side as they did locally. */
    identity?: { identity?: Record<string, unknown>; userId?: string };

    /**
     * The client's replay key (`x-lunora-mutation-id`) under its dedup namespace, and the result the local run
     * answered with. The local dedup row is rolled back with the capture, so the deployed shard keeps it: a retry of
     * a committed set answers the first run's result instead of committing again.
     */
    replay?: { mutationId: string; namespace: string; result: unknown };
    /** Every table the mutation read or wrote: a deployed change to any of them since `baseSeq` is a conflict. */
    tables: string[];
    /** Empty only for a probe, which carries `replay` and asks whether a set with that key already committed. */
    writes: RemoteWrite[];
}

/** Why a set was refused; each one is answered by pulling and running the mutation again. */
type RemoteWriteConflict = "below-floor" | "changed" | "forked";

/** The deployed shard's changelog, as validation reads it. */
interface RemoteWriteOwnerView {
    cursor: () => number;
    epoch: () => string;
    /** The oldest retained changelog key, `undefined` for an empty log. */
    keyFloor: () => number | undefined;
    /** Whether any changelog entry after `sinceSeq` belongs to one of `tables`. */
    touches: (sinceSeq: number, tables: ReadonlySet<string>) => boolean;
}

/**
 * Check a set against the deployed changelog. Run under the deployed shard's write gate, in the transaction the
 * replay commits in, so nothing lands between the check and the writes.
 * @returns the conflict, or `undefined` when the set may be replayed
 */
const validateRemoteWriteSet = (owner: RemoteWriteOwnerView, set: Pick<RemoteWriteSet, "baseSeq" | "epoch" | "tables">): RemoteWriteConflict | undefined => {
    if (owner.epoch() !== set.epoch || set.baseSeq > owner.cursor()) {
        return "forked";
    }

    const floor = owner.keyFloor();

    // Decision 1 of plan 798: below the key floor "no entry since" cannot be told from "entry compacted away".
    if (floor !== undefined && floor > set.baseSeq + 1) {
        return "below-floor";
    }

    return owner.touches(set.baseSeq, new Set(set.tables)) ? "changed" : undefined;
};

const CONFLICT_MESSAGES: Readonly<Record<RemoteWriteConflict, string>> = {
    "below-floor": "the deployed changelog was compacted past the position this mutation read at",
    changed: "a table this mutation read or wrote changed on the deployed shard since its reads",
    forked: "the deployed shard was reset or restored since the mirror last followed it",
};

/** The refusal a conflicting set gets. Retryable: the local shard pulls and runs the mutation again. */
const remoteWriteConflictError = (conflict: RemoteWriteConflict, cursor: number): LunoraError =>
    new LunoraError("REMOTE_WRITE_CONFLICT", `${CONFLICT_MESSAGES[conflict]}; pull and retry`, { data: { conflict, cursor }, status: 409 });

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

const optionalFlag = (value: unknown, name: string): { [key: string]: boolean } => {
    if (value === undefined) {
        return {};
    }

    if (typeof value !== "boolean") {
        throw new LunoraError("BAD_REQUEST", `remote write: \`${name}\` must be a boolean`);
    }

    return { [name]: value };
};

const optionalLimit = (value: unknown): { limit?: number } => {
    if (value === undefined) {
        return {};
    }

    // The writer's own rule (`resolveBatchCap`): `Infinity` lifts the cap, and `0` is a cap a call may pass.
    if (typeof value !== "number" || (value !== Number.POSITIVE_INFINITY && (!Number.isSafeInteger(value) || value < 0))) {
        throw new LunoraError("BAD_REQUEST", "remote write: `limit` must be a non-negative integer or Infinity");
    }

    return { limit: value };
};

const requireString = (value: unknown, name: string): string => {
    if (typeof value !== "string" || value === "") {
        throw new LunoraError("BAD_REQUEST", `remote write: \`${name}\` must be a non-empty string`);
    }

    return value;
};

const requireRecord = (value: unknown, name: string): Record<string, unknown> => {
    if (!isRecord(value)) {
        throw new LunoraError("BAD_REQUEST", `remote write: \`${name}\` must be an object`);
    }

    return value;
};

/** One write from untrusted (already wire-decoded) input. */
const parseRemoteWrite = (raw: unknown): RemoteWrite => {
    const write = requireRecord(raw, "writes[]");
    const table = requireString(write["table"], "table");

    switch (write["op"]) {
        case "delete": {
            const hard = optionalFlag(write["hard"], "hard");
            const common = { id: requireString(write["id"], "id"), op: "delete", table, ...optionalFlag(write["skipOnDelete"], "skipOnDelete") } as const;

            if (write["set"] === undefined) {
                return { ...common, ...hard };
            }

            // The one runtime check of what the delete options' types rule out: wire input is untyped.
            if (hard.hard === true) {
                throw new LunoraError("BAD_REQUEST", "remote write: a hard delete carries no `set`");
            }

            return { ...common, set: requireRecord(write["set"], "set") };
        }
        case "deleteAll": {
            return { op: "deleteAll", table, ...optionalFlag(write["hard"], "hard") };
        }
        case "deleteWhere": {
            return { op: "deleteWhere", table, where: requireRecord(write["where"], "where"), ...optionalLimit(write["limit"]) };
        }
        case "insert": {
            return { doc: requireRecord(write["doc"], "doc"), id: requireString(write["id"], "id"), op: "insert", table };
        }
        case "insertManyUnsafe": {
            if (!Array.isArray(write["docs"])) {
                throw new LunoraError("BAD_REQUEST", "remote write: `docs` must be an array");
            }

            return {
                docs: write["docs"].map((document) => requireRecord(document, "docs[]")),
                op: "insertManyUnsafe",
                table,
                ...optionalLimit(write["limit"]),
            };
        }
        case "update": {
            const { unset } = write;

            if (unset !== undefined && !(Array.isArray(unset) && unset.every((field) => typeof field === "string"))) {
                throw new LunoraError("BAD_REQUEST", "remote write: `unset` must be an array of strings");
            }

            return {
                id: requireString(write["id"], "id"),
                op: "update",
                set: requireRecord(write["set"], "set"),
                table,
                ...(unset === undefined ? {} : { unset }),
            };
        }
        default: {
            throw new LunoraError("BAD_REQUEST", `remote write: unknown op ${JSON.stringify(write["op"])}`);
        }
    }
};

/** A write set from untrusted (already wire-decoded) admin args. */
const parseRemoteWriteSet = (args: Record<string, unknown>): RemoteWriteSet => {
    const { baseSeq, epoch, functionPath, identity, replay, tables, writes } = args;

    if (typeof baseSeq !== "number" || !Number.isSafeInteger(baseSeq) || baseSeq < 0) {
        throw new LunoraError("BAD_REQUEST", "remote write: `baseSeq` must be a non-negative integer");
    }

    if (!Array.isArray(tables) || !tables.every((table) => typeof table === "string")) {
        throw new LunoraError("BAD_REQUEST", "remote write: `tables` must be a list of table names");
    }

    const replayKey = replay === undefined ? undefined : requireRecord(replay, "replay");

    // An empty set is a probe: it asks only whether a set with this replay key already committed.
    if (!Array.isArray(writes) || (writes.length === 0 && replayKey === undefined)) {
        throw new LunoraError("BAD_REQUEST", "remote write: `writes` must be a non-empty list, or empty with a `replay` key");
    }

    const caller = identity === undefined ? undefined : requireRecord(identity, "identity");

    return {
        baseSeq,
        epoch: requireString(epoch, "epoch"),
        ...(typeof functionPath === "string" ? { functionPath } : {}),
        ...(caller === undefined
            ? {}
            : {
                  identity: {
                      ...(isRecord(caller["identity"]) ? { identity: caller["identity"] } : {}),
                      ...(typeof caller["userId"] === "string" ? { userId: caller["userId"] } : {}),
                  },
              }),
        ...(replayKey === undefined
            ? {}
            : {
                  replay: {
                      mutationId: requireString(replayKey["mutationId"], "replay.mutationId"),
                      namespace: requireString(replayKey["namespace"], "replay.namespace"),
                      result: replayKey["result"],
                  },
              }),
        tables,
        writes: writes.map((write) => parseRemoteWrite(write)),
    };
};

const optionalHard = (options: unknown): { hard?: boolean } => {
    const { hard } = (options ?? {}) as { hard?: boolean };

    return hard === undefined ? {} : { hard };
};

const unsupported = (op: string): LunoraError => new LunoraError("NOT_IMPLEMENTED", `remote write: this shard's writer has no ${op}`);

type Replayers = { [Op in RemoteWrite["op"]]: (writer: DatabaseWriterLike, write: Extract<RemoteWrite, { op: Op }>) => Promise<unknown> };

/** How each op replays; the optional writer methods refuse when this shard's writer lacks them. */
const REPLAYERS: Replayers = {
    // A soft delete's marker and update-hook values as the mirror stored them; its triggers and cascades run again.
    delete: async (writer, write) =>
        writer.delete(write.table, write.id, {
            ...(write.set === undefined ? optionalHard(write) : { asStored: { set: write.set } }),
            ...(write.skipOnDelete === undefined ? {} : { skipOnDelete: write.skipOnDelete }),
        }),
    deleteAll: async (writer, write) => {
        if (writer.deleteAll === undefined) {
            throw unsupported("deleteAll");
        }

        return writer.deleteAll(write.table, write.hard === undefined ? undefined : { hard: write.hard });
    },
    deleteWhere: async (writer, write) => {
        if (writer.deleteWhere === undefined) {
            throw unsupported("deleteWhere");
        }

        return writer.deleteWhere(write.table, write.where, write.limit === undefined ? undefined : { limit: write.limit });
    },
    // The row as the mirror stored it, so its defaults and `_creationTime` are the ones the handler saw. The trusted
    // path skips the foreign-key check an import needs skipped; a replay asks for it back.
    insert: async (writer, write) => writer.insert(write.table, { ...write.doc, _id: write.id }, { allowExplicitId: true, checkForeignKeys: true }),
    insertManyUnsafe: async (writer, write) => {
        if (writer.insertManyUnsafe === undefined) {
            throw unsupported("insertManyUnsafe");
        }

        // The cap the local call raised, so a batch above the default one the mirror accepted replays too.
        return writer.insertManyUnsafe(write.table, write.docs, { allowExplicitId: true, ...(write.limit === undefined ? {} : { limit: write.limit }) });
    },
    // The columns one update of the handler's wrote, as the mirror stored them before its `after` triggers ran: an
    // update hook's value is the one the handler saw, a `v.from` column holds output, and a server default keeps the
    // value the update left it. A column only an earlier trigger changed keeps the deployed trigger's value.
    update: async (writer, write) => writer.replace(write.table, write.id, write.set, { asStored: write.unset === undefined ? {} : { unset: write.unset } }),
};

/**
 * Replay a set's writes through the deployed shard's schema-aware writer, in order, inside the caller's transaction.
 * An insert keeps the id the local run handed the handler (it may have been returned to the client or stored in a
 * later write of the same set), through the trusted `allowExplicitId`.
 */
const replayRemoteWrites = async (writer: DatabaseWriterLike, writes: ReadonlyArray<RemoteWrite>): Promise<void> => {
    for (const write of writes) {
        const replay = REPLAYERS[write.op] as (writer: DatabaseWriterLike, write: RemoteWrite) => Promise<unknown>;

        // eslint-disable-next-line no-await-in-loop -- writes replay in the order the handler made them: a later patch may target an earlier insert
        await replay(writer, write);
    }
};

/** What one update the handler made stored on the mirror, as {@link storedUpdateOf} reads it off the writer's broadcast. */
type StoredUpdate = Extract<RemoteWrite, { op: "update" }>;

/** Columns that are the row's identity or that the deployed writer stamps itself. */
const SYSTEM_FIELDS: ReadonlySet<string> = new Set(["_commitSeq", "_creationTime", "_id"]);

/**
 * The update a remote-write capture keeps from one row write the writer broadcast, or `undefined` when it keeps none:
 * an insert, a delete, or a derived update (a trigger's or an `onDelete` action's), which the deployed replay derives
 * again.
 *
 * Only the columns the write set ship, an update hook's value included, even where the row already held that value: an
 * earlier trigger may have stored it on the mirror, and the deployed run of that trigger can store another. So does a
 * column whose value the write changed otherwise, as a `before` trigger changing a nested value in place does. The
 * rest of the stored row may hold what an earlier trigger of the same mutation wrote (a row id it minted locally,
 * which the deployed shard mints afresh), and the deployed shard reruns that trigger, so shipping it would overwrite
 * the deployed value. The broadcast comes before the `after` triggers, which receive the same row and may change it
 * in place, so the values are copied. Own keys only, so a `__proto__` column ships like any other.
 */
const storedUpdateOf = (delta: MutationDelta, write: RowWriteDetail): StoredUpdate | undefined => {
    const { previous, written } = write;
    const { row } = delta;

    if (delta.op !== "update" || row === undefined || previous === undefined || written === undefined || write.derived) {
        return undefined;
    }

    const wrote = new Set(written);
    // `fromEntries` defines each key, where an assignment to `__proto__` would set the prototype instead.
    const set = Object.fromEntries(
        Object.entries(row)
            .filter(
                ([field, value]) =>
                    !SYSTEM_FIELDS.has(field) &&
                    (wrote.has(field) || !Object.hasOwn(previous, field) || stableWireKey(value) !== stableWireKey(previous[field])),
            )
            .map(([field, value]) => [field, structuredClone(value)]),
    );
    // A column the write cleared counts even when the mirror did not hold it: a trigger may have set it deployed-side.
    const unset = [...new Set([...Object.keys(previous), ...written])].filter((field) => !SYSTEM_FIELDS.has(field) && !Object.hasOwn(row, field));

    return { id: delta.key, op: "update", set, table: delta.table, ...(unset.length === 0 ? {} : { unset }) };
};

/** The writes one capture has recorded, and the rows the mirror stored while it ran. */
interface RemoteWriteCaptureLike {
    /**
     * Every row an insert stored while the capture ran, by table and id, a trigger's insert included, as stored
     * before any `after` trigger changed it. Filled by the shard's broadcast hook, which the writer calls between
     * the row write and the `after` triggers.
     */
    inserted?: ReadonlyMap<string, ReadonlyMap<string, Record<string, unknown>>>;
    /** Set when a bulk call failed part-way: the shard must refuse to commit the set even if the handler caught it. */
    refused?: Error;

    /**
     * Every update the calls stored themselves (none derived) while the capture ran, in order, as
     * {@link storedUpdateOf} reads it. Filled by the shard's broadcast hook, like `inserted`. A patch
     * `.dropStalePatches()` dropped stores nothing, so it adds none.
     */
    updated: ReadonlyArray<StoredUpdate>;
    writes: RemoteWrite[];
}

/** How the handler-facing writer reaches the shard while a remote-data session runs. */
interface RemoteWriteHooks {
    /**
     * The capture this call belongs to, or `undefined` when no capture is open: the session is read-only, or the
     * write was made outside a mutation (an action's direct `ctx.db` write), which commits on its own and so has no
     * set to join.
     */
    capture: () => RemoteWriteCaptureLike | undefined;
    /** `.global()` tables: they live in the deployed D1 (`--remote-data` implies `--remote`), outside any rollback. */
    globalTables: ReadonlySet<string>;

    /**
     * `.memory()` tables: their writes never enter the changelog, so a deployed commit of one never comes back to the
     * mirror, and the handler's next read would miss its own write.
     */
    memoryTables: ReadonlySet<string>;
    /** The error a write that cannot be captured throws. */
    refuse: (reason: string) => Error;

    /**
     * A count of the rows the mirror's SQL has changed so far ({@link applicationRowChanges}), so a single-row write that
     * throws can tell an error raised before it wrote from one raised after (an `after` trigger, a companion sync).
     */
    rowChanges: () => number;
}

/**
 * The write methods that apply row by row (or chunk by chunk) and can throw after some rows landed. The mirror's
 * transaction has no savepoint to undo them, so a handler that catches the error goes on over rows the set never
 * recorded, and the deployed replay would miss them.
 */
const PARTIAL_WRITE_METHODS: ReadonlySet<string> = new Set([
    "deleteAll",
    "deleteMany",
    "deleteWhere",
    "insertMany",
    "insertManyUnsafe",
    "patchMany",
    "patchWhere",
]);

/**
 * The writer methods that write: each is recorded by {@link RECORDERS}, or refused. Everything else passes through.
 */
const WRITE_METHODS: ReadonlySet<string> = new Set([
    "delete",
    "deleteAll",
    "deleteMany",
    "deleteWhere",
    "insert",
    "insertMany",
    "insertManyUnsafe",
    "patch",
    "patchIf",
    "patchMany",
    "patchWhere",
    "replace",
    "restore",
    "wipeShard",
]);

type WriterCall = (...args: unknown[]) => Promise<unknown>;

/** `stored`: the updates the writer reported while the call ran, a soft delete's marker update among them. */
type Recorder = (table: string, args: unknown[], result: unknown, stored: ReadonlyArray<StoredUpdate>) => RemoteWrite[];

const optionalLimitOf = (options: unknown): { limit?: number } => {
    const { limit } = (options ?? {}) as { limit?: number };

    return limit === undefined ? {} : { limit };
};

/** Columns the deployed writer stamps itself; a stored row read back must not carry the mirror's. */
const DEPLOYED_STAMPED_FIELDS: ReadonlySet<string> = new Set(["_commitSeq"]);

const withoutDeployedStamps = (row: Record<string, unknown>): Record<string, unknown> =>
    Object.fromEntries(Object.entries(row).filter(([key]) => !DEPLOYED_STAMPED_FIELDS.has(key)));

/**
 * An update method's record: the updates it stored ({@link storedUpdateOf}), one per row, rather than its arguments.
 * Replayed as a patch, an update hook would run again deployed-side and store another value than the one the handler
 * may have returned or copied, and a bulk call would match and patch afresh. Validation holds the call's tables
 * unchanged until the replay, so each update applies to the row the mirror's update started from. A `patchIf` whose
 * condition failed, and a patch `.dropStalePatches()` dropped, stored nothing.
 */
const storedUpdates: Recorder = (_table, _args, _result, stored) => [...stored];

/**
 * A delete method's record. On a `.softDelete()` table a delete is an update of the marker, which the writer reports
 * like one, and each row it soft-deleted ships as a by-id `delete` carrying that update's columns: replayed as a
 * call, the marker time and the `$onUpdateFn` values would be computed again deployed-side, and replayed as an
 * update, the delete triggers, `onDelete` actions and companion removals would not run. A cascade's soft delete is
 * derived, so it ships nothing and stamps its own row deployed-side. A hard delete, and a soft one that stored
 * nothing (no row matched, or each was deleted already), ships as the call, which `asCall` records.
 */
const storedDeletes =
    (asCall: Recorder, skipOnDeleteAt?: number): Recorder =>
    (table, args, result, stored) => {
        if (stored.length === 0) {
            return asCall(table, args, result, stored);
        }

        const { skipOnDelete } = (skipOnDeleteAt === undefined ? {} : (args[skipOnDeleteAt] ?? {})) as { skipOnDelete?: boolean };

        return stored.map(({ id, set, table: deleted }) => {
            return { id, op: "delete", set, table: deleted, ...(skipOnDelete === undefined ? {} : { skipOnDelete }) };
        });
    };

/** How each completed call is recorded; `result` is what it returned (the ids an insert minted). */
const RECORDERS: Readonly<Record<string, Recorder>> = {
    delete: storedDeletes((table, args) => {
        const { skipOnDelete } = (args[2] ?? {}) as { skipOnDelete?: boolean };

        return [{ id: args[1] as string, op: "delete", table, ...optionalHard(args[2]), ...(skipOnDelete === undefined ? {} : { skipOnDelete }) }];
    }, 2),
    deleteAll: storedDeletes((table, args) => [{ op: "deleteAll", table, ...optionalHard(args[1]) }]),
    deleteMany: storedDeletes((table, args) =>
        (args[1] as ReadonlyArray<string>).map((id) => {
            return { id, op: "delete", table };
        }),
    ),
    deleteWhere: storedDeletes((table, args) => [{ op: "deleteWhere", table, where: args[1] as WhereInput, ...optionalLimitOf(args[2]) }]),
    insert: (table, args, result) => [{ doc: args[1] as Record<string, unknown>, id: result as string, op: "insert", table }],
    // `null` is a row `skipDuplicates` left out, so the deployed writer must leave it out too.
    insertMany: (table, args, result) =>
        (result as ReadonlyArray<null | string>).flatMap((id, index) =>
            id === null
                ? []
                : [{ doc: (args[1] as ReadonlyArray<Record<string, unknown>>)[index] as Record<string, unknown>, id, op: "insert" as const, table }],
        ),
    insertManyUnsafe: (table, args, result) => [
        {
            docs: (args[1] as ReadonlyArray<Record<string, unknown>>).map((document, index) => {
                return { ...document, _id: (result as ReadonlyArray<string>)[index] };
            }),
            op: "insertManyUnsafe",
            table,
            ...optionalLimitOf(args[2]),
        },
    ],
    patch: storedUpdates,
    patchIf: storedUpdates,
    patchMany: storedUpdates,
    patchWhere: storedUpdates,
    replace: storedUpdates,
    restore: storedUpdates,
};

/**
 * Swap the documents a trusted replay (`allowExplicitId`) would store verbatim for the rows the mirror stored. That
 * path skips the `v.from` transforms, which the local run applied, so the handler's raw input would land
 * untransformed, and a `$defaultFn` or `_creationTime` minted again deployed-side would differ from what the handler
 * saw. `read` answers the row as stored before its `after` triggers ran: the deployed replay runs them again.
 */
const withStoredDocuments = async (
    writes: RemoteWrite[],
    read: (table: string, id: string) => Promise<Record<string, unknown> | null | undefined>,
): Promise<RemoteWrite[]> => {
    const stored = async (table: string, id: string, fallback: Record<string, unknown>): Promise<Record<string, unknown>> => {
        const row = await read(table, id);

        return row === null || row === undefined ? fallback : withoutDeployedStamps(row);
    };

    return Promise.all(
        writes.map(async (write) => {
            if (write.op === "insert") {
                return { ...write, doc: await stored(write.table, write.id, write.doc) };
            }

            if (write.op === "insertManyUnsafe") {
                return { ...write, docs: await Promise.all(write.docs.map(async (document) => stored(write.table, String(document["_id"]), document))) };
            }

            return write;
        }),
    );
};

/** The row ids a by-id write targets. */
const TARGETED_IDS: Readonly<Record<string, (args: unknown[]) => ReadonlyArray<unknown>>> = {
    delete: (args) => [args[1]],
    deleteMany: (args) => args[1] as ReadonlyArray<unknown>,
    patch: (args) => [args[1]],
    patchIf: (args) => [args[1]],
    patchMany: (args) => (args[1] as ReadonlyArray<{ id: unknown }>).map((entry) => entry.id),
    replace: (args) => [args[1]],
    restore: (args) => [args[1]],
};

const isShippedInsert = (capture: RemoteWriteCaptureLike, table: string, id: string): boolean =>
    capture.writes.some(
        (write) =>
            write.table === table &&
            ((write.op === "insert" && write.id === id) || (write.op === "insertManyUnsafe" && write.docs.some((document) => document["_id"] === id))),
    );

/**
 * The id of a row this by-id write targets that a trigger inserted during the capture. The set ships only the
 * handler's own writes, so the deployed replay runs the trigger again and the writer mints that row a fresh id: a
 * write naming the local one would miss it there.
 */
const triggerInsertedTarget = (capture: RemoteWriteCaptureLike, method: string, table: string, args: unknown[]): string | undefined => {
    const inserted = capture.inserted?.get(table);

    if (inserted === undefined || inserted.size === 0) {
        return undefined;
    }

    return (TARGETED_IDS[method]?.(args) ?? []).find((id): id is string => typeof id === "string" && inserted.has(id) && !isShippedInsert(capture, table, id));
};

/**
 * The id of a row a trigger inserted during the capture that the handler's result or one of the set's writes carries.
 * The deployed replay runs the trigger again and mints that row another id, so a client handed the local one, or a
 * row that stores it, would name a row the deployed shard does not have.
 */
const triggerInsertedIdIn = (capture: RemoteWriteCaptureLike, result: unknown): { id: string; table: string } | undefined => {
    const unshipped = new Map<string, string>();

    for (const [table, rows] of capture.inserted ?? []) {
        for (const id of rows.keys()) {
            if (!isShippedInsert(capture, table, id)) {
                unshipped.set(id, table);
            }
        }
    }

    if (unshipped.size === 0) {
        return undefined;
    }

    const seen = new WeakSet<object>();
    const find = (value: unknown): string | undefined => {
        if (typeof value === "string") {
            return unshipped.has(value) ? value : undefined;
        }

        if (typeof value !== "object" || value === null || seen.has(value)) {
            return undefined;
        }

        seen.add(value);

        let members: Iterable<unknown> = Object.values(value);

        // A Map's keys and a Set's members reach the caller as its values do: the wire codec carries both.
        if (value instanceof Map) {
            members = [...value.keys(), ...value.values()];
        } else if (value instanceof Set) {
            members = value.values();
        }

        for (const member of members) {
            const id = find(member);

            if (id !== undefined) {
                return id;
            }
        }

        return undefined;
    };
    const id = find([result, capture.writes]);

    return id === undefined ? undefined : { id, table: unshipped.get(id) as string };
};

/**
 * SQLite's `total_changes()` less the `__commit_seq` allocations, for {@link RemoteWriteHooks.rowChanges}. A
 * `.commitOrdered()` insert bumps the counter (one change, no row stored) before its INSERT can raise a unique
 * conflict, so counting it would refuse a handler that catches the conflict. Each bump adds one to both terms.
 */
const applicationRowChanges = (sql: SqlExec): number => {
    const row = sql
        .exec<{ counter: unknown; n: unknown }>(
            "SELECT total_changes() AS n, EXISTS (SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?) AS counter",
            COMMIT_SEQ_TABLE,
        )
        .one();

    return Number(row.n) - (Number(row.counter) === 1 ? readCommitSeq(sql) : 0);
};

/**
 * The captures with a handler-facing write in flight. A set replays in the order its writes finished, and two writes
 * that overlap can store their effects in another order (one stores its row, then awaits an `after` trigger while
 * the other stores and finishes first), so the deployed replay would end on the wrong row.
 */
const writing = new WeakSet<RemoteWriteCaptureLike>();

/**
 * Wrap a handler-facing `ctx.db` so its writes join the open capture. A write with no capture open, a write to a
 * `.global()` table and `wipeShard` are refused before they reach the mirror. The RLS middleware's unwrapped writer
 * (reached through {@link RLS_UNWRAP_SYMBOL}) is wrapped too: a policied procedure writes through it.
 *
 * Only calls made on this object are recorded. The writer's own derived writes (triggers, cascades, the per-row
 * calls a bulk method makes) go through its internal reference, so they are not, and the deployed writer derives
 * them again. A by-id write to a row a trigger inserted is refused, as the deployed copy of that row gets another id,
 * and so is a write that starts while another is in flight (see {@link writing}).
 */
const recordRemoteWrites = <T extends object>(database: T, hooks: RemoteWriteHooks): T => {
    let unwrapped: { source: unknown; wrapped: unknown } | undefined;

    return new Proxy(database, {
        get(target, property, receiver) {
            const value: unknown = Reflect.get(target, property, receiver);

            if (property === RLS_UNWRAP_SYMBOL && typeof value === "object" && value !== null) {
                if (unwrapped?.source !== value) {
                    unwrapped = { source: value, wrapped: recordRemoteWrites(value, hooks) };
                }

                return unwrapped.wrapped;
            }

            if (typeof property !== "string" || !WRITE_METHODS.has(property) || typeof value !== "function") {
                return value;
            }

            return async (...args: unknown[]): Promise<unknown> => {
                const capture = hooks.capture();

                if (capture === undefined) {
                    throw hooks.refuse(`a ctx.db ${property} outside a mutation (an action's direct write)`);
                }

                if (property === "wipeShard") {
                    throw hooks.refuse("ctx.db.wipeShard is not replayed to a deployed shard");
                }

                const table = args[0] as string;

                if (typeof table === "string" && hooks.globalTables.has(table)) {
                    throw hooks.refuse(`"${table}" is a .global() table in the deployed D1, which a remote write cannot roll back`);
                }

                if (typeof table === "string" && hooks.memoryTables.has(table)) {
                    throw hooks.refuse(`"${table}" is a .memory() table, whose writes the deployed changelog never brings back to the mirror`);
                }

                const triggerRow = triggerInsertedTarget(capture, property, table, args);

                if (triggerRow !== undefined) {
                    // Refused for the whole set, not only this call: a handler that catches it must not commit without it.
                    capture.refused ??= hooks.refuse(
                        `a ctx.db ${property} of "${table}" row "${triggerRow}", which a trigger inserted during this mutation: the deployed replay runs the trigger again, which gives that row another id`,
                    );

                    throw capture.refused;
                }

                if (writing.has(capture)) {
                    capture.refused ??= hooks.refuse(
                        `a ctx.db ${property} on "${table}" started while another ctx.db write of this mutation was still running: the deployed replay applies them in the order they finished, which need not be the order their effects landed on the mirror; await each write before the next`,
                    );

                    throw capture.refused;
                }

                writing.add(capture);

                try {
                    const updatedBefore = capture.updated.length;
                    const changesBefore = hooks.rowChanges();
                    let result: unknown;

                    try {
                        result = await (value as WriterCall).apply(receiver, args);
                    } catch (error) {
                        if (PARTIAL_WRITE_METHODS.has(property)) {
                            capture.refused ??= hooks.refuse(
                                `a ctx.db ${property} on "${table}" failed part-way, and the rows it wrote before failing cannot be shipped`,
                            );
                        } else if (hooks.rowChanges() !== changesBefore) {
                            // A validation error or a unique conflict changes nothing, so a handler may catch it and go on.
                            capture.refused ??= hooks.refuse(
                                `a ctx.db ${property} on "${table}" failed after it had written, and what it wrote before failing cannot be shipped`,
                            );
                        }

                        throw error;
                    }
                    // The rows as stored, read past any RLS or mask wrapper: they are the mirror's own, just written.
                    const reader = ((Reflect.get(target, RLS_UNWRAP_SYMBOL) as object | undefined) ?? target) as Partial<Pick<DatabaseWriterLike, "get">>;
                    const recorded = RECORDERS[property]?.(table, args, result, capture.updated.slice(updatedBefore)) ?? [];
                    const writes = await withStoredDocuments(recorded, async (name, id) => capture.inserted?.get(name)?.get(id) ?? reader.get?.(name, id));

                    // Copied now: the set ships after the handler returns, and a handler that reuses one document or patch
                    // object across calls would otherwise ship its last state for every write.
                    capture.writes.push(...structuredClone(writes));

                    return result;
                } finally {
                    writing.delete(capture);
                }
            };
        },
    });
};

/**
 * Wrap the `.global()` writer a mirror's `ctx.db` routes to so every write on it is refused. It is the deployed D1
 * (`--remote-data` implies `--remote`), which no capture rollback undoes, and the shard writer reaches it directly
 * for a cascade's or a trigger's write, which {@link recordRemoteWrites} never sees.
 */
const refuseRemoteWrites = <T extends object>(database: T, refuse: (reason: string) => Error): T =>
    new Proxy(database, {
        get(target, property, receiver) {
            const value: unknown = Reflect.get(target, property, receiver);

            if (typeof property !== "string" || !WRITE_METHODS.has(property) || typeof value !== "function") {
                return value;
            }

            return (table: unknown): Promise<never> =>
                Promise.reject(
                    refuse(
                        `a .global() ${property}${typeof table === "string" ? ` on "${table}"` : ""} writes the deployed D1, which a remote write cannot roll back`,
                    ),
                );
        },
    });

/** Which calls on a `ctx` surface are refused: the named methods, at any depth, or every call. */
type RefusedCalls = ReadonlySet<string> | "every call";

/** The `ctx.vectors` methods that write the index. */
const VECTOR_WRITE_METHODS: ReadonlySet<string> = new Set(["deleteByIds", "upsert", "upsertMany", "upsertNow"]);

/**
 * The `ctx` fields a remote-write mutation keeps whole: the shard's own transaction (`db`, `orm`), reads, telemetry,
 * and `events`, which schedules through the buffered outbox. `ctx.analytics` is here too: a retried data point is
 * sampled telemetry, not state. `ctx.vectors` writes are refused on every mirror, mutation or not
 * ({@link VECTOR_WRITE_METHODS}). A field that is not an object (an id factory, a clock, `fetch`, which a mutation
 * refuses itself) carries no facade to guard.
 */
const REMOTE_WRITE_SAFE_SURFACES: ReadonlySet<string> = new Set([
    "access",
    "agentSecrets",
    "analytics",
    "auth",
    "db",
    "env",
    "events",
    "flags",
    "ip",
    "log",
    "metrics",
    "orm",
    "secrets",
    "span",
    "trace",
    "vectors",
]);

/**
 * The surfaces a remote-write mutation keeps with some calls refused: the reads pass, the writes would land outside
 * the capture. `ctx.storage.deleteAfterCommit` passes, as it is dropped on a retry and run once after the commit.
 * `ctx.scheduler`'s `runAfter` / `runAt` buffer in the outbox (which a mirror refuses on its own), but `cancel` and
 * `deadRetry` call the scheduler directly, and no rollback or set carries them.
 */
const REMOTE_WRITE_SIDE_EFFECTS: Readonly<Record<string, RefusedCalls>> = {
    kv: new Set(["delete", "put"]),
    scheduler: new Set(["cancel", "deadRetry"]),
    storage: new Set(["createMultipartUpload", "delete", "resumeMultipartUpload", "store", "upload"]),
};

/**
 * What a remote-write mutation's `ctx` refuses, field by field. A conflict runs the handler again, so a call that does
 * I/O the capture cannot hold back would run once per attempt, and the rollback undoes none of it. Every field
 * outside {@link REMOTE_WRITE_SAFE_SURFACES} is refused whole, so a surface added later (or one an action's ctx lends
 * a composed mutation, as `payments`, `x402` or `services`) is refused until someone decides it is safe.
 */
const remoteWriteRefusals = (ctx: object): Record<string, RefusedCalls> =>
    Object.fromEntries(
        Object.keys(ctx)
            .filter((field) => !REMOTE_WRITE_SAFE_SURFACES.has(field))
            .map((field) => [field, REMOTE_WRITE_SIDE_EFFECTS[field] ?? "every call"]),
    );

/** A synchronous result or member worth guarding: a facade object, not an array of rows or a pending promise. */
const isFacade = (value: unknown): value is object =>
    typeof value === "object" && value !== null && !Array.isArray(value) && typeof (value as { then?: unknown }).then !== "function";

/**
 * A view of `value` whose refused calls throw `refuse(path)` instead of running. A sub-facade a call returns
 * synchronously (`ctx.storage.bucket(name)`) or a nested object (`ctx.queues.emails`) is wrapped the same way.
 * The proxy's own target is an empty object, so a frozen facade's non-configurable members break no proxy invariant.
 */
const refuseCalls = <T extends object>(value: T, refused: RefusedCalls, refuse: (path: string) => Error, path: string): T =>
    new Proxy({} as T, {
        get(_shadow, property) {
            const member: unknown = Reflect.get(value, property);

            if (typeof property !== "string") {
                return member;
            }

            const memberPath = `${path}.${property}`;

            if (typeof member === "function") {
                if (refused === "every call" || refused.has(property)) {
                    return (): never => {
                        throw refuse(memberPath);
                    };
                }

                return (...args: unknown[]): unknown => {
                    const result: unknown = (member as (...callArgs: unknown[]) => unknown).apply(value, args);

                    return isFacade(result) ? refuseCalls(result, refused, refuse, `${memberPath}()`) : result;
                };
            }

            return isFacade(member) ? refuseCalls(member, refused, refuse, memberPath) : member;
        },
        // Reported configurable: the shadow holds none of them, and a proxy may not claim a fixed property it lacks.
        getOwnPropertyDescriptor: (_shadow, property) => {
            const descriptor = Reflect.getOwnPropertyDescriptor(value, property);

            return descriptor === undefined ? undefined : { ...descriptor, configurable: true };
        },
        has: (_shadow, property) => Reflect.has(value, property),
        ownKeys: () => Reflect.ownKeys(value),
    });

/**
 * Replace each of `surfaces`' fields on a handler `ctx` with a view that refuses the listed calls (see
 * {@link refuseCalls}); `refuse` gets the call's path, as `ctx.storage.store`. A field the ctx lacks is left alone.
 * A getter (`ctx.payments`, built on first read) keeps its receiver and has what it returns wrapped.
 */
const refuseRemoteSideEffects = (ctx: Record<string, unknown>, surfaces: Readonly<Record<string, RefusedCalls>>, refuse: (call: string) => Error): void => {
    for (const [surface, refused] of Object.entries(surfaces)) {
        const descriptor = Object.getOwnPropertyDescriptor(ctx, surface);

        if (descriptor?.get !== undefined) {
            const { get: read } = descriptor as { get: (this: unknown) => unknown };

            Object.defineProperty(ctx, surface, {
                ...descriptor,
                get(this: unknown): unknown {
                    const value: unknown = read.call(this);

                    return isFacade(value) ? refuseCalls(value, refused, refuse, `ctx.${surface}`) : value;
                },
            });
        } else if (descriptor !== undefined && "value" in descriptor && typeof descriptor.value === "object" && descriptor.value !== null) {
            Object.defineProperty(ctx, surface, { ...descriptor, value: refuseCalls(descriptor.value as object, refused, refuse, `ctx.${surface}`) });
        }
    }
};

export type { RefusedCalls, RemoteWrite, RemoteWriteCaptureLike, RemoteWriteConflict, RemoteWriteHooks, RemoteWriteOwnerView, RemoteWriteSet, StoredUpdate };
export {
    applicationRowChanges,
    parseRemoteWriteSet,
    recordRemoteWrites,
    refuseRemoteSideEffects,
    refuseRemoteWrites,
    REMOTE_WRITE_SIDE_EFFECTS,
    remoteWriteConflictError,
    remoteWriteRefusals,
    replayRemoteWrites,
    storedUpdateOf,
    triggerInsertedIdIn,
    validateRemoteWriteSet,
    VECTOR_WRITE_METHODS,
};
