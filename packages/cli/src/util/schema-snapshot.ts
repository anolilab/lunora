/**
 * Convert a {@link SchemaIR} from `@lunora/codegen` into a {@link SchemaSnapshot}
 * suitable for diffing against the persisted `.snapshot.json`.
 *
 * Only **D1-backed global** (`.global()`-marked) tables are persisted —
 * shard-local and root-DO tables live in per-DO SQLite, and
 * `.global({ backend: "hyperdrive" })` tables live in a Postgres/MySQL database
 * that provisions itself; neither needs a D1 migration.
 */
import type { FieldSnapshot, SchemaIR, ValidatorIR } from "@lunora/codegen";
import { buildSchemaSnapshot, globalDatabaseOf, isD1GlobalTable } from "@lunora/codegen";

import { irAcceptsNull } from "../../../../shared/accepts-null";
import { DEFAULT_GLOBAL_DATABASE } from "../../../../shared/global-database";
import type { ColumnSnapshot, IndexSnapshot, SchemaSnapshot, TableSnapshot } from "./migration-diff";
import { validatorKindToSqlType } from "./migration-diff";

/**
 * The column's SQLite affinity, read off the validator the field actually
 * declares (`v.optional(inner)` types the column from `inner`).
 */
const sqlTypeOf = (validator: ValidatorIR): ColumnSnapshot["sqlType"] =>
    validatorKindToSqlType(validator.kind === "optional" && validator.inner ? validator.inner.kind : validator.kind);

/**
 * Does the column accept SQL NULL?
 *
 * The runtime auto-provisioner's rule (`ctx-db-migrations.ts`) is `NOT NULL`
 * only when the column is `notNull` AND not `v.optional(...)` — and `.nullable()`
 * is what clears `notNull`. Reading `v.optional` alone made every
 * `v.string().nullable()` column emit `NOT NULL`, so a table created from the
 * migration file rejected the null the column exists to accept while the
 * auto-provisioned one took it — against `@lunora/d1`'s promise that the two are
 * byte-identical.
 *
 * `.nullable()` comes off the {@link FieldSnapshot} the snapshot already carries
 * rather than being re-derived here: it is the same record the deploy gate
 * diffs, and it has already unwrapped `v.optional(v.string().nullable())` (the
 * modifier attaches to whichever node the chain was applied to). Absent only for
 * a field the structural snapshot did not record, where `v.optional` is all
 * there is to go on.
 *
 * A kind that accepts null without `.nullable()` — `v.any()`, `v.null()`,
 * `v.literal(null)`, a union with one of those as a member — is nullable too,
 * by the one rule the runtime provisioner reads (`shared/accepts-null.ts`).
 */
const isNullable = (validator: ValidatorIR, field: FieldSnapshot | undefined): boolean => {
    if (validator.kind === "optional" || irAcceptsNull(validator)) {
        return true;
    }

    return field === undefined ? false : field.nullable === true;
};

/**
 * Is this table one the D1 migration generator owns?
 *
 * `.global()` alone is not the answer: `.global({ backend: "hyperdrive" })`
 * stores the table in a Postgres/MySQL database reached through Hyperdrive, and
 * that database provisions itself from the schema at runtime
 * (`runSqlGlobalTableMigrations`). Including it here emitted SQLite DDL —
 * double-quoted identifiers, `REAL` affinity — into a file the docs label "D1
 * SQL", which creates a phantom table if it is ever applied to D1 and is invalid
 * on MySQL. There is no dialect seam in the emitter (it renders through
 * `@lunora/d1/dialect` directly), so the honest answer is to leave those tables
 * out of the snapshot entirely.
 */
const isGlobal = isD1GlobalTable;

/** The `.renamedFrom()` a column declares, on the validator or on the `v.optional(...)` it wraps. */
const renamedFromOf = (validator: ValidatorIR): string | undefined => validator.column?.renamedFrom ?? validator.inner?.column?.renamedFrom;

/**
 * The snapshot of one `.global()` database: only the tables that database holds. The default database's is the one an
 * app that names none has always had, and `migrate generate` builds no other yet. Without the filter a table of
 * another database would be created, by the default database's migration files, in the wrong database.
 */
const schemaIrToSnapshot = (ir: SchemaIR, database: string = DEFAULT_GLOBAL_DATABASE): SchemaSnapshot => {
    const tables: Record<string, TableSnapshot> = {};
    // The deploy gate's structural snapshot, built once from this same IR. Its
    // per-field shapes ride along in `ColumnSnapshot.field` so `migrate
    // generate` compares what `lunora prepare` compares, instead of a lossy
    // `{nullable, sqlType}` pair that cannot tell `v.string()` from `v.bigint()`.
    const structural = buildSchemaSnapshot(ir, []);

    for (const table of ir.tables) {
        if (!isGlobal(table) || globalDatabaseOf(table) !== database) {
            continue;
        }

        const columns: Record<string, ColumnSnapshot> = {};

        for (const [columnName, validator] of Object.entries(table.shape)) {
            const field = structural.tables[table.name]?.fields[columnName];
            const renamedFrom = renamedFromOf(validator);
            const column: ColumnSnapshot = {
                nullable: isNullable(validator, field),
                ...(renamedFrom === undefined ? {} : { renamedFrom }),
                sqlType: sqlTypeOf(validator),
            };

            columns[columnName] = field === undefined ? column : { ...column, field };
        }

        const indexes: Record<string, IndexSnapshot> = {};

        for (const index of table.indexes) {
            indexes[index.name] = {
                fields: [...index.fields],
                name: index.name,
                unique: index.unique ?? false,
            };
        }

        tables[table.name] = {
            columns,
            indexes,
            name: table.name,
            ...(table.renamedFrom === undefined ? {} : { renamedFrom: table.renamedFrom }),
        };
    }

    return { tables, version: 1 };
};

export default schemaIrToSnapshot;
