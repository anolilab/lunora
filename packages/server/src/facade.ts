/**
 * The per-table `ctx.db` accessor (the `ctx.db.messages.findMany(...)` form) and
 * the kitcn-style `ctx.orm` namespace, as plain runtime helpers. This is the ONE
 * source of truth for the facade shape, shared by two callers so they can never
 * drift (a drift here is security-relevant — a facade accessor the RLS
 * middleware forgot to re-bind would read around policy). `@lunora/codegen`
 * emits `ctx.db`/`ctx.orm` by calling these over the raw shard writer (and the
 * D1 `globalDb` writer for `.global()` tables); the RLS middleware re-binds the
 * policy tables by calling them over the policy-enforcing wrapped writer.
 *
 * `bindTableFacade(writer, table)` pins `tableName` on the structural writer so
 * callers address rows by id (`get`/`delete`/`patch`/`replace`) or by the bound
 * table (everything else). The binding is identical regardless of which writer
 * is passed — that's the whole point.
 */
import { findSolutionByMessage, LunoraError } from "@lunora/errors";

import type { UpsertOnDeleted } from "./data-model";
import type { RelationWriteInfosLike } from "./relation-writes";
import { assertNoRelationWrites, insertWithRelations, isUniqueConflict, patchWithRelations } from "./relation-writes";

/**
 * Build the `where` tree that locates an existing row for `upsert`: one equality
 * per `target` field, read from the `create` document. Throws when a target
 * field is absent (an upsert with no value to match on would silently match the
 * wrong rows). Multiple keys on one object compose as an implicit AND.
 */
const buildUpsertWhere = (
    tableName: string,
    fields: ReadonlyArray<string>,
    create: Record<string, unknown>,
    relations: RelationWriteInfosLike | undefined,
): Record<string, unknown> => {
    if (fields.length === 0) {
        throw new LunoraError("INTERNAL", `ctx.db.${tableName}.upsert: "target" must name at least one field`);
    }

    const where: Record<string, unknown> = {};

    for (const field of fields) {
        if (!(field in create)) {
            const supplier = Object.entries(relations ?? {}).find(([name, info]) => info.kind === "one" && info.field === field && name in create)?.[0];

            if (supplier !== undefined) {
                throw new LunoraError(
                    "VALIDATION_ERROR",
                    `ctx.db.${tableName}.upsert: target field "${field}" is supplied by the "${supplier}" relation write; pass "${field}" itself so the existing row can be found`,
                );
            }

            throw new LunoraError("INTERNAL", `ctx.db.${tableName}.upsert: target field "${field}" is missing from the create document`);
        }

        where[field] = create[field];
    }

    return where;
};

/**
 * The conflict an `upsert` raises when a soft-deleted row holds its key. It stays a unique `CONFLICT`, so whoever
 * handles one keeps working. The message can reach a client, so it names columns and neither a value nor the row's id.
 * The hint is set here because the one `CONFLICT` falls back to says to retry, which cannot succeed.
 */
const softDeletedKeyConflict = (tableName: string, fields: ReadonlyArray<string>, cause: unknown): LunoraError => {
    const columns = fields.map((field) => `"${field}"`).join(", ");
    const message = `ctx.db.${tableName}.upsert: the insert broke a unique constraint, and a soft-deleted row with the same ${columns} still holds its unique values. Pass onDeleted: "restore" to bring that row back and update it. To insert a new row instead, hardDelete(id) it first; findFirst({ where, includeDeleted: true }) finds it.`;

    return Object.assign(new LunoraError("CONFLICT", message, { cause, hint: findSolutionByMessage(message)?.body, name: "ConflictError" }), {
        kind: "unique",
    });
};

const dataProperty = (value: unknown): PropertyDescriptor => {
    return { configurable: true, enumerable: true, value, writable: true };
};

/**
 * The db the shared table accessors bind over, stored on the object that holds
 * them. A shared getter cannot close over its db, and its `this` is not enough:
 * the telemetry proxy hands a getter the raw writer as receiver, and a facade
 * bound over that would bypass the proxy and drop out of the telemetry tally.
 */
const FACADE_OWNER = Symbol("lunora.facadeOwner");

/** The first object on `start`'s prototype chain that holds the table accessors, or `start` when none does. */
const facadeHolder = (start: object): object => {
    let candidate: object | null = start;

    while (candidate !== null) {
        if (Object.hasOwn(candidate, FACADE_OWNER)) {
            return candidate;
        }

        candidate = Reflect.getPrototypeOf(candidate);
    }

    return start;
};

/**
 * The getters {@link defineLazyEntry} and {@link tableFacadeDescriptors} install,
 * so a wrapper can tell an unread table entry from any other accessor by its
 * descriptor, without calling it.
 */
const lazyEntryGetters = new WeakSet<object>();

/**
 * Install `target[key]` as an enumerable own getter that resolves once, on first
 * read, and swaps itself for the resolved value so identity is stable.
 */
const defineLazyEntry = (target: object, key: string, resolve: () => unknown): void => {
    const get = (): unknown => {
        const value = resolve();

        Object.defineProperty(target, key, dataProperty(value));

        return value;
    };

    lazyEntryGetters.add(get);

    Object.defineProperty(target, key, {
        configurable: true,
        enumerable: true,
        get,
        // Assignment behaves as on a writable data property: on an object that
        // inherits from `target` it shadows the entry rather than replacing it.
        set(this: object, value: unknown) {
            Object.defineProperty(this, key, dataProperty(value));
        },
    });
};

/**
 * Minimal structural writer the facade binds over. Declared with **method**
 * syntax (not arrow properties) so a more-specifically-typed writer — both
 * `@lunora/do`'s `DatabaseWriterLike` and the RLS middleware's wrapped writer —
 * stays assignable under bivariant parameter checking. That is the whole reason
 * the shared helper can serve both callers, hence the rule exemption.
 */
export interface FacadeWriterLike {
    // eslint-disable-next-line @typescript-eslint/method-signature-style -- method syntax keeps params bivariant so the RLS and mask writers stay assignable
    aggregate(tableName: string, options: unknown): Promise<unknown>;
    // eslint-disable-next-line @typescript-eslint/method-signature-style -- method syntax keeps params bivariant so the RLS and mask writers stay assignable
    count(tableName: string, where?: unknown): Promise<number>;
    // eslint-disable-next-line @typescript-eslint/method-signature-style -- method syntax keeps params bivariant so the RLS and mask writers stay assignable
    delete(table: string, id: string, options?: { hard?: boolean }): Promise<void>;
    // Optional: some writers (e.g. the `.global()` path) have no batch method and
    // delete row-by-row instead, mirroring `@lunora/do`'s `DatabaseWriterLike`.
    // eslint-disable-next-line @typescript-eslint/method-signature-style -- method syntax keeps params bivariant so the RLS and mask writers stay assignable
    deleteMany?(table: string, ids: ReadonlyArray<string>, options?: { limit?: number }): Promise<{ deleted: number }>;
    // eslint-disable-next-line @typescript-eslint/method-signature-style -- method syntax keeps params bivariant so the RLS and mask writers stay assignable
    deleteWhere?(tableName: string, where: Record<string, unknown>, options?: { limit?: number }): Promise<{ deleted: number }>;
    // eslint-disable-next-line @typescript-eslint/method-signature-style -- method syntax keeps params bivariant so the RLS and mask writers stay assignable
    explain(tableName: string, args?: unknown): Promise<unknown>;
    // eslint-disable-next-line @typescript-eslint/method-signature-style -- method syntax keeps params bivariant so the RLS and mask writers stay assignable
    findFirst(tableName: string, args?: unknown): Promise<unknown>;
    // eslint-disable-next-line @typescript-eslint/method-signature-style -- method syntax keeps params bivariant so the RLS and mask writers stay assignable
    findFirstOrThrow(tableName: string, args?: unknown): Promise<unknown>;
    // eslint-disable-next-line @typescript-eslint/method-signature-style -- method syntax keeps params bivariant so the RLS and mask writers stay assignable
    findMany(tableName: string, args?: unknown): Promise<unknown>;
    // eslint-disable-next-line @typescript-eslint/method-signature-style -- method syntax keeps params bivariant so the RLS and mask writers stay assignable
    get(table: string, id: string): Promise<unknown>;
    // eslint-disable-next-line @typescript-eslint/method-signature-style -- method syntax keeps params bivariant so the RLS and mask writers stay assignable
    groupBy(tableName: string, options: unknown): Promise<unknown>;
    // eslint-disable-next-line @typescript-eslint/method-signature-style -- method syntax keeps params bivariant so the RLS and mask writers stay assignable
    insert(tableName: string, document: Record<string, unknown>): Promise<string>;
    // Optional: see `deleteMany` above — not every writer provides a batch insert.
    // Returns (id | null)[] so skipDuplicates can slot nulls in input order; the
    // typed facade narrows to Id<T>[] when skipDuplicates is not requested.
    // eslint-disable-next-line @typescript-eslint/method-signature-style -- method syntax keeps params bivariant so the RLS and mask writers stay assignable
    insertMany?(
        tableName: string,
        documents: ReadonlyArray<Record<string, unknown>>,
        options?: { limit?: number; skipDuplicates?: boolean },
    ): Promise<(string | null)[]>;
    // eslint-disable-next-line @typescript-eslint/method-signature-style -- method syntax keeps params bivariant so the RLS and mask writers stay assignable
    patch(table: string, id: string, patch: Record<string, unknown>): Promise<void>;
    // Optional: see `deleteMany` above.
    // eslint-disable-next-line @typescript-eslint/method-signature-style -- method syntax keeps params bivariant so the RLS and mask writers stay assignable
    patchMany?(
        table: string,
        patches: ReadonlyArray<{ id: string; patch: Record<string, unknown> }>,
        options?: { limit?: number },
    ): Promise<{ patched: number }>;
    // eslint-disable-next-line @typescript-eslint/method-signature-style -- method syntax keeps params bivariant so the RLS and mask writers stay assignable
    patchWhere?(
        tableName: string,
        args: { patch: Record<string, unknown>; where: Record<string, unknown> },
        options?: { limit?: number },
    ): Promise<{ patched: number }>;
    // eslint-disable-next-line @typescript-eslint/method-signature-style -- method syntax keeps params bivariant so the RLS and mask writers stay assignable
    query(tableName: string): {
        // eslint-disable-next-line @typescript-eslint/method-signature-style -- method syntax keeps params bivariant so the RLS and mask writers stay assignable
        withGeoIndex(indexName: string, build: (q: unknown) => unknown): unknown;
        // eslint-disable-next-line @typescript-eslint/method-signature-style -- method syntax keeps params bivariant so the RLS and mask writers stay assignable
        withSearchIndex(indexName: string, search: (q: unknown) => unknown): unknown;
    };
    // eslint-disable-next-line @typescript-eslint/method-signature-style -- method syntax keeps params bivariant so the RLS and mask writers stay assignable
    rank(tableName: string, indexName: string, options: unknown): Promise<unknown>;
    // eslint-disable-next-line @typescript-eslint/method-signature-style -- method syntax keeps params bivariant so the RLS and mask writers stay assignable
    rankPage(tableName: string, indexName: string, options?: unknown): Promise<unknown>;
    /** Per-relation facts for nested relation writes, published by the engine's writer; absent on a writer that declares none. */
    readonly relationWrites?: Readonly<Record<string, RelationWriteInfosLike>>;
    // eslint-disable-next-line @typescript-eslint/method-signature-style -- method syntax keeps params bivariant so the RLS and mask writers stay assignable
    replace(table: string, id: string, document: Record<string, unknown>): Promise<void>;
    // Optional: only writers over a `.softDelete()` schema implement it.
    // eslint-disable-next-line @typescript-eslint/method-signature-style -- method syntax keeps params bivariant so the RLS and mask writers stay assignable
    restore?(table: string, id: string): Promise<void>;
    /** Soft-delete marker column per `.softDelete()` table, published by the engine's writer; absent on a writer that publishes none. */
    readonly softDeleteFields?: ReadonlyMap<string, string>;
}

/** The per-table accessor object returned for the `ctx.db` table form. */
export interface FacadeEntry {
    aggregate: (options: unknown) => Promise<unknown>;
    count: (where?: unknown) => Promise<number>;
    delete: (id: string) => Promise<void>;
    deleteMany: {
        (ids: ReadonlyArray<string>, options?: { limit?: number }): Promise<{ deleted: number }>;
        (args: { limit?: number; where: Record<string, unknown> }): Promise<{ deleted: number }>;
    };
    /** `true` when at least one row matches `where` (or any row exists when omitted). Honors RLS like `findFirst`. */
    exists: (where?: unknown) => Promise<boolean>;
    /** Describe how `findMany(args)` would run: its SQL, parameters and the database's plan. */
    explain: (args?: unknown) => Promise<unknown>;
    findFirst: (args?: unknown) => Promise<unknown>;
    findFirstOrThrow: (args?: unknown) => Promise<unknown>;
    findMany: (args?: unknown) => Promise<unknown>;
    /** The one row matching `where`, or `null`. Throws `NOT_UNIQUE` when a second one matches. */
    findUnique: (args?: unknown) => Promise<unknown>;
    get: (id: string) => Promise<unknown>;
    groupBy: (options: unknown) => Promise<unknown>;
    /** Physically remove a row (and physically cascade), bypassing `.softDelete()`. */
    hardDelete: (id: string) => Promise<void>;
    insert: (document: Record<string, unknown>, options?: FacadeInsertOptions) => Promise<null | string>;

    /**
     * Insert many documents into this table in one call. With
     * `{ skipDuplicates: true }`, UNIQUE breaches resolve to `null` for that row
     * instead of failing the batch. The typed facade narrows the return to
     * `Id<T>[]` when skipDuplicates is not requested.
     */
    insertMany: (documents: ReadonlyArray<Record<string, unknown>>, options?: { limit?: number; skipDuplicates?: boolean }) => Promise<(string | null)[]>;
    // NOTE: `insertManyUnsafe` is DELIBERATELY absent from the per-table facade
    // (and `ctx.orm`). It's a trusted, validation/trigger-skipping escape hatch and
    // stays on the flat top-level `ctx.db.insertManyUnsafe(table, …)` only — it
    // should not get an ergonomic `ctx.db.<table>.*` accessor that invites casual
    // use. Keep it off `FacadeEntry`/`FacadeWriterLike` on purpose; do not "add it
    // for parity".
    patch: (id: string, patch: Record<string, unknown>) => Promise<void>;
    patchMany: {
        (patches: ReadonlyArray<{ id: string; values: Record<string, unknown> }>, options?: { limit?: number }): Promise<{ patched: number }>;
        (args: { limit?: number; values: Record<string, unknown>; where: Record<string, unknown> }): Promise<{ patched: number }>;
    };
    rank: (indexName: string, options: unknown) => Promise<unknown>;
    rankPage: (indexName: string, options?: unknown) => Promise<unknown>;
    replace: (id: string, document: Record<string, unknown>) => Promise<void>;
    /** Un-soft-delete a row: clears the `.softDelete()` marker (by-id, so it reaches a row list reads hide). */
    restore: (id: string) => Promise<void>;

    /**
     * Insert when no row matches `target`, else patch the match. Composes `findFirst` + `insert`/`patch`, so RLS applies
     * to each step. When a soft-deleted row holds the key it throws `CONFLICT`, or restores and patches that row with
     * `onDeleted: "restore"`.
     */
    upsert: (args: UpsertArgs) => Promise<UpsertResult>;
    /** Sequential `upsert` over many rows sharing one `target`; returns one result per input row in order. */
    upsertMany: (args: UpsertManyArgs) => Promise<UpsertResult[]>;
    withGeoIndex: (indexName: string, build: (q: unknown) => unknown) => unknown;
    withSearchIndex: (indexName: string, search: (q: unknown) => unknown) => unknown;
}

/** Options accepted by the per-table `insert` accessor. */
export interface FacadeInsertOptions {
    /**
     * When `true`, a UNIQUE-constraint breach is swallowed: the insert becomes a
     * silent no-op and resolves to `null` instead of throwing a `CONFLICT`. Any
     * other error still propagates. Mirrors better-drizzle's `create({ skipDuplicates })`.
     */
    skipDuplicates?: boolean;
}

/** The conflict target for `upsert`/`upsertMany`: one field name or a tuple of them. */
export type UpsertTarget = ReadonlyArray<string> | string;

/** Argument to the per-table `upsert` accessor. */
export interface UpsertArgs {
    /** Document inserted when no existing row matches the `target`. */
    create: Record<string, unknown>;

    /**
     * What to do when a soft-deleted row matches the `target`. Defaults to `"error"`. `"restore"` takes the match the way
     * a live one is taken, so a `target` that is not a unique key can bring back a row the insert did not collide with.
     */
    onDeleted?: UpsertOnDeleted;
    /** Field(s) — typically a `.unique()` column or unique index — used to look up an existing row. */
    target: UpsertTarget;
    /** Patch applied when an existing row matches the `target`. Defaults to `create`. */
    update?: Record<string, unknown>;
}

/** Result of an `upsert`: the row's id and whether it was freshly inserted (`true`) or updated (`false`). */
export interface UpsertResult {
    created: boolean;
    id: string;
}

/** Argument to the per-table `upsertMany` accessor — a shared `target` plus per-row create/update payloads. */
export interface UpsertManyArgs {
    /** Applies to every row; see {@link UpsertArgs.onDeleted}. */
    onDeleted?: UpsertOnDeleted;
    rows: ReadonlyArray<{ create: Record<string, unknown>; update?: Record<string, unknown> }>;
    target: UpsertTarget;
}

/** Is the row marked deleted, per the writer's published `softDeleteFields`? A table without `.softDelete()` has no marker. */
export const isRowSoftDeleted = (fields: ReadonlyMap<string, string> | undefined, tableName: string, row: Record<string, unknown>): boolean => {
    const field = fields?.get(tableName);

    return field !== undefined && row[field] !== null && row[field] !== undefined;
};

/**
 * Bind a structural writer to one table, producing its `ctx.db` table accessor.
 *
 * The by-id accessors (`get`/`delete`/`patch`/`replace`) pass the bound
 * `tableName` as the writer's table argument, so the writer scopes its id lookup
 * to this table. Without it, a branded `Id<"posts">` carrying another table's
 * id would resolve cross-table, letting `ctx.db.posts.get(foreignId)` read — or
 * `.delete`/`.patch`/`.replace` mutate — a row in an unrelated table (IDOR).
 *
 * Cost: on a `.global()` table, `ctx.db.<table>.get(id)` probes only `tableName`,
 * and so does the root `ctx.db.get(table, id)`; neither form probes every table.
 */
export const bindTableFacade = (writer: FacadeWriterLike, tableName: string): FacadeEntry => {
    // Insert + skipDuplicates: on a UNIQUE breach the insert resolves to `null`
    // instead of throwing. Routes through the bound `writer.insert`, so when this
    // facade is re-bound over the RLS-wrapped writer the insert policy still runs
    // *before* the constraint check.
    const insertColumns = async (document: Record<string, unknown>, options?: FacadeInsertOptions): Promise<null | string> => {
        if (options?.skipDuplicates !== true) {
            return writer.insert(tableName, document);
        }

        try {
            return await writer.insert(tableName, document);
        } catch (error) {
            if (isUniqueConflict(error)) {
                // eslint-disable-next-line unicorn/no-null -- skipDuplicates resolves to `null` when the row already exists, mirroring better-drizzle's create()
                return null;
            }

            throw error;
        }
    };

    // Nested relation writes (`{ author: { connect: id } }`, `{ posts: { set: [...] } }`) are composed from the bound
    // writer's own reads and patches — see `relation-writes.ts`.
    const relationInfos = writer.relationWrites?.[tableName];

    const insert = (document: Record<string, unknown>, options?: FacadeInsertOptions): Promise<null | string> =>
        insertWithRelations(writer, tableName, relationInfos, document, (columns) => insertColumns(columns, options));

    const patch = (id: string, values: Record<string, unknown>): Promise<void> => patchWithRelations(writer, tableName, relationInfos, id, values);

    // "Exactly one row" — the assertion `findFirst` drops. The typed surface refuses
    // `limit`/`cursor`/`endCursor` (see `TableReaderFacade.findUnique`), so the over-fetch below
    // is always the whole request.
    const findUnique = async (args?: unknown): Promise<unknown> => {
        const query = (args ?? {}) as Record<string, unknown>;
        const result = (await writer.findMany(tableName, { ...query, limit: 2 })) as { page: ReadonlyArray<Record<string, unknown>> };

        if (result.page.length > 1) {
            throw new LunoraError("NOT_UNIQUE", `ctx.db.${tableName}.findUnique matched more than one document; expected at most one`);
        }

        // eslint-disable-next-line unicorn/no-null -- mirrors `findFirst`/`unique()`: `null` is the documented "no match" result.
        return result.page[0] ?? null;
    };

    // Read through the bound writer, so a row the caller's read policy hides is not found and the caller gets the same
    // conflict as for a live row it cannot read.
    const findWithDeleted = async (where: Record<string, unknown>): Promise<null | Record<string, unknown>> =>
        (await writer.findFirst(tableName, { includeDeleted: true, where })) as null | Record<string, unknown>;

    // The marker is checked because a `.global()` table can gain a live match between the upsert's lookup and this read.
    const isHeldBySoftDeletedRow = async (where: Record<string, unknown>): Promise<boolean> => {
        if (writer.softDeleteFields?.has(tableName) !== true) {
            return false;
        }

        const row = await findWithDeleted(where);

        return row !== null && isRowSoftDeleted(writer.softDeleteFields, tableName, row);
    };

    // Called before any read, so a misplaced option fails on every call and not only once a key collides.
    const assertRestorable = (onDeleted: UpsertOnDeleted | undefined): void => {
        if (onDeleted === "restore" && writer.softDeleteFields?.has(tableName) !== true) {
            throw new LunoraError("INTERNAL", `ctx.db.${tableName}.upsert: onDeleted: "restore" needs a .softDelete() table`);
        }
    };

    const restore = async (id: string): Promise<void> => {
        if (!writer.restore) {
            throw new LunoraError("INTERNAL", `ctx.db.${tableName}.restore is unavailable: this writer has no restore (is the table .softDelete()?)`);
        }

        await writer.restore(tableName, id);
    };

    // Bring back the soft-deleted row matching `where` and return it as the live match it now is, or `null` when the
    // caller can read no such row. Through `restore()`, the only write allowed to clear the marker.
    const restoreMatch = async (where: Record<string, unknown>): Promise<null | Record<string, unknown>> => {
        const deleted = await findWithDeleted(where);

        if (typeof deleted?.["_id"] !== "string") {
            // eslint-disable-next-line unicorn/no-null -- mirrors `findFirst`: `null` is the documented "no match" result
            return null;
        }

        await restore(deleted["_id"]);

        // `.dropStalePatches()` drops a restore based on a view from before the delete, and returns as if it had applied;
        // on a `.global()` table another writer may have moved the row. Only a row that is live under the key is updated.
        const live = (await writer.findFirst(tableName, { where })) as null | Record<string, unknown>;

        if (live === null) {
            throw Object.assign(
                new LunoraError(
                    "CONFLICT",
                    `ctx.db.${tableName}.upsert: the matching row could not be restored. The write was based on a version from before the row was deleted and .dropStalePatches() dropped it, or another write changed the row in the meantime; read it again and retry.`,
                    { name: "ConflictError" },
                ),
                { kind: "conflict" },
            );
        }

        return live;
    };

    // Insert-or-update keyed by `target`. Both the lookup and the write go
    // through the bound `writer.*`, so each step is RLS-checked when this facade
    // is bound over the wrapped writer (a hidden row simply isn't found, and the
    // insert/patch is gated by its own policy). The `tableName` passed to `patch`
    // scopes the by-id write to this table (the same IDOR guard as `patch`).
    const upsert = async ({ create, onDeleted, target, update }: UpsertArgs): Promise<UpsertResult> => {
        assertRestorable(onDeleted);

        const fields = typeof target === "string" ? [target] : target;
        const where = buildUpsertWhere(tableName, fields, create, relationInfos);
        let match = (await writer.findFirst(tableName, { where })) as null | Record<string, unknown>;

        // Tried before the insert, so no insert trigger or relation write runs for a row that already exists. A key with a
        // NULL in it never collides in a unique index, so no deleted row holds it.
        if (match === null && onDeleted === "restore" && fields.every((field) => where[field] !== null && where[field] !== undefined)) {
            match = await restoreMatch(where);
        }

        if (match && typeof match["_id"] === "string") {
            await patch(match["_id"], update ?? create);

            return { created: false, id: match["_id"] };
        }

        // The lookup hides soft-deleted rows, but they still hold their unique values and can refuse this insert. Caught
        // around the row's own insert only: a conflict from a relation write that follows it is not about the key.
        const id = await insertWithRelations(writer, tableName, relationInfos, create, async (columns) => {
            try {
                return await writer.insert(tableName, columns);
            } catch (error) {
                if (isUniqueConflict(error) && (await isHeldBySoftDeletedRow(where))) {
                    throw softDeletedKeyConflict(tableName, fields, error);
                }

                throw error;
            }
        });

        return { created: true, id: id as string };
    };

    return {
        aggregate: (options) => writer.aggregate(tableName, options),
        count: (where) => writer.count(tableName, where),
        delete: (id) => writer.delete(tableName, id),
        // `deleteMany`/`patchMany` pass the bound `tableName` as the writer's table
        // argument for id-based calls (the RLS middleware's per-id gate included) so
        // every batched id is scoped to this table — the same IDOR guard the
        // single-row `delete`/`patch` apply. The where-based form routes
        // through the structural writer's `deleteMany(tableName, { where })`.
        // `patchMany` maps the facade's `values` payload to the writer's
        // `{ id, patch }` shape.
        deleteMany: (first: ReadonlyArray<string> | { limit?: number; where: Record<string, unknown> }, options?: { limit?: number }) => {
            if (Array.isArray(first)) {
                if (writer.deleteMany === undefined) {
                    throw new LunoraError("INTERNAL", `ctx.db.${tableName}.deleteMany is unavailable: this writer has no batch delete`);
                }

                return writer.deleteMany(tableName, first, options);
            }

            if (writer.deleteWhere === undefined) {
                throw new LunoraError("INTERNAL", `ctx.db.${tableName}.deleteMany({ where }) is unavailable: this writer has no where-based delete`);
            }

            const whereArgs = first as { limit?: number; where: Record<string, unknown> };

            return writer.deleteWhere(tableName, whereArgs.where, { limit: whereArgs.limit });
        },
        // `exists` reuses `findFirst` (RLS-filtered, indexed when a `.withIndex`-able
        // `where` is supplied) and only asks whether a row came back — no count scan.
        exists: async (where) => (await writer.findFirst(tableName, where === undefined ? undefined : { where })) !== null,

        explain: (args) => writer.explain(tableName, args),
        findFirst: (args) => writer.findFirst(tableName, args),
        findFirstOrThrow: (args) => writer.findFirstOrThrow(tableName, args),
        findMany: (args) => writer.findMany(tableName, args),
        findUnique,
        get: (id) => writer.get(tableName, id),
        groupBy: (options) => writer.groupBy(tableName, options),
        // Physical removal — bypasses `.softDelete()`. RLS gates it as a delete.
        hardDelete: (id) => writer.delete(tableName, id, { hard: true }),
        insert,
        insertMany: (documents: ReadonlyArray<Record<string, unknown>>, options?: { limit?: number; skipDuplicates?: boolean }) => {
            for (const document of documents) {
                assertNoRelationWrites(tableName, relationInfos, document, "insertMany");
            }

            if (writer.insertMany === undefined) {
                throw new LunoraError("INTERNAL", `ctx.db.${tableName}.insertMany is unavailable: this writer has no batch insert`);
            }

            return writer.insertMany(tableName, documents, options);
        },
        patch,
        patchMany: (
            first:
                | ReadonlyArray<{ id: string; values: Record<string, unknown> }>
                | { limit?: number; values: Record<string, unknown>; where: Record<string, unknown> },
            options?: { limit?: number },
        ) => {
            const batch = Array.isArray(first)
                ? first.map((entry: { values: Record<string, unknown> }) => entry.values)
                : [(first as { values: Record<string, unknown> }).values];

            for (const values of batch) {
                assertNoRelationWrites(tableName, relationInfos, values, "patchMany");
            }

            if (Array.isArray(first)) {
                if (writer.patchMany === undefined) {
                    throw new LunoraError("INTERNAL", `ctx.db.${tableName}.patchMany is unavailable: this writer has no batch patch`);
                }

                return writer.patchMany(
                    tableName,
                    first.map((entry: { id: string; values: Record<string, unknown> }) => {
                        return { id: entry.id, patch: entry.values };
                    }),
                    options,
                );
            }

            if (writer.patchWhere === undefined) {
                throw new LunoraError("INTERNAL", `ctx.db.${tableName}.patchMany({ where, values }) is unavailable: this writer has no where-based patch`);
            }

            const whereArgs = first as { limit?: number; values: Record<string, unknown>; where: Record<string, unknown> };

            return writer.patchWhere(tableName, { patch: whereArgs.values, where: whereArgs.where }, { limit: whereArgs.limit });
        },
        rank: (indexName, options) => writer.rank(tableName, indexName, options),
        rankPage: (indexName, options) => writer.rankPage(tableName, indexName, options),
        replace: (id, document) => {
            assertNoRelationWrites(tableName, relationInfos, document, "replace");

            return writer.replace(tableName, id, document);
        },
        restore,
        upsert,
        upsertMany: async ({ onDeleted, rows, target }) => {
            // Sequential so each upsert sees the prior one's write (two rows that
            // collide on `target` within one batch land as insert-then-update, not
            // two inserts that breach the constraint). Atomic within a mutation via
            // the DO's BEGIN/COMMIT span, exactly like `insertMany`/`patchMany`.
            const results: UpsertResult[] = [];

            assertRestorable(onDeleted);

            for (const row of rows) {
                // eslint-disable-next-line no-await-in-loop -- sequential by design: a later row may upsert a row an earlier one just created
                results.push(await upsert({ create: row.create, onDeleted, target, update: row.update }));
            }

            return results;
        },
        withGeoIndex: (indexName, build) => writer.query(tableName).withGeoIndex(indexName, build),
        withSearchIndex: (indexName, search) => writer.query(tableName).withSearchIndex(indexName, search),
    };
};

/** The kitcn-style `ctx.orm` namespace over a per-table facade map. */
export interface OrmLike {
    delete: (table: string, id: string) => Promise<void>;
    insert: (table: string) => { values: (document: Record<string, unknown>) => Promise<null | string> };
    query: Record<string, FacadeEntry>;
    replace: (table: string, id: string) => { with: (document: Record<string, unknown>) => Promise<void> };
    update: (table: string, id: string) => { set: (values: Record<string, unknown>) => Promise<void> };
}

/**
 * Re-point `target[tableName]` at a facade bound over `target` itself, but only
 * build it on first read. The key stays an enumerable own property (spreads and
 * `Object.keys` see it; a spread binds every table, as eager binding did), and
 * the first read swaps the getter for the bound value so identity is stable.
 */
export const defineLazyFacade = (target: FacadeWriterLike, tableName: string): void => {
    defineLazyEntry(target, tableName, () => bindTableFacade(target, tableName));
};

/**
 * One lazy accessor descriptor per table, built once per isolate and installed
 * on every `ctx.db` by {@link installTableFacades}. Each getter behaves as a
 * {@link defineLazyFacade} entry: on first read it binds the facade over the db
 * the accessors were installed on and swaps itself for the bound value.
 *
 * Null-prototype, so a table named `constructor` or `__proto__` is an ordinary key.
 */
export const tableFacadeDescriptors = (tableNames: ReadonlyArray<string>): PropertyDescriptorMap => {
    const descriptors = Object.create(null) as PropertyDescriptorMap;

    for (const key of tableNames) {
        const get = function (this: object): unknown {
            const holder = facadeHolder(this);
            const owner = (Object.hasOwn(holder, FACADE_OWNER) ? (holder as Record<symbol, unknown>)[FACADE_OWNER] : holder) as FacadeWriterLike;
            const value = bindTableFacade(owner, key);

            Object.defineProperty(holder, key, dataProperty(value));

            return value;
        };

        lazyEntryGetters.add(get);
        descriptors[key] = {
            configurable: true,
            enumerable: true,
            get,
            set(this: object, value: unknown) {
                Object.defineProperty(this, key, dataProperty(value));
            },
        };
    }

    return descriptors;
};

/**
 * Install the shared table accessors from {@link tableFacadeDescriptors} on `db`.
 * The owner is non-enumerable so spreads, `Object.keys` and
 * `copyDatabaseEntries` leave it behind. Through the telemetry proxy both
 * definitions land on the raw writer while the stored owner is the proxy.
 */
export const installTableFacades = (database: FacadeWriterLike, descriptors: PropertyDescriptorMap): void => {
    Object.defineProperty(database, FACADE_OWNER, { configurable: true, enumerable: false, value: database, writable: true });
    Object.defineProperties(database, descriptors);
};

/**
 * A value glued onto `ctx.db` is a per-table facade entry when it carries the
 * distinctive `findMany` + `withSearchIndex` accessor pair (the `system` reader
 * and other ctx fields don't). Used to find the entries that need re-binding.
 */
export const isFacadeEntry = (value: unknown): value is Record<string, unknown> => {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
        return false;
    }

    const candidate = value as Record<string, unknown>;

    return typeof candidate["findMany"] === "function" && typeof candidate["withSearchIndex"] === "function";
};

/**
 * Complete a middleware's `ctx.db` wrapper with the base writer's entries: the
 * result is what `{ ...base, ...wrapped }` followed by a re-bind of every facade
 * entry gives, except that no unread table entry is built. A spread runs every
 * lazy getter, building a facade over `base` for each table only for the wrapper
 * to replace it.
 *
 * SECURITY: an unread table entry is never copied as its descriptor. Its getter
 * closes over `base`, so a copied getter would build the facade over `base` and
 * read around the wrapper. With `rebindFacades` every facade entry, read or not,
 * is re-bound over `wrapped` (replacing a same-named override, as the re-bind
 * after a spread did); without it an unread entry becomes a lazy getter that
 * resolves `base[key]` on first read, which is what the spread would have held.
 *
 * Non-enumerable keys stay behind, as with a spread: the RLS symbols are
 * non-enumerable so that a republished wrapper does not carry them.
 */
export const copyDatabaseEntries = (wrapped: object, base: object, rebindFacades: boolean): void => {
    const source = base as Record<PropertyKey, unknown>;

    for (const key of Reflect.ownKeys(base)) {
        // `get` typed as a property, not a method: it is only compared, never called.
        const descriptor: { enumerable?: boolean; get?: unknown } | undefined = Object.getOwnPropertyDescriptor(base, key);

        if (descriptor?.enumerable !== true) {
            continue;
        }

        const overridden = Object.hasOwn(wrapped, key);

        if (typeof key === "string" && typeof descriptor.get === "function" && lazyEntryGetters.has(descriptor.get)) {
            if (rebindFacades) {
                defineLazyFacade(wrapped as FacadeWriterLike, key);
            } else if (!overridden) {
                defineLazyEntry(wrapped, key, () => source[key]);
            }

            continue;
        }

        const value = source[key];

        if (rebindFacades && typeof key === "string" && isFacadeEntry(value)) {
            defineLazyFacade(wrapped as FacadeWriterLike, key);
        } else if (!overridden) {
            Object.defineProperty(wrapped, key, dataProperty(value));
        }
    }
};

/** Build `ctx.orm` over a per-table facade map (table name → FacadeEntry). */
export const bindOrm = (facade: Record<string, FacadeEntry>): OrmLike => {
    const resolve = (table: string): FacadeEntry => {
        const bound = facade[table];

        if (!bound) {
            throw new LunoraError("INTERNAL", `unknown table: ${table}`);
        }

        return bound;
    };

    return {
        delete: (table, id) => resolve(table).delete(id),
        insert: (table) => {
            return { values: (document) => resolve(table).insert(document) };
        },
        query: facade,
        replace: (table, id) => {
            return { with: (document) => resolve(table).replace(id, document) };
        },
        update: (table, id) => {
            return { set: (values) => resolve(table).patch(id, values) };
        },
    };
};
