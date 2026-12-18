import type { Node, Type } from "ts-morph";

import standardTypesSide from "./standard-types-side";

/** Whether `undefined extends type`. An `any` says nothing: it is a checker without tsconfig wiring. */
const admitsUndefined = (type: Type): boolean =>
    type.isUndefined() || type.isUnknown() || type.isVoid() || (type.isUnion() && type.getUnionTypes().some((member) => admitsUndefined(member)));

/**
 * Whether a caller may leave the key out, given its `input` side and the type of the schema declaring it. An input of
 * bare `unknown` does not say: a coercing schema (`z.coerce.number()`) declares it and rejects `undefined`, so the
 * output answers, as the runtime check does by parsing `undefined`.
 */
const inputAdmitsUndefined = (input: Type, schema: Type, at: Node): boolean => {
    if (!input.isUnknown()) {
        return admitsUndefined(input);
    }

    const output = standardTypesSide(schema, at, "output");

    return output === undefined || admitsUndefined(output);
};

export { admitsUndefined, inputAdmitsUndefined };
