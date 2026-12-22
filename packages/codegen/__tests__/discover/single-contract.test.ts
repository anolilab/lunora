import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { Project } from "ts-morph";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { discoverEnv } from "../../src/discover/env";
import { discoverIdentity } from "../../src/discover/identity";

let workdir: string;

describe.each([
    { discover: discoverIdentity, factory: "defineIdentity", file: "identity.ts" },
    { discover: discoverEnv, factory: "defineEnv", file: "env.ts" },
])("discover/$file", ({ discover, factory, file }) => {
    beforeEach(() => {
        workdir = mkdtempSync(join(tmpdir(), "lunora-contract-disco-"));
    });

    afterEach(() => {
        rmSync(workdir, { force: true, recursive: true });
    });

    const discovered = (body: string): string | undefined => {
        writeFileSync(join(workdir, file), `import { ${factory}, v } from "@lunora/server";\n\n${body}\n`);

        return discover(new Project({ skipAddingFilesFromTsConfig: true }), workdir)?.exportName;
    };

    it.each([
        ["satisfies", `export const contract = ${factory}({ key: v.string() }) satisfies object;`],
        ["as", `export const contract = ${factory}({ key: v.string() }) as object;`],
        ["parentheses", `export const contract = (${factory}({ key: v.string() }));`],
    ])("reads a contract wrapped in %s", (_label, body) => {
        expect.assertions(1);

        expect(discovered(body)).toBe("contract");
    });

    it.each([
        ["exported inline as the default", `export default ${factory}({ key: v.string() });`],
        ["never exported", `const contract = ${factory}({ key: v.string() });`],
        ["built by a helper", `const make = () => ${factory}({ key: v.string() });\n\nexport const contract = make();`],
    ])("refuses a contract that is %s, since the app would run without it", (_label, body) => {
        expect.assertions(1);

        expect(() => discovered(body)).toThrow(`export it as one named const`);
    });

    it("leaves a file that declares no contract alone", () => {
        expect.assertions(1);

        expect(discovered("export const normalize = (value: string) => value.trim();")).toBeUndefined();
    });
});
