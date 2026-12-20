/**
 * The renames a schema DECLARES (`.renamedFrom("old")` on a table or a column), as the runtime provisioners read them.
 *
 * Declared only: nothing here pairs a missing name with a new one by similarity, because a wrong guess drops data. A
 * hint also has to be actionable to count: one that names the field's own name, or a field the table still declares, is
 * ignored here and refused by `defineSchema` before it gets this far.
 */
import type { TableDefinitionLike, ValidatorLike } from "./schema-types";

/** The `.renamedFrom()` a column declares, on the validator or on the `v.optional(...)` it wraps. */
const columnRenameSource = (validator: ValidatorLike): string | undefined =>
    validator._meta?.column?.renamedFrom ?? (validator._meta?.inner === undefined ? undefined : columnRenameSource(validator._meta.inner));

/** Every `[column, previous name]` a table declares, in column order. */
const declaredColumnRenames = (definition: TableDefinitionLike): ReadonlyArray<readonly [column: string, source: string]> => {
    const renames: (readonly [string, string])[] = [];

    for (const [column, validator] of Object.entries(definition.shape)) {
        const source = columnRenameSource(validator);

        if (source !== undefined && source !== column && !(source in definition.shape)) {
            renames.push([column, source]);
        }
    }

    return renames;
};

export default declaredColumnRenames;
