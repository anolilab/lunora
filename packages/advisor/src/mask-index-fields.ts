/**
 * One `.use(mask(policies, options))` call, reduced to the facts the
 * `mask_index_fields_undeclared` lint needs: which tables the policy masks and
 * what the call's `indexFields` override declares. Produced by the codegen
 * feeder; runtime callers don't supply it, so the lint finds nothing there.
 */
export interface AdvisorMaskIndexFields {
    /**
     * The index declarations the call's `indexFields` option lists, one row per
     * `(table, kind, name)`. Only read when {@link AdvisorMaskIndexFields.source}
     * is `"literal"`; empty otherwise.
     */
    declared: ReadonlyArray<{ kind: "geo" | "index" | "rank"; name: string; table: string }>;
    /** The exported binding name of the procedure whose builder chain carries the `mask(...)` call. */
    exportName: string;
    /** Source file relative to the lunora dir, no extension. */
    file: string;
    /** 1-based line of the `mask(...)` call. */
    line: number;

    /**
     * How the call supplies `indexFields`:
     *
     * - `"absent"`: no options argument, or an options literal with no `indexFields` key; `mask()` derives the map, so the lint is silent.
     * - `"schema"`: `indexFields: indexFieldsFromSchema(...)`, complete by construction; silent.
     * - `"literal"`: a hand-written override; {@link AdvisorMaskIndexFields.declared} lists it, and the lint compares it to the schema.
     * - `"unknown"`: an identifier, shorthand, spread, computed key or any other expression the feeder cannot read; the lint stays silent rather than guess.
     */
    source: "absent" | "literal" | "schema" | "unknown";
    /** The tables the policy masks, read from its object-literal keys. Empty when the policy is not statically readable. */
    tables: ReadonlyArray<string>;
}
