import { describe, expect, it } from "vitest";

import { utf8ByteLength } from "../src/estimate-bytes";

const encoder = new TextEncoder();
const expected = (text: string): number => encoder.encode(text).length;

describe("utf8ByteLength", () => {
    it.each([
        ["empty", ""],
        ["ascii", "plain ascii"],
        ["two-byte", "café ñ"],
        ["three-byte", "日本語のテキスト"],
        ["surrogate pair", "a😀b🎉"],
        ["lone high surrogate", "x\uD800y"],
        ["lone low surrogate", "x\uDC00y"],
        ["high surrogate before a non-low", "\uD83Dabc"],
        ["trailing lone high surrogate", "abc\uD83D"],
    ])("matches TextEncoder for %s", (_label, text) => {
        expect.assertions(1);
        expect(utf8ByteLength(text)).toBe(expected(text));
    });

    it("matches TextEncoder across an internal chunk boundary", () => {
        expect.assertions(4);

        // A string far past any scratch buffer, with 4-byte pairs, 3-byte and 2-byte characters landing on every
        // alignment, so a pair split between two chunks would show as a miscount.
        for (let offset = 0; offset < 4; offset += 1) {
            const text = `${"x".repeat(offset)}${"😀日é".repeat(20_000)}`;

            expect(utf8ByteLength(text)).toBe(expected(text));
        }
    });

    it("counts a lone surrogate at a chunk boundary as U+FFFD", () => {
        expect.assertions(2);

        const text = `${"a".repeat(16_383)}\uD800${"b".repeat(10)}`;

        expect(utf8ByteLength(text)).toBe(expected(text));
        expect(utf8ByteLength(`${"a".repeat(16_382)}😀😀`)).toBe(expected(`${"a".repeat(16_382)}😀😀`));
    });
});
