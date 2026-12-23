import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import type { PlatformCapabilities } from "@lunora/platform";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { CapabilityKey } from "../src/capabilities";
import type { FeatureUsage } from "../src/discover/feature-usage";
import { readProjectTarget, resolveCodegenTarget } from "../src/platform-target";
import { runCodegen as runCodegenWithAdminTokens } from "../src/run-codegen";
import emittedJsonData from "./emitted-json-data";

/**
 * `runCodegen` with the admin-token revocation diagnostic left out. Node and celld rate that surface
 * unsupported, so every run on them carries it; it is asserted once in `emit-admin-revocations.test.ts`,
 * and these tests are about the features an app declares.
 */
const runCodegen = (options: Parameters<typeof runCodegenWithAdminTokens>[0]): ReturnType<typeof runCodegenWithAdminTokens> => {
    const result = runCodegenWithAdminTokens(options);

    return { ...result, platformDiagnostics: result.platformDiagnostics.filter((diagnostic) => !diagnostic.message.includes("named admin token")) };
};

const ALL_OFF: FeatureUsage = {
    access: false,
    ai: false,
    aiSearch: false,
    analytics: false,
    analyticsSql: false,
    artifacts: false,
    browser: false,
    container: false,
    flags: false,
    hyperdrive: false,
    images: false,
    kv: false,
    mail: false,
    notify: false,
    payments: false,
    pipelines: false,
    r2sql: false,
    scheduler: false,
    storage: false,
    vectors: false,
    workflows: false,
    x402: false,
};

describe("gatePlatformFeatures", () => {
    it("is the identity for the default Cloudflare target (nothing unsupported)", async () => {
        expect.assertions(2);

        const { gatePlatformFeatures } = await import("../src/platform-target");
        const usage: FeatureUsage = { ...ALL_OFF, ai: true, browser: true, images: true, storage: true, workflows: true };

        const result = gatePlatformFeatures(usage, "cloudflare");

        expect(result.diagnostics).toStrictEqual([]);
        // A copy, byte-for-byte equal — the emitted surface (and goldens) is unchanged.
        expect(result.usage).toStrictEqual(usage);
    });

    it("omits an unsupported feature and reports it", async () => {
        expect.assertions(4);

        // A synthetic target that lacks browser + object storage. Cloudflare marks
        // nothing unsupported, so the omission path needs a matrix that does —
        // which is exactly what a real per-target platform package would provide.
        // `gateAgainstMatrix` takes the matrix directly, so no module mocking.
        const partialTarget: PlatformCapabilities = {
            id: "partial",
            name: "Partial Host",
            features: {
                ai: { level: "native" },
                browser: { level: "unsupported" },
                objectStorage: { level: "unsupported" },
                workflows: { level: "emulated" },
            },
        };

        const { gateAgainstMatrix } = await import("../src/platform-target");
        const usage: FeatureUsage = { ...ALL_OFF, ai: true, browser: true, storage: true, workflows: true };

        const result = gateAgainstMatrix(usage, partialTarget, "partial");

        // Unsupported features flipped off; supported (native/emulated) left on.
        expect(result.usage.browser).toBe(false);
        expect(result.usage.storage).toBe(false);
        expect({ ai: result.usage.ai, workflows: result.usage.workflows }).toStrictEqual({ ai: true, workflows: true });

        // One diagnostic per omitted feature, each naming the ctx surface.
        expect(result.diagnostics.map((diagnostic) => diagnostic.feature).toSorted((a, b) => String(a).localeCompare(String(b)))).toStrictEqual([
            "browser",
            "storage",
        ]);
    });

    it.each([
        ["a binding-free helper", `import { buildSignedUrl } from "@lunora/storage";\n\nexport const sign = buildSignedUrl;\n`, []],
        [
            "the binding-backed factory beside it",
            `import { buildSignedUrl, createStorage } from "@lunora/storage";\n\nexport const make = [buildSignedUrl, createStorage];\n`,
            ["storage"],
        ],
        ["a ctx.storage read", `export const f = async ({ ctx }) => ctx.storage.getUrl("a");\n`, ["storage"]],
    ])("gates object storage on what the app reaches, not on importing %s", async (_case, source, expected) => {
        expect.assertions(2);

        // No registered target rates `objectStorage` unsupported today, so the
        // synthetic matrix stands in for the first one that does.
        const { gateAgainstMatrix } = await import("../src/platform-target");
        const { discoverFeatureUsage } = await import("../src/discover/feature-usage");
        const { Project } = await import("ts-morph");
        const directory = mkdtempSync(join(tmpdir(), "lunora-storage-gate-"));

        try {
            writeFileSync(join(directory, "files.ts"), source, "utf8");

            const usage = discoverFeatureUsage(new Project({ skipAddingFilesFromTsConfig: true }), directory);
            const result = gateAgainstMatrix(
                usage,
                { features: { objectStorage: { level: "unsupported" } }, id: "no-storage", name: "No-Storage Host" },
                "no-storage",
            );

            expect(usage.storage).toBe(expected.length > 0);
            expect(result.diagnostics.map((diagnostic) => diagnostic.feature)).toStrictEqual(expected);
        } finally {
            rmSync(directory, { force: true, recursive: true });
        }
    });

    it("fails closed on a feature the matrix omits, under its own diagnostic name", async () => {
        expect.assertions(5);

        // A partial matrix that RATES `ai` but says nothing about `browser` — the
        // shape a WIP second host ships mid-implementation. `browser` must not
        // silently pass through just because the key is absent: every `features`
        // key is optional, so an omission is indistinguishable from "unsupported"
        // unless the gate treats it as such.
        const partialTarget: PlatformCapabilities = {
            id: "partial",
            name: "Partial Host",
            features: {
                ai: { level: "native" },
            },
        };

        const { gateAgainstMatrix } = await import("../src/platform-target");
        const usage: FeatureUsage = { ...ALL_OFF, ai: true, browser: true };

        const result = gateAgainstMatrix(usage, partialTarget, "partial");

        // Fails closed: the surface is omitted exactly as an explicit "unsupported" would be.
        expect(result.usage.browser).toBe(false);
        expect(result.usage.ai).toBe(true);

        expect(result.diagnostics).toHaveLength(1);
        expect(result.diagnostics[0]?.name).toBe("platform_undeclared_feature");
        expect(result.diagnostics[0]?.feature).toBe("browser");
    });

    it("reports an unknown target and leaves the surface un-gated", async () => {
        expect.assertions(3);

        const { gatePlatformFeatures } = await import("../src/platform-target");
        const usage: FeatureUsage = { ...ALL_OFF, browser: true };

        const result = gatePlatformFeatures(usage, "some-future-host");

        // Fail safe: no matrix to gate against → nothing omitted...
        expect(result.usage).toStrictEqual(usage);
        // ...but a single error diagnostic flags the unconfigured target.
        expect(result.diagnostics).toHaveLength(1);
        expect(result.diagnostics[0]?.name).toBe("platform_unknown_target");
    });

    it("never gates app-level features that have no platform mapping", async () => {
        expect.assertions(1);

        const { gatePlatformFeatures } = await import("../src/platform-target");
        // flags / access / payments / r2sql / notify are credential-based
        // add-ons (they work anywhere fetch works), not platform primitives — they
        // must survive any target unchanged. `images` is NOT in this list: it is
        // binding-based (`env.IMAGES`) and gated like `browser`/`vectors`. The
        // list is spelled out here and derived from the source in "capability
        // classification" below, which is what stops the two drifting again.
        const usage: FeatureUsage = { ...ALL_OFF, access: true, flags: true, notify: true, payments: true, r2sql: true };

        const result = gatePlatformFeatures(usage, "cloudflare");

        expect(result.usage).toStrictEqual(usage);
    });

    it("gates ctx.x402 on a target without a secrets store", async () => {
        expect.assertions(4);

        const { gatePlatformFeatures } = await import("../src/platform-target");
        // The generated rail reads its wallet key through `ctx.secrets`, which `celld`
        // rates unsupported, so raw-key and CDP custody would fail on the first payment.
        const usage: FeatureUsage = { ...ALL_OFF, x402: true };

        expect(gatePlatformFeatures(usage, "cloudflare").usage.x402).toBe(true);
        // `node` maps ctx.secrets onto process.env (createNodeSecretBindings), so the rail has its key there.
        expect(gatePlatformFeatures(usage, "node").usage.x402).toBe(true);

        const celld = gatePlatformFeatures(usage, "celld");

        expect(celld.usage.x402).toBe(false);
        expect(celld.diagnostics).toMatchObject([{ feature: "x402", name: "platform_unsupported_feature" }]);
    });

    it("keeps ctx.sql on node, which builds the Hyperdrive binding from DATABASE_URL, and gates it on celld", async () => {
        expect.assertions(3);

        const { gatePlatformFeatures } = await import("../src/platform-target");
        const usage: FeatureUsage = { ...ALL_OFF, hyperdrive: true };
        const node = gatePlatformFeatures(usage, "node");

        expect(node.usage.hyperdrive).toBe(true);
        expect(node.diagnostics).toStrictEqual([]);
        expect(gatePlatformFeatures(usage, "celld").diagnostics).toMatchObject([{ feature: "hyperdrive", name: "platform_unsupported_feature" }]);
    });

    // Plan 234: `node` is a REGISTERED target (unlike the synthetic "partial"
    // matrix above), so this exercises the real `NODE_CAPABILITIES` matrix
    // through the actual registry lookup — the thing `platformMatrixIds`
    // reports and `resolveCodegenTarget`/`lunora.config.*`'s `target` field select.
    it("gates a project declaring an unsupported ctx.* for the node target", async () => {
        expect.assertions(6);

        const { gatePlatformFeatures } = await import("../src/platform-target");
        // `browser`, `container`, and `images` are rated "unsupported" for node
        // (`NODE_CAPABILITIES` — no headless-browser, container, or Images
        // binding is implemented by `@lunora/platform-node`), so codegen gates
        // all three off.
        //
        // `scheduler` was gated off too under plan 267, when the Node host
        // stored and timed jobs but never dispatched them. It dispatches now
        // (`onDispatch`) and re-arms its durable rows on construction, so it is
        // back to "emulated" and must survive gating — alongside `kv`, which
        // has been a real better-sqlite3-backed implementation throughout.
        const usage: FeatureUsage = { ...ALL_OFF, browser: true, container: true, images: true, kv: true, scheduler: true };

        const result = gatePlatformFeatures(usage, "node");

        expect(result.usage.browser).toBe(false);
        expect(result.usage.container).toBe(false);
        expect(result.usage.images).toBe(false);
        expect(result.usage.scheduler).toBe(true);
        expect(result.usage.kv).toBe(true);
        expect(result.diagnostics.map((diagnostic) => diagnostic.feature).toSorted((a, b) => String(a).localeCompare(String(b)))).toStrictEqual([
            "browser",
            "container",
            "images",
        ]);
    });

    // `celld` is the second spike target (see `@lunora/platform-celld`): a
    // Workers-compatible self-hosted Durable Objects runtime whose matrix
    // (`CELLD_CAPABILITIES`, tracking celld v0.6.1) rates the bindings celld
    // actually ships — KV, R2, D1, Queues, Workflows, Cron Triggers — as real
    // support, so those (and the queue-backed `mail`) must survive gating. What
    // it gates is the managed Cloudflare services celld has no binding for.
    /** The capability key the remediation names (`… marks "workflowRollback" as …`). */
    const QUOTED_KEY = /"(\w+)"/u;

    // Rollback and egress fail at first use on celld rather than run without the
    // feature, so they are gated from the app's declaration, not discovered in
    // production. Worker Loaders (`jsCodeTool`) exist on both Workers hosts only.
    it.each([
        ["celld", ["containerEgressPolicy", "containerRuntimeScheduling", "containerSandboxTools", "workflowRollback"]],
        ["node", ["containerEgressPolicy", "containerRuntimeScheduling", "containerSandboxTools", "workerLoaders"]],
        ["cloudflare", []],
    ])(
        "gates step rollback, container egress policies, container scheduling, container sandbox helpers and worker loaders per target (%s)",
        async (target, refused) => {
            expect.assertions(1);

            const { gatePlatformFeatures } = await import("../src/platform-target");
            const result = gatePlatformFeatures(ALL_OFF, target, {
                containerEgressPolicy: true,
                containerRuntimeScheduling: true,
                containerSandboxTools: true,
                workerLoaders: true,
                workflowRollback: true,
            });

            expect(
                result.diagnostics
                    .filter((diagnostic) => diagnostic.name === "platform_unsupported_feature")
                    .map((diagnostic) => QUOTED_KEY.exec(diagnostic.remediation)?.[1])
                    .toSorted((a, b) => String(a).localeCompare(String(b))),
            ).toStrictEqual(refused);
        },
    );

    it.each([
        ["celld", true],
        ["node", true],
        ["cloudflare", false],
    ])("gates scheduled workflows per target (%s)", async (target, refused) => {
        expect.assertions(1);

        const { gatePlatformFeatures } = await import("../src/platform-target");
        const result = gatePlatformFeatures(ALL_OFF, target, { workflowSchedules: true });

        expect(result.signals.workflowSchedules).toBe(!refused);
    });

    it.each([
        ["celld", true],
        ["node", true],
        ["cloudflare", false],
    ])("gates a requestSecretTool agent per target (%s)", async (target, refused) => {
        expect.assertions(2);

        const { gatePlatformFeatures } = await import("../src/platform-target");
        const result = gatePlatformFeatures(ALL_OFF, target, { secretValues: true });

        expect(result.signals.secretValues).toBe(!refused);
        expect(
            result.diagnostics
                .filter((diagnostic) => diagnostic.name === "platform_unsupported_feature")
                .map((diagnostic) => QUOTED_KEY.exec(diagnostic.remediation)?.[1]),
        ).toStrictEqual(refused ? ["secretValues"] : []);
    });

    it.each(["celld", "node", "cloudflare"])("lets topics through on every target, since each rates them emulated (%s)", async (target) => {
        expect.assertions(2);

        const { gatePlatformFeatures } = await import("../src/platform-target");
        const result = gatePlatformFeatures(ALL_OFF, target, { queues: true, topics: true });

        expect(result.signals.topics).toBe(true);
        expect(result.diagnostics.filter((diagnostic) => diagnostic.name === "platform_unsupported_feature")).toStrictEqual([]);
    });

    it.each(["celld", "node", "cloudflare"])("lets application events through on every target, since each rates them emulated (%s)", async (target) => {
        expect.assertions(2);

        const { gatePlatformFeatures } = await import("../src/platform-target");
        const result = gatePlatformFeatures(ALL_OFF, target, { events: true });

        expect(result.signals.events).toBe(true);
        expect(result.diagnostics.filter((diagnostic) => diagnostic.name.startsWith("platform_"))).toStrictEqual([]);
    });

    it("gates the celld target on what celld actually lacks, not on the whole surface", async () => {
        expect.assertions(7);

        const { gatePlatformFeatures } = await import("../src/platform-target");
        const usage: FeatureUsage = { ...ALL_OFF, ai: true, kv: true, mail: true, scheduler: true, storage: true, vectors: true };

        const result = gatePlatformFeatures(usage, "celld");

        expect(result.usage.kv).toBe(true);
        expect(result.usage.storage).toBe(true);
        expect(result.usage.scheduler).toBe(true);
        expect(result.usage.mail).toBe(true);
        // Emulated through LUNORA_AI_PROXY_URL, so ctx.ai is still emitted.
        expect(result.usage.ai).toBe(true);
        expect(result.diagnostics.every((diagnostic) => diagnostic.name === "platform_unsupported_feature")).toBe(true);
        expect(result.diagnostics.map((diagnostic) => diagnostic.feature).toSorted((a, b) => String(a).localeCompare(String(b)))).toStrictEqual(["vectors"]);
    });

    // AI Search is a Cloudflare-only managed service with no host contract
    // behind it: celld and node rate it unsupported, so `ctx.aiSearch` must be
    // withheld there with a diagnostic rather than emitted as a runtime throw.
    it.each([
        ["cloudflare", true, []],
        ["celld", false, ["platform_unsupported_feature"]],
        ["node", false, ["platform_unsupported_feature"]],
    ])("gates ctx.aiSearch against the %s matrix", async (target, kept, diagnostics) => {
        expect.assertions(2);

        const { gatePlatformFeatures } = await import("../src/platform-target");
        const result = gatePlatformFeatures({ ...ALL_OFF, aiSearch: true }, target);

        expect(result.usage.aiSearch).toBe(kept);
        expect(result.diagnostics.map((diagnostic) => diagnostic.name)).toStrictEqual(diagnostics);
    });

    // The Analytics SQL binding exists only on Cloudflare. Its REST transport is
    // importable anywhere, but it reads Cloudflare-hosted data, so celld and node
    // rate the ctx surface unsupported and must withhold it with a diagnostic.
    it.each([
        ["cloudflare", true, []],
        ["celld", false, ["platform_unsupported_feature"]],
        ["node", false, ["platform_unsupported_feature"]],
    ])("gates ctx.analyticsSql against the %s matrix", async (target, kept, diagnostics) => {
        expect.assertions(2);

        const { gatePlatformFeatures } = await import("../src/platform-target");
        const result = gatePlatformFeatures({ ...ALL_OFF, analyticsSql: true }, target);

        expect(result.usage.analyticsSql).toBe(kept);
        expect(result.diagnostics.map((diagnostic) => diagnostic.name)).toStrictEqual(diagnostics);
    });
});

describe("project-declared target", () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const fixtureRoot = join(here, "fixtures", "simple");
    let workdir: string;

    beforeEach(() => {
        workdir = mkdtempSync(join(tmpdir(), "lunora-target-"));
        cpSync(join(fixtureRoot, "lunora"), join(workdir, "lunora"), { recursive: true });
    });

    afterEach(() => {
        rmSync(workdir, { force: true, recursive: true });
    });

    const writeConfig = (body: string): void => {
        writeFileSync(join(workdir, "lunora.config.ts"), `export default ${body};\n`, "utf8");
    };

    const diagnosticNames = (target?: string): string[] =>
        runCodegen({ projectRoot: workdir, target, wranglerQueueProducers: [] }).platformDiagnostics.map((diagnostic) => diagnostic.name);

    it("gates against the project's declared target when the caller passes none", () => {
        expect.assertions(2);

        expect(diagnosticNames()).toStrictEqual([]);

        writeConfig(`{ "target": "aws" }`);

        // The point of resolving inside `runCodegen`: a call site that forgets
        // to thread a target would otherwise emit the DEFAULT surface with no
        // diagnostic at all, and the mismatch would only surface at runtime on
        // the deployed app.
        expect(diagnosticNames()).toStrictEqual(["platform_unknown_target"]);
    });

    it("recognises node as a registered target end-to-end through runCodegen", () => {
        expect.assertions(1);

        // The `simple` fixture uses none of the gated ctx.* surfaces, so a
        // recognised target with an honest matrix produces no diagnostics —
        // same shape as the default Cloudflare case above, proving `node` is
        // resolved through the real registry (`PLATFORM_MATRICES`), not
        // rejected as `platform_unknown_target` the way "aws" is.
        writeConfig(`{ "target": "node" }`);

        expect(diagnosticNames()).toStrictEqual([]);
    });

    it("recognises celld as a registered target end-to-end through runCodegen", () => {
        expect.assertions(1);

        // Same shape as the `node` case: the fixture uses no gated ctx.*
        // surface, so a registered target resolves through `PLATFORM_MATRICES`
        // with no diagnostics rather than failing as `platform_unknown_target`.
        writeConfig(`{ "target": "celld" }`);

        expect(diagnosticNames()).toStrictEqual([]);
    });

    it("reads a quoted key, which is valid TypeScript", () => {
        expect.assertions(1);

        // ts-morph's `getName()` keeps the quotes on a string-literal key, so
        // `{ "target": … }` read as the name `"target"` and was ignored — the
        // project silently got the default provider.
        writeConfig(`{ "target": "aws" }`);

        expect(diagnosticNames()).toStrictEqual(["platform_unknown_target"]);
    });

    it("warns rather than silently defaulting when the target cannot be read as a literal", () => {
        expect.assertions(1);

        // The sync reader parses literals; `runCodegen` resolves the target inside
        // itself and cannot await. Falling back to the default in SILENCE meant a
        // project that declared `node` got the Cloudflare surface emitted and the
        // wrangler toolchain run — the wrong-provider outcome this file's own
        // `readProjectTarget` docblock refuses.
        writeConfig(`{ target: ["a", "ws"].join("") }`);

        expect(diagnosticNames()).toStrictEqual(["platform_unreadable_target"]);
    });

    it("says nothing when the config simply declares no target", () => {
        expect.assertions(1);

        // "no target declared" and "a target I could not read" must not be the
        // same silence, but they must also not be the same warning.
        writeConfig(`{ remote: true }`);

        expect(diagnosticNames()).toStrictEqual([]);
    });

    it("does not read an unreadable advisor floor as an unreadable target", () => {
        expect.assertions(1);

        // `advisor.minSeverity` reports its own finding; the target warning means
        // "you may be shipping to the wrong provider", which this is not.
        writeConfig(`{ advisor: { minSeverity: ["w", "arn"].join("") } }`);

        expect(diagnosticNames()).toStrictEqual([]);
    });

    it("says nothing when --target was passed, which wins anyway", () => {
        expect.assertions(1);

        writeConfig(`{ target: ["a", "ws"].join("") }`);

        expect(diagnosticNames("cloudflare")).toStrictEqual([]);
    });

    it("reads the target from a real TypeScript config, comments and all", () => {
        expect.assertions(1);

        // This path is `runCodegen` -> `readProjectTarget` -> the LITERAL reader
        // (ts-morph), not the `jiti` evaluator: `runCodegen` is synchronous. In a
        // file whose central risk is having two readers, naming the wrong one is
        // worse than saying nothing.
        writeConfig(`{\n    // the target we ship to\n    target: "aws",\n}`);

        expect(diagnosticNames()).toStrictEqual(["platform_unknown_target"]);
    });

    it("lets an explicit target override the project config", () => {
        expect.assertions(1);

        writeConfig(`{ "target": "aws" }`);

        expect(diagnosticNames("cloudflare")).toStrictEqual([]);
    });

    it("degrades to the default on an unusable config rather than throwing", () => {
        expect.assertions(3);

        writeConfig("{ not json");

        expect(readProjectTarget(workdir)).toBeUndefined();

        writeConfig(`{ "target": 42 }`);

        // A non-string is a shape error, not a name the user meant — unlike a
        // misspelled string, which must reach the registry and be rejected.
        expect(readProjectTarget(workdir)).toBeUndefined();
        expect(resolveCodegenTarget(workdir)).toBe("cloudflare");
    });
});

describe("capability classification", () => {
    /** A matrix that rates nothing — the shape a WIP host ships before it fills its features in. */
    const EMPTY_MATRIX: PlatformCapabilities = { id: "empty", name: "Empty Host", features: {} };

    it("covers every capability the codegen table declares", async () => {
        expect.assertions(1);

        const { CAPABILITIES } = await import("../src/capabilities");
        const { CAPABILITY_TO_FEATURE } = await import("../src/platform-target");

        // `CAPABILITY_TO_FEATURE` is a total `Record`, so a `CapabilityKey` with no
        // classification fails `tsc` rather than this test — that is the enforcement,
        // and it is why the old complement-list-plus-partition-test is gone. What
        // `tsc` cannot see is the OTHER direction: `CAPABILITIES` is a runtime array,
        // and a row added there without widening `CapabilityKey` would leave a real
        // capability absent from the map. That is the fail-open `notify` had, where
        // `gateAgainstMatrix` never iterated it and `ctx.notify` shipped un-gated.
        expect(CAPABILITIES.map((capability) => capability.key).filter((key) => !(key in CAPABILITY_TO_FEATURE))).toStrictEqual([]);
    });

    it("fails closed for every gated capability against a matrix that rates nothing", async () => {
        expect.assertions(2);

        const { CAPABILITY_TO_FEATURE, gateAgainstMatrix } = await import("../src/platform-target");
        const gatedKeys = (Object.entries(CAPABILITY_TO_FEATURE) as [CapabilityKey, string | null][])
            .filter(([, feature]) => feature !== null)
            .map(([key]) => key);
        const usage: FeatureUsage = { ...ALL_OFF, ...Object.fromEntries(gatedKeys.map((key) => [key, true])) };

        const result = gateAgainstMatrix(usage, EMPTY_MATRIX, "empty");

        // Generalizes the single-feature `browser` case above to the whole map: a
        // mapped capability the matrix says nothing about is dropped and diagnosed.
        expect(gatedKeys.filter((key) => result.usage[key])).toStrictEqual([]);
        expect(result.diagnostics.map((diagnostic) => diagnostic.feature).toSorted((a, b) => String(a).localeCompare(String(b)))).toStrictEqual(
            gatedKeys.toSorted((a, b) => a.localeCompare(b)),
        );
    });

    it("emits the credential-based capabilities un-gated on a matrix that rates nothing", async () => {
        expect.assertions(2);

        const { CAPABILITY_TO_FEATURE, gateAgainstMatrix } = await import("../src/platform-target");
        const exempt = (Object.entries(CAPABILITY_TO_FEATURE) as [CapabilityKey, string | null][])
            .filter(([, feature]) => feature === null)
            .map(([key]) => key);

        // `notify` is deliberately classified credential-based rather than mapped:
        // Web Push / FCM are `fetch` under VAPID / FCM credentials, the subscription
        // store is caller-supplied with an in-memory fallback, and the fan-out seam
        // takes the producer as an argument — nothing in `@lunora/notify` holds a
        // host binding, so there is no target on which the surface should be dropped.
        expect(exempt).toContain("notify");

        const usage: FeatureUsage = { ...ALL_OFF, ...Object.fromEntries(exempt.map((key) => [key, true])) };

        // A matrix that rates no `liveStreams` withholds live streams: the fail-closed arm.
        expect(gateAgainstMatrix(usage, EMPTY_MATRIX, "empty")).toStrictEqual({ diagnostics: [], liveStreamsWithheld: true, signals: {}, usage });
    });
});

describe("app-declarable signals with no capability row", () => {
    /** A matrix that rates nothing — the shape a WIP host ships before it fills its features in. */
    const EMPTY_MATRIX: PlatformCapabilities = { features: {}, id: "empty", name: "Empty Host" };

    it("diagnoses a declared feature the target marks unsupported", async () => {
        expect.assertions(3);

        // Regression: `CAPABILITY_TO_FEATURE` only covers app-imported `ctx.*`
        // add-ons, so `durableStreams` (and `globalTables` / `queues` /
        // `crossShardFanout` / `secrets`) were rated in every matrix and consulted
        // by nothing — a durable `.stream()` on `target: "node"` emitted its full
        // surface with no diagnostic and silently behaved as ephemeral.
        const { gateAgainstMatrix } = await import("../src/platform-target");
        const matrix: PlatformCapabilities = {
            features: { durableStreams: { level: "unsupported" }, secrets: { level: "native" } },
            id: "some-host",
            name: "Some Host",
        };

        const result = gateAgainstMatrix(ALL_OFF, matrix, "some-host", { durableStreams: true, secrets: true });

        expect(result.diagnostics).toHaveLength(1);
        expect(result.diagnostics[0]?.name).toBe("platform_unsupported_feature");
        expect(result.diagnostics[0]?.message).toContain("durable streams");
    });

    it("diagnoses a defineLiveStream on a host that rates liveStreams unsupported, and not on one that supports it", async () => {
        expect.assertions(4);

        // `liveStreams` is rated in every matrix; a `defineLiveStream` on a host without it must be refused,
        // and a supporting host must pass with no diagnostic.
        const { gateAgainstMatrix } = await import("../src/platform-target");
        const unsupported: PlatformCapabilities = {
            features: { liveStreams: { level: "unsupported" } },
            id: "no-live",
            name: "No Live",
        };
        const supported: PlatformCapabilities = {
            features: { liveStreams: { level: "native" } },
            id: "live",
            name: "Live",
        };

        const refused = gateAgainstMatrix(ALL_OFF, unsupported, "no-live", { liveStreams: true });

        expect(refused.diagnostics).toHaveLength(1);
        expect(refused.diagnostics[0]?.name).toBe("platform_unsupported_feature");
        expect(refused.diagnostics[0]?.message).toContain("live topic streams");
        expect(gateAgainstMatrix(ALL_OFF, supported, "live", { liveStreams: true }).diagnostics).toStrictEqual([]);
    });

    it("diagnoses a declared `.deliveryAuthorization(...)` on a host that rates it unsupported, and not on one that supports it", async () => {
        expect.assertions(4);

        // The builder method is a signal, not a `ctx.*` row: without the signal the
        // gate had no way to refuse it, and the emitted app builder carried the
        // method onto a host whose shard answers its authority-fenced routes 501.
        const { gateAgainstMatrix } = await import("../src/platform-target");
        const unsupported: PlatformCapabilities = {
            features: { deliveryAuthorization: { level: "unsupported" } },
            id: "no-auth",
            name: "No Auth",
        };
        const supported: PlatformCapabilities = {
            features: { deliveryAuthorization: { level: "native" } },
            id: "auth",
            name: "Auth",
        };

        const refused = gateAgainstMatrix(ALL_OFF, unsupported, "no-auth", { deliveryAuthorization: true });

        expect(refused.diagnostics).toHaveLength(1);
        expect(refused.diagnostics[0]?.name).toBe("platform_unsupported_feature");
        expect(refused.diagnostics[0]?.message).toContain("delivery authorization");
        expect(gateAgainstMatrix(ALL_OFF, supported, "auth", { deliveryAuthorization: true }).diagnostics).toStrictEqual([]);
    });

    it("rates the builder method available only where the matrix supports it, failing closed on an unrated key", async () => {
        expect.assertions(4);

        const { platformFeatureAvailable } = await import("../src/platform-target");

        expect(platformFeatureAvailable("cloudflare", "deliveryAuthorization")).toBe(true);
        expect(platformFeatureAvailable("node", "deliveryAuthorization")).toBe(false);
        expect(platformFeatureAvailable("celld", "deliveryAuthorization")).toBe(false);
        // An unregistered target has no matrix to gate against, so nothing is withheld.
        expect(platformFeatureAvailable("unregistered-host", "deliveryAuthorization")).toBe(true);
    });

    it("diagnoses a `.commitOrdered()` table the target cannot order", async () => {
        expect.assertions(3);

        // `commitOrderedTables` was rated in every matrix and read by nothing, so
        // a host marking it unsupported emitted the full `.commitOrdered()`
        // surface and silently dropped the ordering guarantee — which is the only
        // thing the feature is.
        const { gateAgainstMatrix } = await import("../src/platform-target");
        const matrix: PlatformCapabilities = {
            features: { commitOrderedTables: { level: "unsupported" } },
            id: "some-host",
            name: "Some Host",
        };

        const result = gateAgainstMatrix(ALL_OFF, matrix, "some-host", { commitOrderedTables: true });

        expect(result.diagnostics).toHaveLength(1);
        expect(result.diagnostics[0]?.name).toBe("platform_unsupported_feature");
        expect(result.diagnostics[0]?.message).toContain("commit-ordered tables");
    });

    it("diagnoses a named global database the target cannot host", async () => {
        expect.assertions(4);

        // A schema that names a second D1 database needs a target that can hand the shard a writer per binding. A host
        // that rates `globalDatabases` unsupported must refuse the app rather than emit a surface it cannot serve, while
        // an app whose `.global()` tables all live in the default database is not asked about it.
        const { gateAgainstMatrix } = await import("../src/platform-target");
        const matrix: PlatformCapabilities = {
            features: { globalDatabases: { level: "unsupported" }, globalTables: { level: "native" } },
            id: "some-host",
            name: "Some Host",
        };

        const named = gateAgainstMatrix(ALL_OFF, matrix, "some-host", { globalDatabases: true, globalTables: true });
        const unnamed = gateAgainstMatrix(ALL_OFF, matrix, "some-host", { globalTables: true });

        expect(named.diagnostics).toHaveLength(1);
        expect(named.diagnostics[0]?.name).toBe("platform_unsupported_feature");
        expect(named.diagnostics[0]?.message).toContain("named global databases");
        expect(unnamed.diagnostics).toHaveLength(0);
    });

    it("diagnoses a relation graph the target cannot traverse", async () => {
        expect.assertions(4);

        // The `v.id(...)` columns are what make `ctx.db.related` meaningful, and
        // they are a schema declaration — so a host that cannot serve the
        // traversal's per-hop read shape must refuse the app rather than emit a
        // `related` that fails on the first hop.
        const { gateAgainstMatrix } = await import("../src/platform-target");
        const matrix: PlatformCapabilities = {
            features: { relationGraph: { level: "unsupported" } },
            id: "some-host",
            name: "Some Host",
        };

        const result = gateAgainstMatrix(ALL_OFF, matrix, "some-host", { relationGraph: true });

        expect(result.diagnostics).toHaveLength(1);
        expect(result.diagnostics[0]?.name).toBe("platform_unsupported_feature");
        expect(result.diagnostics[0]?.message).toContain("relation-graph traversal");
        expect(result.signals.relationGraph).toBe(false);
    });

    it("fails closed on an unrated app-declarable feature", async () => {
        expect.assertions(2);

        const { gateAgainstMatrix } = await import("../src/platform-target");
        const result = gateAgainstMatrix(ALL_OFF, EMPTY_MATRIX, "empty", { globalTables: true });

        expect(result.diagnostics).toHaveLength(1);
        expect(result.diagnostics[0]?.name).toBe("platform_undeclared_feature");
    });

    it("reports a feature reachable both ways exactly once, and still rejects it", async () => {
        expect.assertions(4);

        // `vectorStore` is a capability (`ctx.vectors`) AND a schema signal
        // (`.vectorize()`), and an app that does both has one problem, not two.
        const { gateAgainstMatrix } = await import("../src/platform-target");
        const matrix: PlatformCapabilities = { features: { vectorStore: { level: "unsupported" } }, id: "some-host", name: "Some Host" };

        const result = gateAgainstMatrix({ ...ALL_OFF, vectors: true }, matrix, "some-host", { vectorStore: true });

        expect(result.diagnostics).toHaveLength(1);
        expect(result.diagnostics[0]?.feature).toBe("vectors");

        // Deduping the DIAGNOSTIC must not dedupe the REJECTION. Leaving the
        // signal `true` here let `hasVectors` read it as accepted and emit
        // `ctx.vectors` anyway — in the most common shape, since an app that
        // declares a vector index almost always queries it too.
        expect(result.usage.vectors).toBe(false);
        expect(result.signals.vectorStore).toBe(false);
    });

    it("says nothing about a feature the app does not declare", async () => {
        expect.assertions(1);

        const { gateAgainstMatrix } = await import("../src/platform-target");

        expect(gateAgainstMatrix(ALL_OFF, EMPTY_MATRIX, "empty", { durableStreams: false }).diagnostics).toStrictEqual([]);
    });
});

/**
 * The gate as an app author meets it: a real `runCodegen` over a real project
 * whose `lunora.config.ts` declares `target: "node"`, asserting on what codegen
 * EMITTED — the diagnostics it returned and the surface it wrote — rather than
 * on an intermediate flag. Asserting the flag is how the `browserTool` hole
 * below survived a passing test suite: `usage.browser` was correctly `false`
 * while `ctx.browser` was emitted anyway.
 */
describe("app-declared surfaces, gated end-to-end through runCodegen", () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const fixtureRoot = join(here, "fixtures", "simple");
    let workdir: string;

    beforeEach(() => {
        workdir = mkdtempSync(join(tmpdir(), "lunora-target-node-"));
        cpSync(join(fixtureRoot, "lunora"), join(workdir, "lunora"), { recursive: true });
        writeFileSync(join(workdir, "lunora.config.ts"), `export default { target: "node" };\n`, "utf8");
    });

    afterEach(() => {
        rmSync(workdir, { force: true, recursive: true });
    });

    const write = (name: string, source: string): void => {
        writeFileSync(join(workdir, "lunora", name), source, "utf8");
    };

    /** Append a table to the fixture schema's `defineSchema({ … })` object. */
    const appendTable = (source: string): void => {
        const schemaPath = join(workdir, "lunora", "schema.ts");
        const text = readFileSync(schemaPath, "utf8");
        const close = text.lastIndexOf("});");

        writeFileSync(schemaPath, `${text.slice(0, close)}${source}\n${text.slice(close)}`, "utf8");
    };

    const codegen = (): ReturnType<typeof runCodegen> => runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] });

    const writeWorkflowCron = (): void => {
        write(
            "workflows.ts",
            `import { defineWorkflow } from "@lunora/workflow";\n\nexport const digestPipeline = defineWorkflow({ handler: async () => undefined });\n`,
        );
        write(
            "crons.ts",
            `import { cronJobs } from "@lunora/server";\nimport { workflows } from "./_generated/api.js";\n\nconst crons = cronJobs();\n\ncrons.daily("nightly-digest", { hourUTC: 9, minuteUTC: 0 }, workflows.digestPipeline, {});\n\nexport default crons;\n`,
        );
    };

    it("refuses a cron that starts a workflow on node, which has nothing to start one from a tick", () => {
        expect.assertions(2);

        // `cronTriggers` alone passed this app, which then failed at createNodePlatform.
        writeWorkflowCron();

        const result = codegen();
        const diagnostic = result.platformDiagnostics.find((entry) => entry.message.includes("start a workflow"));

        expect(diagnostic).toMatchObject({ level: "error", name: "platform_unsupported_feature", target: "node" });
        expect(result.platformDiagnostics.filter((entry) => entry.message.includes("cron triggers"))).toStrictEqual([]);
    });

    it("lets a cron that starts a workflow through on cloudflare", () => {
        expect.assertions(1);

        writeFileSync(join(workdir, "lunora.config.ts"), `export default { target: "cloudflare" };\n`, "utf8");
        writeWorkflowCron();

        expect(codegen().platformDiagnostics).toStrictEqual([]);
    });

    it("emits a declared cron for node, whose host walks LUNORA_CRONS into its scheduler", () => {
        expect.assertions(3);

        // `cronJobs` is imported from `@lunora/server`, so the `featureUsage` arm
        // (keyed on a `@lunora/scheduler` import) cannot see one; the
        // `cronTriggers` signal can. Node rates it emulated now that
        // `createNodePlatform({ crons })` arms the map.
        write(
            "crons.ts",
            `import { cronJobs } from "@lunora/server";\n\nconst crons = cronJobs();\n\ncrons.daily("nightly-billing-sweep", { hourUTC: 3, minuteUTC: 0 }, internal.messages.purge, {});\n\nexport default crons;\n`,
        );

        const result = codegen();

        expect(result.cronTriggers).toStrictEqual(["0 3 * * *"]);
        expect(result.platformDiagnostics).toStrictEqual([]);
        expect(result.generated.crons).toContain('"0 3 * * *"');
    });

    // The whole path: the declaration in `lunora/`, the discovery pass, the
    // declaration surface handing the signal to the gate, and the diagnostic
    // `lunora deploy` blocks on.
    it("gates a step rollback and a container egress policy declared in lunora/ on celld", () => {
        expect.assertions(2);

        writeFileSync(join(workdir, "lunora.config.ts"), `export default { target: "celld" };\n`, "utf8");
        write(
            "steps.ts",
            `import { defineStep } from "@lunora/workflow";\n\nexport const charge = defineStep("charge", { args: {}, handler: async () => 1, rollback: async () => {} });\n`,
        );
        write(
            "containers.ts",
            `import { defineContainer } from "@lunora/container";\n\nexport const box = defineContainer({ allowedHosts: ["example.com"], image: "./Dockerfile" });\n`,
        );

        const messages = codegen()
            .platformDiagnostics.filter((diagnostic) => diagnostic.name === "platform_unsupported_feature")
            .map((diagnostic) => diagnostic.message);

        expect(messages.some((message) => message.includes("workflow step rollback"))).toBe(true);
        expect(messages.some((message) => message.includes("container egress policies"))).toBe(true);
    });

    it("withholds `.scheduler({ instanceName })` on node, whose scheduler is one instance, and diagnoses an app that sets it", () => {
        expect.assertions(4);

        // Events are delivered as scheduled jobs, so declaring one is what emits `.scheduler()`.
        writeFileSync(
            join(workdir, "lunora", "events.ts"),
            'import { defineEvents, v } from "@lunora/server";\nexport default defineEvents({ ping: { name: "ping", payload: v.object({}) } });\n',
            "utf8",
        );

        const configWith = (target: string): void => {
            writeFileSync(
                join(workdir, "lunora.config.ts"),
                `export default {\n    target: "${target}",\n    app: (app: { scheduler: (declaration: unknown) => unknown }) => app.scheduler({ instanceName: (shardKey: string) => shardKey }),\n};\n`,
                "utf8",
            );
        };

        configWith("node");
        const node = codegen();

        expect(node.platformDiagnostics.map((diagnostic) => diagnostic.message).join("\n")).toContain("a scheduler instance per shard");
        expect(node.generated.app).not.toContain("instanceName");

        configWith("cloudflare");
        const cloudflare = codegen();

        expect(cloudflare.platformDiagnostics).toStrictEqual([]);
        expect(cloudflare.generated.app).toContain("instanceName?: (shardKey: string) => string;");
    });

    it("withholds the .deliveryAuthorization() builder on node and celld, and keeps it on cloudflare", () => {
        expect.assertions(9);

        // The real shape: the hook sits in `lunora.config.*` at the project root,
        // outside `lunora/`. The builder method is emitted whether or not the app
        // calls it, so node and celld withhold it even when no diagnostic is raised
        // for an app that never uses it (checked below).
        const configWith = (target: string): void => {
            writeFileSync(
                join(workdir, "lunora.config.ts"),
                `export default {\n    target: "${target}",\n    app: (app: { deliveryAuthorization: (selector: () => unknown) => unknown }) => app.deliveryAuthorization(() => undefined),\n};\n`,
                "utf8",
            );
        };

        configWith("node");
        const node = codegen();

        expect(node.platformDiagnostics.map((diagnostic) => diagnostic.name)).toStrictEqual(["platform_unsupported_feature"]);
        expect(node.platformDiagnostics[0]?.message).toContain("delivery authorization");
        expect(node.platformDiagnostics[0]?.target).toBe("node");
        expect(node.generated.app).not.toContain("public deliveryAuthorization(");
        expect(node.generated.app).not.toContain("deliveryAuthorization: this.deliveryAuthorizationSelector");

        configWith("celld");
        const celld = codegen();

        expect(celld.platformDiagnostics.map((diagnostic) => diagnostic.name)).toStrictEqual(["platform_unsupported_feature"]);
        expect(celld.generated.app).not.toContain("public deliveryAuthorization(");

        configWith("cloudflare");
        const cloudflare = codegen();

        expect(cloudflare.platformDiagnostics).toStrictEqual([]);
        expect(cloudflare.generated.app).toContain("public deliveryAuthorization(");
    });

    it("ignores a deliveryAuthorization method on an unrelated object or a bare call, on node", () => {
        expect.assertions(2);

        // Only a call on the app builder declares the feature; a same-named
        // method or helper elsewhere under lunora/ must not gate the build.
        write(
            "auth.ts",
            `const myObject = { deliveryAuthorization: (value: unknown) => value };\n\nexport const verdict = myObject.deliveryAuthorization(1);\n\nfunction deliveryAuthorization(value: unknown) {\n    return value;\n}\n\nexport const other = deliveryAuthorization(2);\n`,
        );

        const result = codegen();

        expect(result.platformDiagnostics).toStrictEqual([]);
        expect(result.generated.app).not.toContain("public deliveryAuthorization(");
    });

    it("omits the node builder method for an app that never calls it, without a diagnostic", () => {
        expect.assertions(2);

        // The method is target-keyed, so the surface is withheld for every app on
        // a host that cannot back it. But an app that never calls it has nothing to
        // be told: silence there matches every other unused capability. The config
        // carries an `app` hook that makes no such call, so the config-file scan is
        // exercised and still finds nothing.
        writeFileSync(join(workdir, "lunora.config.ts"), `export default {\n    target: "node",\n    app: (app: unknown) => app,\n};\n`, "utf8");
        const result = codegen();

        expect(result.platformDiagnostics.map((diagnostic) => diagnostic.name)).not.toContain("platform_unsupported_feature");
        expect(result.generated.app).not.toContain("public deliveryAuthorization(");
    });

    it("wires ctx.live onto the shard action and the queue consumer only where the target serves live streams", () => {
        expect.assertions(11);

        // The declaration in `lunora/`, the signal the gate hands the emitters, and the
        // surface they write: the shard's action ctx and the push consumer's publisher.
        write(
            "live.ts",
            `import { defineLiveStream, v } from "@lunora/server";\n\nexport const posts = defineLiveStream({ id: "posts", topics: { post: { payload: v.null() } } });\n`,
        );
        write("queues.ts", `import { defineQueue } from "@lunora/queue";\n\nexport const digest = defineQueue({ handler: async () => {} });\n`);

        writeFileSync(join(workdir, "lunora.config.ts"), `export default { target: "cloudflare" };\n`, "utf8");

        const served = codegen();

        expect(served.platformDiagnostics).toStrictEqual([]);
        expect(served.generated.shard).toContain("ctx.live = live;");
        expect(served.generated.app).toContain("live: queueLive,");

        // The node host rates liveStreams emulated, so the same declaration is served
        // there too: the publisher is wired and no diagnostic is raised.
        writeFileSync(join(workdir, "lunora.config.ts"), `export default { target: "node" };\n`, "utf8");

        const onNode = codegen();

        expect(onNode.platformDiagnostics).toStrictEqual([]);
        expect(onNode.generated.shard).toContain("ctx.live = live;");
        expect(onNode.generated.app).toContain("live: queueLive,");

        // celld rates liveStreams native (the celld TCK live leg), so it serves the same declaration.
        writeFileSync(join(workdir, "lunora.config.ts"), `export default { target: "celld" };\n`, "utf8");

        const onCelld = codegen();

        expect(onCelld.platformDiagnostics).toStrictEqual([]);
        expect(onCelld.generated.shard).toContain("ctx.live = live;");
        expect(onCelld.generated.app).toContain("live: queueLive,");
        expect(onCelld.generated.app).not.toContain("liveStreams: false");
        expect(onNode.generated.app).not.toContain("liveStreams: false");
    });

    it("gates a schema-declared vector index the target has no binding for", () => {
        expect.assertions(6);

        // `ctx.vectors` is emitted off `schema.vectorIndexes`, never off the
        // gated `featureUsage.vectors` — and a `.vectorize()` declaration flips
        // neither the import probe nor the `ctx.vectors` read the usage arm
        // watches for.
        appendTable(`    docs: defineTable({ body: v.string() }).vectorize("body", { dimensions: 768, index: "docs_search", metric: "cosine" }),`);

        const result = codegen();

        expect(result.platformDiagnostics.map((diagnostic) => diagnostic.name)).toStrictEqual(["platform_unsupported_feature"]);
        expect(result.platformDiagnostics[0]?.message).toContain("vector");

        // And the surface is actually WITHHELD, not merely complained about,
        // by EVERY emitter that carries it. Asserting only the diagnostic is how
        // the sibling `browser` gate came to be re-enabled downstream without any
        // test noticing: the flag said "off" while the emitted bytes said
        // otherwise. Asserting only ONE of the three emitters is how the shard
        // kept the whole Vectorize wiring — the import, the `createVectorSyncHook`
        // write hook and `vectors` on the runtime ctx — on a target with no
        // vector binding at all, while `server.ts` and `app.ts` correctly
        // withheld theirs.
        expect(result.generated.server).not.toContain("readonly vectors:");
        expect(result.generated.app).not.toContain(".vectors(");
        expect(result.generated.shard).not.toContain("createVectorSyncHook");
        expect(result.generated.shard).not.toContain("@lunora/bindings/vectors");
    });

    it("withholds the sharded-vector wiring, down to the ROOT_SHARD_NAME import it reads", () => {
        expect.assertions(3);

        // A `.shardBy()`'d vectorized table adds a second, separately-gated
        // fragment: the shard-key namespace scoping, whose `ROOT_SHARD_NAME`
        // sentinel is imported from `@lunora/do` off its own flag. Gating only
        // the main wiring leaves that import behind, unused, in a file that
        // imports nothing else it needs.
        appendTable(
            `    docs: defineTable({ body: v.string(), tenantId: v.string() }).shardBy("tenantId").vectorize("body", { dimensions: 768, index: "docs_search", metric: "cosine" }),`,
        );

        const result = codegen();

        expect(result.platformDiagnostics.map((diagnostic) => diagnostic.name)).toStrictEqual(["platform_unsupported_feature"]);
        expect(result.generated.shard).not.toContain("createVectorSyncHook");
        expect(result.generated.shard).not.toContain("ROOT_SHARD_NAME");
    });

    it("does not demand the vector binding package on a target with no vector store", () => {
        expect.assertions(2);

        // The required-package check is keyed off the schema, so it read the raw
        // `.vectorize()` count and hard-FAILED codegen unless the project
        // installed `@lunora/bindings` — for a binding this host does not have,
        // after the gate had already told the app the feature is unsupported.
        // The generated output imports nothing from it here, so nothing is
        // required.
        // `@lunora/d1` is what the fixture's `.global()` table legitimately needs; the
        // question here is only whether the vector binding is demanded alongside it.
        writeFileSync(join(workdir, "package.json"), `{ "name": "gated", "dependencies": { "@lunora/d1": "*", "@lunora/storage": "*" } }`, "utf8");
        appendTable(`    docs: defineTable({ body: v.string() }).vectorize("body", { dimensions: 768, index: "docs_search", metric: "cosine" }),`);

        const result = codegen();

        expect(result.platformDiagnostics.map((diagnostic) => diagnostic.name)).toStrictEqual(["platform_unsupported_feature"]);
        expect(result.generated.shard).not.toContain("@lunora/bindings/vectors");
    });

    it("hides the studio's vector browser on a target with no vector store", () => {
        expect.assertions(3);

        // The studio nav reads `studioFeatures.vectors` out of the emitted shard.
        // That flag was built from the RAW `.vectorize()` count, un-gated — so the
        // same build that withheld `ctx.vectors` from the shard shipped a Vector
        // browser entry advertising a binding this host does not have. The count
        // has to fall to the platform verdict. `@lunora/bindings` is declared here
        // to pin the sibling half: `kv` DOES fail open on the dependency, and must
        // keep doing so on a target where `keyValueStore` is supported.
        writeFileSync(
            join(workdir, "package.json"),
            `{ "name": "gated", "dependencies": { "@lunora/bindings": "*", "@lunora/d1": "*", "@lunora/storage": "*" } }`,
            "utf8",
        );
        appendTable(`    docs: defineTable({ body: v.string() }).vectorize("body", { dimensions: 768, index: "docs_search", metric: "cosine" }),`);

        const result = codegen();
        const studioFeatures = emittedJsonData(result.generated.shard, "LUNORA_STUDIO_FEATURES");

        expect(result.platformDiagnostics.map((diagnostic) => diagnostic.name)).toStrictEqual(["platform_unsupported_feature"]);
        expect(studioFeatures).toHaveProperty("vectors", false);
        // The sibling `@lunora/bindings` feature stays on — the verdict is
        // per-capability, and `keyValueStore` is `emulated` on this target.
        expect(studioFeatures).toHaveProperty("kv", true);
    });

    it("tells the studio which host the worker targets, and which features it cannot serve", () => {
        expect.assertions(4);

        type Emitted = { platform: { id: string; unsupported: string[] } };

        // A studio hosted apart from the worker has no other way to learn it is
        // talking to a Node host, whose PITR ops can only answer PITR_UNAVAILABLE.
        const node = emittedJsonData(codegen().generated.shard, "LUNORA_STUDIO_FEATURES") as Emitted;

        expect(node.platform.id).toBe("node");
        expect(node.platform.unsupported).toContain("pointInTimeRecovery");

        writeFileSync(join(workdir, "lunora.config.ts"), `export default { target: "cloudflare" };\n`, "utf8");

        const cloudflare = emittedJsonData(codegen().generated.shard, "LUNORA_STUDIO_FEATURES") as Emitted;

        expect(cloudflare.platform.id).toBe("cloudflare");
        expect(cloudflare.platform.unsupported).toStrictEqual([]);
    });

    it("gates ctx.browser reached through @lunora/agent's browserTool exactly as it gates a direct import", () => {
        expect.assertions(4);

        const browserField = `readonly browser: import("@lunora/browser").Browser;`;

        write("tools.ts", `import { browserTool } from "@lunora/agent";\n\nexport const tools = [browserTool()];\n`);

        const viaTool = codegen();

        expect(viaTool.platformDiagnostics.map((diagnostic) => diagnostic.feature)).toStrictEqual(["browser"]);
        expect(viaTool.generated.server).not.toContain(browserField);

        // The direct import has always been gated; the tool import must not be
        // the way around it.
        write("tools.ts", `import { createBrowser } from "@lunora/browser";\n\nexport const browser = createBrowser;\n`);

        const viaImport = codegen();

        expect(viaImport.platformDiagnostics.map((diagnostic) => diagnostic.feature)).toStrictEqual(["browser"]);
        expect(viaImport.generated.server).not.toContain(browserField);
    });

    it("leaves the images URL helpers alone, and gates the binding they sit beside", () => {
        expect.assertions(4);

        const imagesField = `readonly images: import("@lunora/bindings/images").Images;`;

        // Pure WebCrypto / string builders: they run on any host, so a target
        // without an Images binding must not reject them, nor emit `ctx.images`.
        write(
            "images.ts",
            `import { buildImageDeliveryUrl, buildSignedImageUrl, verifySignedImageUrl } from "@lunora/bindings/images";\n\nexport const helpers = [buildImageDeliveryUrl, buildSignedImageUrl, verifySignedImageUrl];\n`,
        );

        const helpersOnly = codegen();

        expect(helpersOnly.platformDiagnostics).toStrictEqual([]);
        expect(helpersOnly.generated.server).not.toContain(imagesField);

        // `createImages(env.IMAGES)` needs the binding with no `ctx.images` read.
        write("images.ts", `import { createImages } from "@lunora/bindings/images";\n\nexport const images = createImages;\n`);

        const viaFactory = codegen();

        expect(viaFactory.platformDiagnostics.map((diagnostic) => diagnostic.feature)).toStrictEqual(["images"]);
        expect(viaFactory.generated.server).not.toContain(imagesField);
    });

    describe("cloudflare:* built-in modules", () => {
        /** The registry `mail` starter's shape: `env` from `cloudflare:workers`, the send binding through `cloudflare:email`. */
        const writeMailStarter = (): void => {
            write(
                "mailer.ts",
                [
                    `import { createMailerFromEnv } from "@lunora/mail";`,
                    `import { env } from "cloudflare:workers";`,
                    ``,
                    `export const mailer = () => createMailerFromEnv(env as Record<string, unknown>);`,
                    `export const cloudflareSend = async () => (await import("cloudflare:email")).EmailMessage;`,
                    ``,
                ].join("\n"),
            );
        };

        it("refuses a node app module that loads cloudflare:workers, and names it", () => {
            expect.assertions(2);

            writeMailStarter();

            const refusals = codegen().platformDiagnostics.filter((entry) => entry.message.includes("cloudflare:"));

            expect(refusals).toMatchObject([{ level: "error", name: "platform_unsupported_feature", target: "node" }]);
            expect(refusals[0]?.message).toContain("lunora/mailer.ts (cloudflare:workers, cloudflare:email)");
        });

        it("lets a node app that sends through platform.mail.mailer build, type-only cloudflare: imports included", async () => {
            expect.assertions(2);

            // The Node mail path: the app takes the host's mailer; `import type` erases and loads nothing.
            write(
                "mailer.ts",
                [
                    `import type { Mailer } from "@lunora/mail";`,
                    `import type { ExecutionContext } from "cloudflare:workers";`,
                    ``,
                    `export const sendWelcome = async (mailer: Mailer, _context?: ExecutionContext) =>`,
                    `    mailer.queue({ subject: "Welcome", text: "Hi", to: "ada@example.com" });`,
                    ``,
                ].join("\n"),
            );

            const { NODE_CAPABILITIES } = await import("@lunora/platform");

            // The gate is live on node, so the silence below is the import being judged, not ignored.
            expect(NODE_CAPABILITIES.features.cloudflareModules?.level).toBe("unsupported");
            expect(codegen().platformDiagnostics).toStrictEqual([]);
        });

        /** The cloudflare: refusals codegen returned for the current project. */
        const cloudflareRefusals = (): ReturnType<typeof codegen>["platformDiagnostics"] =>
            codegen().platformDiagnostics.filter((entry) => entry.message.includes("cloudflare:"));

        /** Write `name` under `lunora/`, creating its directories. */
        const writeNested = (name: string, source: string): void => {
            const path = join(workdir, "lunora", name);

            mkdirSync(dirname(path), { recursive: true });
            writeFileSync(path, source, "utf8");
        };

        const LOADS_ENV = `import { env } from "cloudflare:workers";\n\nexport const binding = () => env;\n`;

        it("follows an included module's import into a helper codegen.exclude skips", () => {
            expect.assertions(1);

            // Excluded from function discovery, but still bundled: send.ts imports it.
            writeFileSync(join(workdir, "lunora.config.ts"), `export default { codegen: { exclude: ["helpers/**"] }, target: "node" };\n`, "utf8");
            writeNested("helpers/env.ts", LOADS_ENV);
            write("send.ts", `import { binding } from "./helpers/env";\n\nexport const use = () => binding();\n`);

            expect(cloudflareRefusals()[0]?.message).toContain("lunora/helpers/env.ts (cloudflare:workers)");
        });

        it("follows a dynamic import into an excluded helper", () => {
            expect.assertions(1);

            writeFileSync(join(workdir, "lunora.config.ts"), `export default { codegen: { exclude: ["helpers/**"] }, target: "node" };\n`, "utf8");
            writeNested("helpers/later.ts", LOADS_ENV);
            write("send.ts", `export const load = async () => import("./helpers/later");\n`);

            expect(cloudflareRefusals()[0]?.message).toContain("lunora/helpers/later.ts (cloudflare:workers)");
        });

        it.each([
            [".tsx", "./view", "view.tsx"],
            [".mts, written as .mjs", "./util.mjs", "util.mts"],
            [".cts", "./legacy", "legacy.cts"],
        ])("follows an import into a %s helper the lister never lists", (_label, specifier, file) => {
            expect.assertions(1);

            writeNested(file, LOADS_ENV);
            write("send.ts", `import { binding } from "${specifier}";\n\nexport const use = () => binding();\n`);

            expect(cloudflareRefusals()[0]?.message).toContain(`lunora/${file} (cloudflare:workers)`);
        });

        it("refuses a .tsx sibling the bundler may pick over a clean .ts of the same name", () => {
            expect.assertions(1);

            // esbuild resolves ./helper to helper.tsx first; the gate walks both rather than guess.
            write("helper.ts", "export const binding = () => undefined;\n");
            writeNested("helper.tsx", LOADS_ENV);
            write("send.ts", `import { binding } from "./helper";\n\nexport const use = () => binding();\n`);

            expect(cloudflareRefusals()[0]?.message).toContain("lunora/helper.tsx (cloudflare:workers)");
        });

        it("scans the root schema.ts, which the generated shard imports", () => {
            expect.assertions(1);

            // The lister skips the root schema (discoverSchema reads it on its own); the bundle does not.
            const schemaPath = join(workdir, "lunora", "schema.ts");

            writeFileSync(
                schemaPath,
                `import { env } from "cloudflare:workers";\n\nexport const schemaEnv = () => env;\n${readFileSync(schemaPath, "utf8")}`,
                "utf8",
            );

            expect(cloudflareRefusals()[0]?.message).toContain("lunora/schema.ts (cloudflare:workers)");
        });

        it.each([
            ["a require() call", "legacy.cjs", `const { env } = require("cloudflare:workers");\nmodule.exports = { env };\n`, "./legacy.cjs"],
            ["an import = require() declaration", "legacy.cts", `import workers = require("cloudflare:workers");\nexport = workers;\n`, "./legacy"],
        ])("collects %s, the CommonJS form a helper loads cloudflare:workers with", (_label, file, source, specifier) => {
            expect.assertions(1);

            writeNested(file, source);
            write("send.ts", `import legacy from "${specifier}";\n\nexport const use = () => legacy;\n`);

            expect(cloudflareRefusals()[0]?.message).toContain(`lunora/${file} (cloudflare:workers)`);
        });

        it("follows imports in a checkout that itself lives under a directory named _generated", () => {
            expect.assertions(1);

            // The exclusion is for the project's own _generated/, judged from the project root.
            const parent = mkdtempSync(join(tmpdir(), "lunora-generated-parent-"));
            const project = join(parent, "_generated", "app");

            try {
                cpSync(join(fixtureRoot, "lunora"), join(project, "lunora"), { recursive: true });
                writeFileSync(join(project, "lunora.config.ts"), `export default { target: "node" };\n`, "utf8");
                writeFileSync(join(project, "lunora", "view.tsx"), LOADS_ENV, "utf8");
                writeFileSync(join(project, "lunora", "send.ts"), `import { binding } from "./view";\n\nexport const use = () => binding();\n`, "utf8");

                const { platformDiagnostics } = runCodegen({ projectRoot: project, wranglerQueueProducers: [] });
                const refusal = platformDiagnostics.find((entry) => entry.message.includes("cloudflare:"));

                expect(refusal?.message).toContain("lunora/view.tsx (cloudflare:workers)");
            } finally {
                rmSync(parent, { force: true, recursive: true });
            }
        });

        it("walks a file reached through a symlinked directory once, by its real path", () => {
            expect.assertions(1);

            writeNested("shared/env.tsx", LOADS_ENV);
            symlinkSync(join(workdir, "lunora", "shared"), join(workdir, "lunora", "linked"));
            write(
                "send.ts",
                `import { binding } from "./shared/env";\nimport { binding as again } from "./linked/env";\n\nexport const use = () => [binding(), again()];\n`,
            );

            // One file, one entry: not shared/env.tsx and linked/env.tsx as two modules.
            expect(cloudflareRefusals()[0]?.message.match(/\(cloudflare:workers\)/gu)).toHaveLength(1);
        });

        it("follows a #lunora/* alias import into the helper it names", () => {
            expect.assertions(1);

            // The templates' wiring: package.json `imports` maps the alias, bundler resolution reads it.
            writeFileSync(
                join(workdir, "package.json"),
                `${JSON.stringify({
                    // The packages the fixture schema's generated code imports, which a declared package.json is checked for.
                    dependencies: { "@lunora/d1": "*", "@lunora/storage": "*" },
                    imports: { "#lunora/*": "./lunora/*" },
                    name: "alias-app",
                    type: "module",
                })}\n`,
                "utf8",
            );
            writeFileSync(
                join(workdir, "tsconfig.json"),
                `${JSON.stringify({ compilerOptions: { module: "ESNext", moduleResolution: "bundler", target: "ES2022" }, include: ["lunora"] })}\n`,
                "utf8",
            );
            writeNested("helpers/aliased.tsx", LOADS_ENV);
            write("send.ts", `import { binding } from "#lunora/helpers/aliased.tsx";\n\nexport const use = () => binding();\n`);

            expect(cloudflareRefusals()[0]?.message).toContain("lunora/helpers/aliased.tsx (cloudflare:workers)");
        });

        it("follows an alias whose target lies outside the project root, as a relative import would", () => {
            expect.assertions(1);

            // A monorepo `paths` entry into a sibling package: outside the project, still bundled.
            const parent = mkdtempSync(join(tmpdir(), "lunora-alias-outside-"));
            const project = join(parent, "app");

            try {
                cpSync(join(fixtureRoot, "lunora"), join(project, "lunora"), { recursive: true });
                mkdirSync(join(parent, "shared"));
                writeFileSync(join(parent, "shared", "helper.tsx"), LOADS_ENV, "utf8");
                writeFileSync(join(project, "lunora.config.ts"), `export default { target: "node" };\n`, "utf8");
                writeFileSync(
                    join(project, "tsconfig.json"),
                    `${JSON.stringify({ compilerOptions: { module: "ESNext", moduleResolution: "bundler", paths: { "@shared/*": ["../shared/*"] }, target: "ES2022" } })}\n`,
                    "utf8",
                );
                writeFileSync(
                    join(project, "lunora", "send.ts"),
                    `import { binding } from "@shared/helper.tsx";\n\nexport const use = () => binding();\n`,
                    "utf8",
                );

                const { platformDiagnostics } = runCodegen({ projectRoot: project, wranglerQueueProducers: [] });
                const refusal = platformDiagnostics.find((entry) => entry.message.includes("cloudflare:"));

                expect(refusal?.message).toContain("../shared/helper.tsx (cloudflare:workers)");
            } finally {
                rmSync(parent, { force: true, recursive: true });
            }
        });

        it("refuses a require() through a loader made with createRequire", () => {
            expect.assertions(1);

            // A local binding, and a real loader all the same.
            write(
                "loader.ts",
                `import { createRequire } from "node:module";\n\nconst require = createRequire(import.meta.url);\n\nexport const workers = require("cloudflare:workers");\n`,
            );

            expect(cloudflareRefusals()[0]?.message).toContain("lunora/loader.ts (cloudflare:workers)");
        });

        it.each([
            ["module.require", "module", "module.require"],
            ["a loader object's require", "loaders", "loaders.node.require"],
            ['module["require"]', "module", 'module["require"]'],
        ])('refuses %s("cloudflare:workers"), whatever require is called on', (_label, declared, callee) => {
            expect.assertions(1);

            // Node's own loader, or any object's: a method named require is taken as one, failing closed.
            write("method.ts", `declare const ${declared}: any;\n\nexport const workers = ${callee}("cloudflare:workers");\n`);

            expect(cloudflareRefusals()[0]?.message).toContain("lunora/method.ts (cloudflare:workers)");
        });

        it.each([
            ["a dynamic import", "import"],
            ["a require", "require"],
        ])("refuses %s of a computed cloudflare: specifier, reported by its static head", (_label, loader) => {
            expect.assertions(1);

            // Which built-in is known only at runtime; that it is one is not.
            write("computed.ts", `export const load = async (name: string) => ${loader}(\`cloudflare:\${name}\`);\n`);

            expect(cloudflareRefusals()[0]?.message).toContain("lunora/computed.ts (cloudflare:*)");
        });

        it("does not resolve a fully dynamic specifier, or a template naming anything else", () => {
            expect.assertions(1);

            write("computed.ts", `export const load = async (name: string) => [await import(name), await import(\`./locale/\${name}\`)];\n`);

            expect(cloudflareRefusals()).toStrictEqual([]);
        });

        it("refuses a call to the file's own function named require, failing closed until it is renamed", () => {
            expect.assertions(1);

            // It loads nothing, but a callee named require is counted whatever binds it.
            write("local.ts", `function require(name: string): string {\n    return name;\n}\n\nexport const label = require("cloudflare:workers");\n`);

            expect(cloudflareRefusals()[0]?.message).toContain("lunora/local.ts (cloudflare:workers)");
        });

        it("expands an extensionless alias target to every sibling, as a relative import is", () => {
            expect.assertions(1);

            // TypeScript resolves `@shared/helper` to the clean .ts; the bundler may take the .tsx.
            const parent = mkdtempSync(join(tmpdir(), "lunora-alias-siblings-"));
            const project = join(parent, "app");

            try {
                cpSync(join(fixtureRoot, "lunora"), join(project, "lunora"), { recursive: true });
                mkdirSync(join(parent, "shared"));
                writeFileSync(join(parent, "shared", "helper.ts"), "export const binding = () => undefined;\n", "utf8");
                writeFileSync(join(parent, "shared", "helper.tsx"), LOADS_ENV, "utf8");
                writeFileSync(join(project, "lunora.config.ts"), `export default { target: "node" };\n`, "utf8");
                writeFileSync(
                    join(project, "tsconfig.json"),
                    `${JSON.stringify({ compilerOptions: { module: "ESNext", moduleResolution: "bundler", paths: { "@shared/*": ["../shared/*"] }, target: "ES2022" } })}\n`,
                    "utf8",
                );
                writeFileSync(join(project, "lunora", "send.ts"), `import { binding } from "@shared/helper";\n\nexport const use = () => binding();\n`, "utf8");

                const { platformDiagnostics } = runCodegen({ projectRoot: project, wranglerQueueProducers: [] });
                const refusal = platformDiagnostics.find((entry) => entry.message.includes("cloudflare:"));

                expect(refusal?.message).toContain("../shared/helper.tsx (cloudflare:workers)");
            } finally {
                rmSync(parent, { force: true, recursive: true });
            }
        });

        it.each([
            ["null", "null"],
            ["an array", "[]"],
            ["a string", '"./entry.js"'],
        ])("reads a local package whose package.json parses to %s as having no entries", (_label, manifest) => {
            expect.assertions(1);

            writeNested("oddpkg/package.json", `${manifest}\n`);
            write("send.ts", `import "./oddpkg";\n\nexport const use = () => undefined;\n`);

            expect(cloudflareRefusals()).toStrictEqual([]);
        });

        it.each([
            ["workerd", { exports: { ".": { node: "./node.js", workerd: "./worker.js" } } }],
            ["worker", { exports: { node: "./node.js", worker: "./worker.js" } }],
            ["browser, nested", { exports: { ".": { import: { browser: "./worker.js", default: "./node.js" } } } }],
        ])("does not refuse a dual package's %s entry, which a Node process never loads", (_label, manifest) => {
            expect.assertions(1);

            writeNested("dualpkg/package.json", `${JSON.stringify({ name: "dualpkg", ...manifest })}\n`);
            writeNested("dualpkg/worker.js", LOADS_ENV);
            writeNested("dualpkg/node.js", "export const binding = () => process.env;\n");
            write("send.ts", `import { binding } from "./dualpkg";\n\nexport const use = () => binding();\n`);

            expect(cloudflareRefusals()).toStrictEqual([]);
        });

        it("still refuses a dual package whose node entry loads cloudflare:workers", () => {
            expect.assertions(1);

            writeNested("dualpkg/package.json", `${JSON.stringify({ exports: { node: "./node.js", workerd: "./worker.js" }, name: "dualpkg" })}\n`);
            writeNested("dualpkg/worker.js", "export const binding = () => undefined;\n");
            writeNested("dualpkg/node.js", LOADS_ENV);
            write("send.ts", `import { binding } from "./dualpkg";\n\nexport const use = () => binding();\n`);

            expect(cloudflareRefusals()[0]?.message).toContain("lunora/dualpkg/node.js (cloudflare:workers)");
        });

        it.each([
            ["main", { main: "./entry.tsx" }, "entry.tsx"],
            ['exports["."]', { exports: { ".": { import: "./esm.tsx" } } }, "esm.tsx"],
        ])("follows a local package directory's %s entrypoint", (_label, manifest, entry) => {
            expect.assertions(1);

            // `./localpkg` names a directory whose package.json, not an index file, says what it loads.
            writeNested("localpkg/package.json", `${JSON.stringify({ name: "localpkg", ...manifest })}\n`);
            writeNested(`localpkg/${entry}`, LOADS_ENV);
            write("send.ts", `import { binding } from "./localpkg";\n\nexport const use = () => binding();\n`);

            expect(cloudflareRefusals()[0]?.message).toContain(`lunora/localpkg/${entry} (cloudflare:workers)`);
        });

        it("follows a package.json imports alias in a project with no tsconfig", () => {
            expect.assertions(1);

            // No tsconfig: the default resolution mode ignores `imports`, which the bundler still reads.
            writeFileSync(
                join(workdir, "package.json"),
                `${JSON.stringify({
                    // The packages the fixture schema's generated code imports, which a declared package.json is checked for.
                    dependencies: { "@lunora/d1": "*", "@lunora/storage": "*" },
                    imports: { "#helpers/*": "./lunora/helpers/*" },
                    name: "imports-app",
                    type: "module",
                })}\n`,
                "utf8",
            );
            writeNested("helpers/env.tsx", LOADS_ENV);
            write("send.ts", `import { binding } from "#helpers/env.tsx";\n\nexport const use = () => binding();\n`);

            expect(cloudflareRefusals()[0]?.message).toContain("lunora/helpers/env.tsx (cloudflare:workers)");
        });

        it("follows an alias TypeScript answers with a declaration file to the implementation it declares", () => {
            expect.assertions(1);

            // `@shared/bridge.js` resolves to bridge.d.ts for TypeScript; the bundle loads bridge.js.
            writeFileSync(
                join(workdir, "tsconfig.json"),
                `${JSON.stringify({ compilerOptions: { module: "ESNext", moduleResolution: "bundler", paths: { "@shared/*": ["./shared/*"] }, target: "ES2022" } })}\n`,
                "utf8",
            );
            mkdirSync(join(workdir, "shared"));
            writeFileSync(join(workdir, "shared", "bridge.d.ts"), "export declare const binding: () => unknown;\n", "utf8");
            writeFileSync(join(workdir, "shared", "bridge.js"), LOADS_ENV, "utf8");
            write("send.ts", `import { binding } from "@shared/bridge.js";\n\nexport const use = () => binding();\n`);

            expect(cloudflareRefusals()[0]?.message).toContain("shared/bridge.js (cloudflare:workers)");
        });

        it("follows an alias that names .js to the .js file, not only the .ts TypeScript resolves it to", () => {
            expect.assertions(1);

            // TypeScript answers `@shared/bridge.js` with bridge.ts; the bundle may load bridge.js.
            writeFileSync(
                join(workdir, "tsconfig.json"),
                `${JSON.stringify({ compilerOptions: { module: "ESNext", moduleResolution: "bundler", paths: { "@shared/*": ["./shared/*"] }, target: "ES2022" } })}\n`,
                "utf8",
            );
            mkdirSync(join(workdir, "shared"));
            writeFileSync(join(workdir, "shared", "bridge.ts"), "export const binding = () => undefined;\n", "utf8");
            writeFileSync(join(workdir, "shared", "bridge.js"), LOADS_ENV, "utf8");
            write("send.ts", `import { binding } from "@shared/bridge.js";\n\nexport const use = () => binding();\n`);

            expect(cloudflareRefusals()[0]?.message).toContain("shared/bridge.js (cloudflare:workers)");
        });

        it("probes a package entry that names a directory for its index file", () => {
            expect.assertions(1);

            // `main: "./dist"` is a directory: the bundler loads dist/index.*.
            writeNested("localpkg/package.json", `${JSON.stringify({ main: "./dist", name: "localpkg" })}\n`);
            writeNested("localpkg/dist/index.tsx", LOADS_ENV);
            write("send.ts", `import { binding } from "./localpkg";\n\nexport const use = () => binding();\n`);

            expect(cloudflareRefusals()[0]?.message).toContain("lunora/localpkg/dist/index.tsx (cloudflare:workers)");
        });

        it.each([
            ['a null "." export', { exports: { ".": null }, main: "./entry.tsx" }],
            ["a nested null condition", { exports: { ".": { default: "./entry.tsx", import: null } } }],
        ])("treats %s as no target instead of crashing", (_label, manifest) => {
            expect.assertions(1);

            // `null` blocks a path in `exports`; the package's other entry still loads cloudflare:workers.
            writeNested("blocked/package.json", `${JSON.stringify({ name: "blocked", ...manifest })}\n`);
            writeNested("blocked/entry.tsx", LOADS_ENV);
            write("send.ts", `import { binding } from "./blocked";\n\nexport const use = () => binding();\n`);

            expect(cloudflareRefusals()[0]?.message).toContain("lunora/blocked/entry.tsx (cloudflare:workers)");
        });

        it("does not refuse a declaration file under lunora/ for its cloudflare:workers import", () => {
            expect.assertions(1);

            // Never bundled, and every import in a declaration is type-only, with or without `type`:
            // the walk's roots skip declarations, as its followed files do.
            write("env.d.ts", `import { Env as WorkerEnv } from "cloudflare:workers";\n\ndeclare global {\n    type AppEnv = WorkerEnv;\n}\n\nexport {};\n`);

            expect(cloudflareRefusals()).toStrictEqual([]);
        });

        it("does not refuse a src/server/ helper the worker entry never imports", () => {
            expect.assertions(1);

            // Unreachable from the entry, so not in the bundle; the walk had seeded all of src/server/.
            mkdirSync(join(workdir, "src", "server"), { recursive: true });
            writeFileSync(join(workdir, "src", "server.ts"), "export default { fetch: () => new Response() };\n", "utf8");
            writeFileSync(join(workdir, "src", "server", "helper.ts"), LOADS_ENV, "utf8");

            const { platformDiagnostics } = runCodegen({ projectRoot: workdir, workerEntry: join(workdir, "src", "server.ts"), wranglerQueueProducers: [] });

            expect(platformDiagnostics.filter((entry) => entry.message.includes("cloudflare:"))).toStrictEqual([]);
        });

        it("starts from a custom worker entry the caller passes from wrangler's main", () => {
            expect.assertions(1);

            // Outside every conventional place: only the caller, which reads wrangler, knows it.
            mkdirSync(join(workdir, "worker"));
            writeFileSync(join(workdir, "worker", "main.ts"), LOADS_ENV, "utf8");

            const { platformDiagnostics } = runCodegen({ projectRoot: workdir, workerEntry: join(workdir, "worker", "main.ts"), wranglerQueueProducers: [] });

            expect(platformDiagnostics.find((entry) => entry.message.includes("cloudflare:"))?.message).toContain("worker/main.ts (cloudflare:workers)");
        });

        it("adds no suppression warning for a helper the walk reads outside lunora/", () => {
            expect.assertions(1);

            // The walk only reads this file; a directive in it is not the app's lunora/ code to judge.
            mkdirSync(join(workdir, "shared"));
            writeFileSync(
                join(workdir, "shared", "helper.ts"),
                "// lunora-advisor-exempt unindexed_foreign_key -- a helper the import gate walks into\nexport const value = 1;\n",
                "utf8",
            );
            write("send.ts", `import { value } from "../shared/helper";\n\nexport const use = () => value;\n`);

            const suppressionWarnings = codegen().advisories.filter(
                (finding) =>
                    finding.name.startsWith("advisor_suppression_") &&
                    typeof finding.metadata?.file === "string" &&
                    finding.metadata.file.includes("shared/helper"),
            );

            expect(suppressionWarnings).toStrictEqual([]);
        });

        it("never follows an import into _generated/, whose cloudflare:workers import is codegen's own", () => {
            expect.assertions(1);

            writeNested("_generated/registryStub.ts", LOADS_ENV);
            write("send.ts", `import { binding } from "./_generated/registryStub";\n\nexport const use = () => binding();\n`);

            expect(cloudflareRefusals()).toStrictEqual([]);
        });

        it("refuses the real registry mail starter on node, so no Node build can run it", () => {
            expect.assertions(1);

            // The file `lunora registry add mail` copies in, read from the repo rather than restated, so this
            // notices if the starter ever changes how it loads its env or its send binding.
            write("mailStarter.ts", readFileSync(join(here, "..", "..", "..", "registry", "mail", "mail.ts"), "utf8"));

            expect(cloudflareRefusals()[0]?.message).toContain("lunora/mailStarter.ts (cloudflare:workers, cloudflare:email)");
        });

        it("refuses an import with only inline type specifiers, which verbatim module syntax keeps as a load", () => {
            expect.assertions(1);

            // Emitted as `import {} from "cloudflare:workers"`: the module still loads.
            write("context.ts", `import { type ExecutionContext } from "cloudflare:workers";\n\nexport const wrap = (context: ExecutionContext) => context;\n`);

            expect(cloudflareRefusals()[0]?.message).toContain("lunora/context.ts (cloudflare:workers)");
        });

        it("refuses a dynamic import written as a backtick literal", () => {
            expect.assertions(1);

            write("send.ts", "export const load = async () => import(`cloudflare:email`);\n");

            expect(cloudflareRefusals()[0]?.message).toContain("lunora/send.ts (cloudflare:email)");
        });

        it.each([
            ["refuses", 'export { type ExecutionContext } from "cloudflare:workers";\n', 1],
            ["lets through", 'export type { ExecutionContext } from "cloudflare:workers";\n', 0],
        ])("%s a re-export of cloudflare:workers by the declaration's own type-only flag", (_verdict, source, refusals) => {
            expect.assertions(1);

            // Only a whole `export type` declaration is erased; `export { type X }` keeps `export {} from`.
            write("reexport.ts", source);

            expect(cloudflareRefusals()).toHaveLength(refusals);
        });

        it.each([
            ["cloudflare", "native"],
            // celld implements the Workers API, so cloudflare:workers loads there: every shard imports it.
            ["celld", "native"],
        ])("lets a %s app load cloudflare:workers", async (target, level) => {
            expect.assertions(2);

            writeFileSync(join(workdir, "lunora.config.ts"), `export default { target: "${target}" };\n`, "utf8");
            writeMailStarter();

            const { CELLD_CAPABILITIES, CLOUDFLARE_CAPABILITIES } = await import("@lunora/platform");
            const matrix = target === "celld" ? CELLD_CAPABILITIES : CLOUDFLARE_CAPABILITIES;

            expect(matrix.features.cloudflareModules?.level).toBe(level);
            expect(codegen().platformDiagnostics.filter((entry) => entry.message.includes("cloudflare:"))).toStrictEqual([]);
        });
    });

    it("lets a @lunora/mail import through on node, whose host queues and delivers the sends", () => {
        expect.assertions(1);

        // Mail has no ctx helper, so the import is what the gate reads; createNodeMailHost serves it here.
        write("send.ts", `import { createMailer } from "@lunora/mail";\n\nexport const mailer = createMailer;\n`);

        expect(codegen().platformDiagnostics).toStrictEqual([]);
    });

    it("emits ctx.secrets for node, which maps it onto process.env", () => {
        expect.assertions(1);

        write("keys.ts", `import { action } from "@lunora/server";\n\nexport const send = action.action(async ({ ctx }) => ctx.secrets.get("STRIPE_KEY"));\n`);

        expect(codegen().platformDiagnostics).toStrictEqual([]);
    });

    it("gates a destructured ctx.secrets read, not only a direct property access", () => {
        expect.assertions(2);

        // celld rates `secrets` unsupported; node no longer does.
        writeFileSync(join(workdir, "lunora.config.ts"), `export default { target: "celld" };\n`, "utf8");
        write(
            "keys.ts",
            `import { action } from "@lunora/server";\n\nexport const send = action({ args: {}, handler: async (ctx) => {\n    const { secrets } = ctx;\n\n    return secrets.get("STRIPE_KEY");\n} });\n`,
        );

        const result = codegen();

        expect(result.platformDiagnostics.map((diagnostic) => diagnostic.name)).toStrictEqual(["platform_unsupported_feature"]);
        expect(result.platformDiagnostics[0]?.message).toContain("secrets");
    });

    it.each([
        ["plain", `async ({ ctx }) => ctx.secrets.get("STRIPE_KEY")`],
        ["renamed", `async ({ ctx: context }) => context.secrets.get("STRIPE_KEY")`],
        ["destructured", `async ({ ctx: { secrets } }) => secrets.get("STRIPE_KEY")`],
    ])("gates ctx.secrets reached through a %s handler context parameter", (_form, handler) => {
        expect.assertions(2);

        // A handler receives its context as a property of ONE destructured
        // argument (`async ({ args, ctx }) => …`), so the local name the context
        // is bound to is the handler's to choose. Matching the identifier text
        // `ctx` recognised only the shorthand: renaming the binding or
        // destructuring it built green on a host that rates `secrets`
        // unsupported, and `ctx.secrets.get()` then threw `no Secrets Store
        // binding named "…"` on first use — the exact failure this gate refuses.
        // `secrets` has no import arm and no capability row, so nothing else
        // covers it.
        writeFileSync(join(workdir, "lunora.config.ts"), `export default { target: "celld" };\n`, "utf8");
        write("keys.ts", `import { action } from "@lunora/server";\n\nexport const send = action.action(${handler});\n`);

        const result = codegen();

        expect(result.platformDiagnostics.map((diagnostic) => diagnostic.name)).toStrictEqual(["platform_unsupported_feature"]);
        expect(result.platformDiagnostics[0]?.message).toContain("secrets");
    });

    it.each([
        ["an inline object literal", `export const feed = procedure.stream(async function* () {}, { durable: true });`],
        ["a variable", `const streamOptions = { durable: true };\n\nexport const feed = procedure.stream(async function* () {}, streamOptions);`],
    ])("gates a durable stream declared with %s", (_form, source) => {
        expect.assertions(2);

        // `durable` is carried in no IR — the emitted registry reads it off the
        // registration object at runtime — so the signal is syntactic. Requiring
        // the argument to BE an object literal meant hoisting the options into a
        // variable slipped the gate, and the stream silently ran as ephemeral on
        // a host with no durable stream storage.
        write("feed.ts", `import { procedure } from "@lunora/server";\n\n${source}\n`);

        const result = codegen();

        expect(result.platformDiagnostics.map((diagnostic) => diagnostic.name)).toStrictEqual(["platform_unsupported_feature"]);
        expect(result.platformDiagnostics[0]?.message).toContain("durable");
    });

    const LIVE_PUBLISH_ACTION = `import { action } from "@lunora/server";\n\nexport const announce = action.action(async ({ ctx }) => {\n    await ctx.live.publish("posts", { id: 1 });\n\n    return null;\n});\n`;

    it("accepts the same ctx.live read on a target that serves live streams", () => {
        expect.assertions(2);

        // Node rates liveStreams emulated, so the publisher is wired and the read is supported.
        write("announce.ts", LIVE_PUBLISH_ACTION);

        const onNode = codegen();

        writeFileSync(join(workdir, "lunora.config.ts"), `export default { target: "cloudflare" };\n`, "utf8");

        const onCloudflare = codegen();

        expect(onNode.platformDiagnostics).toStrictEqual([]);
        expect(onCloudflare.platformDiagnostics).toStrictEqual([]);
    });

    it("gates a declared agent on a target that cannot run one", () => {
        expect.assertions(2);

        write("agents.ts", `import { defineAgent } from "@lunora/agent";\n\nexport const support = defineAgent({ model: "m" });\n`);

        const result = codegen();

        expect(result.platformDiagnostics.map((diagnostic) => diagnostic.name)).toStrictEqual(["platform_unsupported_feature"]);
        expect(result.platformDiagnostics[0]?.message).toContain("agent");
    });
});
