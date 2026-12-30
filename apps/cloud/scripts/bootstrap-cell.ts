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
import { stripVTControlCharacters } from "node:util";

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

const run = (command: string, args: ReadonlyArray<string>, options: { env?: NodeJS.ProcessEnv; input?: string } = {}): Run => {
    const result = spawnSync(command, args, { cwd: appDirectory, encoding: "utf8", env: options.env, input: options.input });

    return { code: result.status ?? 1, stderr: result.stderr, stdout: result.stdout };
};

/** Cloudflare error codes the account answers with when a feature is not on its plan. */
const PLAN_BLOCKED_CODES = ["code: 1021", "code: 10121"];
/** The R2 error for a bucket that does not exist. */
const BUCKET_MISSING_CODE = "code: 10006";

const isPlanBlocked = (output: string): boolean => PLAN_BLOCKED_CODES.some((code) => output.includes(code));

const WRANGLER_ERROR = "[ERROR]";

/**
 * What went wrong, in one line. Wrangler prints a request that failed on one line and why on the next, and pnpm can print a
 * warning of its own before either.
 */
const failureOf = (output: string): string => {
    const lines = stripVTControlCharacters(output)
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => line !== "");
    const at = lines.findIndex((line) => line.includes(WRANGLER_ERROR));

    if (at === -1) {
        return lines.find((line) => !line.startsWith("[WARN]")) ?? "failed";
    }

    const message = (lines[at] ?? "").split(WRANGLER_ERROR).slice(1).join(WRANGLER_ERROR).trim();

    return message.startsWith("A request to the Cloudflare API") ? (lines[at + 1] ?? message) : message;
};

interface CellConfig {
    d1_databases?: { database_id?: string; database_name?: string }[];
    dispatch_namespaces?: { namespace?: string }[];
    pipelines?: { stream?: string }[];
    r2_buckets?: { bucket_name?: string }[];
    vars?: Record<string, unknown>;
}

const wranglerConfig = parseJsonc(readFileSync(resolve(appDirectory, "wrangler.jsonc"), "utf8")) as { env?: Record<string, CellConfig> } | undefined;
const cell = wranglerConfig?.env?.[environment];

if (cell === undefined) {
    console.error(`wrangler.jsonc has no env.${environment} block.`);
    process.exitCode = 1;
    throw new Error(`no env.${environment} block`);
}

const accountId = cell.vars?.["CLOUDFLARE_ACCOUNT_ID"];

if (typeof accountId !== "string" || accountId === "") {
    console.error(`wrangler.jsonc has no env.${environment}.vars.CLOUDFLARE_ACCOUNT_ID, so there is no telling which account the cell lives in.`);
    process.exitCode = 1;
    throw new Error(`no account for ${environment}`);
}

/** Wrangler on the cell's own account: each cell has one, and a login that sees both makes wrangler refuse to pick. */
const wrangler = (args: ReadonlyArray<string>): Run =>
    run("pnpm", ["exec", "wrangler", ...args], { env: { ...process.env, CLOUDFLARE_ACCOUNT_ID: accountId, WRANGLER_HIDE_BANNER: "true" } });

const say = (line: string): void => {
    console.log(line);
};

/** Look up the D1 database named `name` on the account: its uuid, or not found — with `error` when the account could not be read. */
const d1IdFor = (name: string): { found: true; uuid: string } | { error?: string; found: false } => {
    const list = wrangler(["d1", "list", "--json"]);

    if (list.code !== 0) {
        return { error: failureOf(list.stderr), found: false };
    }

    let databases: { name: string; uuid: string }[];

    try {
        databases = JSON.parse(list.stdout) as { name: string; uuid: string }[];
    } catch {
        return { error: `\`wrangler d1 list --json\` did not print JSON: ${failureOf(list.stdout)}`, found: false };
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
            say(`  d1 ${name}: blocked — ${failureOf(created.stderr)}`);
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
            say(`  r2 ${name}: blocked — ${failureOf(info.stderr)}`);
            continue;
        }

        if (dryRun) {
            say(`  r2 ${name}: would create`);
            continue;
        }

        const created = wrangler(["r2", "bucket", "create", name]);

        say(created.code === 0 ? `  r2 ${name}: created` : `  r2 ${name}: blocked — ${failureOf(created.stderr)}`);
    }
};

/** Splits a wrangler listing into tokens, so a name matches exactly and never as a substring. */
const NOT_A_NAME = /[^\w-]+/u;

const bootstrapDispatchNamespaces = (): void => {
    for (const entry of cell.dispatch_namespaces ?? []) {
        const name = entry.namespace;

        if (name === undefined) {
            continue;
        }

        const list = wrangler(["dispatch-namespace", "list"]);

        if (isPlanBlocked(`${list.stdout}${list.stderr}`)) {
            say(`  dispatch namespace ${name}: blocked — Workers for Platforms is not on this account (buy it in the dashboard, then rerun)`);
            continue;
        }

        if (list.code !== 0) {
            say(`  dispatch namespace ${name}: blocked — ${failureOf(list.stderr)}`);
            continue;
        }

        if (list.stdout.split(NOT_A_NAME).includes(name)) {
            say(`  dispatch namespace ${name}: exists`);
            continue;
        }

        if (dryRun) {
            say(`  dispatch namespace ${name}: would create`);
            continue;
        }

        const created = wrangler(["dispatch-namespace", "create", name]);

        say(created.code === 0 ? `  dispatch namespace ${name}: created` : `  dispatch namespace ${name}: blocked — ${failureOf(created.stderr)}`);
    }
};

/** A stream's id. The binding takes the id, not the name. */
const STREAM_ID = /^[\da-f]{32}$/u;

const bootstrapPipelines = (): void => {
    for (const { stream } of cell.pipelines ?? []) {
        if (stream === undefined) {
            continue;
        }

        const list = wrangler(["pipelines", "streams", "list"]);
        const listed = new Set(list.stdout.split(NOT_A_NAME));
        // `pipelines setup` takes no hyphen in a pipeline's name, and names the stream after it.
        const pipeline = stream.replaceAll("-", "_");

        if (isPlanBlocked(`${list.stdout}${list.stderr}`)) {
            say(`  pipeline stream ${stream}: blocked — Workers Paid is required for pipelines`);
        } else if (list.code !== 0) {
            say(`  pipeline stream ${stream}: blocked — ${failureOf(list.stderr)}`);
        } else if (STREAM_ID.test(stream)) {
            say(`  pipeline stream ${stream}: ${listed.has(stream) ? "exists" : "is not on this account — fix wrangler.jsonc"}`);
        } else if (listed.has(`${pipeline}_stream`)) {
            say(`  pipeline stream ${pipeline}_stream: exists — set env.${environment}.pipelines \`stream\` to its id (\`wrangler pipelines streams list\`)`);
        } else {
            // The setup asks for the schema and the sink, so a missing stream is named, not created.
            say(
                `  pipeline stream ${stream}: create by hand with \`pnpm exec wrangler pipelines setup\`, naming the pipeline ${pipeline}, then bind its stream's id`,
            );
        }
    }
};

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
        console.error(`could not resolve this checkout's GitHub repository (${failureOf(result.stderr)}); pass --repo owner/name`);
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
        throw new Error(`gh secret list --env ${githubEnvironment} failed: ${failureOf(result.stderr)}`);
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
        const set = run("gh", ["secret", "set", name, "--env", githubEnvironment, "--repo", REPO], { input: randomBytes(32).toString("hex") });

        say(set.code === 0 ? `  secret ${name}: generated and set` : `  secret ${name}: failed — ${failureOf(set.stderr)}`);
    }

    for (const name of PROVIDED_SECRETS) {
        if (!present.has(name)) {
            say(`  secret ${name}: missing — set it with \`gh secret set ${name} --env ${githubEnvironment}\``);
        }
    }
};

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
