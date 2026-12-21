import { LunoraError } from "@lunora/errors";

import type { RlsMetadataIR, SchemaIR } from "./ir";

/**
 * Fail the build when an `rls(...)` policy names a table the schema does not declare.
 *
 * `rls()` applies a policy to the exact table name it was written for, so one keyed on a name that stopped existing
 * covers nothing. After a `.renamedFrom()` rename the rows live under the new name; a policy still written for the old
 * one filters nothing, and unless the table declares `.rls("required")` the renamed table is then served unfiltered with
 * no error anywhere. This is an error rather than the advisor's warning because the failure is a silent disclosure.
 *
 * It is not re-keyed to the new name on the author's behalf: whether the old policy still describes the renamed table is
 * a security decision the author has to make. Only the literal `table` of a policy codegen can enumerate is read
 * (`discoverRlsMetadata`); a policy list built elsewhere or imported is refused by `rls()` itself on the first request.
 */
const assertRlsPoliciesMatchSchema = (schema: SchemaIR, rlsMetadata: RlsMetadataIR): void => {
    // A skipped extension (already warned about) may own the table the policy names: nothing can be said either way.
    if (schema.unresolvedExtensions === true) {
        return;
    }

    const known = new Set(schema.tables.map((table) => table.name));

    for (const { file, on, procedure, table } of rlsMetadata.policies) {
        // Empty: a `table` that is not a string literal, which cannot be compared.
        if (table === "" || known.has(table)) {
            continue;
        }

        const renamed = schema.tables.find((candidate) => candidate.renamedFrom === table);
        const hint =
            renamed === undefined
                ? " Fix the table name, or delete the policy if the table is gone."
                : ` "${table}" is the previous name of table "${renamed.name}" (\`.renamedFrom("${table}")\`): key the policy on "${renamed.name}" once it is meant to protect it.`;

        throw new LunoraError(
            "RLS_POLICY_UNKNOWN_TABLE",
            `An rls() policy in \`${procedure}\` (${file}) names table "${table}", which the schema does not declare, so its \`${on}\` rule applies to nothing and a table that was meant to be gated would be served without it.${hint}`,
            { status: 422 },
        );
    }
};

export default assertRlsPoliciesMatchSchema;
