import type { Node, Type } from "ts-morph";

/**
 * One side of a Standard Schema's declared `~standard.types`, read off the type
 * of the schema (or of a validator wrapping one); `undefined` when it declares
 * none. `types` is optional in Standard Schema v1, hence the non-nullable step.
 */
const standardTypesSide = (type: Type, at: Node, side: "input" | "output"): Type | undefined =>
    type
        .getProperty("~standard")
        ?.getTypeAtLocation(at)
        .getProperty("types")
        ?.getTypeAtLocation(at)
        .getNonNullableType()
        .getProperty(side)
        ?.getTypeAtLocation(at);

export default standardTypesSide;
