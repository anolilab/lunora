import type { JsonSchema, SchemaNodeReader, SchemaSide } from "@lunora/values";
import { acceptsAbsent, jsonSchemaFromNode, objectSchemaFromNodes } from "@lunora/values";

import type { ValidatorIR } from "./ir";

/** A bigint literal as the IR records its source text — digits with the `n` suffix, optionally signed. */
const BIGINT_LITERAL = /^-?\d+n$/u;

/**
 * Render a `v.literal(...)` value as a JSON Schema `const`. The IR carries the
 * literal as verbatim source text (`"admin"`, `42`, `true`, `null`, `5n`), so
 * parse it back to a JSON value; a bigint literal is carried as its decimal
 * string, matching both the runtime reader and the `bigint` scalar node.
 */
const literalConst = (literalValue: string | undefined): JsonSchema => {
    if (literalValue === undefined) {
        return {};
    }

    const trimmed = literalValue.trim();

    if (trimmed === "true") {
        return { const: true };
    }

    if (trimmed === "false") {
        return { const: false };
    }

    if (trimmed === "null") {
        // eslint-disable-next-line unicorn/no-null -- a `v.literal(null)` must serialize to a JSON Schema `const: null`
        return { const: null, type: "null" };
    }

    if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
        // Double-quoted literals are canonical JSON (see `parse-validator`), so
        // decode escapes (`\"`, `\n`, `\uXXXX`, …) rather than naively slicing
        // the quotes off and leaving the backslashes in the const value.
        try {
            return { const: JSON.parse(trimmed) as string, type: "string" };
        } catch {
            return { const: trimmed.slice(1, -1), type: "string" };
        }
    }

    if (trimmed.startsWith("'") && trimmed.endsWith("'")) {
        return { const: trimmed.slice(1, -1), type: "string" };
    }

    // A bigint literal reaches here as its SOURCE text (`5n`), which is not a
    // number and not JSON — it used to fall through to `{ const: "5n" }`, a
    // third spelling of a value the runtime reader emits as `{ const: "5" }`
    // and the `bigint` scalar as an int64 string. One carrier for all three.
    if (BIGINT_LITERAL.test(trimmed)) {
        return { const: trimmed.slice(0, -1), format: "int64", type: "string" };
    }

    const asNumber = Number(trimmed);

    if (!Number.isNaN(asNumber)) {
        return { const: asNumber };
    }

    return { const: trimmed };
};

/**
 * The {@link SchemaNodeReader} over codegen {@link ValidatorIR} (parsed from the
 * schema/handler AST). Children are plain IR fields rather than runtime `_meta`,
 * and the IR carries no runtime metadata, so `.check()`/`.meta()` constraint
 * fragments are always absent (`constraints` → `undefined`). A `literal`'s `const`
 * is parsed from the verbatim source text the IR records (see {@link literalConst}),
 * not a live value. Whether a `v.from(...)` takes its field absent is what the
 * checker saw in the schema's declared input/output types. Plugging this reader
 * into the shared {@link jsonSchemaFromNode} core keeps the dialect (Draft 2020-12 / OpenAPI 3.1) identical to
 * `@lunora/values`' `toJsonSchema` by construction.
 */
const irReader: SchemaNodeReader<ValidatorIR> = {
    constraints: () => undefined,
    fromAcceptsAbsent: (validator, side) => (side === "input" ? validator.inputAcceptsUndefined : validator.acceptsUndefined) === true,
    inner: (validator) => validator.inner,
    isNullable: (validator) => validator.column?.notNull === false,
    keyChild: (validator) => validator.keyType,
    // `ValidatorIR.kind` is a loose `string` (build-time AST); narrow it to the
    // shared reader's `ValidatorKind`. Unknown kinds fall through the mapper's
    // `default` branch to an empty schema, exactly as before.
    //
    // An object whose field map was built at runtime is an object with unknown keys: a record with no value schema is the
    // open object that says so, where `object` would describe it as having no properties at all.
    kind: (validator) => (validator.unresolvedShape === true ? "record" : (validator.kind as ReturnType<SchemaNodeReader<ValidatorIR>["kind"]>)),
    literalSchema: (validator) => literalConst(validator.literalValue),
    members: (validator) => validator.members ?? [],
    sensitive: (validator) => validator.sensitive === true,
    shape: (validator) => validator.shape ?? {},
    tableName: (validator) => validator.tableName,
    valueChild: (validator) => validator.valueType,
};

/**
 * Convert a codegen {@link ValidatorIR} into a JSON Schema node. A thin wrapper
 * over the shared {@link jsonSchemaFromNode} core (from `@lunora/values`) with the
 * IR-backed {@link irReader}, so the kind→schema mapping is the *same* algorithm
 * `@lunora/values`' `toJsonSchema` runs — codegen never instantiates the runtime
 * `v.*` objects, it only holds the reflected IR. Shared by the OpenAPI and
 * OpenRPC emitters so both surfaces speak one JSON Schema dialect. `side` is
 * `input` for what a caller sends and `output` for what a response carries.
 */
const validatorIrToJsonSchema = (validator: ValidatorIR, side: SchemaSide): JsonSchema => jsonSchemaFromNode(validator, irReader, side);

/** Build `{ type: "object", properties, required }` from an IR shape (mirrors `@lunora/values`' object mapping). */
const objectSchema = (shape: Record<string, ValidatorIR>, side: SchemaSide): JsonSchema => objectSchemaFromNodes(shape, irReader, side);

/**
 * {@link irReader}, with one narrowing the api emitter needs and JSON Schema does
 * not: an expression the AST→IR step could NOT resolve to a concrete validator is
 * recorded as `{ kind: "any", sourceText: "<expression>" }`, and that is not a
 * `v.any()` — the validator it stands for may well be required. Reporting it as
 * `from` (the kind for a foreign validator; with no checker-read acceptance on
 * the node, {@link irReader} answers "required" on both sides) keeps it
 * out of the absent-tolerant set, so an unreadable validator emits a REQUIRED
 * key instead of letting callers omit an argument the runtime then rejects.
 * `compile-validator` declines the same nodes on the same grounds.
 *
 * JSON Schema keeps the plain {@link irReader}: its `required` list has always
 * been the lenient side of this call (a spec that requires a field the server
 * does not cannot be satisfied by a generated client), and it describes rather
 * than type-checks.
 */
const emitOptionalityReader: SchemaNodeReader<ValidatorIR> = {
    ...irReader,
    kind: (validator) => (validator.sourceText === undefined ? irReader.kind(validator) : "from"),
};

/**
 * True when the runtime parser accepts this IR node's field ABSENT — the single
 * optionality rule the api emitter renders `key?: T` from.
 *
 * The same `@lunora/values` predicate the JSON Schema `required` list and
 * `Infer`'s `undefined extends …` rule use, read through the IR. Sharing it is
 * the point: `kind === "optional"` alone called `v.any()` (and a `v.union(...)`
 * with an `any`/optional member) a required key, while `.input({ data: v.any() })`
 * parses an absent `data` happily and `Infer` types it optional — so a handler's
 * own `args` did not typecheck against the `_generated/api.ts` reference for a
 * procedure declaring the identical validator (issue #688).
 *
 * `side` matters only under a `v.from(...)` whose schema defaults: a caller may
 * omit it (`input`), a reader always gets it back (`output`).
 * @returns `true` when an absent value parses.
 */
const acceptsAbsentIr = (validator: ValidatorIR, side: SchemaSide): boolean => acceptsAbsent(validator, emitOptionalityReader, side);

/**
 * The machine-readable `LunoraError` codes Lunora emits on the RPC + REST
 * surfaces, enumerated from `@lunora/server`'s `CODE_STATUS` map plus the
 * runtime/DO dispatch codes (`FUNCTION_NOT_FOUND`, `PAYLOAD_TOO_LARGE`,
 * `METHOD_NOT_ALLOWED`, the `*_NOT_CONFIGURED` admin gates, …). The list documents
 * the contract; clients switch on `error.code`. Sorted, except that new members are
 * appended: the OpenRPC emitter derives each error's number from its position.
 */
const LUNORA_ERROR_CODES: ReadonlyArray<string> = [
    "BAD_REQUEST",
    "CONFLICT",
    "COUNT_RLS_UNSUPPORTED",
    "FORBIDDEN",
    "FUNCTION_NOT_FOUND",
    "INTERNAL",
    "INTERNAL_SERVER_ERROR",
    "METHOD_NOT_ALLOWED",
    "NOT_FOUND",
    "NOT_IMPLEMENTED",
    "PAYLOAD_TOO_LARGE",
    "TOO_MANY_REQUESTS",
    "UNAUTHORIZED",
    "UNPROCESSABLE",
    "VALIDATION_ERROR",
    "UNIQUE_INDEX_DUPLICATES",
    "INVALID_CURSOR",
    "UNSUPPORTED_MEDIA_TYPE",
];

export { acceptsAbsentIr, literalConst, LUNORA_ERROR_CODES, objectSchema, validatorIrToJsonSchema };
