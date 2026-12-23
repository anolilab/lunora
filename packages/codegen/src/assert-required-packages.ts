import { LunoraError } from "@lunora/errors";

import { CAPABILITIES } from "./capabilities";
import type { FeatureUsage } from "./discover/feature-usage";
import { isD1GlobalTable, isHyperdriveGlobalTable } from "./global-backend";
import type { SchemaIR } from "./ir";

/** The `ai` capability row's `agents` peer reason, from "loads" on, for a declared agent that reaches the same provider. */
const AGENTS_PEER_REASON =
    "loads `agents/models/ai-sdk`, an optional peer of @lunora/ai and @lunora/agent; without it the Worker build cannot resolve that import. Install it (`pnpm add agents`, or your package manager's equivalent)";

/** Why a declared agent needs its own copy of an AI SDK package. */
const sdkPeerReason = (name: string): string =>
    `runs on the app's own copy of the AI SDK, a peer of @lunora/ai and @lunora/agent. Install it (\`pnpm add ${name}\`, or your package manager's equivalent)`;

/** One package the emitted `_generated/` will import, and the schema feature that pulls it in. */
interface RequiredPackage {
    /** The npm package name as the generated import spells it. */
    name: string;
    /** Why it is needed, phrased as the schema feature responsible. */
    reason: string;
}

/**
 * The emit signals that pull in an add-on package but that the schema alone
 * cannot answer. Everything derivable from the IR (`.global()`, `.vectorize()`)
 * is read off `schema` instead.
 */
interface RequiredPackageSignals {
    /**
     * A declared agent. Its model runtime in `@lunora/agent` reaches
     * `@lunora/ai/create`, so the bundle carries the provider's import of the
     * `agents` optional peer, and the AI SDK peers, whether or not anything reads `ctx.ai`.
     */
    agents?: boolean;

    /**
     * The platform gate's `vectorStore` verdict. `false` means the emitted output
     * withholds the Vectorize wiring, so the binding package it would have
     * imported is not required either.
     */
    hasVectors?: boolean;

    /**
     * A declared cron, `lunora/events.ts` or `ctx.scheduler` usage — the same OR the app
     * emitter's `hasScheduler` is built from. Crons and events are declared out of
     * `@lunora/server`, so nothing about them implies the scheduler dependency.
     */
    scheduler?: boolean;

    /**
     * A `v.storage()` column, a storage access rule, or `ctx.storage` usage — the
     * same OR the app emitter's `hasStorage` is built from. `v.storage()` lives in
     * `@lunora/values` and is an ordinary data type, so declaring one implies no
     * dependency on `@lunora/storage` at all.
     */
    storage?: boolean;

    /**
     * The platform-gated `ctx.*` usage probe. Reading a bare `ctx.kv` / `ctx.ai`
     * / … is enough on its own to make the emitters import that capability's
     * package, so every {@link CAPABILITIES} row carrying a `requiredPackage`
     * demands it here. Gated usage, not raw: a target that rates a capability
     * unsupported withholds its surface, so demanding the package would hard-fail
     * over an import the generated code does not contain.
     */
    usage?: FeatureUsage;
}

/**
 * The add-on packages this schema's generated output will import.
 *
 * Deliberately keyed off the *schema* plus the emit signals, not off the emitted
 * text: the point is to fail before emit, so the diagnostic names the
 * `.global()` / `v.storage()` / cron declaration rather than a module specifier
 * in a file the user did not write.
 *
 * Every entry here has to track what `emit-app.ts` actually imports. The three
 * signal-driven ones were missing for exactly that reason: they are emitted off
 * signals with no implied dependency (a `v.storage()` column, a declared cron, a
 * hyperdrive-backed global table), so codegen exited 0 and the build died with
 * `Cannot find module` INSIDE `_generated/app.ts` — the failure this check
 * exists to prevent.
 *
 * None of these are umbrella-provided — `lunorash` re-exports only the base
 * packages (server, values, runtime, do, client), so an umbrella project still
 * installs these separately.
 * @param schema the discovered schema.
 * @param signals the emit signals the schema cannot answer — see {@link RequiredPackageSignals}.
 */
const requiredPackagesFor = (schema: SchemaIR, signals: RequiredPackageSignals = {}): RequiredPackage[] => {
    const { agents = false, hasVectors = true, scheduler = false, storage = false, usage } = signals;
    const required: RequiredPackage[] = [];
    if (schema.tables.some((table) => isD1GlobalTable(table))) {
        required.push({
            name: "@lunora/d1",
            reason: "`.global()` tables are D1-backed, so `_generated/app.ts` imports the D1 `ctx.db` adapter",
        });
    }

    if (schema.tables.some((table) => isHyperdriveGlobalTable(table))) {
        required.push(
            {
                name: "@lunora/hyperdrive",
                reason: '`.global({ backend: "hyperdrive" })` tables route through `@lunora/hyperdrive/global`',
            },
            // A separate specifier in the emitted file, so a strict node_modules
            // layout will not resolve it off `@lunora/hyperdrive`'s dependency on it.
            {
                name: "@lunora/sql-store",
                reason: '`.global({ backend: "hyperdrive" })` makes `_generated/app.ts` import the `SqlCtxDbOptions` / `SqlExec` types',
            },
        );
    }

    if (scheduler) {
        required.push({
            name: "@lunora/scheduler",
            reason: "a declared cron, `lunora/events.ts` (or `ctx.scheduler` use) makes `_generated/app.ts` import `createScheduler`",
        });
    }

    if (storage) {
        required.push({
            name: "@lunora/storage",
            reason: "a `v.storage()` column, a storage access rule (or `ctx.storage` use) makes `_generated/app.ts` import `createStorage`",
        });
    }

    // Gated on the platform verdict, not on the raw declaration: when the target
    // rates `vectorStore` as `unsupported` the shard emitter withholds the
    // `@lunora/bindings/vectors` import entirely, so demanding the package would
    // hard-fail the build over an import the generated code does not contain —
    // for a binding the host does not have, after the gate has already reported
    // the feature unsupported.
    if (schema.vectorIndexes.length > 0 && hasVectors) {
        required.push({
            name: "@lunora/bindings",
            reason: "`.vectorize()` indexes make `_generated/shard.ts` import `@lunora/bindings/vectors`",
        });
    }

    // The `ctx.*` arm, last so the schema-derived reasons above win the dedupe —
    // they name the declaration that caused the import, which is more actionable
    // than "you read this ctx property".
    //
    // `discover/feature-usage.ts` flips a capability on a bare `ctx.<prop>` read,
    // with no import anywhere, and the emitters then write that capability's
    // import into `_generated/`. Nothing above covers that, so `ctx.kv` /
    // `ctx.ai` / `ctx.analytics` / … exited codegen 0 and died in `tsc` with
    // `Cannot find module` inside a generated file — the exact class this module
    // exists to prevent. Driven off the CAPABILITIES table so a capability added
    // there cannot reintroduce the gap.
    for (const capability of usage === undefined ? [] : CAPABILITIES) {
        if (capability.requiredPackage !== undefined && usage?.[capability.key] === true) {
            required.push(
                {
                    name: capability.requiredPackage,
                    reason: `\`ctx.${capability.contextProperty ?? capability.key}\` usage makes \`_generated/\` import \`${capability.moduleSpecifier}\``,
                },
                ...(capability.requiredPeers ?? []),
            );
        }
    }

    if (agents) {
        required.push(
            { name: "agents", reason: `a declared agent bundles \`@lunora/agent\`'s model runtime, which ${AGENTS_PEER_REASON}` },
            { name: "ai", reason: `a declared agent bundles \`@lunora/agent\`'s model runtime, which ${sdkPeerReason("ai")}` },
            {
                name: "@ai-sdk/provider-utils",
                reason: `a declared agent bundles \`@lunora/agent\`'s code tool, which ${sdkPeerReason("@ai-sdk/provider-utils")}`,
            },
        );
    }

    // Several capabilities share one package (`@lunora/bindings` backs `/kv`,
    // `/analytics`, `/images`, `/pipelines`, `/r2sql` and `/vectors`), so the
    // diagnostic must name it once however many of them the app reaches.
    return required.filter((entry, index) => required.findIndex((other) => other.name === entry.name) === index);
};

/**
 * Fail codegen when the schema needs an add-on the project has not installed.
 *
 * Without this, codegen **succeeds** and only a later `tsc` fails, with
 * `Cannot find module '@lunora/d1'` reported inside `_generated/app.ts` — a
 * file the user did not write, several steps from the `.global()` that caused
 * it. Adding one `.global()` table to a project with no prior global tables is
 * enough to trigger it.
 *
 * Throws listing every missing package at once, so a project adding both
 * `.global()` and `.vectorize()` learns about both in one run.
 *
 * `dependencies` is `undefined` when no manifest could be read. That is "cannot
 * tell", not "declares nothing" — a project without a root `package.json` (the
 * codegen fixtures, an embedded schema, a tool driving `runCodegen` directly)
 * must not be told every add-on is missing. The check simply does not run.
 * @param schema the discovered schema.
 * @param dependencies the project's declared dependencies, or `undefined` when no manifest could be read.
 * @param signals the emit signals the schema cannot answer — see {@link RequiredPackageSignals}.
 */
const assertRequiredPackages = (schema: SchemaIR, dependencies: ReadonlySet<string> | undefined, signals: RequiredPackageSignals = {}): void => {
    if (dependencies === undefined) {
        return;
    }

    const missing = requiredPackagesFor(schema, signals).filter((entry) => !dependencies.has(entry.name));

    if (missing.length === 0) {
        return;
    }

    const detail = missing.map((entry) => `  - ${entry.name} — ${entry.reason}`).join("\n");

    // No `pnpm add …` line: `@lunora/codegen` has no package-manager knowledge
    // (that lives in `@lunora/cli`, a package downstream of this one), and a
    // hardcoded pnpm command is wrong for the other three managers' projects.
    // The package names above are already copy-pastable into whichever `add`
    // command the project actually uses.
    throw new LunoraError(
        "INTERNAL",
        `@lunora/codegen: this schema's generated code imports packages the project does not declare:\n${detail}\n\nInstall them with your package manager, then re-run codegen.`,
    );
};

export { assertRequiredPackages, requiredPackagesFor };
export type { RequiredPackage, RequiredPackageSignals };
