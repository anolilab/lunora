import type { SchemaFinding } from "@better-auth/core/db/internal";
import { diffSchema, getExpectedSchema } from "@better-auth/core/db/internal";
import { LunoraError } from "@lunora/errors";

import { requiresNotNull } from "../../../shared/requires-not-null";
import { lunoraD1Adapter } from "./adapter";
import type { AuthBackfills, AuthDataSchema, PrepareAuthDataOptions } from "./auth-data";
import { prepareAuthData } from "./auth-data";
import type { LunoraAuth, LunoraAuthOptions } from "./create-auth";
import { createAuth, resolveAuthOptions } from "./create-auth";
import { d1Executor } from "./sql-store";

/** The part of an app's Lunora schema the ownership check reads: each table's columns and shard mode. */
interface AuthOwnershipSchema extends AuthDataSchema {
    readonly tables: Readonly<
        Record<
            string,
            {
                readonly renamedFromTable?: string;
                readonly shape: Readonly<Record<string, unknown>>;
                readonly shardMode?: { readonly backend?: string; readonly database?: string; readonly kind: string };
            }
        >
    >;
}

/** Who creates the auth tables: the app's Lunora schema, better-auth's migrator, or a mix that needs fixing. */
type AuthTableOwnership = { kind: "migrator" } | { kind: "mixed"; missing: string[] } | { kind: "schema" };

/**
 * The schema's `.global()` tables that hold auth data, each with the name a `.renamedFrom()` says it had before: the list
 * for the worker's `globalAuthTables`, which keeps them from named admin tokens. Without options (auth has not
 * initialised, or failed to) nothing tells the auth tables apart, so every `.global()` table is listed.
 */
const declaredAuthTables = (schema: Pick<AuthOwnershipSchema, "tables">, options: LunoraAuthOptions | null | undefined): string[] => {
    const expected = options ? getExpectedSchema(resolveAuthOptions(options)) : undefined;

    return Object.entries(schema.tables)
        .filter(([name, table]) => table.shardMode?.kind === "global" && (expected === undefined || Object.hasOwn(expected, name)))
        .flatMap(([name, { renamedFromTable }]) => (renamedFromTable === undefined ? [name] : [name, renamedFromTable]));
};

/** Columns every `.global()` table has besides its declared fields. */
const FRAMEWORK_COLUMNS = ["id", "_creationTime"] as const;

/** A finding as the name the developer declares: the table, or `table.column`. */
const describeFinding = (finding: SchemaFinding): string => {
    if (finding.kind === "missing-table") {
        return finding.table;
    }

    return `${finding.table}.${finding.column}`;
};

/**
 * Decide who owns the tables the resolved options need, by the same comparison better-auth runs against a live database
 * (`getExpectedSchema` + `diffSchema`, as `schema-check.ts` does), over the schema's D1 `.global()` tables instead. A
 * table the app manages itself (`disableMigration`) is not compared. Every table and column present: `schema`. No
 * migratable table declared: `migrator`. Anything else: `mixed`, which runs as `migrator` and names what is missing
 * (`table` or `table.column`), because neither owner then creates the whole set.
 */
const authTableOwnership = (options: LunoraAuthOptions, schema: AuthOwnershipSchema): AuthTableOwnership => {
    const expected = getExpectedSchema(resolveAuthOptions(options));

    // The auth tables stay in the default database, where the adapter reads and writes them. The table set is the one the
    // resolved options need (plugins and renamed models included), so none can be split across two databases unseen:
    // the migrator would create it in the default one while `ctx.db` read the named copy.
    const misplaced = Object.entries(schema.tables).filter(
        ([name, table]) => name in expected && table.shardMode?.kind === "global" && table.shardMode.database !== undefined,
    );

    if (misplaced.length > 0) {
        throw new LunoraError(
            "MISCONFIGURED",
            `global_database_auth_table: ${misplaced.map(([name, table]) => `"${name}" (database "${String(table.shardMode?.database)}")`).join(", ")} ${misplaced.length === 1 ? "is a table" : "are tables"} \`.auth()\` owns, and the auth tables stay in the default database; drop the \`database\` option.`,
        );
    }

    const declared = Object.entries(schema.tables)
        // The default database only: the auth tables stay there, so a same-named table of a named database is not auth's.
        .filter(([, table]) => table.shardMode?.kind === "global" && table.shardMode.backend !== "hyperdrive" && table.shardMode.database === undefined)
        .map(([name, table]) => {
            return {
                columns: [...FRAMEWORK_COLUMNS, ...Object.keys(table.shape)].map((column) => {
                    return { hasDefault: true, name: column, nullable: true };
                }),
                name,
            };
        });
    const findings = diffSchema(expected, declared);

    if (findings.length === 0) {
        return { kind: "schema" };
    }

    const migratable = Object.values(expected).filter((table) => table.disableMigrations !== true).length;
    const missingTables = findings.filter((finding) => finding.kind === "missing-table").length;

    if (missingTables === migratable) {
        return { kind: "migrator" };
    }

    return { kind: "mixed", missing: findings.map((finding) => describeFinding(finding)) };
};

/** The options objects each message was already logged for, so a repeated call (an init retry, a per-request hand mount) logs it once. */
const reported = { binding: new WeakSet<object>(), mixed: new WeakSet<object>(), noGlobal: new WeakSet<object>(), required: new WeakSet<object>() };

/** Log `message` the first time `options` reaches it. */
const reportOnce = (seen: WeakSet<object>, options: object, message: string): void => {
    if (seen.has(options)) {
        return;
    }

    seen.add(options);
    // eslint-disable-next-line no-console -- no injected logger at this layer (workerd/Node both capture console)
    console.error(message);
};

/**
 * The columns the schema adds to an auth table that better-auth does not write and that provisioning makes `NOT NULL`
 * (`table.column`), by the same rule the DDL uses. better-auth fills none of them and a Lunora `.default(...)` is no SQL
 * default, so every sign-up into that table would fail on the constraint.
 */
const requiredExtraColumns = (options: LunoraAuthOptions, schema: AuthOwnershipSchema): string[] => {
    const found: string[] = [];

    for (const [name, table] of Object.entries(getExpectedSchema(resolveAuthOptions(options)))) {
        const declared = Object.hasOwn(schema.tables, name) ? schema.tables[name] : undefined;

        for (const [column, validator] of Object.entries(declared?.shape ?? {})) {
            if (
                column !== "id" &&
                column !== "_creationTime" &&
                !Object.hasOwn(table.fields, column) &&
                requiresNotNull(validator as Parameters<typeof requiresNotNull>[0])
            ) {
                found.push(`${name}.${column}`);
            }
        }
    }

    return found;
};

/** What {@link createSchemaOwnedAuth} runs before it builds the instance. */
interface SchemaOwnedAuthSettings {
    /** Skip a backfill the app runs itself. */
    backfills?: AuthBackfills;

    /** Creates the schema's `.global()` tables: `(executor) => runD1GlobalTableMigrationsOnce(binding, executor, schema)` from `@lunora/d1`. Not run again once it has finished, whether here or through the adapter's statements. */
    provision: NonNullable<PrepareAuthDataOptions["provision"]>;

    /** The app's Lunora schema, the one that declares the auth tables. */
    schema: AuthOwnershipSchema;

    /**
     * The D1 binding the schema's `.global()` tables are served from, when the app has one apart from the auth binding.
     * Provisioning creates every table of the schema in the binding it runs over, so the schema owns the auth tables only
     * when this is the auth binding itself; with another binding (or `null`, none) the migrator runs instead.
     * Leave it out when the schema's tables and auth share one binding by construction.
     */
    schemaBinding?: object | null;
}

/**
 * The request instance for an app whose Lunora schema declares the auth tables, or `null` when it does not own them all.
 *
 * Owned means every table and column the resolved options need is declared as a D1 `.global()` table
 * (`authTables(resolveAuthOptions(options))`). Then: provision the tables, run Lunora's data steps (no better-auth
 * migrator), build the instance over `lunoraD1Adapter` with the same provisioning, which runs once per isolate across
 * them. `null` means the migrator should own the tables: the schema declares none of them, or only some, or serves them from a
 * different D1 binding or none (see `schemaBinding`), and the last two log once per options object.
 *
 * The generated `defineApp().auth({ d1, options })` calls this; an app that mounts auth by hand calls it too, and
 * falls back to `ensureMigrated` on `null`.
 * @param binding The D1 binding that holds the tables.
 * @param options The better-auth options; pass the same long-lived object on every call, the data steps are memoised on it.
 * @param settings Provisioning, the schema, and the backfills to skip.
 * @returns The instance, or `null` when the schema does not own the auth tables.
 */
const createSchemaOwnedAuth = async (
    binding: Parameters<typeof d1Executor>[0],
    options: LunoraAuthOptions,
    settings: SchemaOwnedAuthSettings,
): Promise<LunoraAuth | null> => {
    const ownership = authTableOwnership(options, settings.schema);

    if (ownership.kind === "migrator") {
        // eslint-disable-next-line unicorn/no-null -- `null`, not `undefined`, is the answer "the migrator owns the tables"
        return null;
    }

    if (ownership.kind === "mixed") {
        reportOnce(
            reported.mixed,
            options,
            `[lunora] auth: the schema declares only some of what the auth options need, so better-auth's migrator runs instead. Missing: ${ownership.missing.join(", ")}. Declare authTables(resolveAuthOptions(options)) in the schema, with the same options, to own them all.`,
        );

        // eslint-disable-next-line unicorn/no-null -- see above
        return null;
    }

    if (settings.schemaBinding !== undefined && settings.schemaBinding !== binding) {
        reportOnce(
            settings.schemaBinding === null ? reported.noGlobal : reported.binding,
            options,
            settings.schemaBinding === null
                ? "[lunora] auth: the schema declares the auth tables, but no .global() D1 binding is declared, so the schema cannot provision or serve them and better-auth's migrator runs instead. Declare .global({ d1 }) with the binding .auth() uses to let the schema own them."
                : "[lunora] auth: the schema declares the auth tables, but .auth() uses a different D1 binding than .global(), so better-auth's migrator runs instead. Point both at the same binding to let the schema own them.",
        );

        // eslint-disable-next-line unicorn/no-null -- see above
        return null;
    }

    const required = requiredExtraColumns(options, settings.schema);

    if (required.length > 0) {
        // Stays on the schema path: the migrator would not make the column fillable either.
        reportOnce(
            reported.required,
            options,
            `[lunora] auth: the schema declares required column(s) that better-auth cannot fill: ${required.join(", ")}. Every insert into those tables fails on a NOT NULL constraint; make each column optional or nullable (a Lunora default is not an SQL default).`,
        );
    }

    const { provision } = settings;

    await prepareAuthData(d1Executor(binding), options, {
        canonicalEmailBackfill: settings.backfills?.canonicalEmail,
        invitationEmailBackfill: settings.backfills?.invitationEmail,
        provision,
        schema: settings.schema,
    });

    return createAuth({ ...options, database: lunoraD1Adapter(binding, { provision }) });
};

export type { AuthOwnershipSchema, AuthTableOwnership, SchemaOwnedAuthSettings };
export { authTableOwnership, createSchemaOwnedAuth, declaredAuthTables };
