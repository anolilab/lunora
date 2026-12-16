import emit from "../../finding";
import type { Lint } from "../../types";

/**
 * Flags a schema that never opted into `.rls("required")` while public
 * procedures read or write its tables without `.use(rls(...))`.
 *
 * Without the mode, RLS is opt-in per procedure: a public procedure that forgets
 * the middleware gets the raw `ctx.db` and every row in the tables it touches,
 * and nothing fails. `.rls("required")` turns that into a refusal (the generated
 * `ctx.db` throws `RLS_REQUIRED` for any non-`.public()` table a procedure
 * reaches without a policy), so a forgotten `rls()` is caught on first call
 * instead of in an audit.
 *
 * `rls_uncovered_table` already flags a procedure that skips a table some other
 * procedure gates; this lint is the schema-level nudge for tables no procedure
 * gates at all. One finding per schema, naming every such table, so an app is
 * told once rather than per procedure.
 *
 * **Scope**: public procedures only (a client cannot call an internal one, so a
 * forgotten rls() there serves no caller; the mode refuses it all the same) whose
 * builder chain the feeder could read to its root (not `rlsUnresolved`), and
 * declared tables that are neither `.public()` (already an explicit opt-out) nor
 * a component's internal bookkeeping table. Runs only when the codegen feeder
 * supplied `context.rlsProcedures`.
 */
const rlsNotRequired: Lint = {
    categories: ["SECURITY"],
    description:
        'The schema does not use `.rls("required")`, and public procedures reach its tables without `.use(rls(...))`. A procedure that forgets the middleware reads and writes every row, and nothing reports it.',
    facing: "EXTERNAL",
    level: "WARN",
    name: "rls_not_required",
    remediation:
        'Chain `.rls("required")` onto `defineSchema(...)` so `ctx.db` refuses any table a procedure reaches without a policy. Before turning it on, give every procedure that reaches a listed table a `.use(rls(...))` step with policies for it, or mark the table `.public()` if its rows are meant for anyone. The mode refuses internal procedures, crons and actions too, so moving the work to `internalQuery` / `internalMutation` / `internalAction` does not get around it.',
    run: (context) => {
        if (context.rlsProcedures === undefined || context.schema.rlsMode === "required") {
            return [];
        }

        const guardable = new Set(
            context.schema.tables.filter((table) => table.isPublic !== true && table.componentInternal !== true).map((table) => table.name),
        );
        const reached = new Map<string, Set<string>>();

        for (const procedure of context.rlsProcedures) {
            // An unresolved chain may well carry rls() through its imported builder: not proof of a gap.
            if (procedure.usesRls || procedure.rlsUnresolved === true || procedure.visibility === "internal") {
                continue;
            }

            for (const table of [...procedure.tablesRead, ...procedure.tablesWritten]) {
                if (guardable.has(table)) {
                    const procedures = reached.get(table) ?? new Set<string>();

                    procedures.add(`${procedure.file}:${procedure.exportName}`);
                    reached.set(table, procedures);
                }
            }
        }

        if (reached.size === 0) {
            return [];
        }

        const tables = [...reached.keys()].toSorted((left, right) => left.localeCompare(right));

        return [
            emit(rlsNotRequired, {
                cacheKey: "rls_not_required",
                detail: `The schema is not \`.rls("required")\`, and public procedures without \`.use(rls(...))\` reach ${tables.map((table) => `\`${table}\``).join(", ")}. A forgotten rls() there serves every row instead of failing.`,
                metadata: {
                    procedures: Object.fromEntries(
                        tables.map((table) => [table, [...(reached.get(table) ?? [])].toSorted((left, right) => left.localeCompare(right))]),
                    ),
                    tables,
                },
            }),
        ];
    },
    source: "static",
    title: "Schema does not require RLS",
};

export default rlsNotRequired;
