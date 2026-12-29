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
import { sqlAffinityForKind } from "@lunora/d1/dialect";

import { irAcceptsNull } from "../../../../shared/accepts-null";
import { DEFAULT_GLOBAL_DATABASE } from "../../../../shared/global-database";
import type { ColumnSnapshot, IndexSnapshot, SchemaSnapshot, TableSnapshot } from "./migration-diff";

/**
 * The column's SQLite affinity, read off the validator the field actually
 * declares (`v.optional(inner)` types the column from `inner`).
 */
const sqlTypeOf = (validator: ValidatorIR): ColumnSnapshot["sqlType"] =>
    sqlAffinityForKind(validator.kind === "optional" && validator.inner ? validator.inner.kind : validator.kind);

/**
 * Does the column accept SQL NULL? Must match the runtime auto-provisioner
 * (`ctx-db-migrations.ts`), or `@lunora/d1`'s byte-identical promise breaks: a
 * column is nullable when it is `v.optional`, accepts null by kind (`v.any()`,
 * `v.null()`, `v.literal(null)`, a union holding one; `shared/accepts-null.ts`)
 * or is `.nullable()`. The latter is read off the {@link FieldSnapshot}, which
 * has already unwrapped `v.optional(v.string().nullable())`; it is absent only
 * for a field the structural snapshot did not record.
 */
const isNullable = (validator: ValidatorIR, field: FieldSnapshot | undefined): boolean => {
    if (validator.kind === "optional" || irAcceptsNull(validator)) {
        return true;
    }

    return field?.nullable === true;
};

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
        // Not just `.global()`: hyperdrive tables self-provision, so D1 DDL must not be emitted for them.
        if (!isD1GlobalTable(table) || globalDatabaseOf(table) !== database) {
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
