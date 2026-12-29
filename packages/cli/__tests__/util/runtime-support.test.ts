import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { BUN_IMAGE } from "../../src/commands/deploy/node-container";
import MINIMUM_BUN_VERSION from "../../src/util/runtime-support";

describe("the supported Bun releases", () => {
    it("are the ones CI runs: the oldest supported, and the one the generated image pins", () => {
        expect.assertions(1);

        const workflow = readFileSync(fileURLToPath(new URL("../../../../.github/workflows/test-bun.yml", import.meta.url)), "utf8");
        const tested = [...workflow.matchAll(/"bun": "([^"]+)"/gu)].map((match) => match[1]);
        const pinned = /^oven\/bun:([\d.]+)-/u.exec(BUN_IMAGE)?.[1];

        expect(tested).toStrictEqual([MINIMUM_BUN_VERSION, pinned]);
    });
});
