import type { CallExpression } from "ts-morph";
import { Node, Project } from "ts-morph";
import { describe, expect, it } from "vitest";

import { callsPackageFactory, callsServerFactory } from "../../src/discover/callee";
import { isServerPackageModule } from "../../src/module-specifiers";

/** The first call of `defineEvents` in `/app/events.ts`, in a project whose other files are `files`. */
const callIn = (files: Record<string, string>): CallExpression => {
    const project = new Project({ skipAddingFilesFromTsConfig: true, useInMemoryFileSystem: true });

    for (const [path, text] of Object.entries(files)) {
        project.createSourceFile(path, text);
    }

    const call = project
        .getSourceFileOrThrow("/app/events.ts")
        .getDescendants()
        .find((node): node is CallExpression => Node.isCallExpression(node) && /defineEvents|events\.|alias/u.test(node.getExpression().getText()));

    if (call === undefined) {
        throw new Error("the fixture has no factory call");
    }

    return call;
};

const followed = { followReexports: true };
const direct = { followReexports: false };

describe("callsServerFactory and callsPackageFactory", () => {
    it.each([
        ["a named import", `import { defineEvents } from "@lunora/server";\nexport default defineEvents({});`],
        ["an alias of it", `import { defineEvents as alias } from "@lunora/server";\nexport default alias({});`],
        ["a member of a namespace import", `import * as events from "@lunora/server";\nexport default events.defineEvents({});`],
    ])("recognises %s whether or not it follows re-exports", (_label, source) => {
        expect.assertions(3);

        const call = callIn({ "/app/events.ts": source });

        expect(callsServerFactory(call, "defineEvents")).toBe(true);
        expect(callsPackageFactory(call, "defineEvents", isServerPackageModule, direct)).toBe(true);
        expect(callsPackageFactory(call, "defineEvents", isServerPackageModule, followed)).toBe(true);
    });

    it.each([
        ["a function declared in the file", `const defineEvents = (value: object) => value;\nexport default defineEvents({});`],
        ["an import of another package", `import { defineEvents } from "@lunora/replica";\nexport default defineEvents({});`],
    ])("refuses %s", (_label, source) => {
        expect.assertions(2);

        const call = callIn({ "/app/events.ts": source });

        expect(callsServerFactory(call, "defineEvents")).toBe(false);
        expect(callsPackageFactory(call, "defineEvents", isServerPackageModule, followed)).toBe(false);
    });

    it("follows the project's own re-export only when asked to, by a named import and by a namespace member", () => {
        expect.assertions(6);

        const named = callIn({
            "/app/barrel.ts": `export { defineEvents } from "@lunora/server";`,
            "/app/events.ts": `import { defineEvents } from "./barrel";\nexport default defineEvents({});`,
        });
        const namespaced = callIn({
            "/app/barrel.ts": `export { defineEvents } from "@lunora/server";`,
            "/app/events.ts": `import * as events from "./barrel";\nexport default events.defineEvents({});`,
        });

        for (const call of [named, namespaced]) {
            // `callsServerFactory` proves the import itself, so a wrapper the project builds is not taken for the factory.
            expect(callsServerFactory(call, "defineEvents")).toBe(false);
            expect(callsPackageFactory(call, "defineEvents", isServerPackageModule, direct)).toBe(false);
            expect(callsPackageFactory(call, "defineEvents", isServerPackageModule, followed)).toBe(true);
        }
    });
});
