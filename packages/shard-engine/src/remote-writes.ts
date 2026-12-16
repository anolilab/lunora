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

import { RLS_UNWRAP_SYMBOL } from "./rls-guard";
import type { DatabaseWriterLike } from "./schema-types";
import type { WhereInput } from "./where-types";

/** One logical write, as the deployed writer replays it. Every member is plain data (wire-encoded on the way). */
type RemoteWrite =
    | { doc: Record<string, unknown>; id: string; op: "insert"; table: string }
    | { doc: Record<string, unknown>; id: string; op: "replace"; table: string }
    | { docs: Record<string, unknown>[]; op: "insertManyUnsafe"; table: string }
    | { hard?: boolean; id: string; op: "delete"; skipOnDelete?: boolean; table: string }
    | { hard?: boolean; op: "deleteAll"; table: string }
    | { id: string; op: "patch"; patch: Record<string, unknown>; table: string }
    | { id: string; op: "restore"; table: string }
    | { limit?: number; op: "deleteWhere"; table: string; where: WhereInput }
    | { limit?: number; op: "patchWhere"; patch: Record<string, unknown>; table: string; where: WhereInput };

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

    if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1) {
        throw new LunoraError("BAD_REQUEST", "remote write: `limit` must be a positive integer");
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
            return {
                id: requireString(write["id"], "id"),
                op: "delete",
                table,
                ...optionalFlag(write["hard"], "hard"),
                ...optionalFlag(write["skipOnDelete"], "skipOnDelete"),
            };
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

            return { docs: write["docs"].map((document) => requireRecord(document, "docs[]")), op: "insertManyUnsafe", table };
        }
        case "patch": {
            return { id: requireString(write["id"], "id"), op: "patch", patch: requireRecord(write["patch"], "patch"), table };
        }
        case "patchWhere": {
            return {
                op: "patchWhere",
                patch: requireRecord(write["patch"], "patch"),
                table,
                where: requireRecord(write["where"], "where"),
                ...optionalLimit(write["limit"]),
            };
        }
        case "replace": {
            return { doc: requireRecord(write["doc"], "doc"), id: requireString(write["id"], "id"), op: "replace", table };
        }
        case "restore": {
            return { id: requireString(write["id"], "id"), op: "restore", table };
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

    if (!Array.isArray(writes) || writes.length === 0) {
        throw new LunoraError("BAD_REQUEST", "remote write: `writes` must be a non-empty list");
    }

    const caller = identity === undefined ? undefined : requireRecord(identity, "identity");
    const replayKey = replay === undefined ? undefined : requireRecord(replay, "replay");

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

/** A UUID, which `insert`'s `clientId` accepts; any other id is replayed as a trusted import id. */
const UUID_RE = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/iu;

const unsupported = (op: string): LunoraError => new LunoraError("NOT_IMPLEMENTED", `remote write: this shard's writer has no ${op}`);

type Replayers = { [Op in RemoteWrite["op"]]: (writer: DatabaseWriterLike, write: Extract<RemoteWrite, { op: Op }>) => Promise<unknown> };

/** How each op replays; the optional writer methods refuse when this shard's writer lacks them. */
const REPLAYERS: Replayers = {
    delete: async (writer, write) =>
        writer.delete(write.table, write.id, {
            ...(write.hard === undefined ? {} : { hard: write.hard }),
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
    insert: async (writer, write) =>
        UUID_RE.test(write.id)
            ? writer.insert(write.table, write.doc, { clientId: write.id })
            : writer.insert(write.table, { ...write.doc, _id: write.id }, { allowExplicitId: true }),
    insertManyUnsafe: async (writer, write) => {
        if (writer.insertManyUnsafe === undefined) {
            throw unsupported("insertManyUnsafe");
        }

        return writer.insertManyUnsafe(write.table, write.docs, { allowExplicitId: true });
    },
    patch: async (writer, write) => writer.patch(write.table, write.id, write.patch),
    patchWhere: async (writer, write) => {
        if (writer.patchWhere === undefined) {
            throw unsupported("patchWhere");
        }

        return writer.patchWhere(write.table, { patch: write.patch, where: write.where }, write.limit === undefined ? undefined : { limit: write.limit });
    },
    replace: async (writer, write) => writer.replace(write.table, write.id, write.doc),
    restore: async (writer, write) => {
        if (writer.restore === undefined) {
            throw unsupported("restore");
        }

        return writer.restore(write.table, write.id);
    },
};

/**
 * Replay a set's writes through the deployed shard's schema-aware writer, in order, inside the caller's transaction.
 * An insert keeps the id the local run handed the handler (it may have been returned to the client or stored in a
 * later write of the same set): a UUID through `clientId`, which keeps the ordinary validated insert path, and any
 * other id through the trusted `allowExplicitId`.
 */
const replayRemoteWrites = async (writer: DatabaseWriterLike, writes: ReadonlyArray<RemoteWrite>): Promise<void> => {
    for (const write of writes) {
        const replay = REPLAYERS[write.op] as (writer: DatabaseWriterLike, write: RemoteWrite) => Promise<unknown>;

        // eslint-disable-next-line no-await-in-loop -- writes replay in the order the handler made them: a later patch may target an earlier insert
        await replay(writer, write);
    }
};

/** How the handler-facing writer reaches the shard while a remote-data session runs. */
interface RemoteWriteHooks {
    /**
     * The write list of the capture this call belongs to, or `undefined` when no capture is open: the session is
     * read-only, or the write was made outside a mutation (an action's direct `ctx.db` write), which commits on its
     * own and so has no set to join.
     */
    capture: () => RemoteWrite[] | undefined;
    /** `.global()` tables: they live in the deployed D1 (`--remote-data` implies `--remote`), outside any rollback. */
    globalTables: ReadonlySet<string>;
    /** The error a write that cannot be captured throws. */
    refuse: (reason: string) => Error;
}

/** The writer methods that write: each is recorded by {@link RECORDERS} or refused. Everything else passes through. */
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

type Recorder = (table: string, args: unknown[], result: unknown) => RemoteWrite[];

const optionalHard = (options: unknown): { hard?: boolean } => {
    const { hard } = (options ?? {}) as { hard?: boolean };

    return hard === undefined ? {} : { hard };
};

const optionalLimitOf = (options: unknown): { limit?: number } => {
    const { limit } = (options ?? {}) as { limit?: number };

    return limit === undefined ? {} : { limit };
};

/** How each completed call is recorded; `result` is what it returned (the ids an insert minted). */
const RECORDERS: Readonly<Record<string, Recorder>> = {
    delete: (table, args) => {
        const { skipOnDelete } = (args[2] ?? {}) as { skipOnDelete?: boolean };

        return [{ id: args[1] as string, op: "delete", table, ...optionalHard(args[2]), ...(skipOnDelete === undefined ? {} : { skipOnDelete }) }];
    },
    deleteAll: (table, args) => [{ op: "deleteAll", table, ...optionalHard(args[1]) }],
    deleteMany: (table, args) =>
        (args[1] as ReadonlyArray<string>).map((id) => {
            return { id, op: "delete", table };
        }),
    deleteWhere: (table, args) => [{ op: "deleteWhere", table, where: args[1] as WhereInput, ...optionalLimitOf(args[2]) }],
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
        },
    ],
    patch: (table, args) => [{ id: args[1] as string, op: "patch", patch: args[2] as Record<string, unknown>, table }],
    // The condition was decided on the mirror's row, which validation holds unchanged until the replay.
    patchIf: (table, args, result) =>
        (result as { applied: boolean }).applied
            ? [{ id: args[1] as string, op: "patch", patch: (args[2] as { patch: Record<string, unknown> }).patch, table }]
            : [],
    patchMany: (table, args) =>
        (args[1] as ReadonlyArray<{ id: string; patch: Record<string, unknown> }>).map((entry) => {
            return { id: entry.id, op: "patch", patch: entry.patch, table };
        }),
    patchWhere: (table, args) => {
        const { patch, where } = args[1] as { patch: Record<string, unknown>; where: WhereInput };

        return [{ op: "patchWhere", patch, table, where, ...optionalLimitOf(args[2]) }];
    },
    replace: (table, args) => [{ doc: args[2] as Record<string, unknown>, id: args[1] as string, op: "replace", table }],
    restore: (table, args) => [{ id: args[1] as string, op: "restore", table }],
};

/**
 * Wrap a handler-facing `ctx.db` so its writes join the open capture. A write with no capture open, a write to a
 * `.global()` table and `wipeShard` are refused before they reach the mirror. The RLS middleware's unwrapped writer
 * (reached through {@link RLS_UNWRAP_SYMBOL}) is wrapped too: a policied procedure writes through it.
 *
 * Only calls made on this object are recorded. The writer's own derived writes (triggers, cascades, the per-row
 * calls a bulk method makes) go through its internal reference, so they are not, and the deployed writer derives
 * them again.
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
                const writes = hooks.capture();

                if (writes === undefined) {
                    throw hooks.refuse(`a ctx.db ${property} outside a mutation (an action's direct write)`);
                }

                if (property === "wipeShard") {
                    throw hooks.refuse("ctx.db.wipeShard is not replayed to a deployed shard");
                }

                if (typeof args[0] === "string" && hooks.globalTables.has(args[0])) {
                    throw hooks.refuse(`"${args[0]}" is a .global() table in the deployed D1, which a remote write cannot roll back`);
                }

                const result = await (value as WriterCall).apply(receiver, args);

                // Copied now: the set ships after the handler returns, and a handler that reuses one document or patch
                // object across calls would otherwise ship its last state for every write.
                writes.push(...structuredClone(RECORDERS[property]?.(args[0] as string, args, result) ?? []));

                return result;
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

export type { RemoteWrite, RemoteWriteConflict, RemoteWriteHooks, RemoteWriteOwnerView, RemoteWriteSet };
export { parseRemoteWriteSet, recordRemoteWrites, refuseRemoteWrites, remoteWriteConflictError, replayRemoteWrites, validateRemoteWriteSet };
