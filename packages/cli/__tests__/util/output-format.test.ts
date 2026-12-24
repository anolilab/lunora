import { afterEach, describe, expect, it, vi } from "vitest";

import { printJson } from "../../src/util/output-format";
import { JSON_RAW_CONTROL } from "../helpers/terminal-control";

const captureStdout = (run: () => void): string => {
    const chunks: string[] = [];

    vi.spyOn(process.stdout, "write").mockImplementation((chunk: string | Uint8Array) => {
        chunks.push(String(chunk));

        return true;
    });
    run();

    return chunks.join("");
};

describe(printJson, () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it("writes a plain result as indented JSON with a trailing newline", () => {
        expect.assertions(1);

        const result = { code: 0, data: { name: "plain" } };

        expect(
            captureStdout(() => {
                printJson(result);
            }),
        ).toBe(`${JSON.stringify(result, undefined, 2)}\n`);
    });

    it("escapes the C1 and BIDI controls a remote value carries, and the document still parses back to it", () => {
        expect.assertions(3);

        const result = { code: 1, error: "worker said \u009B2J\u202Egnp.exe" };
        const written = captureStdout(() => {
            printJson(result);
        });

        // The control: plain `JSON.stringify` leaves these raw on the terminal.
        expect(JSON.stringify(result)).toMatch(JSON_RAW_CONTROL);
        expect(written).not.toMatch(JSON_RAW_CONTROL);
        expect(JSON.parse(written)).toStrictEqual(result);
    });
});
