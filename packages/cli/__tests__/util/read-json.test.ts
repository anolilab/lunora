import { describe, expect, it } from "vitest";

import readJson from "../../src/util/read-json";
import { HOSTILE_BODY, TERMINAL_CONTROL } from "../helpers/terminal-control";

describe(readJson, () => {
    it("returns the parsed body of a JSON answer", async () => {
        expect.assertions(1);

        await expect(readJson(new Response('{"ok":true}'), "the answer")).resolves.toStrictEqual({ ok: true });
    });

    it("fails a body that is not JSON with a message that names it and quotes none of it", async () => {
        expect.assertions(3);

        // The platform's own parse error quotes the body raw: that is what reached the terminal before.
        await expect(new Response(HOSTILE_BODY).json()).rejects.toThrow(TERMINAL_CONTROL);

        const failure = await readJson(new Response(HOSTILE_BODY), "the worker's answer").then(
            () => undefined,
            (error_: unknown) => error_ as Error,
        );

        expect(failure).toBeInstanceOf(SyntaxError);
        expect(failure?.message).toBe("the worker's answer is not JSON");
    });

    it("rethrows a failure that is not a parse error unchanged", async () => {
        expect.assertions(1);

        const broken = new TypeError("terminated");

        await expect(
            readJson(
                {
                    json: async () => {
                        throw broken;
                    },
                },
                "the answer",
            ),
        ).rejects.toBe(broken);
    });
});
