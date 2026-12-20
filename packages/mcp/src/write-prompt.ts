/**
 * The text a person reads when a client asks them to approve a write.
 *
 * Everything the calling model controls (function path, argument names and values,
 * shard key, idempotency key) is untrusted here: the model, or text it was shown,
 * chose it, and the client renders this message for a human. Each such value goes
 * through {@link render}, which clips it and escapes what could change how the
 * client draws the line. The fixed wording around it is ours.
 */

/** The write as it is shown: the same fields the digest proposal carries, with sensitive values already masked. */
interface WritePromptInput {
    args: Record<string, unknown>;
    functionPath: string;
    idempotencyKey: string | undefined;
    kind: "action" | "mutation";
    shardKey: string | undefined;
    tool: string;
}

/** Longest displayed value, in code points. Past it the value is cut and the cut is stated. */
const MAX_VALUE_CHARS = 160;

/** Longest displayed argument name or function path, in code points. */
const MAX_LABEL_CHARS = 80;

/** Most arguments listed. Past it the rest are counted, not shown. */
const MAX_ARGS_SHOWN = 12;

/**
 * What is escaped as `\uXXXX`: control, format (bidi overrides, zero-width), separator
 * (other than a plain space), private-use and unassigned characters, which can hide or
 * reorder text; the default-ignorable code points (the grapheme joiner, the variation
 * selectors and the Hangul fillers draw nothing or blank); and the characters Markdown or
 * HTML renderers act on, which could turn a value into a tag, emphasis, code or (the
 * parentheses) the target of a link or image. Other combining marks stay literal because
 * they are real text in many scripts, and a value is cut to {@link MAX_VALUE_CHARS}
 * anyway. Brackets stay literal: JSON arrays are everywhere in an argument list, and
 * `[text]` without a `(target)` renders as plain text. So do `_` and bare URLs: escaping
 * `_` would garble every snake_case tool and argument name, and a link the client
 * autolinks still needs a click from the person.
 */
const ESCAPED = /[\p{C}\p{Default_Ignorable_Code_Point}\p{Z}<>&`*~()]/gu;

const BACKSLASH = String.fromCodePoint(0x5c);

/** One matched code point as `\uXXXX` per UTF-16 unit, so an astral character shows as its surrogate pair. */
const escapeChar = (character: string): string => {
    if (character === " ") {
        return character;
    }

    const code = character.codePointAt(0) ?? 0;
    // Above the BMP, the surrogate pair a UTF-16 reader would see.
    const offset = code - 0x1_00_00;
    const units = code > 0xff_ff ? [0xd8_00 + Math.floor(offset / 0x4_00), 0xdc_00 + (offset % 0x4_00)] : [code];

    return units.map((unit) => `${BACKSLASH}u${unit.toString(16).padStart(4, "0")}`).join("");
};

/** The first `max` code points of `text`, and how many it has in all. */
const clip = (text: string, max: number): { shown: string; total: number } => {
    let shown = "";
    let total = 0;

    for (const point of text) {
        if (total < max) {
            shown += point;
        }

        total += 1;
    }

    return { shown, total };
};

/** `value` as one escaped JSON line, cut to `max` code points with the cut stated; `cut` says whether it was. */
const render = (value: unknown, max: number): { cut: boolean; text: string } => {
    let text: string;

    try {
        // JSON.stringify already escapes quotes, backslashes and newlines, so a value cannot close its own quotes or start a new line.
        // `undefined` and functions have no JSON text, which the type does not admit.
        const json = JSON.stringify(value) as string | undefined;

        text = json ?? "undefined";
    } catch {
        text = "[not displayable]";
    }

    const { shown, total } = clip(text, max);
    const escaped = shown.replaceAll(ESCAPED, escapeChar);

    return total > max ? { cut: true, text: `${escaped} [+${String(total - max)} chars not shown]` } : { cut: false, text: escaped };
};

/** The size of a value, so a human sees "an array of 400 rows" even when the rows are cut. */
const sizeOf = (value: unknown): string => {
    if (Array.isArray(value)) {
        return `array of ${String(value.length)}`;
    }

    if (typeof value === "string") {
        return `string of ${String(value.length)} chars`;
    }

    if (typeof value === "object" && value !== null) {
        return `object with ${String(Object.keys(value).length)} keys`;
    }

    return typeof value;
};

const OPERATION: Record<WritePromptInput["kind"], string> = {
    action: "ACTION — may call external services (send mail, charge a card, call a third party)",
    mutation: "MUTATION — changes or deletes stored data",
};

/**
 * The approval prompt for one write. Bounded: at most {@link MAX_ARGS_SHOWN}
 * arguments of {@link MAX_VALUE_CHARS} characters each, and what is cut is counted,
 * never dropped silently.
 */
const renderWritePrompt = (write: WritePromptInput): string => {
    const names = Object.keys(write.args);
    let partial = names.length > MAX_ARGS_SHOWN;
    const show = (value: unknown, max: number): string => {
        const { cut, text } = render(value, max);

        partial ||= cut;

        return text;
    };
    const lines = [
        "An AI agent asks to run a write on your Lunora deployment.",
        `[DESTRUCTIVE] ${OPERATION[write.kind]}`,
        `Tool: ${show(write.tool, MAX_LABEL_CHARS)}`,
        `Function: ${show(write.functionPath, MAX_LABEL_CHARS)}`,
        `Shard key: ${write.shardKey === undefined ? "none" : show(write.shardKey, MAX_LABEL_CHARS)}`,
        `Idempotency key: ${write.idempotencyKey === undefined ? "none" : show(write.idempotencyKey, MAX_LABEL_CHARS)}`,
        `Arguments: ${String(names.length)}`,
        ...names
            .slice(0, MAX_ARGS_SHOWN)
            .map((name) => `- ${show(name, MAX_LABEL_CHARS)} (${sizeOf(write.args[name])}): ${show(write.args[name], MAX_VALUE_CHARS)}`),
    ];

    if (names.length > MAX_ARGS_SHOWN) {
        lines.push(`[+${String(names.length - MAX_ARGS_SHOWN)} more arguments not shown]`);
    }

    // The write runs with the whole value, so a partial view must say so where the person decides.
    if (partial) {
        lines.push("PARTIAL VIEW: the write runs with the full arguments, including what is not shown above. Decline if you cannot judge it from this.");
    }

    lines.push("Accept to run this write once. Decline or cancel to run nothing.");

    return lines.join("\n");
};

export type { WritePromptInput };
export { renderWritePrompt };
