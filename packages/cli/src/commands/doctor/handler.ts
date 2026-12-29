import { existsSync, readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";

import { DEFAULT_TARGET, readProjectTarget, readServiceBindings } from "@lunora/codegen";
import type { DiscoveryCache } from "@lunora/config";
import {
    createDiscoveryCache,
    DEV_VARS_EXAMPLE_FILE,
    discoverSchemaInfo,
    inferLunoraBindings,
    isD1ReconcilePlaceholderId,
    isPlaceholderValue,
    isUnfilledValue,
    parseDevVariableEntries,
    probeCelldToolchain,
    readAppSecretDeclarations,
    readProjectDependencies,
    resolveSchemaDirectory,
} from "@lunora/config";
import type { WranglerConfig } from "@lunora/config/cloudflare";
import {
    collectExportGaps,
    detectCloudflareCliConfig,
    findWranglerFile,
    readWranglerJsonc,
    UNEXPORTED_CLASS_MARKER,
    validateWranglerProject,
} from "@lunora/config/cloudflare";
// eslint-disable-next-line e18e/ban-dependencies, import/no-extraneous-dependencies -- semver orders a prerelease before its release, as the `engines` range of the generated server does; the CLI bundles it, like features.ts and tunnel.ts do.
import { lt } from "semver";

import { isSecretKeyName } from "../../../../../shared/secret-key";
import { describeAdminTokenSource, resolveAdminBearer } from "../../util/admin-token";
import type { ArtifactsJurisdictionCheck } from "../../util/artifacts-jurisdiction";
import { checkArtifactsJurisdiction } from "../../util/artifacts-jurisdiction";
import { nonEmpty } from "../../util/cloudflare-credentials";
import type { CommandHandler } from "../../util/command";
import { defineHandler } from "../../util/command";
import { devVariablesFileFor } from "../../util/dev-variables-file";
import type { DurableObjectBudget } from "../../util/durable-object-budget";
import { checkDurableObjectBudget } from "../../util/durable-object-budget";
import effectiveEnvironment from "../../util/effective-environment";
import { EXIT_CODE } from "../../util/exit-code";
import type { Logger } from "../../util/logger";
import isInsideDirectory from "../../util/path-containment";
import MINIMUM_BUN_VERSION from "../../util/runtime-support";
import { createMetadataIndexArgs, metadataTypeFor } from "../../util/vectorize-metadata";
import missingNodeForWorkerd from "../../util/workerd-node";
import checkAi from "./ai-checks";
import checkCimdFetchFlag from "./cimd-checks";
import { checkCloudflareToken } from "./cloudflare-token-checks";
import { applyDoctorFixes, d1IdVariable, isUnfinishedD1Id, suppliedD1Id } from "./fix";
import type { DoctorOptions } from "./index";
import checkObservabilitySampling from "./observability-checks";
import checkQueryStringRedaction from "./observability-redaction-checks";
import checkPaidProducts from "./paid-product-checks";
import checkServices from "./service-checks";
import checkSubdomains from "./subdomain-checks";

/** Severity of a single doctor check. `fail` drives a non-zero exit; `warn`/`info`/`pass` don't. */
type FindingLevel = "fail" | "info" | "pass" | "warn";

/**
 * Every diagnostic code `lunora doctor` can emit, sorted.
 *
 * The codes — not the English messages — are the contract behind `--format
 * json`: an agent or CI job branches on `finding.code`, so a copy-edit to a
 * message must never rename a diagnostic. Adding, renaming or removing an entry
 * here is a public-API change; the docs table in `packages/cli/docs/index.mdx`
 * is asserted against this list, so the two cannot drift.
 */
const DOCTOR_CODES = [
    "admin-token-missing",
    "admin-token-set",
    "ai-binding-missing",
    "ai-gateway-default",
    "ai-gateway-token-unused",
    "artifacts-jurisdiction-mismatch",
    "artifacts-jurisdiction-ok",
    "artifacts-jurisdiction-unchecked",
    "artifacts-namespace-missing",
    "celld-toolchain-missing",
    "celld-toolchain-ok",
    "celld-toolchain-warn",
    "cf-config-present",
    "cimd-fetch-not-strictly-public",
    "cli-shadowed",
    "cloudflare-token-ok",
    "cloudflare-token-rejected",
    "cloudflare-token-unchecked",
    "cpu-limit-missing",
    "d1-placeholder-id",
    "declared-export-missing",
    "declared-export-ok",
    "declared-export-unchecked",
    "dev-vars-example-unreadable",
    "dev-vars-extra",
    "dev-vars-missing",
    "dev-vars-missing-key",
    "dev-vars-missing-secret",
    "dev-vars-ok",
    "dev-vars-placeholder",
    "dev-vars-unreadable",
    "do-class-budget-full",
    "do-class-budget-near",
    "do-class-budget-ok",
    "do-class-budget-unchecked",
    "email-destination-placeholder",
    "observability-full-sampling",
    "observability-query-unredacted",
    "paid-product-bound",
    "paid-product-unknown",
    "r2-lifecycle-unset",
    "runtime-bun-ok",
    "runtime-bun-unsupported",
    "runtime-node-missing",
    "scheduler-origin-missing",
    "schema-unreadable",
    "service-identity-caller-key-missing",
    "service-identity-config",
    "service-identity-key-unlisted",
    "service-identity-vars-unreadable",
    "service-workers-dev",
    "stale-lunora-json",
    "vector-metadata-index-required",
    "vector-metadata-unfilterable",
    "version-counter-spread",
    "version-skew-channels",
    "version-skew-cores",
    "workers-subdomain-missing",
    "workers-subdomain-ok",
    "workers-subdomain-unchecked",
    "wrangler-advisory",
    "wrangler-class-unexported",
    "wrangler-invalid",
    "wrangler-missing",
    "wrangler-shard-binding-missing",
    "wrangler-shard-binding-ok",
    "wrangler-unparseable",
] as const;

/** A stable identifier for one doctor diagnostic. See {@link DOCTOR_CODES}. */
type DoctorCode = (typeof DOCTOR_CODES)[number];

interface Finding {
    /** Stable machine-readable identifier for this diagnostic. */
    code: DoctorCode;
    /** Optional remediation hint printed under a non-pass finding. */
    fix?: string;
    level: FindingLevel;
    /** Short, single-line summary shown in the report. */
    message: string;
}

interface DoctorResult {
    /** Process exit code: 1 when any finding is `fail`, else 0. */
    code: number;
    findings: ReadonlyArray<Finding>;
    /** `true` when nothing failed — redundant with `code`, and the field a shell-free consumer reaches for first. */
    ok: boolean;
    /** Finding count per level. */
    summary: Record<FindingLevel, number>;
}

interface RunDoctorOptions {
    /** The Bun release running the CLI (defaults to this process's own, `undefined` on Node). Overridable so the check is testable. */
    bunVersion?: string;

    cwd?: string;

    /** The wrangler environment whose `.dev.vars.<env>` is checked, as `lunora env --env <name>` reads it; the bare `.dev.vars` when absent. */
    env?: string;

    /** Where the Cloudflare credentials for the account checks are read from (defaults to `process.env`). */
    environment?: Readonly<Record<string, string | undefined>>;

    /**
     * Path of the running `lunora` executable (defaults to `process.argv[1]`).
     * Overridable so the CLI-shadow check is testable without re-launching the
     * process, the same seam `cwd` provides for the filesystem checks.
     */
    executablePath?: string;
    /** The `fetch` the account checks call the Cloudflare API with — injectable so tests stay offline. */
    fetch?: typeof globalThis.fetch;

    logger: Logger;

    /** Exit 1 on a warning too, so a CI job can gate on `.dev.vars` and the other advisories. */
    strict?: boolean;
}

/**
 * Read + parse the wrangler config for the project, or `undefined` when absent
 * or unparseable. The doctor surfaces those two cases distinctly, so the caller
 * inspects `path` independently.
 */
const readWrangler = (cwd: string): { parsed: WranglerConfig | undefined; path: string | undefined } => {
    const path = findWranglerFile(cwd);

    if (path === undefined) {
        return { parsed: undefined, path: undefined };
    }

    const { parsed } = readWranglerJsonc<WranglerConfig>(path);

    return { parsed, path };
};

/** Check `wrangler.jsonc` is present and declares the SHARD DO binding (via the shared config validator). */
const checkWrangler = (
    cwd: string,
    schemaDirectory: string,
    parsed: WranglerConfig | undefined,
    path: string | undefined,
    findings: Finding[],
    cache: DiscoveryCache,
): void => {
    if (path === undefined) {
        findings.push({
            code: "wrangler-missing",
            fix: "Run `lunora init` (or `lunora dev`) to scaffold and reconcile wrangler.jsonc.",
            level: "fail",
            message: "wrangler.jsonc not found.",
        });

        return;
    }

    if (parsed === undefined) {
        findings.push({ code: "wrangler-unparseable", fix: `Check ${path} is valid JSONC.`, level: "fail", message: `Could not parse ${path}.` });

        return;
    }

    // The FS-aware validator: unlike `validateWranglerConfig`, it cross-checks every declared Durable Object / Workflow
    // `class_name` against the worker entry's exports.
    const { report } = validateWranglerProject({ cache, projectRoot: cwd, schemaDir: schemaDirectory });

    // Its OWN code, not `declared-export-missing`. That one is emitted from
    // binding inference over the schema's declarations (`checkDeclaredExports`),
    // and containers/workflows/agents reach `wrangler.jsonc` too — so both fire
    // for the same class. `DOCTOR_CODES` is "the contract behind `--format
    // json`", per the block above, and a job counting one code must not
    // double-count. This one is the wrangler-config view: it also covers
    // `SchedulerDO` / `SessionDO` and hand-written classes, which inference
    // never sees. The validator carries the full remedy in the message.
    for (const error of report.errors.filter((entry) => entry.includes(UNEXPORTED_CLASS_MARKER))) {
        findings.push({ code: "wrangler-class-unexported", level: "fail", message: error });
    }

    // `doctor`'s job is "tell me what is misconfigured", so it reports the
    // scheduler-origin warning too. Reading only the SHARD error gave a clean
    // bill of health to an app whose scheduled jobs could not fire at all.
    for (const warning of report.warnings.filter((entry) => entry.includes("LUNORA_ORIGIN_URL"))) {
        findings.push({
            code: "scheduler-origin-missing",
            fix: "Set LUNORA_ORIGIN_URL in wrangler vars to the worker's public URL (or `wrangler secret put LUNORA_ORIGIN_URL`).",
            level: "warn",
            message: warning,
        });
    }

    // Everything the validator found that no check above claimed, rather than
    // dropped. Doctor cherry-picked three findings out of the report and
    // discarded the rest, so an unchained `.vectors()` / `.global()`, a
    // container image pointing at a missing Dockerfile, a bad
    // `compatibility_date` and a missing migration entry all read as a clean
    // bill of health — from the command whose whole job is to say what it found.
    //
    // One catch-all code rather than one per family, so a check added to the
    // validator later surfaces here by construction instead of being silently
    // dropped again. The two claimed codes are excluded to keep `--format json`
    // counts honest.
    const claimed = (entry: string): boolean => entry.includes(UNEXPORTED_CLASS_MARKER) || entry.includes("SHARD");

    for (const error of report.errors.filter((entry) => !claimed(entry))) {
        findings.push({
            code: "wrangler-invalid",
            fix: "Fix the reported wrangler.jsonc problem; `lunora verify` reports the same set.",
            level: "fail",
            message: error,
        });
    }

    for (const warning of report.warnings.filter((entry) => !entry.includes("LUNORA_ORIGIN_URL"))) {
        findings.push({ code: "wrangler-advisory", level: "warn", message: warning });
    }

    const shardError = report.errors.find((error) => error.includes("SHARD"));

    if (shardError === undefined) {
        findings.push({ code: "wrangler-shard-binding-ok", level: "pass", message: "wrangler.jsonc present with a SHARD durable-object binding." });
    } else {
        findings.push({
            code: "wrangler-shard-binding-missing",
            fix: "Run `lunora dev` to auto-reconcile, or add the binding manually.",
            level: "fail",
            message: shardError,
        });
    }
};

/**
 * The Bun release the CLI runs on, against the oldest one Lunora supports. Says nothing on Node, whose range npm checks from
 * `engines`: Bun does not enforce that field.
 */
const checkBunVersion = (version: string | undefined, findings: Finding[]): void => {
    if (version === undefined) {
        return;
    }

    if (lt(version, MINIMUM_BUN_VERSION)) {
        findings.push({
            code: "runtime-bun-unsupported",
            fix: "Run `bun upgrade`, or run the CLI on Node.",
            level: "fail",
            message: `this CLI runs on Bun ${version}; Lunora supports Bun ${MINIMUM_BUN_VERSION} and later.`,
        });

        return;
    }

    findings.push({ code: "runtime-bun-ok", level: "pass", message: `this CLI runs on Bun ${version} (${MINIMUM_BUN_VERSION} or later is supported).` });
};

/** A Cloudflare app on a machine with Bun and no Node → WARN: it builds and deploys, and `lunora dev` cannot serve it. */
const checkNodeForWorkerd = (findings: Finding[]): void => {
    const message = missingNodeForWorkerd();

    if (message !== undefined) {
        findings.push({
            code: "runtime-node-missing",
            fix: "Install Node.js 22.15 or later beside Bun. Everything but local dev and the pre-deploy module check works without it.",
            level: "warn",
            message: `${message}.`,
        });
    }
};

/**
 * `lunora.json` is no longer read — `lunora.config.*` replaced it.
 *
 * A file left behind is not an error (nothing reads it, so nothing breaks), but
 * silence is the wrong answer: a `lunora.json` declaring `target: "node"` used to
 * select the provider, and after the rename the project gets the default one with
 * nothing to explain why. That is the wrong-provider outcome the target reader
 * refuses everywhere else.
 */
const checkStaleProjectConfig = (cwd: string, findings: Finding[]): void => {
    if (!existsSync(join(cwd, "lunora.json"))) {
        return;
    }

    findings.push({
        code: "stale-lunora-json",
        fix: 'Move `target` / `remote` into `lunora.config.ts` (`export default { target: "…" }`), then delete lunora.json.',
        level: "warn",
        message: "lunora.json is present but no longer read — lunora.config.* replaced it, so any `target` or `remote` in it is being ignored.",
    });
};

/**
 * A Cloudflare CLI config (`cloudflare.config.{ts,mts,js,mjs}`) in the project
 * root → WARN.
 *
 * Lunora reconciles the wrangler config and never touches the `cf` config, so
 * `cf dev` / `cf build` / `cf deploy` would ship without whatever Lunora adds
 * after `cf migrate` wrote it. WARN rather than FAIL: nothing `lunora deploy`
 * runs reads the file, and `cf` resource commands are fine — the risk is a
 * separate `cf` lifecycle command. Reported on every run, ignoring the
 * once-per-process-tree guard the other surfaces share: listing what it found is
 * doctor's job. The message names the wrangler file actually present, or "the
 * project root" when there is none, so it never contradicts `wrangler-missing`.
 * See https://github.com/anolilab/lunora/issues/964.
 */
const checkCloudflareCliConfig = (cwd: string, findings: Finding[]): void => {
    const detected = detectCloudflareCliConfig(cwd);

    if (detected === undefined) {
        return;
    }

    findings.push({ code: "cf-config-present", fix: detected.fix, level: "warn", message: detected.message });
};

/**
 * No `limits.cpu_ms` in the wrangler config → INFO.
 *
 * Alerting is lagging by definition: by the time a threshold trips, the runaway
 * handler or retry storm has already run. A CPU cap is one of the few controls
 * that bounds the blast radius rather than reporting on it after the fact, and
 * it costs nothing to set. INFO rather than WARN because the platform default
 * is a real (if generous) limit, so this is a tightening, not a missing
 * requirement.
 */
const checkCpuLimit = (parsed: WranglerConfig | undefined, findings: Finding[]): void => {
    if (parsed === undefined || parsed.limits?.cpu_ms !== undefined) {
        return;
    }

    findings.push({
        code: "cpu-limit-missing",
        fix: 'Add `"limits": { "cpu_ms": 30000 }` to wrangler.jsonc, tuned to your slowest legitimate handler.',
        level: "info",
        message: "no limits.cpu_ms is set — a runaway handler can burn CPU up to the platform default before anything stops it.",
    });
};

/**
 * An R2 bucket with no lifecycle rule → INFO, once per config.
 *
 * Orphaned incomplete multipart uploads are a classic silent storage cost: they
 * are billed, they never appear as objects a listing would show, and nothing
 * surfaces them until the invoice does. Lifecycle rules are the fix, and they
 * live in Cloudflare (dashboard/API), not in wrangler config — so this can only
 * ever be a prompt to go check, which is why it names the command instead of
 * asserting a config shape.
 */
const checkR2Lifecycle = (parsed: WranglerConfig | undefined, findings: Finding[]): void => {
    // `r2_buckets` entries are typed nullable — the validator parses user JSON
    // defensively, so a hand-edited config can carry a hole in the array.
    const names = (parsed?.r2_buckets ?? []).map((entry) => entry?.bucket_name).filter((name): name is string => typeof name === "string" && name.length > 0);

    if (names.length === 0) {
        return;
    }

    findings.push({
        code: "r2-lifecycle-unset",
        fix: "wrangler r2 bucket lifecycle list <bucket> — add an abort-incomplete-multipart rule if none exists.",
        level: "info",
        message: `R2 bucket(s) ${names.join(", ")}: verify a lifecycle rule aborts incomplete multipart uploads — orphaned parts are billed but invisible in a listing.`,
    });
};

/**
 * A `.vectorize({ metadata })` declaration without its Vectorize metadata index
 * → WARN.
 *
 * Cloudflare only filters on a metadata property that has been indexed, and a
 * missing index is silent: `filter` simply matches nothing. `lunora deploy`
 * provisions them, so this exists for the case where someone deploys with
 * wrangler directly — and to name the exact command.
 */
const checkVectorMetadataIndexes = (cwd: string, schemaDirectory: string, findings: Finding[], cache: DiscoveryCache): void => {
    const { error, info } = discoverSchemaInfo(cwd, schemaDirectory, cache);

    // `error` set means the schema is present but could not be parsed — "I could
    // not look", not "I looked and found nothing". Discarding it and falling
    // through to `?? []` produced zero findings and exit 0 over a schema that
    // fails every downstream command, and `runDoctor` has no other schema-parse
    // check to catch it.
    if (error !== undefined) {
        findings.push({
            code: "schema-unreadable",
            fix: "Fix the parse error, then re-run `lunora doctor`. `lunora codegen` reports the same failure with the offending source.",
            level: "fail",
            message: `${schemaDirectory}/schema.ts could not be parsed, so every schema-derived check was skipped: ${error}`,
        });

        return;
    }

    for (const declaration of info?.vectorMetadata ?? []) {
        const type = metadataTypeFor(declaration.kind);

        if (type === undefined) {
            findings.push({
                code: "vector-metadata-unfilterable",
                fix: "Filter on a string, number or boolean column, or drop it from `metadata`.",
                level: "warn",
                message: `vector index "${declaration.index}" declares metadata "${declaration.property}", whose type Vectorize cannot filter on.`,
            });

            continue;
        }

        findings.push({
            code: "vector-metadata-index-required",
            fix: `wrangler ${createMetadataIndexArgs({ index: declaration.index, property: declaration.property, type }).join(" ")}`,
            level: "info",
            message: `vector index "${declaration.index}" filters on metadata "${declaration.property}" — that needs a Vectorize metadata index (\`lunora deploy\` creates it).`,
        });
    }
};

type D1Declaration = { binding?: string; database_id?: string };

/** A block's `d1_databases` entries. An env block is read as written, so a malformed value yields none rather than throwing. */
const declaredD1Databases = (config: unknown): D1Declaration[] => {
    const declared = (config as { d1_databases?: unknown } | undefined)?.d1_databases;

    return Array.isArray(declared) ? ((declared as (D1Declaration | null | undefined)[]).filter(Boolean) as D1Declaration[]) : [];
};

/** `lunora deploy` and `lunora prepare` write a supplied id into the config before they check it. Cloudflare only: celld takes the id from the file. */
const isSuppliedByEnvironment = (binding: string, celld: boolean): boolean =>
    !celld && binding !== "<unnamed>" && suppliedD1Id(process.env, binding) !== undefined;

const d1Label = (database: D1Declaration): string => (typeof database.binding === "string" && database.binding.length > 0 ? database.binding : "<unnamed>");

const isBlockingPlaceholder = (database: D1Declaration, celld: boolean): boolean => {
    const databaseId = typeof database.database_id === "string" ? database.database_id : "";

    return celld ? isUnfinishedD1Id(databaseId) && !isD1ReconcilePlaceholderId(databaseId) : isUnfinishedD1Id(databaseId);
};

/**
 * `placeholdersByVariable` counts the placeholders in every scope, since `--fix` refuses a variable that fills two of them, wherever they are.
 */
const d1PlaceholderFindings = (
    config: unknown,
    suffix: string,
    celld: boolean,
    placeholdersByVariable: ReadonlyMap<string, ReadonlyArray<D1Declaration>>,
): Finding[] => {
    const databases = declaredD1Databases(config);
    const found: Finding[] = [];
    // Two bindings that read one variable are refused by `deploy` and `--fix`, so the variable is no answer for either.
    const variableCounts = Map.groupBy(databases, (database) => d1IdVariable(d1Label(database)));

    for (const database of databases) {
        const databaseId = typeof database.database_id === "string" ? database.database_id : "";
        const label = d1Label(database);
        const variable = d1IdVariable(label);
        const supplied =
            isSuppliedByEnvironment(label, celld) &&
            (variableCounts.get(variable)?.length ?? 0) === 1 &&
            (placeholdersByVariable.get(variable)?.length ?? 0) === 1;

        if (isBlockingPlaceholder(database, celld) && !supplied) {
            found.push({
                code: "d1-placeholder-id",
                // celld takes the id as the database's identity, so there is no Cloudflare database to create.
                fix: celld
                    ? "Set database_id to the database celld should use."
                    : `Set ${d1IdVariable(label)} to the database's id (an IaC program's output works) and \`lunora deploy\` writes it into wrangler.jsonc, run \`lunora doctor --fix\` to create the database, or run \`wrangler d1 create <name>\` and paste the returned database_id in yourself.`,
                level: "fail",
                message: `D1 binding "${label}"${suffix} has a placeholder database_id ("${databaseId || "<empty>"}").`,
            });
        }
    }

    return found;
};

/** Any D1 `database_id` still a placeholder → FAIL (the binding can't resolve). */
const checkD1Placeholders = (cwd: string, parsed: WranglerConfig | undefined, findings: Finding[]): void => {
    if (parsed === undefined) {
        return;
    }

    // celld's projection replaces only the exact placeholder with a name-derived id; any other placeholder still reaches it.
    const celld = (readProjectTarget(cwd) ?? DEFAULT_TARGET) === "celld";
    // `deploy --env` reads each env block's own array, so a placeholder there blocks that deploy too.
    // celld has no `--env` and projects only the top level, so its env blocks never reach a deploy.
    const scopes: { config: unknown; suffix: string }[] = [
        { config: parsed, suffix: "" },
        ...Object.entries(celld ? {} : (parsed.env ?? {})).map(([name, block]) => {
            return { config: block, suffix: ` in env.${name}` };
        }),
    ];

    const placeholdersByVariable = Map.groupBy(
        scopes.flatMap(({ config }) => declaredD1Databases(config).filter((database) => isBlockingPlaceholder(database, celld))),
        (database) => d1IdVariable(d1Label(database)),
    );

    for (const { config, suffix } of scopes) {
        findings.push(...d1PlaceholderFindings(config, suffix, celld, placeholdersByVariable));
    }
};

/** A `send_email` binding with a placeholder `destination_address` → WARN. */
const checkEmailDestination = (parsed: WranglerConfig | undefined, findings: Finding[]): void => {
    if (parsed === undefined) {
        return;
    }

    const bindings = ((parsed as { send_email?: ReadonlyArray<{ destination_address?: string; name?: string }> }).send_email ?? []).filter(Boolean);

    for (const binding of bindings) {
        const destination = typeof binding.destination_address === "string" ? binding.destination_address : "";

        if (destination !== "" && isPlaceholderValue(destination)) {
            const label = typeof binding.name === "string" && binding.name.length > 0 ? binding.name : "send_email";

            findings.push({
                code: "email-destination-placeholder",
                fix: "Set destination_address to a verified Cloudflare Email Routing address.",
                level: "warn",
                message: `send_email binding "${label}" has a placeholder destination_address ("${destination}").`,
            });
        }
    }
};

/**
 * The keys `.dev.vars.example` lists, or `undefined` when there is no example (an example that lists none is different: its extras
 * are still reported), or the reason it exists but cannot be read.
 */
const readExampleKeys = (cwd: string): { keys: string[] | undefined; problem?: never } | { keys?: never; problem: string } => {
    const examplePath = join(cwd, DEV_VARS_EXAMPLE_FILE);

    if (!existsSync(examplePath)) {
        return { keys: undefined };
    }

    try {
        return { keys: parseDevVariableEntries(readFileSync(examplePath, "utf8")).map((entry) => entry.key) };
    } catch (error: unknown) {
        return { problem: (error as NodeJS.ErrnoException).code ?? "read failed" };
    }
};

/** What `.dev.vars` says against what `.dev.vars.example` lists: keys it lacks, placeholder values, strays. */
const devVariablesFindings = (
    file: string,
    entries: ReadonlyArray<{ key: string; value: string }>,
    exampleKeys: ReadonlyArray<string> | undefined,
    optional: ReadonlySet<string>,
    environmentFlag: string,
): Finding[] => {
    const listed = exampleKeys ?? [];
    const present = new Set(entries.map((entry) => entry.key));
    // An optional key may be left out or empty: it is the app's say, in the example or `env.optional`, that nothing needs it.
    const missing = listed.filter((key) => !present.has(key) && !optional.has(key));
    const unfilled = entries.filter((entry) => isUnfilledValue(entry.key, entry.value, optional)).map((entry) => entry.key);
    const unfilledSecrets = unfilled.filter((key) => isSecretKeyName(key));
    const unfilledOther = unfilled.filter((key) => !isSecretKeyName(key));
    const listedSet = new Set(listed);
    // Without an example nothing says which keys belong, so no key is a stray.
    const extra = exampleKeys === undefined ? [] : [...present].filter((key) => !listedSet.has(key));
    const findings: Finding[] = [];

    if (missing.length > 0) {
        findings.push({
            code: "dev-vars-missing-key",
            // A secret typed on a command line stays in shell history, so secrets are filled in the file.
            fix: `Add them to ${file} by hand, or set a non-secret one with \`lunora env set${environmentFlag} <KEY> <VALUE>\`.`,
            level: "warn",
            message: `${file} lacks key(s) that ${DEV_VARS_EXAMPLE_FILE} lists: ${missing.join(", ")}.`,
        });
    }

    if (unfilledSecrets.length > 0) {
        findings.push({
            code: "dev-vars-missing-secret",
            // `lunora dev` fills the bare `.dev.vars` only, so a named environment's file is filled by hand.
            fix:
                environmentFlag === ""
                    ? "Run `lunora dev` to auto-generate secrets, or fill them in by hand."
                    : `Fill them in ${file} by hand (a value typed on a command line stays in shell history), or mint one with \`lunora env generate <KEY> --set${environmentFlag}\`.`,
            level: "warn",
            message: `${file} has unfilled secret value(s): ${unfilledSecrets.join(", ")}.`,
        });
    }

    if (unfilledOther.length > 0) {
        findings.push({
            code: "dev-vars-placeholder",
            fix: `Set them with \`lunora env set${environmentFlag} <KEY> <VALUE>\`.`,
            level: "warn",
            message: `${file} has placeholder value(s): ${unfilledOther.join(", ")}.`,
        });
    }

    if (extra.length > 0) {
        findings.push({
            code: "dev-vars-extra",
            level: "info",
            message: `${file} sets key(s) that ${DEV_VARS_EXAMPLE_FILE} does not list: ${extra.join(", ")}.`,
        });
    }

    if (listed.length > 0 && missing.length === 0 && unfilled.length === 0) {
        findings.push({ code: "dev-vars-ok", level: "pass", message: `${file} covers ${DEV_VARS_EXAMPLE_FILE} (${String(present.size)} var(s)).` });
    }

    return findings;
};

/** `.dev.vars` against its `.dev.vars.example`: the file itself, keys it lacks, placeholder values, strays. Every finding is a WARN or INFO. */
const checkDevVariables = (cwd: string, environment: string | undefined, findings: Finding[]): void => {
    const file = devVariablesFileFor(environment);

    if (file === undefined) {
        return;
    }

    const example = readExampleKeys(cwd);

    if (example.problem !== undefined) {
        findings.push({
            code: "dev-vars-example-unreadable",
            fix: `Make ${DEV_VARS_EXAMPLE_FILE} a readable file, or delete it.`,
            level: "warn",
            message: `${DEV_VARS_EXAMPLE_FILE} could not be read (${example.problem}), so ${file} was not compared with it.`,
        });

        return;
    }

    const exampleKeys = example.keys ?? [];
    const devVariablesPath = join(cwd, file);
    const environmentFlag = environment === undefined ? "" : ` --env ${environment}`;

    if (!existsSync(devVariablesPath)) {
        // An example of only optional keys needs no file: its keys may all be left out.
        const { optional } = readAppSecretDeclarations({ environment, projectRoot: cwd });

        if (exampleKeys.some((key) => !optional.has(key))) {
            findings.push({
                code: "dev-vars-missing",
                fix:
                    environment === undefined
                        ? "Run `lunora dev` to scaffold it, or create it by hand with one KEY=value per line."
                        : `Create ${file} by hand with one KEY=value per line.`,
                level: "warn",
                message: `${file} is missing; ${DEV_VARS_EXAMPLE_FILE} lists ${exampleKeys.join(", ")}.`,
            });
        }

        return;
    }

    let content: string;

    try {
        content = readFileSync(devVariablesPath, "utf8");
    } catch (error: unknown) {
        // Passing here would let `--strict` succeed on a file nothing was checked in.
        findings.push({
            code: "dev-vars-unreadable",
            fix: `Make ${file} a readable file.`,
            level: "warn",
            message: `${file} could not be read (${(error as NodeJS.ErrnoException).code ?? "read failed"}), so it was not checked.`,
        });

        return;
    }

    const { optional } = readAppSecretDeclarations({ environment, projectRoot: cwd });

    findings.push(...devVariablesFindings(file, parseDevVariableEntries(content), example.keys, optional, environmentFlag));
};

/**
 * No admin bearer resolvable → INFO (studio/admin RPCs need it, but it's
 * optional locally).
 *
 * Resolved through {@link resolveAdminBearer}, the same resolver every admin
 * command uses, so `.dev.vars` counts. Reading only the environment reported
 * `LUNORA_ADMIN_TOKEN is not set` on every `lunora dev`-scaffolded project —
 * `lunora dev` writes the token into `.dev.vars` and never exports it — while
 * this check's own fix text already said "(env or `.dev.vars`)".
 */
const checkAdminToken = (cwd: string, findings: Finding[]): void => {
    const { source } = resolveAdminBearer({ cwd });

    if (source === undefined) {
        findings.push({
            code: "admin-token-missing",
            fix: "Set LUNORA_ADMIN_TOKEN (env or `.dev.vars`) to enable admin RPCs / studio.",
            level: "info",
            message: "LUNORA_ADMIN_TOKEN is not set.",
        });
    } else {
        findings.push({ code: "admin-token-set", level: "pass", message: `LUNORA_ADMIN_TOKEN is set (${describeAdminTokenSource(source)}).` });
    }
};

type InferredBindings = Awaited<ReturnType<typeof inferLunoraBindings>>;

/**
 * Infer the project's bindings once for every check that needs them, or
 * `undefined` (reported as `declared-export-unchecked`) when the scan fails.
 */
const inferBindings = async (cwd: string, schemaDirectory: string, findings: Finding[], cache: DiscoveryCache): Promise<InferredBindings | undefined> => {
    try {
        return await inferLunoraBindings({ cache, projectRoot: cwd, schemaDir: schemaDirectory });
    } catch (error: unknown) {
        // Best-effort — other checks own the real failures, so this does not fail
        // the run. It is still SAID: a silent return made a skipped check
        // indistinguishable from a clean one, which is the same shape of quiet the
        // check itself looks for. `lunora codegen`'s sibling was fixed for exactly
        // this reason; doctor, the command whose whole job is to say what it
        // found, was not.
        findings.push({
            code: "declared-export-unchecked",
            fix: "Make sure the worker entry resolves (see `lunora codegen`), then re-run.",
            level: "warn",
            message: `could not check whether declared containers/workflows/agents are re-exported by the worker entry: ${error instanceof Error ? error.message : String(error)}`,
        });

        return undefined;
    }
};

/**
 * Every declared container, workflow and agent must be exported by the worker
 * entry — wrangler rejects a `class_name` the worker doesn't export, so the
 * failure lands at deploy, on a project where `tsc`, codegen and the tests are
 * all green. Inference already computes the status for all three kinds; this
 * surfaces it proactively (the generators auto-wire it, but a hand-declared
 * entry can still miss it). Skips cleanly when nothing is declared.
 *
 * Containers used to be the only kind checked here, which made the omission
 * invisible: a project could pass `doctor` and still deploy three workflows with
 * no workflow to run. `collectExportGaps` covers all three from one place, so a
 * fourth kind cannot be added to inference and silently skipped here.
 */
const checkDeclaredExports = (inferred: InferredBindings, schemaDirectory: string, findings: Finding[]): void => {
    const gaps = collectExportGaps(inferred);
    const declared = [
        ...inferred.containers.map((entry) => {
            return { ...entry, kind: "container" };
        }),
        ...inferred.workflows.map((entry) => {
            return { ...entry, kind: "workflow" };
        }),
        ...inferred.agents.map((entry) => {
            return { ...entry, kind: "agent" };
        }),
    ];

    for (const entry of declared.filter((candidate) => candidate.exported)) {
        findings.push({ code: "declared-export-ok", level: "pass", message: `${entry.kind} "${entry.exportName}" is exported by the worker entry.` });
    }

    for (const gap of gaps) {
        findings.push({
            code: "declared-export-missing",
            fix: `Add \`export * from "./${schemaDirectory}/_generated/${gap.module}"\` to your worker entry (or re-run \`vis generate lunora-${gap.kind}\`).`,
            level: "fail",
            message: `${gap.kind} "${gap.exportName}" is declared but ${gap.className} is not exported by the worker entry.`,
        });
    }
};

/** A parsed `1.0.0-alpha.31`-style Lunora version. `channel` is `""` for a stable release. */
interface LunoraVersion {
    channel: string;
    /** `major.minor.patch`. */
    core: string;
    /** The pre-release counter (`31`), or `undefined` for a stable release. */
    counter: number | undefined;
    raw: string;
}

/** Leading range operators (`^`, `~`, `>=`, …) stripped before parsing. */
const VERSION_RANGE_PREFIX = /^[\^~><= ]+/u;

/** `major.minor.patch` with an optional `-channel.counter` pre-release tail. */
const LUNORA_VERSION_PATTERN = /^(?<core>\d+\.\d+\.\d+)(?:-(?<channel>[a-z]+)\.(?<counter>\d+))?$/u;

/** Strip a range prefix (`^`, `~`, `>=`) and parse. Returns `undefined` for a non-pinnable spec (`workspace:*`, a URL, `*`). */
const parseLunoraVersion = (spec: string): LunoraVersion | undefined => {
    const cleaned = spec.replace(VERSION_RANGE_PREFIX, "").trim();
    const match = LUNORA_VERSION_PATTERN.exec(cleaned);

    if (!match?.groups) {
        return undefined;
    }

    const { channel, core, counter } = match.groups;

    return {
        channel: channel ?? "",
        core: core ?? "",
        counter: counter === undefined ? undefined : Number.parseInt(counter, 10),
        raw: cleaned,
    };
};

/**
 * Flag an incoherent set of `@lunora/*` versions.
 *
 * Lunora publishes every package independently, so an app's manifest holds a set of
 * unrelated-looking versions (`lunorash@1.0.0-alpha.98`, `@lunora/react@…alpha.31`,
 * `@lunora/db@…alpha.27`) and **nothing tells the adopter which combination is
 * coherent**. During an alpha the packages move together; a set spanning several
 * release waves usually means a partial `pnpm update`, and the resulting bug looks
 * like a framework bug.
 *
 * The check is deliberately conservative — it can't know the real compatibility
 * matrix, so it only warns, and only on the two signals that are unambiguous: mixed
 * major.minor.patch cores, or mixed pre-release channels. Same-channel counter drift
 * is normal and is reported as INFO with the spread, so a reader can judge it.
 *
 * Experimental packages stay on `0.x` while the rest are `1.x`, and each moves its own minor on a
 * breaking change, so their cores say nothing about skew and are left out of that comparison.
 */
const checkVersionSkew = (cwd: string, findings: Finding[]): void => {
    // A missing or malformed manifest reads as no dependencies — another check's problem.
    const specs = readProjectDependencies(cwd);
    const parsed: { name: string; version: LunoraVersion }[] = [];

    for (const [name, spec] of Object.entries(specs)) {
        if (name !== "lunorash" && !name.startsWith("@lunora/")) {
            continue;
        }

        const version = parseLunoraVersion(spec);

        if (version) {
            parsed.push({ name, version });
        }
    }

    if (parsed.length < 2) {
        return;
    }

    const describe = (entries: typeof parsed): string => entries.map((entry) => `${entry.name}@${entry.version.raw}`).join(", ");
    const versionedTogether = parsed.filter((entry) => !entry.version.core.startsWith("0."));
    const cores = new Set(versionedTogether.map((entry) => entry.version.core));
    const channels = new Set(parsed.map((entry) => entry.version.channel));

    if (cores.size > 1) {
        findings.push({
            code: "version-skew-cores",
            fix: 'Run `pnpm update "@lunora/*" lunorash` (or `npm`/`yarn` equivalent) so every Lunora package moves to the same release.',
            level: "warn",
            message: `Lunora packages span ${String(cores.size)} different versions: ${describe(versionedTogether)}.`,
        });

        return;
    }

    if (channels.size > 1) {
        findings.push({
            code: "version-skew-channels",
            fix: "Pick one channel (all stable, or all alpha/beta) and update the odd package out.",
            level: "warn",
            message: `Lunora packages mix release channels (${[...channels].map((channel) => (channel === "" ? "stable" : channel)).join(" + ")}): ${describe(parsed)}.`,
        });

        return;
    }

    const counters = parsed.map((entry) => entry.version.counter).filter((counter): counter is number => counter !== undefined);

    if (counters.length > 1) {
        const lowest = Math.min(...counters);
        const highest = Math.max(...counters);

        // Independent per-package versioning makes counter drift the norm, not a
        // defect — so this is INFO with the spread, not a warning. It's still the
        // number to check first when behavior disagrees with the docs.
        findings.push({
            code: "version-counter-spread",
            level: "info",
            message:
                counters.length === parsed.length && lowest === highest
                    ? `Lunora packages are all at ${[...channels][0] ?? ""}.${String(highest)}.`
                    : `Lunora pre-release counters span ${String(lowest)}–${String(highest)}: ${describe(parsed)}.`,
        });
    }
};

/** The two packages that can install a project-local `lunora` binary. */
const LOCAL_CLI_PACKAGES = [join("@lunora", "cli"), "lunorash"];

/**
 * A `lunora` from somewhere other than the project's own install → WARN.
 *
 * A globally-installed binary shadowing the project's pinned one produces a
 * report about a project the running CLI may be the wrong version for, and no
 * other check can see it: `checkVersionSkew` reads the manifest, which is
 * exactly the file the shadowing binary is ignoring.
 *
 * The comparison is *containment* — is the running module inside the project's
 * installed CLI package? — rather than a path equality against
 * `node_modules/.bin/lunora`. pnpm writes that bin as a shell shim, not a
 * symlink, so its `realpath` is the shim itself and never equals the running
 * `dist/bin.mjs`; equality would warn on every pnpm project. Containment holds
 * for pnpm's symlinked package dirs, npm/yarn's hoisted ones, and a launch
 * through the bin shim alike.
 */
const checkCliShadow = (cwd: string, executablePath: string | undefined, findings: Finding[]): void => {
    if (executablePath === undefined) {
        return;
    }

    const roots: string[] = [];

    for (const packageName of LOCAL_CLI_PACKAGES) {
        const packagePath = join(cwd, "node_modules", packageName);

        if (!existsSync(packagePath)) {
            continue;
        }

        try {
            roots.push(realpathSync(packagePath));
        } catch {
            // A dangling link is an install problem, not a shadowing one.
        }
    }

    if (roots.length === 0) {
        return; // No project-local install: a global-only project, not a defect.
    }

    let running: string;

    try {
        running = realpathSync(executablePath);
    } catch {
        return;
    }

    if (roots.some((root) => isInsideDirectory(root, running))) {
        return;
    }

    findings.push({
        code: "cli-shadowed",
        fix: "Run the project's own CLI: `pnpm exec lunora …` (or `npx lunora …`).",
        level: "warn",
        message: `the running lunora (${running}) is not the project's own install (${roots.join(", ")}).`,
    });
};

/** The doctor code and level for each budget verdict. A full account warns: it is a fact about the account, not this project. */
const DURABLE_OBJECT_BUDGET_FINDINGS = {
    full: { code: "do-class-budget-full", level: "warn" },
    near: { code: "do-class-budget-near", level: "warn" },
    ok: { code: "do-class-budget-ok", level: "pass" },
    unchecked: { code: "do-class-budget-unchecked", level: "info" },
} as const satisfies Record<DurableObjectBudget["verdict"], { code: DoctorCode; level: FindingLevel }>;

/**
 * Every distinct `account_id` the config deploys to — the top level and each
 * `env.*` block (wrangler lets an environment override it) — with the blocks
 * that name it.
 */
const configuredAccounts = (parsed: WranglerConfig | undefined): Map<string, string[]> => {
    const accounts = new Map<string, string[]>();
    const add = (accountId: unknown, block: string): void => {
        const id = nonEmpty(accountId);

        if (id !== undefined) {
            accounts.set(id, [...(accounts.get(id) ?? []), block]);
        }
    };

    add(parsed?.account_id, "top level");

    for (const [name, block] of Object.entries(parsed?.env ?? {})) {
        add((block as WranglerConfig | null | undefined)?.account_id, `env.${name}`);
    }

    return accounts;
};

/**
 * How close the Cloudflare account is to its Durable Object class cap (plan
 * 462). One of the doctor checks that go online, and only with credentials in
 * the environment; without them it says it did not check.
 *
 * Doctor takes no `--env`, so it checks every account the config deploys to,
 * naming each when there is more than one. `CLOUDFLARE_ACCOUNT_ID` overrides
 * every block, as it does for wrangler, so it is then the one account checked.
 */
const checkDurableObjectClassBudget = async (
    cwd: string,
    parsed: WranglerConfig | undefined,
    options: RunDoctorOptions,
    findings: Finding[],
): Promise<void> => {
    // A Cloudflare account limit: a celld / node target has none to check.
    if ((readProjectTarget(cwd) ?? DEFAULT_TARGET) !== "cloudflare") {
        return;
    }

    const overridden = nonEmpty((options.environment ?? process.env).CLOUDFLARE_ACCOUNT_ID) !== undefined;
    const accounts = overridden ? [] : [...configuredAccounts(parsed)];
    const targets: [string | undefined, string[]][] = accounts.length === 0 ? [[undefined, []]] : accounts;
    const results = await Promise.all(
        targets.map(async ([accountId, blocks]) => {
            return { accountId, blocks, budget: await checkDurableObjectBudget({ accountId, environment: options.environment, fetch: options.fetch }) };
        }),
    );

    for (const { accountId, blocks, budget } of results) {
        findings.push({
            ...DURABLE_OBJECT_BUDGET_FINDINGS[budget.verdict],
            message: results.length > 1 ? `account ${String(accountId)} (${blocks.join(", ")}): ${budget.message}` : budget.message,
            ...(budget.fix === undefined ? {} : { fix: budget.fix }),
        });
    }
};

const BUCKET_UNSET = "CELLD_BUCKET is not set — a live `lunora deploy` needs it to name the fleet bucket; `lunora dev` and a dry run do not.";

/**
 * The celld toolchain a deploy needs (`celld`, `esbuild`, `CELLD_BUCKET`), checked
 * the way `lunora deploy` checks it. Only for a celld project. A missing bucket
 * only warns: a project that runs `lunora dev` or dry-run deploys never needs it.
 */
const checkCelldToolchain = async (cwd: string, options: RunDoctorOptions, findings: Finding[]): Promise<void> => {
    if ((readProjectTarget(cwd) ?? DEFAULT_TARGET) !== "celld") {
        return;
    }

    // The override carries credentials, not the host PATH: the probe spawns celld and esbuild with this
    // environment, so without the host variables a tool on PATH reads as missing. The bucket check reads the same merge.
    const environment = { ...process.env, ...options.environment };
    const probe = await probeCelldToolchain({ dryRun: true, env: environment, purpose: "deploy" });
    const warnings = (environment["CELLD_BUCKET"] ?? "").trim() === "" ? [...probe.warnings, BUCKET_UNSET] : probe.warnings;

    for (const message of probe.errors) {
        findings.push({ code: "celld-toolchain-missing", level: "fail", message });
    }

    for (const message of warnings) {
        findings.push({ code: "celld-toolchain-warn", level: "warn", message });
    }

    if (probe.errors.length === 0 && warnings.length === 0) {
        findings.push({ code: "celld-toolchain-ok", level: "pass", message: "celld, esbuild and CELLD_BUCKET are in place for a deploy." });
    }
};

/** The doctor code and level for each Artifacts jurisdiction verdict. Unchecked warns: residency is not best-effort. */
const ARTIFACTS_JURISDICTION_FINDINGS = {
    mismatch: { code: "artifacts-jurisdiction-mismatch", level: "fail" },
    missing: { code: "artifacts-namespace-missing", level: "fail" },
    ok: { code: "artifacts-jurisdiction-ok", level: "pass" },
    unchecked: { code: "artifacts-jurisdiction-unchecked", level: "warn" },
} as const satisfies Record<ArtifactsJurisdictionCheck["verdict"], { code: DoctorCode; level: FindingLevel }>;

/**
 * Whether every bound Artifacts namespace lives in the schema's
 * `.jurisdiction("…")` (plan 460 D) — the check `lunora deploy` gates on. Doctor
 * takes no `--env`, so it reads the top level and every `env.*` block
 * (`artifacts` is non-inheritable; `account_id` falls back to the top level).
 */
const checkArtifactsJurisdictions = async (
    cwd: string,
    parsed: WranglerConfig | undefined,
    jurisdiction: InferredBindings["jurisdiction"],
    options: RunDoctorOptions,
    findings: Finding[],
): Promise<void> => {
    if (jurisdiction === undefined || parsed === undefined || (readProjectTarget(cwd) ?? DEFAULT_TARGET) !== "cloudflare") {
        return;
    }

    const blocks: [string, WranglerConfig][] = [
        ["", parsed],
        ...Object.entries(parsed.env ?? {}).map(([name, block]): [string, WranglerConfig] => [`env.${name}: `, block]),
    ];
    // One lookup per account + namespace, however many blocks bind it.
    const lookups = new Map<string, { accountId: unknown; binding: string; label: string; namespace: string }>();

    for (const [label, block] of blocks) {
        const accountId = block.account_id ?? parsed.account_id;

        for (const entry of block.artifacts ?? []) {
            const key = `${String(accountId)}/${String(entry?.namespace)}`;

            if (typeof entry?.binding === "string" && typeof entry.namespace === "string" && !lookups.has(key)) {
                lookups.set(key, { accountId, binding: entry.binding, label, namespace: entry.namespace });
            }
        }
    }

    const results = await Promise.all(
        [...lookups.values()].map(async ({ label, ...lookup }) => {
            // Read-only: a namespace that does not exist yet is not a failure, `lunora deploy` creates it in the jurisdiction.
            return {
                check: await checkArtifactsJurisdiction({ ...lookup, environment: options.environment, fetch: options.fetch, jurisdiction, missingOk: true }),
                label,
            };
        }),
    );

    for (const { check, label } of results) {
        findings.push({
            ...ARTIFACTS_JURISDICTION_FINDINGS[check.verdict],
            message: `${label}${check.message}`,
            ...(check.fix === undefined ? {} : { fix: check.fix }),
        });
    }
};

/**
 * Pure, testable preflight core: run the read-only project checks against `cwd`
 * and return the aggregated findings + the exit code (1 if any hard FAIL). Does
 * no printing — the `execute` wrapper renders the report. Each check skips
 * gracefully when its input isn't present.
 */
const runDoctor = async (options: RunDoctorOptions): Promise<DoctorResult> => {
    const cwd = options.cwd ?? process.cwd();
    const findings: Finding[] = [];

    const schemaDirectory = resolveSchemaDirectory(cwd);

    const { parsed, path } = readWrangler(cwd);
    // One memo for the run: the wrangler validator, the vector-index check and binding inference each need the schema facts.
    const cache = createDiscoveryCache();

    checkBunVersion(options.bunVersion ?? process.versions["bun"], findings);
    checkWrangler(cwd, schemaDirectory, parsed, path, findings, cache);
    checkCloudflareCliConfig(cwd, findings);
    checkD1Placeholders(cwd, parsed, findings);
    checkEmailDestination(parsed, findings);
    checkCpuLimit(parsed, findings);
    checkR2Lifecycle(parsed, findings);
    checkObservabilitySampling(parsed, findings);
    checkQueryStringRedaction(parsed, findings);
    checkDevVariables(cwd, options.env, findings);
    checkAdminToken(cwd, findings);
    checkVersionSkew(cwd, findings);
    checkVectorMetadataIndexes(cwd, schemaDirectory, findings, cache);
    checkStaleProjectConfig(cwd, findings);
    checkCliShadow(cwd, options.executablePath ?? process.argv[1], findings);
    checkServices(cwd, options.env, findings);
    checkPaidProducts(cwd, parsed, findings);

    const inferred = await inferBindings(cwd, schemaDirectory, findings, cache);

    if (inferred !== undefined) {
        checkDeclaredExports(inferred, schemaDirectory, findings);
    }

    checkAi(parsed, cwd, inferred?.usesAi === true, findings);
    await checkCelldToolchain(cwd, options, findings);
    await checkDurableObjectClassBudget(cwd, parsed, options, findings);
    if ((readProjectTarget(cwd) ?? DEFAULT_TARGET) === "cloudflare") {
        checkNodeForWorkerd(findings);
        await checkCloudflareToken(parsed, options, findings);
        await checkSubdomains(
            parsed,
            readServiceBindings(cwd).services.map((service) => service.wranglerPath),
            options,
            findings,
        );
    }
    await checkArtifactsJurisdictions(cwd, parsed, inferred?.jurisdiction, options, findings);
    checkCimdFetchFlag(parsed, inferred?.usesCimdWorkers === true, findings);

    const summary: Record<FindingLevel, number> = { fail: 0, info: 0, pass: 0, warn: 0 };

    for (const finding of findings) {
        summary[finding.level] += 1;
    }

    const code = summary.fail > 0 || (options.strict === true && summary.warn > 0) ? 1 : 0;

    return { code, findings, ok: code === 0, summary };
};

const LEVEL_LABEL: Record<FindingLevel, string> = { fail: "FAIL", info: "INFO", pass: "PASS", warn: "WARN" };

/** Print the doctor report, then a one-line summary; routes FAIL→error, WARN→warn, else info. */
const renderReport = (result: DoctorResult, logger: Logger, strict: boolean): void => {
    logger.info("lunora doctor — project preflight");

    for (const finding of result.findings) {
        const line = `[${LEVEL_LABEL[finding.level]}] ${finding.message}`;

        if (finding.level === "fail") {
            logger.error(line);
        } else if (finding.level === "warn") {
            logger.warn(line);
        } else {
            logger.info(line);
        }

        if (finding.fix !== undefined && finding.level !== "pass") {
            logger.info(`       fix: ${finding.fix}`);
        }
    }

    const { fail: fails, warn: warns } = result.summary;

    if (fails > 0) {
        logger.error(`${String(fails)} failure(s), ${String(warns)} warning(s).`);
    } else if (warns > 0 && strict) {
        logger.error(`0 failures, ${String(warns)} warning(s), which --strict counts as a failure.`);
    } else if (warns > 0) {
        logger.warn(`0 failures, ${String(warns)} warning(s).`);
    } else {
        logger.success("all checks passed.");
    }
};

/** The `--format json` payload: every finding, plus the per-level tally. */
interface DoctorData {
    findings: ReadonlyArray<Finding>;
    summary: Record<FindingLevel, number>;
}

/** Run the preflight and print the human report on the caller's logger. */
const runDoctorCommand = async (options: RunDoctorOptions): Promise<DoctorResult> => {
    const { logger } = options;
    const result = await runDoctor({ ...options, logger });

    renderReport(result, logger, options.strict === true);

    return result;
};

/** `lunora doctor` handler (lazy-loaded via the command's `loader`). */
const execute: CommandHandler<DoctorOptions> = defineHandler<DoctorOptions, DoctorData>(async ({ cwd, logger, options }) => {
    const environment = effectiveEnvironment(options.env, cwd);

    // A name `lunora env` refuses (`example`, or one that is not a file name) has no `.dev.vars.<name>`, so the check would silently look at nothing.
    if (environment !== undefined && devVariablesFileFor(environment) === undefined) {
        logger.error(`doctor: environment "${environment}" is not a usable name`);

        return { code: EXIT_CODE.USAGE };
    }

    // `--fix` reads and writes the bare `.dev.vars`; with an environment the report would check one file while the fix changed another.
    if (options.fix === true && environment !== undefined) {
        logger.error(
            "doctor: --fix works on the bare .dev.vars, so it cannot be combined with --env or CLOUDFLARE_ENV. Run `lunora doctor --env <name>` and `lunora doctor --fix` separately.",
        );

        return { code: EXIT_CODE.USAGE };
    }

    if (options.fix === true) {
        const { path } = readWrangler(cwd);
        const fixes = await applyDoctorFixes({ configPath: path, cwd, dryRun: options.dryRun === true, logger });

        for (const line of fixes.applied) {
            logger.info(`fix: ${line}`);
        }

        for (const line of fixes.skipped) {
            logger.warn(`not fixed: ${line}`);
        }
    }

    const result = await runDoctorCommand({ cwd, env: environment, logger, strict: options.strict });

    // `ok` is not in the document: the envelope's `code` already says whether
    // the preflight passed, and two fields answering that can disagree.
    return { code: result.code, data: { findings: result.findings, summary: result.summary } };
});

export { DOCTOR_CODES, execute, runDoctor, runDoctorCommand };
export type { DoctorCode, DoctorData, DoctorResult, Finding, FindingLevel, RunDoctorOptions };
