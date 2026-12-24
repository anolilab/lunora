/**
 * The one terminal-display sanitizer for text the CLI and the dev tooling did
 * not write themselves.
 *
 * Registry output is attacker-supplied the moment `--source` or `--from` points
 * somewhere hostile: catalog entries, manifest fields, serialized binding/env
 * values, the file bodies `view` prints, and the error messages that echo any of
 * them back. Log lines are too: a `ctx.log` message carries whatever the app
 * interpolated into it, often end-user input, and `lunora logs`, `lunora dev`
 * and the Vite/Rspack plugins print it to the developer's or operator's
 * terminal. Every value passed through here loses two classes of character.
 *
 * C0/C1 controls, because ESC (and the 8-bit C1 CSI/OSC introducers some
 * terminals honour on their own) lead in ANSI/OSC sequences: they repaint the
 * screen, hide text, retitle the window, or write the clipboard (OSC 52).
 *
 * BIDI embedding / override / isolate (U+202A–U+202E, U+2066–U+2069), because
 * they reorder a rendered line — the trojan-source vector that makes a plan line
 * read as one thing and apply as another.
 *
 * TAB is deliberately kept: it is real indentation in the source listing `view`
 * prints and in logged text, and it spoofs nothing. LF is not: every call site
 * renders one value into one line (multi-line output is split into lines before
 * it gets here), so an untrusted newline does not wrap a line — it forges a new
 * one, which is how a manifest field prints its own "✔ applied" or a log message
 * prints a fake row.
 *
 * It sits in `shared/` beside `log-fields.ts` for the same reason: the dev log
 * formatter in `@lunora/config` is dependency-free and inlines its helpers, and
 * `@lunora/cli` sanitizes its own output with the same regex. Exporting it from
 * `@lunora/config` instead would make one regex part of that package's public
 * API. Two private copies had already drifted once (one stripped TAB, the other
 * did not), which is how the BIDI range went missing.
 */
// eslint-disable-next-line no-control-regex -- the C0/C1 range minus TAB is exactly what must not reach the terminal
const DISPLAY_UNSAFE_CHARS = /[\u0000-\u0008\u000A-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069]/gu;

/**
 * The part of {@link DISPLAY_UNSAFE_CHARS} that `JSON.stringify` passes through
 * raw: it escapes U+0000–U+001F but not DEL, the C1 range or the BIDI controls.
 */
const JSON_UNESCAPED_UNSAFE_CHARS = /[\u007F-\u009F\u202A-\u202E\u2066-\u2069]/gu;

/**
 * Strip everything that could repaint or reorder the line this value is rendered on.
 *
 * Takes any value and stringifies it the way a template literal would: remote fields
 * reach here cast from JSON rather than checked, and a field that arrives as a number
 * or an object must still print instead of throwing halfway through a listing.
 */
export const displaySafe = (value: unknown): string => String(value).replaceAll(DISPLAY_UNSAFE_CHARS, "");

/**
 * `JSON.stringify` for a line printed to a terminal (`--ndjson`): the controls it
 * leaves raw are written as `\uXXXX` escapes instead, which parse back to the
 * same value, so the output stays lossless for `jq` and inert on a TTY.
 *
 * `space` indents like `JSON.stringify`'s: the newlines it adds are the
 * serializer's own, and every newline inside a string value stays escaped.
 */
export const displaySafeJson = (value: unknown, space?: number): string =>
    // `JSON.stringify` returns undefined for undefined; print it as a template literal would.
    (JSON.stringify(value, undefined, space) ?? "undefined").replaceAll(
        JSON_UNESCAPED_UNSAFE_CHARS,
        (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`,
    );
