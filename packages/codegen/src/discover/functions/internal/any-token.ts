/**
 * A standalone `any` type token. The lookahead excludes a property key named `any`
 * (`{ any?: T }`): a key is followed by `:` / `?:`, a real `any` type never is.
 */
const ANY_TOKEN_RE = /\bany\b(?!\s*(?:\?\s*)?:)/u;

/**
 * String / template literal type spans in a rendered type.
 */
const STRING_LITERAL_SPAN_RE = /"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`/gu;

/**
 * True when a rendered type is `any`-degraded: the checker fell back to `any` somewhere inside it,
 * typical for a stand-alone fixture without tsconfig wiring. String-literal type members are data,
 * so they are stripped first (`kind: "any"` must not trip it). Callers emit `unknown` instead.
 */
const isAnyDegraded = (rendered: string): boolean => ANY_TOKEN_RE.test(rendered.replaceAll(STRING_LITERAL_SPAN_RE, ""));

export default isAnyDegraded;
