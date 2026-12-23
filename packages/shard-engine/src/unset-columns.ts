import { validatorAcceptsNull } from "../../../shared/accepts-null";
import { hasTransform } from "./relations";
import type { TableDefinitionLike, ValidatorLike } from "./schema-types";

/**
 * Does a SQL NULL in this column mean the field is ABSENT? True for a `v.optional` column whose type does not admit
 * `null`: its value is `T | undefined`, and a `.global()` table keeps real columns, so an unset field there is NULL.
 *
 * A column whose type admits `null` keeps it: SQL has one value for both answers, and reading it as `null` never
 * loses one a caller wrote. A `v.from(schema)` column counts as not admitting it, since what an external schema
 * accepts cannot be told without running it.
 */
const nullMeansAbsent = (validator: ValidatorLike): boolean => validator.kind === "optional" && !validatorAcceptsNull(validator);

/** Whether an external schema in the column takes a `null`, found by running it on one. */
const externalSchemaAcceptsNull = (validator: ValidatorLike): boolean => {
    if (!hasTransform(validator) || validator.parse === undefined) {
        return false;
    }

    try {
        // eslint-disable-next-line unicorn/no-null -- the value under test
        validator.parse(null);

        return true;
    } catch {
        return false;
    }
};

const unsetOnNullCache = new WeakMap<TableDefinitionLike, ReadonlySet<string>>();

/**
 * The columns of a table that a patch of `null` removes: those that cannot hold a `null`. A document keeps `null` and
 * absent apart, so a shard table also stores the `null` an external schema accepts; a `.global()` table cannot.
 */
const unsetOnNullColumns = (definition: TableDefinitionLike): ReadonlySet<string> => {
    let columns = unsetOnNullCache.get(definition);

    if (columns === undefined) {
        const isGlobal = definition.shardMode?.kind === "global";

        columns = new Set(
            Object.entries(definition.shape)
                .filter(([, validator]) => nullMeansAbsent(validator) && (isGlobal || !externalSchemaAcceptsNull(validator)))
                .map(([field]) => field),
        );
        unsetOnNullCache.set(definition, columns);
    }

    return columns;
};

/**
 * Remove from `row`, the result of merging `patch`, each field the patch set to `null` that is in `unsetOnNull`. The
 * key is deleted, not set to `undefined`: a removed column is told apart by its absence.
 */
const removeUnsetColumns = (unsetOnNull: ReadonlySet<string> | undefined, patch: Record<string, unknown>, row: Record<string, unknown>): void => {
    for (const field of Object.keys(patch)) {
        if (row[field] === null && unsetOnNull?.has(field) === true) {
            Reflect.deleteProperty(row, field);
        }
    }
};

export { nullMeansAbsent, removeUnsetColumns, unsetOnNullColumns };
