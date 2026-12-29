import { afterEach, describe, expect, it, vi } from "vitest";

import { promptMultiSelect, promptSelect, promptText } from "../src/prompt";

const answers = vi.hoisted(() => {
    return { next: "" };
});

vi.mock(import("node:readline"), () => {
    const createInterface = () => {
        return {
            close: () => undefined,
            question: (_prompt: string, callback: (input: string) => void) => {
                callback(answers.next);
            },
        };
    };

    return { createInterface: createInterface as unknown as typeof import("node:readline").createInterface };
});

const OPTIONS = [
    { label: "Email & password", value: "auth" },
    { label: "Clerk", value: "clerk" },
] as const;

describe("promptSelect (non-interactive)", () => {
    const originalIsTty = process.stdin.isTTY;

    afterEach(() => {
        // Restore the real TTY flag the test runner started with.
        Object.defineProperty(process.stdin, "isTTY", { configurable: true, value: originalIsTty });
    });

    const setTty = (value: boolean): void => {
        Object.defineProperty(process.stdin, "isTTY", { configurable: true, value });
    };

    it("returns the default without reading stdin when not a TTY", async () => {
        expect.assertions(1);

        setTty(false);

        await expect(promptSelect("Pick one", OPTIONS, { default: "clerk" })).resolves.toBe("clerk");
    });

    it("returns undefined when not a TTY and no default is given", async () => {
        expect.assertions(1);

        setTty(false);

        await expect(promptSelect("Pick one", OPTIONS)).resolves.toBeUndefined();
    });

    it("returns the default for an empty option list even on a TTY", async () => {
        expect.assertions(1);

        setTty(true);

        await expect(promptSelect("Pick one", [], { default: "auth" })).resolves.toBe("auth");
    });
});

describe("promptSelect (interactive)", () => {
    const originalIsTty = process.stdin.isTTY;

    afterEach(() => {
        Object.defineProperty(process.stdin, "isTTY", { configurable: true, value: originalIsTty });
    });

    const answerWith = async (answer: string): Promise<string | undefined> => {
        Object.defineProperty(process.stdin, "isTTY", { configurable: true, value: true });
        answers.next = answer;

        return promptSelect("Pick one", [
            { label: "Email", value: "email" },
            { label: "Clerk", value: "clerk" },
            { label: "2fa", value: "twofactor" },
        ]);
    };

    it("takes a whole-number answer as the option index", async () => {
        expect.assertions(1);

        await expect(answerWith("2")).resolves.toBe("clerk");
    });

    it("matches a label that starts with a digit instead of reading the digit as an index", async () => {
        expect.assertions(1);

        await expect(answerWith("2fa")).resolves.toBe("twofactor");
    });
});

describe("promptMultiSelect (non-interactive)", () => {
    const originalIsTty = process.stdin.isTTY;

    afterEach(() => {
        Object.defineProperty(process.stdin, "isTTY", { configurable: true, value: originalIsTty });
    });

    const setTty = (value: boolean): void => {
        Object.defineProperty(process.stdin, "isTTY", { configurable: true, value });
    };

    it("returns the defaults without reading stdin when not a TTY", async () => {
        expect.assertions(1);

        setTty(false);

        await expect(promptMultiSelect("Pick many", OPTIONS, { defaults: ["auth", "clerk"] })).resolves.toStrictEqual(["auth", "clerk"]);
    });

    it("returns an empty array when not a TTY and no defaults are given", async () => {
        expect.assertions(1);

        setTty(false);

        await expect(promptMultiSelect("Pick many", OPTIONS)).resolves.toStrictEqual([]);
    });

    it("returns the defaults for an empty option list even on a TTY", async () => {
        expect.assertions(1);

        setTty(true);

        await expect(promptMultiSelect("Pick many", [], { defaults: ["auth"] })).resolves.toStrictEqual(["auth"]);
    });
});

describe("promptText (non-interactive)", () => {
    const originalIsTty = process.stdin.isTTY;

    afterEach(() => {
        Object.defineProperty(process.stdin, "isTTY", { configurable: true, value: originalIsTty });
    });

    const setTty = (value: boolean): void => {
        Object.defineProperty(process.stdin, "isTTY", { configurable: true, value });
    };

    it("returns the default without reading stdin when not a TTY", async () => {
        expect.assertions(1);

        setTty(false);

        await expect(promptText("Table name: ", { default: "messages" })).resolves.toBe("messages");
    });

    it("returns undefined when not a TTY and no default is given", async () => {
        expect.assertions(1);

        setTty(false);

        await expect(promptText("Table name: ")).resolves.toBeUndefined();
    });
});
