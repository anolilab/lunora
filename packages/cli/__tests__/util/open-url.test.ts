import { describe, expect, it } from "vitest";

import { escapeForCmd } from "../../src/util/open-url";

describe(escapeForCmd, () => {
    it("keeps an existing percent escape intact", () => {
        expect.assertions(1);

        expect(escapeForCmd("https://x.test/cb?next=a%2Fb")).toBe("https://x.test/cb?next=a%2Fb");
    });

    it("encodes a bare percent and the cmd metacharacters", () => {
        expect.assertions(1);

        expect(escapeForCmd("https://x.test/?a=100%&b=1|2%zz")).toBe("https://x.test/?a=100%25%26b=1%7C2%25zz");
    });
});
