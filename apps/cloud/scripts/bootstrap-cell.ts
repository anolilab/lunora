/* eslint-disable no-console -- a terminal tool: the per-resource report it prints is the deliverable. */
/*
 * Brings one cell's Cloudflare resources and GitHub Environment secrets to the
 * state its deploy needs, and says what it could not do.
 *
 * ```bash
 * node --experimental-strip-types scripts/bootstrap-cell.ts staging [--dry-run] [--repo owner/name]
 * ```
 *
 * Everything is read from `env.<cell>` in `wrangler.jsonc`, so a resource name
 * cannot drift from what the deploy binds. Each resource is handled on its own:
 * a missing one is created, an existing one is left alone, and a step the account
 * cannot take yet (a plan feature, an interactive command) is reported and the
 * run carries on.
 *
 * Secrets follow one rule: a GitHub Environment secret that already exists is
 * never replaced. A regenerated `SECRET_ENCRYPTION_KEY` or `AUTH_SECRET` makes
 * stored tenant secrets and sessions unreadable, so the script only creates the
 * names that are missing and never prints a value.
 *
 * It finishes with `check-deploy-config.ts`, the same gate the deploy runs.
 */

import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { parse as parseJsonc } from "jsonc-parser";

const environment = process.argv[2];
const dryRun = process.argv.includes("--dry-run");

if (environment !== "staging" && environment !== "production") {
    console.error("usage: bootstrap-cell.ts staging|production [--dry-run] [--repo owner/name]");
    process.exitCode = 2;
    throw new Error(`unknown environment: ${environment}`);
}

const appDirectory = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** The GitHub Environment the deploy workflow reads this cell's secrets from. */
const githubEnvironment = `cloud-${environment}`;

interface Run {
    code: number;
    stderr: string;
    stdout: string;
}

const run = (command: string, args: ReadonlyArray<string>, input?: string): Run => {
    const result = spawnSync(command, args, { cwd: appDirectory, encoding: "utf8", input });

    return { code: result.status ?? 1, stderr: result.stderr, stdout: result.stdout };
};

const wrangler = (args: ReadonlyArray<string>): Run => run("pnpm", ["exec", "wrangler", ...args]);

/** Splits a wrangler listing into tokens, so a stream name matches exactly and never as a substring. */
const WHITESPACE = /\s+/u;

/** Cloudflare error codes the account answers with when a feature is not on its plan. */
const PLAN_BLOCKED_CODES = ["code: 1021", "code: 10121"];
/** The R2 error for a bucket that does not exist. */
const BUCKET_MISSING_CODE = "code: 10006";

const isPlanBlocked = (output: string): boolean => PLAN_BLOCKED_CODES.some((code) => output.includes(code));

const firstLine = (output: string): string =>
    output
        .split("\n")
        .map((line) => line.trim())
        .find((line) => line !== "") ?? "failed";

// --- config -----------------------------------------------------------------

interface CellConfig {
    d1_databases?: { database_id?: string; database_name?: string }[];
    dispatch_namespaces?: { namespace?: string }[];
    pipelines?: { stream?: string }[];
    r2_buckets?: { bucket_name?: string }[];
}

const wranglerConfig = parseJsonc(readFileSync(resolve(appDirectory, "wrangler.jsonc"), "utf8")) as { env?: Record<string, CellConfig> } | undefined;
const cell = wranglerConfig?.env?.[environment];

if (cell === undefined) {
    console.error(`wrangler.jsonc has no env.${environment} block.`);
    process.exitCode = 1;
    throw new Error(`no env.${environment} block`);
}

const say = (line: string): void => {
    console.log(line);
};

// --- Cloudflare resources ---------------------------------------------------

/** Look up the D1 database named `name` on the account: its uuid, or not found — with `error` when the account could not be read. */
const d1IdFor = (name: string): { found: true; uuid: string } | { error?: string; found: false } => {
    const list = wrangler(["d1", "list", "--json"]);

    if (list.code !== 0) {
        return { error: firstLine(list.stderr), found: false };
    }

    let databases: { name: string; uuid: string }[];

    try {
        databases = JSON.parse(list.stdout) as { name: string; uuid: string }[];
    } catch {
        return { error: `\`wrangler d1 list --json\` did not print JSON: ${firstLine(list.stdout)}`, found: false };
    }

    const existing = databases.find((entry) => entry.name === name);

    return existing === undefined ? { found: false } : { found: true, uuid: existing.uuid };
};

/**
 * Names of D1 bindings whose configured id is not the account's database.
 * `check-deploy-config.ts` only refuses placeholders, so a stale concrete id
 * would pass it; this run fails on it instead.
 */
const staleD1Ids: string[] = [];

/** A stale id in the config is the "green deploy, first query fails" case the deploy gate exists for. */
const reportExistingD1 = (name: string, configured: string | undefined, uuid: string): void => {
    if (configured === uuid) {
        say(`  d1 ${name}: exists (${uuid})`);

        return;
    }

    staleD1Ids.push(name);
    say(`  d1 ${name}: exists as ${uuid}, but env.${environment}.d1_databases has ${configured ?? "no id"} — fix wrangler.jsonc`);
};

const bootstrapD1 = (): void => {
    for (const database of cell.d1_databases ?? []) {
        const { database_id: configured, database_name: name } = database;

        if (name === undefined) {
            say(`  d1: a binding has no database_name — nothing to check`);
            continue;
        }

        const found = d1IdFor(name);

        if (found.found) {
            reportExistingD1(name, configured, found.uuid);
            continue;
        }

        if (found.error !== undefined) {
            say(`  d1 ${name}: blocked — ${found.error}`);
            continue;
        }

        if (dryRun) {
            say(`  d1 ${name}: would create`);
            continue;
        }

        const created = wrangler(["d1", "create", name]);

        if (created.code !== 0) {
            say(`  d1 ${name}: blocked — ${firstLine(created.stderr)}`);
            continue;
        }

        // Read the id back from the account: the create output is prose.
        const readBack = d1IdFor(name);

        say(
            readBack.found
                ? `  d1 ${name}: created — set env.${environment}.d1_databases database_id to ${readBack.uuid}`
                : `  d1 ${name}: created, but its id could not be read back — look it up with \`wrangler d1 list\``,
        );
    }
};

const bootstrapR2 = (): void => {
    for (const bucket of cell.r2_buckets ?? []) {
        const name = bucket.bucket_name;

        if (name === undefined) {
            continue;
        }

        const info = wrangler(["r2", "bucket", "info", name]);

        if (info.code === 0) {
            say(`  r2 ${name}: exists`);
            continue;
        }

        if (!`${info.stdout}${info.stderr}`.includes(BUCKET_MISSING_CODE)) {
            say(`  r2 ${name}: blocked — ${firstLine(info.stderr)}`);
            continue;
        }

        if (dryRun) {
            say(`  r2 ${name}: would create`);
            continue;
        }

        const created = wrangler(["r2", "bucket", "create", name]);

        say(created.code === 0 ? `  r2 ${name}: created` : `  r2 ${name}: blocked — ${firstLine(created.stderr)}`);
    }
};

const bootstrapDispatchNamespaces = (): void => {
    for (const entry of cell.dispatch_namespaces ?? []) {
        const name = entry.namespace;

        if (name === undefined) {
            continue;
        }

        const get = wrangler(["dispatch-namespace", "get", name]);
        const output = `${get.stdout}${get.stderr}`;

        if (get.code === 0) {
            say(`  dispatch namespace ${name}: exists`);
            continue;
        }

        if (isPlanBlocked(output)) {
            say(`  dispatch namespace ${name}: blocked — Workers for Platforms is not on this account (buy it in the dashboard, then rerun)`);
            continue;
        }

        if (dryRun) {
            say(`  dispatch namespace ${name}: would create`);
            continue;
        }

        const created = wrangler(["dispatch-namespace", "create", name]);

        say(created.code === 0 ? `  dispatch namespace ${name}: created` : `  dispatch namespace ${name}: blocked — ${firstLine(created.stderr)}`);
    }
};

const bootstrapPipelines = (): void => {
    for (const pipeline of cell.pipelines ?? []) {
        const { stream } = pipeline;

        if (stream === undefined) {
            continue;
        }

        const list = wrangler(["pipelines", "list"]);

        if (isPlanBlocked(`${list.stdout}${list.stderr}`)) {
            say(`  pipeline ${stream}: blocked — Workers Paid is required for pipelines`);
            continue;
        }

        // `pipelines setup` is interactive and has no non-interactive form here, so
        // a missing pipeline is named, not created.
        say(
            list.code === 0 && list.stdout.split(WHITESPACE).includes(stream)
                ? `  pipeline ${stream}: exists`
                : `  pipeline ${stream}: create by hand with \`pnpm exec wrangler pipelines setup\`, then check its stream name`,
        );
    }
};

// --- GitHub Environment secrets --------------------------------------------

/**
 * The repository whose Environment secrets are written. `--repo owner/name`, or
 * the checkout's own repository. Never a hard-coded default: from a fork, a guess
 * would write generated secrets into the upstream repository.
 */
const REPO = (() => {
    const flag = process.argv.indexOf("--repo");

    if (flag !== -1) {
        const value = process.argv.at(flag + 1);

        if (!value?.includes("/")) {
            console.error("--repo needs owner/name");
            process.exitCode = 2;
            throw new Error("--repo needs owner/name");
        }

        return value;
    }

    const result = run("gh", ["repo", "view", "--json", "nameWithOwner", "--jq", ".nameWithOwner"]);
    const name = result.stdout.trim();

    if (result.code !== 0 || name === "") {
        console.error(`could not resolve this checkout's GitHub repository (${firstLine(result.stderr)}); pass --repo owner/name`);
        process.exitCode = 1;
        throw new Error("GitHub repository not resolved");
    }

    return name;
})();

/** Generated here, never typed. Each is set once and then kept. */
const GENERATED_SECRETS = [
    "AUTH_SECRET",
    "SECRET_ENCRYPTION_KEY",
    "LUNORA_ADMIN_TOKEN",
    "LUNORA_TAIL_SECRET",
    "LUNORA_LINEAGE_SECRET",
    "CLOUD_GITHUB_WEBHOOK_SECRET",
    "CLOUD_GITHUB_SETUP_STATE_SECRET",
];

/** Provider values this script cannot make; reported when missing. */
const PROVIDED_SECRETS = [
    "CLOUDFLARE_API_TOKEN",
    "CELL_CLOUDFLARE_API_TOKEN",
    "CREEM_API_KEY",
    "CREEM_WEBHOOK_SECRET",
    "CLOUD_GITHUB_APP_ID",
    "CLOUD_GITHUB_APP_PRIVATE_KEY",
    "CLOUD_GITHUB_APP_SLUG",
];

const existingSecretNames = (): Set<string> => {
    const result = run("gh", ["secret", "list", "--env", githubEnvironment, "--repo", REPO, "--json", "name", "--jq", ".[].name"]);

    if (result.code !== 0) {
        throw new Error(`gh secret list --env ${githubEnvironment} failed: ${firstLine(result.stderr)}`);
    }

    return new Set(result.stdout.split("\n").filter((line) => line !== ""));
};

const bootstrapSecrets = (): void => {
    const present = existingSecretNames();

    for (const name of GENERATED_SECRETS) {
        if (present.has(name)) {
            say(`  secret ${name}: kept (already set)`);
            continue;
        }

        if (dryRun) {
            say(`  secret ${name}: would generate`);
            continue;
        }

        // The value goes through stdin, never argv, and is not echoed.
        const set = run("gh", ["secret", "set", name, "--env", githubEnvironment, "--repo", REPO], randomBytes(32).toString("hex"));

        say(set.code === 0 ? `  secret ${name}: generated and set` : `  secret ${name}: failed — ${firstLine(set.stderr)}`);
    }

    for (const name of PROVIDED_SECRETS) {
        if (!present.has(name)) {
            say(`  secret ${name}: missing — set it with \`gh secret set ${name} --env ${githubEnvironment}\``);
        }
    }
};

// --- run --------------------------------------------------------------------

console.log(`bootstrap ${environment}${dryRun ? " (dry run)" : ""} — ${REPO}\n`);

console.log("Cloudflare resources:");
bootstrapD1();
bootstrapR2();
bootstrapDispatchNamespaces();
bootstrapPipelines();

console.log("\nGitHub Environment secrets:");
bootstrapSecrets();

console.log("\nDeploy gate:");
const gate = run(process.execPath, ["--experimental-strip-types", "scripts/check-deploy-config.ts", environment]);

console.log(gate.code === 0 ? `  ${environment}: deploy config has no placeholders.` : `  ${environment}: still refused —\n${gate.stderr || gate.stdout}`);

if (staleD1Ids.length > 0) {
    console.log(`  ${environment}: refused — d1 ${staleD1Ids.join(", ")} binds an id that is not the account's database; fix wrangler.jsonc`);
}

process.exitCode = gate.code === 0 && staleD1Ids.length > 0 ? 1 : gate.code;
