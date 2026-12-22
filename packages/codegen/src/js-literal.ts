import { LunoraError } from "@lunora/errors";

/**
 * `<` is escaped so a literal can never spell `</script>` or `<!--` if a
 * generated module is ever inlined into an HTML page; U+2028/U+2029 because
 * they end a line in a string literal for parsers older than ES2019.
 */
const UNSAFE_IN_SOURCE_RE = /[<\u2028\u2029]/gu;

/**
 * Render a value as a JS/TS literal for generated source. Every value codegen
 * splices into emitted code goes through here, so the escaping is decided in
 * one place. The output still evaluates to exactly `value`.
 */
const toJsLiteral = (value: unknown): string => {
    // JSON has no `undefined`, but source does: an optional field the emitter passes through stays `undefined`.
    if (value === undefined) {
        return "undefined";
    }

    const json = JSON.stringify(value) as string | undefined;

    if (json === undefined) {
        throw new LunoraError("INTERNAL", `@lunora/codegen: cannot render a ${typeof value} as a source literal`);
    }

    return json.replaceAll(UNSAFE_IN_SOURCE_RE, (character) => String.raw`\u${(character.codePointAt(0) ?? 0).toString(16).padStart(4, "0")}`);
};

export default toJsLiteral;
