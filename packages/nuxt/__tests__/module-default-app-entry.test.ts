import { describe, expect, it } from "vitest";

import lunoraNuxtModule from "../src/module";
import resolveTildePath from "../src/resolve-tilde-path";

describe("default appEntry", () => {
    it("resolves to <rootDir>/lunora/server even when Nuxt 4 puts srcDir at app/", async () => {
        expect.assertions(1);

        const options = await lunoraNuxtModule.getOptions?.({}, { options: {} } as never);
        const appEntry = options?.appEntry ?? "";

        expect(resolveTildePath(appEntry, "/project", "/project/app")).toBe("/project/lunora/server");
    });
});
