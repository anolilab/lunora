import { LunoraError } from "@lunora/errors";

import type { WebhookFilterTables } from "./discover/export-sinks";
import type { SchemaIR } from "./ir";

/**
 * Fail the build when a webhook export sink filters on a table the schema does not declare.
 *
 * The sink cannot know the schema at runtime, and a filter that matches nothing is not an error there: every batch is
 * filtered down to nothing, acknowledged, and the cursor moves past rows that were never sent, so fixing the filter later
 * never backfills them. A typo, or a table renamed without updating the sink, is exactly that. Only literal table lists
 * are read, so a sink whose list is built elsewhere is not covered.
 */
const assertExportFilterTablesExist = (schema: SchemaIR, filters: ReadonlyArray<WebhookFilterTables>): void => {
    const known = new Set(schema.tables.map((table) => table.name));

    for (const { file, line, tables } of filters) {
        const unknown = tables.find((table) => !known.has(table));

        if (unknown !== undefined) {
            throw new LunoraError(
                "BAD_REQUEST",
                `\`webhookExportSink\` at ${file}:${String(line)} filters on table "${unknown}", which the schema does not declare. Every batch would be filtered to nothing and acknowledged, moving the export cursor past rows that were never sent. Fix the table name (a renamed table needs its new name).`,
                { status: 422 },
            );
        }
    }
};

export default assertExportFilterTablesExist;
