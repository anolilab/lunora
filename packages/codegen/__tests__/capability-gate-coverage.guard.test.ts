import type { PlatformCapabilities } from "@lunora/platform";
import { CELLD_CAPABILITIES, NODE_CAPABILITIES } from "@lunora/platform";
import { describe, expect, it } from "vitest";

import type { FeatureUsage } from "../src/discover/feature-usage";
import type { PlatformSignals } from "../src/platform-target";
import { CAPABILITY_TO_FEATURE, gateAgainstMatrix, PLATFORM_SIGNAL_KEYS } from "../src/platform-target";

/**
 * A rating of `unsupported` only protects an app if codegen reads it. These keys are rated `unsupported` on Node or celld and
 * nothing in codegen's two gate passes (`CAPABILITY_TO_FEATURE`, `PLATFORM_SIGNAL_KEYS`) consults them: each is here with the
 * reason, so a new surface cannot be rated `unsupported` and then emitted without a diagnostic by accident.
 */
const NOT_A_GATE: Readonly<Record<string, string>> = {
    adminTokenRevocation: "gated by `gateAdminTokenRevocation`, which withholds the revocation store and warns, not by the usage or signal passes",
    authJurisdictionMove: "an app never declares it: codegen wires the admin ops whenever DO-backed auth is pinned to a jurisdiction",
    cloudflareModules: "judged from the module walk (`cloudflareModuleImports`), not from a boolean signal",
    deploymentPause: "an operator action (`lunora pause`); an app never declares it, so there is nothing for codegen to gate",
    edgeRequestMetadata: "configured through a `createWorker` argument that codegen does not read",
    hostTraceFusion: "configured through a `createWorker` argument that codegen does not read",
    httpCache: "degrades honestly: falls back to headers-only",
    identityProxy: "degrades honestly: falls back to header verification",
    logArchive: "configured through an observability sink field that codegen does not read",
    pointInTimeRecovery: "the admin ops are always wired and a host without it answers PITR_UNAVAILABLE; an app declares nothing to gate on",
    shardPlacement: "engine-internal: the location hint is passed by the engine, so there is nothing an app declares",
    shardReadReplicas: "engine-internal: one-shot query routing, so there is nothing an app declares",
};

/** A matrix that rates nothing, so every gate must fail closed. */
const EMPTY_MATRIX: PlatformCapabilities = { features: {}, id: "empty", name: "Empty Host" };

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

const unsupportedKeys = (matrix: PlatformCapabilities): string[] =>
    Object.entries(matrix.features)
        .filter(([, capability]) => capability?.level === "unsupported")
        .map(([key]) => key);

describe("capability gate coverage", () => {
    const gated = new Set<string>([...Object.values(CAPABILITY_TO_FEATURE).filter((feature) => feature !== null), ...PLATFORM_SIGNAL_KEYS]);

    it.each([NODE_CAPABILITIES, CELLD_CAPABILITIES])("every feature $name rates unsupported is gated by codegen or named as no gate", (matrix) => {
        expect.assertions(1);

        expect(unsupportedKeys(matrix).filter((key) => !gated.has(key) && !(key in NOT_A_GATE))).toStrictEqual([]);
    });

    it("keeps the no-gate list to keys that are still rated unsupported somewhere and gated nowhere", () => {
        expect.assertions(2);

        const rated = new Set([...unsupportedKeys(NODE_CAPABILITIES), ...unsupportedKeys(CELLD_CAPABILITIES)]);
        const listed = Object.keys(NOT_A_GATE);

        // A stale entry would hide the next surface that takes the name.
        expect(listed.filter((key) => !rated.has(key))).toStrictEqual([]);
        expect(listed.filter((key) => gated.has(key))).toStrictEqual([]);
    });

    it.each(PLATFORM_SIGNAL_KEYS)("a declared `%s` is diagnosed on a host that rates nothing", (key) => {
        expect.assertions(1);

        const signals: PlatformSignals = { [key]: true };
        const result = gateAgainstMatrix(ALL_OFF, EMPTY_MATRIX, "empty", signals);

        expect(result.diagnostics.map((diagnostic) => diagnostic.name)).toContain("platform_undeclared_feature");
    });
});
