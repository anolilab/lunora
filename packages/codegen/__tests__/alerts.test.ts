/**
 * The `alerts` fixture: `lunora/alerts.ts` (`defineAlerts`) beside `lunora/notify.ts`. The golden pins the
 * two hooks the shard overrides to arm the alert tier; the named assertions pin the gate (an app without
 * the file emits nothing) and the `alert_rule_unknown_reference` lint over the discovered declaration.
 */
import { mkdirSync, readFileSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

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
        expect.assertions(4);

        // Compile-checked: the emitted overrides must fit the base class, and the config needs no alert option.
        const config: ShardConfig = {};

        expect(Object.keys(config)).toHaveLength(0);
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
