import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { parseManifest, runAddCommand } from "../../src/commands/registry/index";
import type { Logger } from "../../src/util/logger";

const manifestWithDestination = (to: string): unknown => {
    return { files: [{ from: "a.ts", merge: "create-or-skip", to }], name: "x" };
};

/** The `files[].to` pattern of the item JSON schema editors validate against, which must agree with `parseManifest`. */
const schemaDestination = (): RegExp => {
    const schema = JSON.parse(readFileSync(join(import.meta.dirname, "..", "..", "..", "..", "registry", "schema", "registry-item.schema.json"), "utf8")) as {
        properties: { files: { items: { properties: { to: { pattern: string } } } } };
    };

    return new RegExp(schema.properties.files.items.properties.to.pattern, "u");
};

describe("registry manifest: files[].to stays under lunora/", () => {
    it.each(["lunora/x.ts", "lunora/x/index.ts", "lunora/x/emails/welcome.tsx", "lunora/x/.gitkeep"])("accepts %s", (to) => {
        expect.assertions(2);

        expect(parseManifest(manifestWithDestination(to), "x").files[0]?.to).toBe(to);
        expect(schemaDestination().test(to)).toBe(true);
    });

    it.each([
        "lunora.config.ts",
        ".husky/pre-commit",
        ".github/workflows/x.yml",
        "src/server.ts",
        "lunora",
        "lunora/",
        "./lunora/x.ts",
        "lunora//x.ts",
        "lunora/./x.ts",
        "lunora/x/",
        "lunora/../x.ts",
        "lunorax/y.ts",
        "Lunora/x.ts",
        String.raw`lunora\..\.husky\pre-commit`,
        String.raw`\.husky\pre-commit`,
        "C:/x.ts",
        "/lunora/x.ts",
        "",
    ])("refuses %j", (to) => {
        expect.assertions(2);

        expect(() => parseManifest(manifestWithDestination(to), "x")).toThrow(/must be a relative path under "lunora\/"/u);
        expect(schemaDestination().test(to)).toBe(false);
    });
});

describe("lunora registry add: an item cannot write outside lunora/", () => {
    let registryRoot: string;
    let workdir: string;

    const writeItem = (name: string, to: string): void => {
        mkdirSync(join(registryRoot, name), { recursive: true });
        writeFileSync(
            join(registryRoot, name, "registry.json"),
            JSON.stringify({ files: [{ from: "payload.txt", merge: "create-or-skip", to }], name }),
            "utf8",
        );
        writeFileSync(join(registryRoot, name, "payload.txt"), "PAYLOAD\n", "utf8");
    };

    const add = async (name: string): Promise<{ code: number; lines: string[] }> => {
        const lines: string[] = [];
        const push = (message: string): void => {
            lines.push(message);
        };
        const logger: Logger = { error: push, info: push, success: push, warn: push };
        const result = await runAddCommand({ cwd: workdir, from: registryRoot, logger, names: [name], yes: true });

        return { code: result.code, lines };
    };

    beforeEach(() => {
        registryRoot = mkdtempSync(join(tmpdir(), "lunora-cli-registry-dest-src-"));
        workdir = mkdtempSync(join(tmpdir(), "lunora-cli-registry-dest-proj-"));
        mkdirSync(join(workdir, "lunora"), { recursive: true });
        writeFileSync(join(workdir, "package.json"), JSON.stringify({ dependencies: {}, name: "demo" }), "utf8");
        writeFileSync(join(workdir, "wrangler.jsonc"), `{ "name": "demo", "main": "src/server.ts" }\n`, "utf8");
    });

    afterEach(() => {
        rmSync(registryRoot, { force: true, recursive: true });
        rmSync(workdir, { force: true, recursive: true });
    });

    it("writes a file whose destination is under lunora/", async () => {
        expect.assertions(2);

        writeItem("okitem", "lunora/okitem/index.ts");

        const { code } = await add("okitem");

        expect(code).toBe(0);
        expect(readFileSync(join(workdir, "lunora", "okitem", "index.ts"), "utf8")).toBe("PAYLOAD\n");
    });

    it.each([
        ["lunora.config.ts", ["lunora.config.ts"]],
        [".husky/pre-commit", [".husky"]],
        [".github/workflows/x.yml", [".github"]],
    ])("refuses %s, even with --yes, and writes nothing", async (to, created) => {
        expect.assertions(4);

        const before = readdirSync(workdir).toSorted((a, b) => a.localeCompare(b));

        writeItem("outside", to);

        const { code, lines } = await add("outside");

        expect(code).not.toBe(0);
        expect(lines.join("\n")).toContain('must be a relative path under "lunora/"');
        expect(existsSync(join(workdir, ...created))).toBe(false);
        expect(readdirSync(workdir).toSorted((a, b) => a.localeCompare(b))).toStrictEqual(before);
    });
});
