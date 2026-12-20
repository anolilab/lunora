/**
 * The `alerts` fixture: `lunora/alerts.ts` (`defineAlerts`) beside `lunora/notify.ts`. The golden pins the
 * two hooks the shard overrides to arm the alert tier; the named assertions pin the gate (an app without
 * the file emits nothing) and the `alert_rule_unknown_reference` lint over the discovered declaration.
 */
import { mkdirSync, readFileSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, expectTypeOf, it } from "vitest";

import type { CodegenResult } from "../src/index";
import { runCodegen } from "../src/index";
import type { createShardDO } from "./fixtures/alerts/lunora/_generated/shard";
import { makeFixtureWorkdir } from "./golden-fixtures";

const here = dirname(fileURLToPath(import.meta.url));
const fixtureRoot = join(here, "fixtures", "alerts");
const expectedDirectory = join(fixtureRoot, "lunora", "_generated");

/** The emitted `createShardDO` config; naming it pulls the generated tree, hooks included, into the program `lint:types` compiles. */
type ShardConfig = NonNullable<Parameters<typeof createShardDO>[0]>;

describe("alerts fixture", () => {
    let workdir: string;
    let generated: CodegenResult["generated"];

    // One codegen run for the golden assertions; `lint: false` matches `capture-expected.ts`.
    beforeAll(() => {
        workdir = makeFixtureWorkdir(fixtureRoot);
        generated = runCodegen({ lint: false, projectRoot: workdir, wranglerQueueProducers: [] }).generated;
    }, 300_000);

    afterAll(() => {
        rmSync(workdir, { force: true, recursive: true });
    });

    it("output matches the committed expected/ shard (snapshot)", () => {
        expect.assertions(1);

        expect(generated.shard).toBe(readFileSync(join(expectedDirectory, "shard.ts"), "utf8"));
    });

    it("hands the declaration and the notify facade to the alert tier", () => {
        expect.assertions(3);

        // Compile-checked only: naming the type pulls the emitted overrides into the program, where they must fit the base class.
        expectTypeOf<ShardConfig>().toBeObject();

        expect(generated.shard).toContain('import alertsConfig from "../alerts.js";');
        expect(generated.shard).toContain("protected override alertsDefinition() {");
        expect(generated.shard).toContain("this.alertNotifyFacade ??= createNotify(notifyConfig,");
    });
});

describe("alerts gating", () => {
    let workdir: string;

    beforeEach(() => {
        workdir = makeFixtureWorkdir(fixtureRoot);
    });

    afterEach(() => {
        rmSync(workdir, { force: true, recursive: true });
    });

    it("emits nothing alert-related for an app with no lunora/alerts.ts", () => {
        expect.assertions(2);

        unlinkSync(join(workdir, "lunora", "alerts.ts"));

        const { shard } = runCodegen({ lint: false, projectRoot: workdir, wranglerQueueProducers: [] }).generated;

        expect(shard).not.toContain("alertsConfig");
        expect(shard).not.toContain("alertNotify");
    }, 300_000);

    it("wires the same hooks when function modules load lazily", () => {
        expect.assertions(3);

        writeFileSync(join(workdir, "lunora.config.ts"), "export default { codegen: { lazyFunctions: true } };\n", "utf8");

        const { shard } = runCodegen({ lint: false, projectRoot: workdir, wranglerQueueProducers: [] }).generated;

        expect(shard).toContain("protected override alertsDefinition() {");
        expect(shard).toContain("protected override alertNotify()");
        expect(shard).toContain('import alertsConfig from "../alerts.js";');
    }, 300_000);

    it("does not wire a lunora/alerts.ts that is a function module with no defineAlerts default export", () => {
        expect.assertions(3);

        writeFileSync(
            join(workdir, "lunora", "alerts.ts"),
            'import { query } from "./_generated/server.js";\n\nexport const list = query.input({}).query(async () => []);\n',
            "utf8",
        );

        const { shard } = runCodegen({ lint: false, projectRoot: workdir, wranglerQueueProducers: [] }).generated;

        expect(shard).not.toContain("alertsConfig");
        expect(shard).not.toContain("alertsDefinition");
        // The functions it declares stay ordinary procedures.
        expect(runCodegen({ lint: false, projectRoot: workdir, wranglerQueueProducers: [] }).generated.api).toContain("alerts");
    }, 300_000);

    it.each([
        ["a named default export", 'const alerts = defineAlerts({ channels: { ops: { kind: "chat" } }, rules: [] });\n\nexport { alerts as default };\n'],
        ["a const default-exported later", 'const alerts = defineAlerts({ channels: { ops: { kind: "chat" } }, rules: [] });\n\nexport default alerts;\n'],
        ["an aliased import", 'export default defineAlertsAlias({ channels: { ops: { kind: "chat" } }, rules: [] });\n'],
    ])(
        "wires a defineAlerts default export written as %s",
        (label, body) => {
            expect.assertions(1);

            const imports =
                label === "an aliased import"
                    ? 'import { defineAlerts as defineAlertsAlias } from "@lunora/observability";\n\n'
                    : 'import { defineAlerts } from "@lunora/observability";\n\n';

            writeFileSync(join(workdir, "lunora", "alerts.ts"), `${imports}${body}`, "utf8");

            expect(runCodegen({ lint: false, projectRoot: workdir, wranglerQueueProducers: [] }).generated.shard).toContain(
                'import alertsConfig from "../alerts.js";',
            );
        },
        300_000,
    );

    it.each([
        ["a function declared in the file", 'function defineAlerts() {\n    return { message: "ok" };\n}\n\nexport default defineAlerts();\n', {}],
        [
            "a function imported from the app's own module",
            'import { defineAlerts } from "./helpers.js";\n\nexport default defineAlerts();\n',
            { "helpers.ts": "export const defineAlerts = () => ({ message: 'ok' });\n" },
        ],
        [
            "a name the barrel exports explicitly and also star-exports from the package",
            'import { defineAlerts } from "./observe.js";\n\nexport default defineAlerts();\n',
            {
                "factory.ts": "export const appFactory = () => ({ message: 'ok' });\n",
                "observe.ts": 'export * from "@lunora/observability";\nexport { appFactory as defineAlerts } from "./factory.js";\n',
            },
        ],
        [
            "a name the barrel declares itself and also star-exports from the package",
            'import { defineAlerts } from "./observe.js";\n\nexport default defineAlerts();\n',
            { "observe.ts": "export * from \"@lunora/observability\";\nexport const defineAlerts = () => ({ message: 'ok' });\n" },
        ],
        [
            "a default import of a barrel whose default is its own function",
            'import defineAlerts from "./observe.js";\n\nexport default defineAlerts();\n',
            { "observe.ts": 'export * from "@lunora/observability";\nexport default function defineAlerts() {\n    return { message: "ok" };\n}\n' },
        ],
        [
            "a namespace member the barrel exports explicitly and also star-exports from the package",
            'import * as obs from "./observe.js";\n\nexport default obs.defineAlerts();\n',
            {
                "factory.ts": "export const appFactory = () => ({ message: 'ok' });\n",
                "observe.ts": 'export * from "@lunora/observability";\nexport { appFactory as defineAlerts } from "./factory.js";\n',
            },
        ],
    ])(
        "does not wire a default export that calls %s named defineAlerts",
        (_label, body, modules) => {
            expect.assertions(2);

            writeFileSync(join(workdir, "lunora", "alerts.ts"), body, "utf8");

            for (const [name, source] of Object.entries(modules)) {
                writeFileSync(join(workdir, "lunora", name), source, "utf8");
            }

            const { shard } = runCodegen({ lint: false, projectRoot: workdir, wranglerQueueProducers: [] }).generated;

            expect(shard).not.toContain("alertsConfig");
            expect(shard).not.toContain("alertsDefinition");
        },
        300_000,
    );

    it.each([
        [
            "a namespace import of the umbrella",
            'import * as observability from "lunorash/observability";\n\nexport default observability.defineAlerts({ rules: [] });\n',
            {},
        ],
        [
            "a re-export through the app's own module",
            'import { defineAlerts } from "./observe.js";\n\nexport default defineAlerts({ rules: [] });\n',
            { "observe.ts": 'export { defineAlerts } from "@lunora/observability";\n' },
        ],
        [
            "a barrel that imports it and exports it again",
            'import { defineAlerts } from "./observe.js";\n\nexport default defineAlerts({ rules: [] });\n',
            { "observe.ts": 'import { defineAlerts } from "@lunora/observability";\n\nexport { defineAlerts };\n' },
        ],
        [
            "a barrel that exports it under another name",
            'import { alerts } from "./observe.js";\n\nexport default alerts({ rules: [] });\n',
            { "observe.ts": 'import { defineAlerts as alerts } from "lunorash/observability";\n\nexport { alerts };\n' },
        ],
        [
            "a barrel that only star-exports the package",
            'import { defineAlerts } from "./observe.js";\n\nexport default defineAlerts({ rules: [] });\n',
            { "observe.ts": 'export * from "@lunora/observability";\n' },
        ],
        [
            "a barrel whose same-named local function is exported only as its default",
            'import { defineAlerts } from "./observe.js";\n\nexport default defineAlerts({ rules: [] });\n',
            { "observe.ts": 'export * from "@lunora/observability";\nexport default function defineAlerts() {\n    return { message: "ok" };\n}\n' },
        ],
        [
            "a barrel whose same-named local function is exported under another name",
            'import { defineAlerts } from "./observe.js";\n\nexport default defineAlerts({ rules: [] });\n',
            {
                "observe.ts":
                    'export * from "@lunora/observability";\nfunction defineAlerts() {\n    return { message: "ok" };\n}\n\nexport { defineAlerts as other };\n',
            },
        ],
        [
            "a default import of a barrel that exports it as its default",
            'import configure from "./observe.js";\n\nexport default configure({ rules: [] });\n',
            { "observe.ts": 'export { defineAlerts as default } from "@lunora/observability";\n' },
        ],
        [
            "a default import of a barrel that forwards another barrel's default",
            'import configure from "./observe.js";\n\nexport default configure({ rules: [] });\n',
            {
                "inner.ts": 'export { defineAlerts as default } from "@lunora/observability";\n',
                "observe.ts": 'export { default } from "./inner.js";\n',
            },
        ],
        [
            "a namespace import of a barrel that renames it",
            'import * as obs from "./observe.js";\n\nexport default obs.configure({ rules: [] });\n',
            { "observe.ts": 'export { defineAlerts as configure } from "@lunora/observability";\n' },
        ],
    ])(
        "wires a defineAlerts reached through %s",
        (_label, body, modules) => {
            expect.assertions(1);

            writeFileSync(join(workdir, "lunora", "alerts.ts"), body, "utf8");

            for (const [name, source] of Object.entries(modules)) {
                writeFileSync(join(workdir, "lunora", name), source, "utf8");
            }

            expect(runCodegen({ lint: false, projectRoot: workdir, wranglerQueueProducers: [] }).generated.shard).toContain(
                'import alertsConfig from "../alerts.js";',
            );
        },
        300_000,
    );

    it("makes no channel claim when a spread can supply or override the channels", () => {
        expect.assertions(2);

        const alertsPath = join(workdir, "lunora", "alerts.ts");
        const rule = '{ channels: ["pager"], kind: "issue", name: "new-errors", severity: "high" }';
        const unknownChannels = (): number =>
            runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] }).advisories.filter((finding) => finding.name === "alert_rule_unknown_reference")
                .length;

        // The spread supplies the `pager` channel.
        writeFileSync(
            alertsPath,
            `import { defineAlerts } from "@lunora/observability";\n\nconst defaults = { channels: { pager: { kind: "chat" } } } as const;\n\nexport default defineAlerts({ ...defaults, rules: [${rule}] });\n`,
            "utf8",
        );

        expect(unknownChannels()).toBe(0);

        // A spread after the explicit channels may replace them.
        writeFileSync(
            alertsPath,
            `import { defineAlerts } from "@lunora/observability";\n\nconst overrides = { channels: { pager: { kind: "chat" } } } as const;\n\nexport default defineAlerts({ channels: { ops: { kind: "chat" } }, ...overrides, rules: [${rule}] });\n`,
            "utf8",
        );

        expect(unknownChannels()).toBe(0);
    }, 300_000);

    it("reports a rule in the file that declares it when alerts.ts re-exports the declaration", () => {
        expect.assertions(2);

        mkdirSync(join(workdir, "lunora", "ops"), { recursive: true });
        writeFileSync(
            join(workdir, "lunora", "ops", "rules.ts"),
            'import { defineAlerts } from "@lunora/observability";\n\nexport default defineAlerts({\n    channels: { ops: { kind: "chat" } },\n    rules: [{ channels: ["pager"], kind: "issue", name: "new-errors", severity: "high" }],\n});\n',
            "utf8",
        );
        writeFileSync(join(workdir, "lunora", "alerts.ts"), 'import rules from "./ops/rules.js";\n\nexport default rules;\n', "utf8");

        const findings = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] }).advisories.filter(
            (finding) => finding.name === "alert_rule_unknown_reference",
        );

        expect(findings).toHaveLength(1);
        expect(findings[0]?.metadata?.["file"]).toBe("ops/rules");
    }, 300_000);

    it("does not wire an alerts.ts that codegen.exclude names", () => {
        expect.assertions(2);

        const alertsPath = join(workdir, "lunora", "alerts.ts");

        // A rule the lint would flag, so an excluded file that is still linted shows up as a finding.
        writeFileSync(alertsPath, readFileSync(alertsPath, "utf8").replace('path: "posts:list"', 'path: "posts:lst"'), "utf8");
        writeFileSync(join(workdir, "lunora.config.ts"), 'export default { codegen: { exclude: ["alerts.ts"] } };\n', "utf8");

        const result = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] });

        expect(result.generated.shard).not.toContain("alertsConfig");
        expect(result.advisories.filter((finding) => finding.name === "alert_rule_unknown_reference")).toHaveLength(0);
    }, 300_000);

    it("overrides only the definition when the app has no lunora/notify.ts", () => {
        expect.assertions(2);

        unlinkSync(join(workdir, "lunora", "notify.ts"));

        const { shard } = runCodegen({ lint: false, projectRoot: workdir, wranglerQueueProducers: [] }).generated;

        expect(shard).toContain("protected override alertsDefinition()");
        expect(shard).not.toContain("alertNotify");
    }, 300_000);

    it("flags a rule scoped to a function that does not exist and a channel nobody declared", () => {
        expect.assertions(3);

        const alertsPath = join(workdir, "lunora", "alerts.ts");

        writeFileSync(
            alertsPath,
            readFileSync(alertsPath, "utf8").replace('path: "posts:list"', 'path: "posts:lst"').replace('channels: ["ops"]', 'channels: ["pager"]'),
            "utf8",
        );

        const findings = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] }).advisories.filter(
            (finding) => finding.name === "alert_rule_unknown_reference",
        );

        expect(findings).toHaveLength(2);
        expect(findings.map((finding) => finding.cacheKey).toSorted((a, b) => a.localeCompare(b))).toStrictEqual([
            "alert_rule_unknown_reference:slow-list:channel:pager",
            "alert_rule_unknown_reference:slow-list:path",
        ]);
        expect(findings.every((finding) => finding.metadata?.["file"] === "alerts")).toBe(true);
    }, 300_000);

    it("makes no channel claim when the channels are not written as an object literal", () => {
        expect.assertions(1);

        const alertsPath = join(workdir, "lunora", "alerts.ts");

        writeFileSync(
            alertsPath,
            readFileSync(alertsPath, "utf8")
                .replace("export default", 'const CHANNELS = { ops: { kind: "chat" } } as const;\n\nexport default')
                .replace('channels: { ops: { kind: "chat" } }', "channels: CHANNELS"),
            "utf8",
        );

        expect(
            runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] }).advisories.filter((finding) => finding.name === "alert_rule_unknown_reference"),
        ).toHaveLength(0);
    }, 300_000);

    it("accepts a rule scoped to a custom mutator", () => {
        expect.assertions(1);

        writeFileSync(
            join(workdir, "lunora", "mutators.ts"),
            'import { defineMutator, v } from "@lunora/server";\n\nexport const addPost = defineMutator({\n    args: { title: v.string() },\n    server: async (_ctx, args) => args,\n    client: (_tx, _args) => {},\n});\n',
            "utf8",
        );

        const alertsPath = join(workdir, "lunora", "alerts.ts");

        writeFileSync(alertsPath, readFileSync(alertsPath, "utf8").replace('path: "posts:list"', 'path: "mutators:addPost"'), "utf8");

        expect(
            runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] }).advisories.filter((finding) => finding.name === "alert_rule_unknown_reference"),
        ).toHaveLength(0);
    }, 300_000);

    it("resolves a rule's path through the runtime namespace of a nested function file", () => {
        expect.assertions(2);

        mkdirSync(join(workdir, "lunora", "billing"), { recursive: true });
        writeFileSync(
            join(workdir, "lunora", "billing", "invoices.ts"),
            'import { query } from "../_generated/server.js";\n\nexport const list = query.input({}).query(async () => []);\n',
            "utf8",
        );

        const alertsPath = join(workdir, "lunora", "alerts.ts");
        const source = readFileSync(alertsPath, "utf8");
        const unknownPaths = (path: string): string[] => {
            writeFileSync(alertsPath, source.replace('path: "posts:list"', `path: "${path}"`), "utf8");

            return runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] })
                .advisories.filter((finding) => finding.name === "alert_rule_unknown_reference")
                .map((finding) => finding.cacheKey);
        };

        // The dispatch namespace joins the directories with `_`; a slash path never matches a registered function.
        expect(unknownPaths("billing_invoices:list")).toStrictEqual([]);
        expect(unknownPaths("billing/invoices:list")).toStrictEqual(["alert_rule_unknown_reference:slow-list:path"]);
    }, 300_000);

    it("accepts the declared fixture as it is", () => {
        expect.assertions(1);

        expect(
            runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] }).advisories.filter((finding) => finding.name === "alert_rule_unknown_reference"),
        ).toHaveLength(0);
    }, 300_000);
});
