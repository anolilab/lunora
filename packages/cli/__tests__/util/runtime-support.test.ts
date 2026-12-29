import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import manifest from "../../package.json";
import { BUN_IMAGE } from "../../src/commands/deploy/container-runtimes";
import { MINIMUM_BUN_VERSION, MINIMUM_NODE_VERSION } from "../../src/util/runtime-support";

describe("the supported runtimes", () => {
    it("start at the Node this package's engines start at", () => {
        expect.assertions(1);
        expect(manifest.engines.node.startsWith(`^${MINIMUM_NODE_VERSION} `)).toBe(true);
    });

    it("are the Bun releases CI runs: the oldest supported, and the one the generated image pins", () => {
        expect.assertions(1);

        const workflow = readFileSync(fileURLToPath(new URL("../../../../.github/workflows/test-bun.yml", import.meta.url)), "utf8");
        const tested = [...workflow.matchAll(/"bun": "([^"]+)"/gu)].map((match) => match[1]);
        const pinned = /^oven\/bun:([\d.]+)-/u.exec(BUN_IMAGE)?.[1];

        expect(tested).toStrictEqual([MINIMUM_BUN_VERSION, pinned]);
    });
});
