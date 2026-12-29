import type { ErrorBody } from "../../src/index";

/**
 * One value for every optional field of the client-facing error envelope, shared by the guards that read
 * each transport's answer. Keyed by `keyof ErrorBody`, so a field added to the envelope fails the type check of
 * every guard until it has a value here, and then fails each transport that does not carry it.
 */
type OptionalKey = Exclude<keyof ErrorBody, "code" | "message">;

const FIELDS: { [Key in OptionalKey]-?: NonNullable<ErrorBody[Key]> } = {
    committed: true,
    data: { retryAfterMs: 1500 },
    docsUrl: "https://docs.example.test/errors#conflict",
    hint: "Re-read the row and retry.",
    why: "The row moved while the handler ran.",
};

const KEYS = Object.keys(FIELDS) as OptionalKey[];

/** The error a handler throws: a coded `LunoraError` carrying every field, with the `committed` marker a write failure sets. */
const failureOf = <E extends Error>(
    ErrorClass: new (code: string, message: string, options: { data?: unknown; docsUrl?: string; hint?: ErrorBody["hint"]; why?: string }) => E,
): E =>
    Object.assign(new ErrorClass("CONFLICT", "stale", { data: FIELDS.data, docsUrl: FIELDS.docsUrl, hint: FIELDS.hint, why: FIELDS.why }), {
        committed: FIELDS.committed,
    });

export type { OptionalKey };
export { failureOf, FIELDS, KEYS };
