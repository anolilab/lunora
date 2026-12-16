import { describe, expect, it } from "vitest";

import shellWord from "../../src/util/shell-word";

describe("shellWord", () => {
    it("leaves a plain secret name unquoted", () => {
        expect.assertions(1);

        expect(shellWord("AUTH_SECRET")).toBe("AUTH_SECRET");
    });

    it("quotes a name with shell syntax so the shell passes it as one argument", () => {
        expect.assertions(1);

        expect(shellWord("KEY$(id)")).toBe("'KEY$(id)'");
    });

    it("escapes a single quote inside the quoted word", () => {
        expect.assertions(1);

        expect(shellWord("it's")).toBe(String.raw`'it'\''s'`);
    });
});
