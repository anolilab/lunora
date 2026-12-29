import type { CallExpression, Project } from "ts-morph";

import type { MaskStrategyIR } from "../../ir";
import { forEachMaskColumn, maskCallSites, strategyOf } from "./internal/mask-call";

/**
 * Extract `{ column, line, strategy, table }` rows for masked columns declared
 * by one `mask(policies)` call whose strategy is a statically-known literal
 * (`"hash"`/`"redact"`) — a `MaskFn`/non-literal strategy ({@link strategyOf}
 * returning `"custom"`) carries no lint-relevant signal and is skipped. The
 * line is the masked column's property, not the enclosing `mask(...)` call, so
 * the lint can point at the exact offending strategy when a policy declares
 * several columns.
 */
const extractMaskStrategyRows = (maskCall: CallExpression, exportName: string, relativePath: string): MaskStrategyIR[] => {
    const rows: MaskStrategyIR[] = [];

    forEachMaskColumn(maskCall, (table, column, columnProperty) => {
        const strategy = strategyOf(columnProperty);

        if (strategy !== "custom") {
            rows.push({ column, exportName, file: relativePath, line: columnProperty.getStartLineNumber(), strategy, table });
        }
    });

    return rows;
};

/**
 * Discover every masked column across the project's `.use(mask(...))` chains
 * whose strategy is a statically-known literal (`"hash"`/`"redact"`) — the
 * `mask_weak_hash_strategy_on_pii` lint input. Walks the same builder chains as
 * `discoverMaskProcedures`/`discoverMaskMetadata`, but — unlike
 * `discoverMaskMetadata` (app-wide, deduped by `(table, column)`, first
 * declaration wins) — records one row per declaration site (file + line +
 * enclosing export), undeduped, so the PII lint can point at the exact
 * `mask(...)` call site. A bare-factory procedure has no builder chain and so
 * never masks.
 */
const discoverMaskStrategies = (project: Project, lunoraDirectory: string): MaskStrategyIR[] => {
    const rows: MaskStrategyIR[] = [];

    for (const { exportName, file, maskCall } of maskCallSites(project, lunoraDirectory)) {
        rows.push(...extractMaskStrategyRows(maskCall, exportName, file));
    }

    return rows;
};

export default discoverMaskStrategies;
