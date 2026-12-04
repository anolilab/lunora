import { lunoraD1Adapter } from "./adapter";
import type { AuthBackfills, AuthDataSchema, PrepareAuthDataOptions } from "./auth-data";
import { prepareAuthData } from "./auth-data";
import type { LunoraAuth, LunoraAuthOptions } from "./create-auth";
import { createAuth, resolveAuthOptions } from "./create-auth";
import { authCredentialTableNames, authTableNames } from "./data-port";
import { d1Executor } from "./sql-store";

/** The part of an app's Lunora schema the ownership check reads: each table's shard mode. */
interface AuthOwnershipSchema {
    readonly tables: Readonly<Record<string, { readonly shardMode?: { readonly backend?: string; readonly kind: string } }>>;
}

/** Who creates the auth tables: the app's Lunora schema, better-auth's migrator, or a mix that needs fixing. */
type AuthTableOwnership = { kind: "migrator" } | { kind: "mixed"; undeclared: string[] } | { kind: "schema" };

/**
 * Decide who owns the tables `options` needs. A table is the schema's when it declares it as a D1 `.global()` table
 * (a `rateLimit` or plugin table counts, so declare `authTables(resolveAuthOptions(options))`). Every needed table
 * declared: `schema`. None: `migrator`. Some: `mixed`, which runs as `migrator` and names the tables the schema
 * lacks, because neither owner then creates the whole set.
 */
const authTableOwnership = (options: LunoraAuthOptions, schema: AuthOwnershipSchema): AuthTableOwnership => {
    const resolved = resolveAuthOptions(options);
    const needed = [...new Set([...authTableNames(resolved), ...authCredentialTableNames(resolved)])];
    const declared = (table: string): boolean => {
        const mode = Object.hasOwn(schema.tables, table) ? schema.tables[table]?.shardMode : undefined;

        return mode?.kind === "global" && mode.backend !== "hyperdrive";
    };
    const undeclared = needed.filter((table) => !declared(table));

    if (undeclared.length === 0) {
        return { kind: "schema" };
    }

    return undeclared.length === needed.length ? { kind: "migrator" } : { kind: "mixed", undeclared };
};

/** What {@link createSchemaOwnedAuth} runs before it builds the instance. */
interface SchemaOwnedAuthSettings {
    /** Skip a backfill the app runs itself. */
    backfills?: AuthBackfills;

    /** Creates the schema's `.global()` tables; shared with the ctx-db's own sweep through the same scope. */
    provision: NonNullable<PrepareAuthDataOptions["provision"]>;
    schema: AuthDataSchema;
}

/**
 * The request instance for an app whose Lunora schema declares the auth tables: provision the tables, run the
 * data steps (no better-auth migrator), then build the instance over `lunoraD1Adapter` with the same
 * provisioning, which the executor memoises so the sweep runs once per isolate.
 */
const createSchemaOwnedAuth = async (
    binding: Parameters<typeof d1Executor>[0],
    options: LunoraAuthOptions,
    settings: SchemaOwnedAuthSettings,
): Promise<LunoraAuth> => {
    const { provision } = settings;

    await prepareAuthData(d1Executor(binding), options, {
        provision,
        schema: settings.schema,
        canonicalEmailBackfill: settings.backfills?.canonicalEmail ?? true,
        invitationEmailBackfill: settings.backfills?.invitationEmail ?? true,
    });

    return createAuth({ ...options, database: lunoraD1Adapter(binding, { provision }) });
};

export type { AuthOwnershipSchema, AuthTableOwnership, SchemaOwnedAuthSettings };
export { authTableOwnership, createSchemaOwnedAuth };
