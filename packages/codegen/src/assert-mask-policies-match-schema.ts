import { LunoraError } from "@lunora/errors";

import type { MaskMetadataIR, SchemaIR } from "./ir";

/** Columns the engine adds to every row; they are not in a table's declared shape and are never renamed. */
const SYSTEM_COLUMNS: ReadonlySet<string> = new Set(["_commitSeq", "_creationTime", "_id"]);

/**
 * Fail the build when a `mask(...)` policy names a table or column the schema does not declare.
 *
 * A policy keyed on a name that stopped existing covers nothing. After a `.renamedFrom()` rename the stored values
 * moved to the new name, so a mask still written for the old one would serve them in the clear with no error anywhere.
 * The runtime refuses the same policy on its first request; this is the earlier net, and it reads only the literal keys
 * codegen can enumerate (`discoverMaskMetadata`), so a policy it cannot read is left to the runtime check.
 *
 * A table whose shape codegen could not read (no columns recovered) is checked by table name only, and the engine's own
 * columns (`_id`, `_creationTime`, `_commitSeq`) are never part of a shape.
 */
const assertMaskPoliciesMatchSchema = (schema: SchemaIR, maskMetadata: MaskMetadataIR): void => {
    const tables = new Map(schema.tables.map((table) => [table.name, table]));

    for (const { column, table: tableName } of maskMetadata.columns) {
        const table = tables.get(tableName);

        if (table === undefined) {
            throw new LunoraError(
                "MASK_UNSUPPORTED",
                `A \`mask(...)\` policy names table "${tableName}", which the schema does not declare, so it masks nothing and the table's values would be returned unmasked. If the table was renamed with \`.renamedFrom()\`, key the policy on its new name.`,
                { status: 422 },
            );
        }

        const columns = Object.keys(table.shape);

        if (columns.length > 0 && !SYSTEM_COLUMNS.has(column) && !columns.includes(column)) {
            throw new LunoraError(
                "MASK_UNSUPPORTED",
                `A \`mask(...)\` policy names column "${tableName}.${column}", which the schema does not declare, so it masks nothing and the column's values would be returned unmasked. If the column was renamed with \`.renamedFrom()\`, key the policy on its new name.`,
                { status: 422 },
            );
        }
    }
};

export default assertMaskPoliciesMatchSchema;
