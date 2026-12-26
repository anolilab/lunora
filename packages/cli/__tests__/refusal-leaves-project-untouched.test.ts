import { createHash } from "node:crypto";
import { cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { REGISTERED_COMMAND_NAMES, runCli } from "../src/cli";
import { EXIT_CODE } from "../src/util/exit-code";

// The first run loads the command graph.
vi.setConfig({ testTimeout: 120_000 });

/**
 * A command that refuses its input must leave the project as it found it. Every refusal below is run through
 * the real command line (`runCli`) against a copy of one fixture project, and the tree is compared byte for
 * byte afterwards, dot-folders included (`.wrangler/`, `.lunora/`, `.gitignore`).
 *
 * The commands come from the registry: each one gets the option-parsing refusal below without a row of its
 * own, and a command whose folder writes files needs a refusal of its own too, or a recorded reason it has none.
 */

const here = dirname(fileURLToPath(import.meta.url));
const fixtureRoot = join(here, "..", "..", "codegen", "__tests__", "fixtures", "simple");
const commandsRoot = join(here, "..", "src", "commands");

const VALID_WRANGLER = `{
    "name": "lunora-app",
    "main": "src/index.ts",
    "compatibility_date": "2026-04-07",
    "compatibility_flags": ["nodejs_compat"],
    "durable_objects": {
        "bindings": [{ "name": "SHARD", "class_name": "ShardDO" }]
    },
    "migrations": [{ "tag": "v1", "new_sqlite_classes": ["ShardDO"] }],
    "d1_databases": [{ "binding": "DB", "database_name": "x", "database_id": "real-db-id-abc123" }]
}
`;

/** The app-config module the templates write, with the flag the open-shard gate refuses on a deploy. */
const OPEN_SHARDS = `export const appOptions = () => ({\n    allowUnauthenticatedShardAccess: true,\n});\n`;

/** The artifacts an earlier build, deploy or link leaves in a project: the ones a refused run has to leave alone. */
const EARLIER_RUN: Readonly<Record<string, string>> = {
    ".gitignore": "node_modules\n.wrangler\n",
    ".lunora/api-spec.json": '{"apiSpec":"openrpc"}\n',
    ".lunora/project.json": '{"url":"https://app.example.workers.dev"}\n',
    ".wrangler/deploy/config.json": '{"configPath":"../../dist/wrangler.json"}\n',
    "dist/bundle-meta.json": '{"inputs":{}}\n',
    "lunora/_generated/api.d.ts": "export {};\n",
};

/** Every entry under `root`: its path, kind, and a hash of its content (a link's target for a symlink). */
const fingerprintOf = (root: string): Record<string, string> => {
    const entries: Record<string, string> = {};

    const visit = (directory: string): void => {
        for (const name of readdirSync(directory).toSorted((left, right) => left.localeCompare(right))) {
            const path = join(directory, name);
            const stats = lstatSync(path);
            const key = relative(root, path);

            if (stats.isSymbolicLink()) {
                entries[key] = `link:${readlinkSync(path)}`;
            } else if (stats.isDirectory()) {
                entries[key] = "dir";
                visit(path);
            } else {
                entries[key] = `file:${createHash("sha256").update(readFileSync(path)).digest("hex")}`;
            }
        }
    };

    visit(root);

    return entries;
};

interface Refusal {
    /** The command line, after `lunora`. */
    argv: ReadonlyArray<string>;
    /** Extra project files the refusal needs, relative to the project root. */
    files?: Readonly<Record<string, string>>;
    /** What makes this input a refusal. */
    name: string;
    /** What the refusal says, so a row cannot pass on an unrelated failure. */
    says: RegExp;
}

const UNKNOWN_TARGET = /unknown (?:deploy )?target/iu;
const UNKNOWN_SUBCOMMAND = /unknown (?:migrate )?subcommand|usage:|expected /iu;

/** The refusals each command makes before it writes: a target, an option the target or the command refuses, a gate, a subcommand. */
const REFUSALS: Readonly<Record<string, ReadonlyArray<Refusal>>> = {
    access: [{ argv: ["access", "bogus"], name: "an unknown subcommand", says: /expected login/u }],
    add: [
        {
            argv: ["add", "some-item", "--source", "ssh://registry.invalid/items"],
            name: "a --source outside the allowed schemes",
            says: /--source|allow-unsafe-source/u,
        },
    ],
    alchemy: [{ argv: ["alchemy", "bogus"], name: "an unknown subcommand", says: UNKNOWN_SUBCOMMAND }],
    "admin-token": [{ argv: ["admin-token", "bogus"], name: "an unknown subcommand", says: UNKNOWN_SUBCOMMAND }],
    backup: [{ argv: ["backup", "bogus"], name: "an unknown subcommand", says: UNKNOWN_SUBCOMMAND }],
    build: [
        { argv: ["build", "--target", "bogus"], name: "an unknown --target", says: UNKNOWN_TARGET },
        { argv: ["build", "--api-spec", "bogus"], name: "an unknown --api-spec", says: /api-spec/u },
    ],
    cloud: [{ argv: ["cloud", "bogus"], name: "an unknown subcommand", says: UNKNOWN_SUBCOMMAND }],
    cloudflare: [{ argv: ["cloudflare", "bogus"], name: "an unknown tool", says: /unknown tool/u }],
    codegen: [{ argv: ["codegen", "--target", "bogus"], name: "an unknown --target", says: UNKNOWN_TARGET }],
    deploy: [
        { argv: ["deploy", "--target", "bogus"], name: "an unknown --target", says: UNKNOWN_TARGET },
        { argv: ["deploy", "--image", "example:1"], name: "--image on a hosted target", says: /--image/u },
        { argv: ["deploy", "--preview"], name: "--preview", says: /preview/iu },
        { argv: ["deploy", "--target", "celld", "--env", "staging"], name: "an option the target refuses", says: /no Wrangler environments/u },
        { argv: ["deploy", "--api-spec", "bogus"], name: "an unknown --api-spec", says: /api-spec/u },
        { argv: ["deploy", "--health-check-timeout", "-1"], name: "a negative health-check timeout", says: /health-check/u },
        { argv: ["deploy"], files: { "src/app-options.ts": OPEN_SHARDS }, name: "the open-shard gate", says: /open_shard_access/u },
    ],
    dev: [
        { argv: ["dev", "--target", "bogus"], name: "an unknown --target", says: UNKNOWN_TARGET },
        { argv: ["dev", "--background", "--target", "bogus"], name: "an unknown --target for a background start", says: UNKNOWN_TARGET },
    ],
    env: [{ argv: ["env", "bogus"], name: "an unknown subcommand", says: UNKNOWN_SUBCOMMAND }],
    init: [{ argv: ["init"], name: "no project name without a terminal", says: /can't prompt/u }],
    introspect: [{ argv: ["introspect"], name: "no database URL", says: /database URL/u }],
    link: [{ argv: ["link", "--url", "not a url"], name: "an invalid --url", says: /invalid --url/u }],
    mcp: [{ argv: ["mcp", "bogus"], name: "an unknown subcommand", says: UNKNOWN_SUBCOMMAND }],
    migrate: [{ argv: ["migrate", "bogus"], name: "an unknown subcommand", says: UNKNOWN_SUBCOMMAND }],
    prepare: [{ argv: ["prepare", "--target", "bogus"], name: "an unknown --target", says: UNKNOWN_TARGET }],
    preview: [{ argv: ["preview", "bogus"], name: "an unknown subcommand", says: UNKNOWN_SUBCOMMAND }],
    rules: [{ argv: ["rules", "bogus"], name: "an unknown subcommand", says: UNKNOWN_SUBCOMMAND }],
    sdk: [{ argv: ["sdk", "generate", "--lang", "bogus"], name: "an unsupported --lang", says: /unsupported --lang/u }],
    services: [{ argv: ["services", "bogus"], name: "an unknown subcommand", says: UNKNOWN_SUBCOMMAND }],
};

/** Writing commands with no refusal that precedes their write, and why. */
const NO_REFUSAL_BEFORE_WRITE: Readonly<Record<string, string>> = {
    analyze: "one mode, no argument to refuse; the bundle it measures goes to a temporary directory",
    doctor: "reports by default; `--fix` is an opt-in that only creates what it names",
    registry: "an unknown item fails when its fetch finds nothing, and the fetch runs in a temporary directory",
    reset: "removes only what its flags name, and refuses nothing else",
    seed: "generates rows from the schema and sends them to a worker; a project with no rows to insert is not a refusal",
};

const WRITE_CALL = /\b(?:appendFileSync|copyFileSync|cpSync|createWriteStream|mkdirSync|mkdtempSync|renameSync|rmSync|symlinkSync|writeFile|writeFileSync)\b/u;

/** Whether a command's folder under `src/commands` calls a file-writing function. */
const folderWrites = (name: string): boolean => {
    const folder = join(commandsRoot, name);

    if (!existsSync(folder)) {
        return false;
    }

    const visit = (directory: string): boolean =>
        readdirSync(directory, { withFileTypes: true }).some((entry) =>
            entry.isDirectory()
                ? visit(join(directory, entry.name))
                : entry.name.endsWith(".ts") && WRITE_CALL.test(readFileSync(join(directory, entry.name), "utf8")),
        );

    return visit(folder);
};

const semanticRows = Object.entries(REFUSALS).flatMap(([command, refusals]) =>
    refusals.map((refusal) => {
        return { ...refusal, command };
    }),
);

/** `resume` has no folder of its own: it is the other half of `pause`. */
const folderOf = (name: string): string => (name === "resume" ? "pause" : name);

const optionRows = REGISTERED_COMMAND_NAMES.map((command) => {
    return {
        argv: [command, "--no-such-flag"],
        command,
        files: undefined,
        name: "an unknown option",
        says: /unknown option/iu,
    };
});

let template: string;
let workdir: string;

describe("a refused command leaves the project untouched", () => {
    beforeAll(() => {
        template = mkdtempSync(join(tmpdir(), "lunora-refusal-template-"));
        cpSync(join(fixtureRoot, "lunora"), join(template, "lunora"), { recursive: true });
        writeFileSync(join(template, "wrangler.jsonc"), VALID_WRANGLER, "utf8");
        writeFileSync(join(template, "package.json"), JSON.stringify({ name: "refusal-fixture", private: true, type: "module" }), "utf8");

        // What an earlier run left behind, which a refused run must not delete or rewrite.
        for (const [path, source] of Object.entries(EARLIER_RUN)) {
            mkdirSync(dirname(join(template, path)), { recursive: true });
            writeFileSync(join(template, path), source, "utf8");
        }
    });

    beforeEach(() => {
        // An AI agent's shell starts `dev` as a background daemon, which logs its refusal to `.lunora/dev.log`; the foreground start is the one under test.
        vi.stubEnv("LUNORA_AGENT_MODE", "0");
        // `init` prompts on a terminal, and a developer running this suite from one must not be asked.
        Object.defineProperty(process.stdin, "isTTY", { configurable: true, value: false });

        workdir = mkdtempSync(join(tmpdir(), "lunora-refusal-"));
        cpSync(template, workdir, { recursive: true });
    });

    afterEach(() => {
        rmSync(workdir, { force: true, recursive: true });
        vi.unstubAllEnvs();
        Reflect.deleteProperty(process.stdin, "isTTY");
    });

    afterAll(() => {
        rmSync(template, { force: true, recursive: true });
    });

    it.each([...optionRows, ...semanticRows])("$command refuses $name and writes nothing", async ({ argv, files, says }) => {
        expect.assertions(3);

        for (const [path, source] of Object.entries(files ?? {})) {
            mkdirSync(dirname(join(workdir, path)), { recursive: true });
            writeFileSync(join(workdir, path), source, "utf8");
        }

        const before = fingerprintOf(workdir);
        const said: string[] = [];
        const record = (message: unknown): void => {
            said.push(String(message));
        };
        const recording = { debug: () => {}, error: record, info: () => {}, log: () => {}, warn: record } as unknown as Console;
        const code = await runCli({ argv: [...argv], cwd: workdir, logger: recording });

        expect(code).not.toBe(EXIT_CODE.SUCCESS);
        expect(said.join("\n")).toMatch(says);
        expect(fingerprintOf(workdir)).toStrictEqual(before);
    });

    it("has a refusal of its own for every command whose folder writes files", () => {
        expect.assertions(1);

        const unlisted = REGISTERED_COMMAND_NAMES.filter(
            (name) => folderWrites(folderOf(name)) && !Object.hasOwn(REFUSALS, name) && !Object.hasOwn(NO_REFUSAL_BEFORE_WRITE, name),
        );

        expect(unlisted).toStrictEqual([]);
    });

    it("lists only commands that exist, and each reason only while it holds", () => {
        expect.assertions(2);

        const known = new Set(REGISTERED_COMMAND_NAMES);

        expect([...Object.keys(REFUSALS), ...Object.keys(NO_REFUSAL_BEFORE_WRITE)].filter((name) => !known.has(name))).toStrictEqual([]);
        // A command with a row needs no reason; a reason that now has a row is stale.
        expect(Object.keys(NO_REFUSAL_BEFORE_WRITE).filter((name) => Object.hasOwn(REFUSALS, name))).toStrictEqual([]);
    });
});
