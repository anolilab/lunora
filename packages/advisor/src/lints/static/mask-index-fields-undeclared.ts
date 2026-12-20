import emit from "../../finding";
import type { AdvisorMaskIndexFields } from "../../mask-index-fields";
import type { AdvisorTable } from "../../schema";
import type { Finding, Lint } from "../../types";
import { declarationSiteFields } from "../helpers";

/** The index kinds `MaskOptions.indexFields` is keyed by; search and vector indexes are not readable through a masked reader. */
const GUARDED_KINDS = new Set<string>(["geo", "index", "rank"]);

const declarationKey = (table: string, kind: string, name: string): string => `${table}\u0000${kind}\u0000${name}`;

/** Names of the table's guarded indexes the map does not list under their own kind, sorted. */
const undeclaredIndexes = (table: AdvisorTable | undefined, declared: ReadonlySet<string>): string[] =>
    (table?.indexes ?? [])
        .filter((index) => GUARDED_KINDS.has(index.kind) && !declared.has(declarationKey(table?.name ?? "", index.kind, index.name)))
        .map((index) => index.name)
        .toSorted((a, b) => a.localeCompare(b));

const toFinding = (lint: Lint, call: AdvisorMaskIndexFields, tableName: string, undeclared: string[]): Finding => {
    const list = undeclared.map((name) => `\`${name}\``).join(", ");

    return emit(lint, {
        cacheKey: `mask_index_fields_undeclared:${call.file}:${call.exportName}:${tableName}`,
        detail: `\`${call.exportName}\` in ${call.file} masks table \`${tableName}\` but its \`indexFields\` override omits ${undeclared.length === 1 ? "index" : "indexes"} ${list}. An override decides which indexes \`mask()\` knows, so reading \`${tableName}\` through ${undeclared.length === 1 ? "it" : "one of them"} throws \`MASK_UNSUPPORTED\`; drop \`indexFields\` or build it with \`indexFieldsFromSchema(schema)\`. An index over a masked column stays refused even when declared.`,
        metadata: { exportName: call.exportName, ...declarationSiteFields(call), table: tableName, undeclaredIndexes: undeclared },
    });
};

/**
 * Flags a `.use(mask(policies, options))` call that masks a table with
 * indexes but whose hand-written `options.indexFields` map omits some of them.
 *
 * `mask()` derives the index→fields map from the writer's schema, so an app
 * that passes no `indexFields` is covered. An explicit map decides which
 * indexes are known (so a partial override keeps refusing the ones it omits),
 * the derived fields for a known index are still checked, and `mask()` fails closed on a masked table read
 * through an index the map in force does not declare: a keyset cursor and a
 * rank key are the raw sort-key values of the last row, so an index over a
 * masked column would hand the hidden value back next to a nulled cell. This
 * lint moves that runtime `MASK_UNSUPPORTED` to codegen time.
 *
 * The comparison is table-level, not per read: it does not prove the procedure
 * reads through an index, only that the override could not clear one if it did.
 * Only `index`, `rank` and `geo` indexes count; search and vector indexes are
 * not reachable through the masked reader and `indexFieldsFromSchema` skips
 * them too.
 *
 * Runs only when the codegen feeder supplied `context.maskIndexFields`. An
 * absent `indexFields` (derived), `indexFieldsFromSchema(...)` (complete by
 * construction) and an `indexFields` the feeder cannot read (a variable, a
 * spread) are never flagged: the lint under-reports rather than guessing.
 *
 * Static analysis only; there is no host mapping to state.
 */
const maskIndexFieldsUndeclared: Lint = {
    categories: ["SECURITY"],
    description:
        "A `mask()` call covers a table that has indexes, but its hand-written `indexFields` override does not declare all of them. Reading that table through an undeclared index throws `MASK_UNSUPPORTED`, because a page cursor or rank key over a masked column would carry the raw value.",
    facing: "EXTERNAL",
    level: "WARN",
    name: "mask_index_fields_undeclared",
    remediation:
        "Remove the `indexFields` option so `mask()` derives the map from the schema, or build it with `indexFieldsFromSchema(schema)`. A hand-written map must list every index of the masked table under its own kind (`index`, `rank` or `geo`).",
    run: (context) => {
        if (context.maskIndexFields === undefined) {
            return [];
        }

        const tablesByName = new Map(context.schema.tables.map((table) => [table.name, table]));

        return context.maskIndexFields
            .filter((call) => call.source === "literal")
            .flatMap((call) => {
                const declared = new Set(call.declared.map((entry) => declarationKey(entry.table, entry.kind, entry.name)));

                return [...new Set(call.tables)].flatMap((tableName) => {
                    const undeclared = undeclaredIndexes(tablesByName.get(tableName), declared);

                    return undeclared.length === 0 ? [] : [toFinding(maskIndexFieldsUndeclared, call, tableName, undeclared)];
                });
            });
    },
    source: "static",
    title: "Masked table has indexes missing from the mask() indexFields override",
};

export default maskIndexFieldsUndeclared;
