import { cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { runCodegen } from "../src/run-codegen";

const USES_BROWSER = `import { action } from "@lunora/server";\nimport type { Browser } from "@lunora/browser";\n\nexport const shot = action({ args: {}, handler: async (ctx) => {\n    const browser: Browser = ctx.browser;\n\n    return browser.sessions();\n} });\n`;

const CONFIGURES_BROWSER = `import { createBrowser } from "@lunora/browser";\nimport { defineApp } from "./_generated/app";\n\nexport const app = defineApp().browser((env) => createBrowser({ binding: env.BROWSER, playwright: () => import("@cloudflare/playwright") })).build();\n`;

const DIAGNOSTIC = "browser_not_configured";

describe("ctx.browser without a browser thunk, through runCodegen", () => {
    const fixtureRoot = join(dirname(fileURLToPath(import.meta.url)), "fixtures", "simple");
    let workdir: string;

    beforeEach(() => {
        workdir = mkdtempSync(join(tmpdir(), "lunora-browser-config-"));
        cpSync(join(fixtureRoot, "lunora"), join(workdir, "lunora"), { recursive: true });
    });

    afterEach(() => {
        rmSync(workdir, { force: true, recursive: true });
    });

    const flagged = (files: Record<string, string>, workerEntry?: string): string[] => {
        for (const [name, source] of Object.entries(files)) {
            writeFileSync(join(workdir, "lunora", name), source, "utf8");
        }

        return runCodegen({ projectRoot: workdir, wranglerQueueProducers: [], workerEntry })
            .platformDiagnostics.filter((entry) => entry.name === DIAGNOSTIC)
            .map((entry) => entry.level);
    };

    it("warns when @lunora/browser is used and no .browser() is configured", () => {
        expect.assertions(1);

        expect(flagged({ "shot.ts": USES_BROWSER })).toStrictEqual(["warn"]);
    });

    it("stays quiet when the app builder configures .browser()", () => {
        expect.assertions(1);

        expect(flagged({ "app-browser.ts": CONFIGURES_BROWSER, "shot.ts": USES_BROWSER })).toStrictEqual([]);
    });

    it("stays quiet when .browser() is called through an element access", () => {
        expect.assertions(1);

        const source = CONFIGURES_BROWSER.replace(".browser(", '["browser"](');

        expect(flagged({ "app-browser.ts": source, "shot.ts": USES_BROWSER })).toStrictEqual([]);
    });

    it("stays quiet when a worker entry configures .browser() on an aliased defineApp import", () => {
        expect.assertions(1);

        const entry = join(workdir, "worker.ts");
        const source = CONFIGURES_BROWSER.replace("import { defineApp }", "import { defineApp as createApp }").replace("= defineApp()", "= createApp()");

        writeFileSync(entry, source, "utf8");

        expect(flagged({ "shot.ts": USES_BROWSER }, entry)).toStrictEqual([]);
    });

    it.each([
        ["an arrow", "const makeApp = () => defineApp();"],
        ["a function declaration", "function makeApp() {\n    return defineApp();\n}"],
    ])("stays quiet when a worker entry configures .browser() on %s helper that returns defineApp()", (_kind, helper) => {
        expect.assertions(1);

        const entry = join(workdir, "worker.ts");
        const source = CONFIGURES_BROWSER.replace("export const app = defineApp()", `${helper}\n\nexport const app = makeApp()`);

        writeFileSync(entry, source, "utf8");

        expect(flagged({ "shot.ts": USES_BROWSER }, entry)).toStrictEqual([]);
    });

    it("stays quiet when a helper returns the same builder variable from two branches", () => {
        expect.assertions(1);

        const entry = join(workdir, "worker.ts");
        const source = CONFIGURES_BROWSER.replace(
            "export const app = defineApp()",
            "const base = defineApp();\n\nfunction pick(flag: boolean) {\n    if (flag) {\n        return base;\n    }\n\n    return base;\n}\n\nexport const app = pick(true)",
        );

        writeFileSync(entry, source, "utf8");

        expect(flagged({ "shot.ts": USES_BROWSER }, entry)).toStrictEqual([]);
    });

    it("still warns when the helper returns something other than the app builder", () => {
        expect.assertions(1);

        const entry = join(workdir, "worker.ts");
        const source = CONFIGURES_BROWSER.replace(
            "export const app = defineApp()",
            "const makeApp = () => ({ browser: (factory: unknown) => ({ build: () => factory }) });\n\nexport const app = makeApp()",
        );

        writeFileSync(entry, source, "utf8");

        expect(flagged({ "shot.ts": USES_BROWSER }, entry)).toStrictEqual(["warn"]);
    });

    it("still warns when a renamed defineApp comes from another package", () => {
        expect.assertions(1);

        const entry = join(workdir, "worker.ts");
        const source = CONFIGURES_BROWSER.replace(
            'import { defineApp } from "./_generated/app";',
            'import { defineApp as createApp } from "some-other-framework";',
        ).replace("= defineApp()", "= createApp()");

        writeFileSync(entry, source, "utf8");

        expect(flagged({ "shot.ts": USES_BROWSER }, entry)).toStrictEqual(["warn"]);
    });

    it("stays quiet when a worker entry outside lunora/ configures .browser()", () => {
        expect.assertions(1);

        const entry = join(workdir, "worker.ts");

        writeFileSync(entry, CONFIGURES_BROWSER, "utf8");

        expect(flagged({ "shot.ts": USES_BROWSER }, entry)).toStrictEqual([]);
    });

    it("stays quiet when a hand-written worker passes createShardDO a browser thunk, and warns without one", () => {
        expect.assertions(2);

        const entry = join(workdir, "worker.ts");
        const worker = (options: string): string =>
            `import { createBrowser } from "@lunora/browser";\nimport { createShardDO } from "./lunora/_generated/shard";\n\nexport const ShardDO = createShardDO(${options});\n`;

        writeFileSync(
            entry,
            worker('{ browser: (env) => createBrowser({ binding: env.BROWSER, playwright: () => import("@cloudflare/playwright") }) }'),
            "utf8",
        );

        expect(flagged({ "shot.ts": USES_BROWSER }, entry)).toStrictEqual([]);

        writeFileSync(entry, worker("{}"), "utf8");

        expect(flagged({ "shot.ts": USES_BROWSER }, entry)).toStrictEqual(["warn"]);
    });

    it("stays quiet when a hand-written worker passes createShardDO a method-form browser option", () => {
        expect.assertions(1);

        const entry = join(workdir, "worker.ts");

        writeFileSync(
            entry,
            `import { createShardDO } from "./lunora/_generated/shard";\n\nexport const ShardDO = createShardDO({\n    browser(env) {\n        return env.BROWSER;\n    },\n});\n`,
            "utf8",
        );

        expect(flagged({ "shot.ts": USES_BROWSER }, entry)).toStrictEqual([]);
    });

    it("stays quiet when the lunora.config app hook is imported from another module", () => {
        expect.assertions(3);

        const config = join(workdir, "lunora.config.ts");

        writeFileSync(config, `import { configureApp } from "./src/configure-app";\n\nexport default {\n    app: configureApp,\n};\n`, "utf8");

        expect(flagged({ "shot.ts": USES_BROWSER })).toStrictEqual([]);

        writeFileSync(config, `import { app } from "./src/configure-app";\n\nexport default {\n    app,\n};\n`, "utf8");

        expect(flagged({ "shot.ts": USES_BROWSER })).toStrictEqual([]);

        writeFileSync(config, `import { configureApp } from "./src/configure-app";\n\nexport default {\n    "app": configureApp,\n};\n`, "utf8");

        expect(flagged({ "shot.ts": USES_BROWSER })).toStrictEqual([]);
    });

    it("still warns when a worker entry holds an imported value under an app key", () => {
        expect.assertions(1);

        const entry = join(workdir, "worker.ts");

        // Only the lunora.config default export carries the hook; any other `app` key configures nothing.
        writeFileSync(entry, `import { configureApp } from "./src/configure-app";\n\nexport const routes = { app: configureApp };\n`, "utf8");

        expect(flagged({ "shot.ts": USES_BROWSER }, entry)).toStrictEqual(["warn"]);
    });

    it("reads the last app key when the config repeats it", () => {
        expect.assertions(1);

        writeFileSync(
            join(workdir, "lunora.config.js"),
            `import { configureApp } from "./src/configure-app";\n\nexport default {\n    app: configureApp,\n    "app": () => undefined,\n};\n`,
            "utf8",
        );

        expect(flagged({ "shot.ts": USES_BROWSER })).toStrictEqual(["warn"]);
    });

    it("stays quiet when a helper inside the app hook binds the same name as its caller", () => {
        expect.assertions(1);

        writeFileSync(
            join(workdir, "lunora.config.js"),
            `export default {\n    app(app) {\n        function pick() {\n            const builder = app;\n\n            return builder;\n        }\n\n        const builder = pick();\n\n        return builder.browser(() => undefined);\n    },\n};\n`,
            "utf8",
        );

        expect(flagged({ "shot.ts": USES_BROWSER })).toStrictEqual([]);
    });

    it("stays quiet when the app builds its own browser with createBrowser and never reads ctx.browser", () => {
        expect.assertions(1);

        const direct = `import { createBrowser } from "@lunora/browser";\nimport { action } from "@lunora/server";\n\nexport const shot = action({ args: {}, handler: async (ctx) => {\n    const browser = createBrowser({ binding: ctx.env.BROWSER, playwright: () => import("@cloudflare/playwright") });\n\n    return browser.sessions();\n} });\n`;

        expect(flagged({ "shot.ts": direct })).toStrictEqual([]);
    });

    it("stays quiet when the app never touches the browser", () => {
        expect.assertions(1);

        expect(flagged({})).toStrictEqual([]);
    });
});
