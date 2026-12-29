/**
 * Tag the `mask()` middleware with the per-table masked-column NAMES it carries,
 * so the procedure builder can surface them as `fn.maskedTables` without
 * re-running the chain.
 *
 * As in `../rls/policy-tag.ts`, the tag is a non-enumerable, `Symbol.for`-keyed
 * property: it never leaks into a spread or serialization of the middleware, and
 * two independently bundled copies of `@lunora/server` agree on the key.
 *
 * The tag carries column names only, never masking strategies or closures.
 */

/** Per-table masked column NAMES a single `.use(mask(...))` step carries — never the strategies. */
interface MaskTag {
    readonly columns: ReadonlyMap<string, ReadonlySet<string>>;
}

/** Project-wide masked-column registry: every table any registered function masks, unioned. */
type MaskRegistry = ReadonlyMap<string, ReadonlySet<string>>;

const MASK_TAG = Symbol.for("lunora.mask.middleware-columns");

/** Attach a {@link MaskTag} to a middleware function. Returns the same reference. */
const tagMaskMiddleware = <M extends object>(middleware: M, tag: MaskTag): M => {
    Object.defineProperty(middleware, MASK_TAG, { configurable: true, enumerable: false, value: tag });

    return middleware;
};

/** Read the {@link MaskTag} a middleware carries, or `undefined` for a non-mask middleware. */
const readMaskTag = (middleware: unknown): MaskTag | undefined => {
    if (middleware === null || (typeof middleware !== "function" && typeof middleware !== "object")) {
        return undefined;
    }

    return (middleware as Record<PropertyKey, unknown>)[MASK_TAG] as MaskTag | undefined;
};

/**
 * Union the masked table→column NAMES carried by a chain of middlewares.
 *
 * The single owner of that union: the builder hoists it onto the registered
 * function as `fn.maskedTables` (so the local-first shape path can ask "is
 * column X of table Y masked" without re-running the chain), and the middleware
 * composer re-stamps it onto the one arrow it folds N middlewares into (so a
 * `mask()` reached through `protectPublic` / a plugin is not silently dropped).
 *
 * Unlike RLS's tags — which must stay grouped per middleware so a policy's
 * `auth.can(...)` resolves against its OWN middleware's role map — a mask tag
 * carries only column names, no role-scoped decision, so every step's columns
 * flatten safely into one set per table. Returns `undefined` when no `mask()`
 * middleware is present, so a non-masking function carries no `maskedTables`
 * key and a tag-free composition stays untagged.
 */
const unionMaskColumns = (middlewares: Iterable<unknown>): ReadonlyMap<string, ReadonlySet<string>> | undefined => {
    const columns = new Map<string, Set<string>>();

    for (const middleware of middlewares) {
        const tag = readMaskTag(middleware);

        if (!tag) {
            continue;
        }

        for (const [table, tableColumns] of tag.columns) {
            const set = columns.get(table) ?? new Set<string>();

            for (const column of tableColumns) {
                set.add(column);
            }

            columns.set(table, set);
        }
    }

    return columns.size > 0 ? columns : undefined;
};

/** A registered function that may carry the `.use(mask(...))` columns hoisted by the builder (`fn.maskedTables`). */
interface FunctionWithMaskedTables {
    readonly maskedTables?: ReadonlyMap<string, ReadonlySet<string>>;
}

/**
 * Build the project-wide masked-column registry from the registered functions
 * (pass the values of `LUNORA_FUNCTIONS`) — the mask-column twin of
 * `buildRlsReadRegistry`. Unions every function's `.use(mask(...))` columns
 * per table: a column masked by ANY registered function counts as masked in
 * the registry — there is no "which procedure would this shape have gone
 * through" question to narrow by, so the union is the only safe answer.
 */
const buildMaskRegistry = (functions: Iterable<unknown>): MaskRegistry => {
    const registry = new Map<string, Set<string>>();

    for (const entry of functions) {
        const maskedTables = (entry as FunctionWithMaskedTables | null)?.maskedTables;

        if (!maskedTables) {
            continue;
        }

        for (const [table, columns] of maskedTables) {
            const set = registry.get(table) ?? new Set<string>();

            for (const column of columns) {
                set.add(column);
            }

            registry.set(table, set);
        }
    }

    return registry;
};

export type { MaskRegistry, MaskTag };
export { buildMaskRegistry, readMaskTag, tagMaskMiddleware, unionMaskColumns };
