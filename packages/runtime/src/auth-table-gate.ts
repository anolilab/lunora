import { LunoraError } from "./errors";

/** Keeps the auth tables an app's schema declares away from named admin tokens, as the `$auth` section is. */
interface AuthTableGate {
    /**
     * Throw `ADMIN_ROOT_REQUIRED` when a caller without root authority would read or write an auth table.
     * `undefined` means every table of the schema.
     */
    assertAllowed: (request: Request, tables: Iterable<string> | undefined) => void;

    /**
     * The changes a caller may read. A change feed covers every table at once, so refusing it would cut a named
     * token off from the whole feed; its auth rows are left out instead.
     */
    readableChanges: (request: Request, changes: ReadonlyArray<Record<string, unknown>>) => ReadonlyArray<Record<string, unknown>>;
}

/**
 * Throws unless the caller may import what the body, or the staged manifest, turned out to carry: the `$auth` section
 * and the tables its rows or its replace scope name.
 */
type AuthorizeImport = (carried: { carriesAuth: boolean; tables: Iterable<string> }) => void;

const createAuthTableGate = (authTables: ReadonlyArray<string>, isRootAdmin: (request: Request) => boolean): AuthTableGate => {
    const guarded = new Set(authTables);

    return {
        assertAllowed: (request, tables) => {
            if (guarded.size === 0 || isRootAdmin(request)) {
                return;
            }

            const reached = tables === undefined ? authTables : [...new Set(tables)].filter((table) => guarded.has(table));

            if (reached.length > 0) {
                throw new LunoraError(
                    `${reached.join(", ")}: auth data, which only the root admin token may read or write here.${tables === undefined ? " A named token can name the other tables it needs." : ""}`,
                    { code: "ADMIN_ROOT_REQUIRED", status: 403 },
                );
            }
        },
        readableChanges: (request, changes) =>
            guarded.size === 0 || isRootAdmin(request) ? changes : changes.filter(({ table }) => typeof table !== "string" || !guarded.has(table)),
    };
};

export type { AuthorizeImport, AuthTableGate };
export { createAuthTableGate };
