/**
 * `lunora cloud eject` core (GAPS.md D2) — the no-lock-in exit hatch. Packages a
 * managed deployment for the BYO-account path: takes the data snapshot the
 * control plane pulled from the tenant's admin API, derives a BYO
 * `wrangler.jsonc` and an Alchemy 2 program from the project's own wrangler
 * config, and writes a step-by-step README.
 *
 * Lives in the CLI, not the control plane, because the output is FILES ON THE
 * USER'S DISK — and the project's config is on that disk too, so the ejected
 * config carries every binding the app actually uses rather than a template.
 * The control plane's job is narrower: authorize the deploy key and hand back
 * the snapshot plus the identity the config is named after (`POST /v1/eject`).
 *
 * Two deploy tools, one config: the platform provisions with Alchemy 2, so the
 * emitted `alchemy.run.ts` speaks the same resource model, and `wrangler.jsonc`
 * serves whoever would rather not adopt it.
 *
 * Pure over an injected write port, so the whole flow unit-tests with fakes.
 */
import type { WranglerConfigShape } from "@lunora/config/cloudflare";
import { wranglerToAlchemy } from "@lunora/config/cloudflare";
import { isAbsolute, join } from "@visulima/path";

import { exportEndRows } from "../../../../shared/export-end";

/**
 * What `POST /v1/eject` hands back: the snapshot plus the identity the scaffolded
 * config is named after.
 *
 * Note what is NOT here — the tenant's admin token. The control plane unseals it,
 * uses it, and keeps it; the CLI only ever sees the resulting bytes. So ejecting
 * never puts a long-lived tenant bearer on a developer's disk or in their shell
 * history, which would be a poor trade for an exit hatch.
 */
interface EjectTarget {
    projectSlug: string;
    scriptName: string;
    /** The deployment's public base URL — informational, for the README. */
    url: string;
}

interface EjectProject {
    /** The project's own parsed wrangler config — every section, not only the modelled ones. */
    config: WranglerConfigShape;
    /** The config file's directory, relative to the eject output directory — its relative paths are rebased onto it. */
    configDirectory: string;
}

interface EjectPorts {
    /** Fetch the package from the control plane's `/v1/eject` (deploy-key authorized). */
    fetchPackage: () => Promise<EjectTarget & { snapshot: ReadableStream<Uint8Array> }>;
    /** The output directory as the README should name it, relative to the project directory. */
    outputDirectory: string;
    project: EjectProject;

    /**
     * Persist one output file (the CLI writes to `./eject/{name}`). A stream that errors must leave no file
     * behind: the snapshot errors when it arrives incomplete, and a partial one would read as a backup.
     */
    writeFile: (name: string, content: ReadableStream<Uint8Array> | string) => Promise<void>;
}

/**
 * Pass the snapshot through, erroring at its end unless its last line is the export's end marker and
 * counts the rows before it. The response is streamed, so a tenant export that fails after the
 * control plane answered 200 arrives as a body cut short, which still parses.
 */
const verifiedSnapshot = (snapshot: ReadableStream<Uint8Array>): ReadableStream<Uint8Array> => {
    const decoder = new TextDecoder();
    let pending = "";
    let last = "";
    let lines = 0;
    const take = (text: string): void => {
        const parts = (pending + text).split("\n");

        pending = parts.pop() ?? "";

        for (const line of parts) {
            if (line.trim().length > 0) {
                lines += 1;
                last = line;
            }
        }
    };

    return snapshot.pipeThrough(
        new TransformStream<Uint8Array, Uint8Array>({
            flush: () => {
                take(`${decoder.decode()}\n`);

                let parsed: unknown;

                try {
                    parsed = JSON.parse(last);
                } catch {
                    parsed = undefined;
                }

                if (lines === 0 || exportEndRows(parsed) !== lines - 1) {
                    throw new Error("the snapshot has no end marker with a matching row count, so it was cut short; nothing was written");
                }
            },
            transform: (chunk, controller) => {
                take(decoder.decode(chunk, { stream: true }));
                controller.enqueue(chunk);
            },
        }),
    );
};

const isObject = (value: unknown): value is object => typeof value === "object" && value !== null;

const PLAIN_TOKEN = /^[\w.-]*$/u;

/**
 * A value from the config file that lands in a command the reader pastes into a shell. Anything but a plain token is
 * quoted to stay one literal argument, so wrangler rejects it rather than the shell running it. The value is typed
 * `unknown` because hand-edited JSONC need not hold a string there.
 */
const shellArgument = (value: unknown): string => {
    const text = String(value);

    return PLAIN_TOKEN.test(text) ? text : `'${text.replaceAll("'", String.raw`'\''`)}'`;
};

/** A jurisdiction cannot be changed after the resource exists, so the create command has to carry it. */
const jurisdictionFlag = (jurisdiction: string | undefined): string => (jurisdiction === undefined ? "" : ` --jurisdiction=${shellArgument(jurisdiction)}`);

/**
 * The config is hand-edited JSONC, so a `jurisdiction` can be any JSON value. A scalar that is not a string would be
 * written into the create commands and the program as a flag wrangler rejects (`--jurisdiction=null`), and an object
 * would throw inside {@link jurisdictionFlag} while the output is being written, so both are rejected here, naming
 * where they are.
 */
const assertSectionJurisdictions = (config: Record<string, unknown>, prefix: string): void => {
    for (const section of ["d1_databases", "r2_buckets"]) {
        const entries = config[section];

        for (const [index, entry] of (Array.isArray(entries) ? entries : []).entries()) {
            const jurisdiction = isObject(entry) ? (entry as Record<string, unknown>)["jurisdiction"] : undefined;

            if (jurisdiction !== undefined && typeof jurisdiction !== "string") {
                throw new TypeError(`${prefix}${section}[${String(index)}].jurisdiction must be a string, got ${JSON.stringify(jurisdiction)}`);
            }
        }
    }
};

const assertJurisdictionsAreStrings = (config: Record<string, unknown>): void => {
    assertSectionJurisdictions(config, "");

    const environments = config["env"];

    if (isObject(environments)) {
        for (const [name, environment] of Object.entries(environments)) {
            if (isObject(environment)) {
                assertSectionJurisdictions(environment as Record<string, unknown>, `env.${name}.`);
            }
        }
    }
};

/** A blank `database_name` falls back to the binding, as the Alchemy program does, so the command and the program name one database. */
const databaseName = (name: string | undefined, binding: string | undefined): string => (name === undefined || name === "" ? (binding ?? "") : name);

/**
 * Replace the ids that name resources in the account the config was written for
 * — they mean nothing in the account being ejected to — with the command that
 * creates the replacement. Names (buckets, queues, database names) carry over:
 * they are what gets created.
 */
/** Per section: the id field, the preview id to drop, and the command that mints a new id. */
const ID_PLACEHOLDERS: ReadonlyArray<{ command: (entry: Record<string, string | undefined>) => string; drop?: string; idKey: string; section: string }> = [
    {
        command: (d1) => `wrangler d1 create ${shellArgument(databaseName(d1["database_name"], d1["binding"]))}${jurisdictionFlag(d1["jurisdiction"])}`,
        drop: "preview_database_id",
        idKey: "database_id",
        section: "d1_databases",
    },
    { command: (kv) => `wrangler kv namespace create ${shellArgument(kv["binding"] ?? "")}`, drop: "preview_id", idKey: "id", section: "kv_namespaces" },
    {
        command: (hyperdrive) => `wrangler hyperdrive create ${shellArgument(hyperdrive["binding"] ?? "")} --connection-string='<your database url>'`,
        idKey: "id",
        section: "hyperdrive",
    },
];

const scrubIds = (config: Record<string, unknown>): Record<string, unknown> => {
    const scrubbed = Object.fromEntries(Object.entries(config).filter(([key]) => key !== "account_id"));

    for (const { command, drop, idKey, section } of ID_PLACEHOLDERS) {
        const entries = scrubbed[section];

        if (Array.isArray(entries)) {
            scrubbed[section] = entries.map((entry: Record<string, string | undefined>) => {
                return {
                    ...Object.fromEntries(Object.entries(entry).filter(([key]) => key !== drop)),
                    [idKey]: `<create with: ${command(entry)}>`,
                };
            });
        }
    }

    return scrubbed;
};

/**
 * The project's config, ready for another account: ids replaced, named after the
 * deployment's script, and — per wrangler environment too — nothing pointing at
 * the old account.
 */
const byoConfig = (project: WranglerConfigShape, target: Pick<EjectTarget, "scriptName">): WranglerConfigShape => {
    const config = scrubIds({ ...(structuredClone(project) as Record<string, unknown>), name: target.scriptName });
    const environments = config["env"];

    if (typeof environments === "object" && environments !== null) {
        config["env"] = Object.fromEntries(
            Object.entries(environments as Record<string, Record<string, unknown>>).map(([name, environment]) => [name, scrubIds(environment)]),
        );
    }

    return config;
};

/** Wrangler resolves `main` and `assets.directory` against the config file, which now lives in the eject directory. */
const rebasePaths = (config: WranglerConfigShape, configDirectory: string): WranglerConfigShape => {
    const rebase = (path: string | undefined): string | undefined => (path === undefined || isAbsolute(path) ? path : join(configDirectory, path));

    return {
        ...config,
        ...(config.main === undefined ? {} : { main: rebase(config.main) }),
        ...(config.assets?.directory === undefined ? {} : { assets: { ...config.assets, directory: rebase(config.assets.directory) } }),
    };
};

/** The entries of a hand-edited list that are objects: a `null` or a string in one would otherwise throw mid-write. */
const entriesOf = <T extends object>(list: ReadonlyArray<T | null | undefined> | undefined): T[] =>
    Array.isArray(list) ? list.filter((entry): entry is T => isObject(entry)) : [];

/** A blank `bucket_name` names nothing, and the binding is not necessarily a valid bucket name, so the command asks for one. */
const bucketName = (r2: { binding?: string; bucket_name?: string }): string =>
    typeof r2.bucket_name === "string" && r2.bucket_name.trim() === "" ? "<bucket name>" : (r2.bucket_name ?? r2.binding ?? "");

/**
 * The resources an account knows by name: the same name in two sections is one resource. A queue that is only a
 * consumer's dead-letter destination still has to exist.
 */
const namedCommandsFor = (config: WranglerConfigShape): string[] => {
    const queues = new Set([
        ...entriesOf(config.queues?.producers).map((queue) => queue.queue),
        ...entriesOf(config.queues?.consumers).flatMap((consumer) => [consumer.queue, consumer.dead_letter_queue]),
    ]);

    return [
        ...entriesOf(config.d1_databases).map(
            (d1) => `wrangler d1 create ${shellArgument(databaseName(d1.database_name, d1.binding))}${jurisdictionFlag(d1.jurisdiction)}`,
        ),
        ...entriesOf(config.r2_buckets).map((r2) => `wrangler r2 bucket create ${shellArgument(bucketName(r2))}${jurisdictionFlag(r2.jurisdiction)}`),
        ...[...queues].filter((queue): queue is string => queue !== undefined).map((queue) => `wrangler queues create ${shellArgument(queue)}`),
        // The placeholders are quoted so a pasted line is one valid shell command, which wrangler then rejects until it is filled in.
        ...entriesOf(config.vectorize).map(
            (index) => `wrangler vectorize create ${shellArgument(index.index_name ?? index.binding ?? "")} --dimensions='<n>' --metric=cosine`,
        ),
    ];
};

/** Created from the binding name, which two sections can both use for two different resources. */
const bindingCommandsFor = (config: WranglerConfigShape): string[] => [
    ...entriesOf(config.kv_namespaces).map((kv) => `wrangler kv namespace create ${shellArgument(kv.binding ?? "")}`),
    ...entriesOf(config.hyperdrive).map(
        (hyperdrive) => `wrangler hyperdrive create ${shellArgument(hyperdrive.binding ?? "")} --connection-string='<your database url>'`,
    ),
];

/**
 * One `wrangler … create` line per resource the BYO account needs before `wrangler deploy`, from the top level and
 * every wrangler environment: a bucket or queue declared only under `env` has no id placeholder in the ejected config
 * to carry its command, so the README is the only place it appears. Named resources are listed once; a KV namespace
 * or Hyperdrive config is one per section, since two environments that both bind `CACHE` have two namespaces.
 */
const createCommands = (config: WranglerConfigShape): string[] => {
    const environments = (config as { env?: unknown }).env;
    const environmentConfigs = isObject(environments)
        ? Object.values(environments).filter((environment): environment is WranglerConfigShape => isObject(environment))
        : [];
    const sections = [config, ...environmentConfigs];

    return [...new Set(sections.flatMap((section) => namedCommandsFor(section))), ...sections.flatMap((section) => bindingCommandsFor(section))];
};

const README = (target: EjectTarget, config: WranglerConfigShape, unsupported: ReadonlyArray<string>, outputDirectory: string): string => {
    const commands = createCommands(config);
    const creates =
        commands.length === 0
            ? "1. Nothing to create up front — the config has no provisioned resources."
            : `1. Create the resources, pasting each printed id over its \`<create with: …>\` placeholder:\n\n   \`\`\`bash\n${commands.map((command) => `   ${command}`).join("\n")}\n   \`\`\``;
    const gaps =
        unsupported.length === 0
            ? ""
            : `\nThe Alchemy program does not carry these, or carries them with a caveat — bind them by hand, use the wrangler path for what it cannot carry, and follow each note for the rest:\n\n${unsupported.map((entry) => `- ${entry}`).join("\n")}\n`;

    return `# Ejected: ${target.projectSlug}

Your data and config, packaged for your own Cloudflare account — the managed
platform holds nothing back.

## What's here

- \`alchemy.run.ts\` — an [Alchemy 2](https://alchemy.run) program for your app, the
  same tool Lunora Cloud provisions with. Generated from your \`wrangler.jsonc\`.
- \`wrangler.jsonc\` — your project's config with the old account's ids replaced
  by \`<create with: …>\` placeholders.
- \`export.ndjson\` — your data snapshot: every shard and \`.global()\` table, the
  auth tables (users and accounts — signed-in sessions and one-time tokens are
  never exported, so users sign in again), every bound KV namespace, and the
  objects in your storage buckets. Vectorize indexes are not in it — the binding
  cannot list an index's vectors — so re-embed them after the import
  (\`backfillVectors\`).

Pick one of the two deploy paths below.

## Deploy with Alchemy

Alchemy creates every resource itself; there are no ids to paste. Run it from the
project directory (where your \`wrangler.jsonc\` is), after \`lunora build\`, with
\`CLOUDFLARE_ACCOUNT_ID\` and \`CLOUDFLARE_API_TOKEN\` set for your account:

\`\`\`bash
npm install -D --save-exact @alchemy.run/cloudflare@2.0.0-beta.88 @effect/platform-node@4.2.1 alchemy@2.0.0-beta.88 effect@4.2.1
npx alchemy deploy ${outputDirectory}/alchemy.run.ts --stage production
\`\`\`

State is written to \`.alchemy/\` in that directory. Keep it: it is how the next
deploy knows what it already created. Swap \`localState()\` for
\`Cloudflare.state()\` in the program to keep it in your account instead.
${gaps}
## Deploy with wrangler

${creates}
2. Build your app (\`lunora build\`) and \`wrangler deploy -c ${outputDirectory}/wrangler.jsonc\`.

## Restore your data

Import the snapshot: \`lunora import ${outputDirectory}/export.ndjson\` against your new deployment,
once it is deployed with its KV namespaces and buckets bound — the KV entries and
storage objects are written through them. A KV value over 512 KiB, or a storage
object of more than one chunk, waits under \`_lunora/restore/\` in its bucket (KV
values in the default one) until its last chunk lands; one over 32 MiB is written
with a multipart upload. Anything a stopped import left there is deleted by the
next import once it is a day old.

Your managed deployment at ${target.url} keeps serving until you delete it.
`;
};

interface EjectResult {
    files: string[];
    /** Wrangler sections the Alchemy program could not carry, so the caller can warn. */
    unsupported: ReadonlyArray<string>;
}

/**
 * Run the eject: pull the package, derive the BYO config and the Alchemy
 * program from the project's own config, write the README.
 *
 * The fetch happens before any write, and the snapshot is written first and
 * checked as it is, so a failed export leaves no half-written directory for
 * someone to mistake for a complete backup.
 */
const runEject = async (ports: EjectPorts): Promise<EjectResult> => {
    // Before the fetch and every write: a value that only fails once the README is built would leave the other files behind.
    assertJurisdictionsAreStrings(ports.project.config as Record<string, unknown>);

    const { snapshot, ...target } = await ports.fetchPackage();
    const config = byoConfig(ports.project.config, target);
    // Alchemy resolves paths against the working directory, which the README
    // says is the project directory — so the program keeps the config's own
    // paths, and only the relocated wrangler file is rebased.
    const { source, unsupported } = wranglerToAlchemy(config);

    await ports.writeFile("export.ndjson", verifiedSnapshot(snapshot));
    await ports.writeFile("wrangler.jsonc", `${JSON.stringify(rebasePaths(config, ports.project.configDirectory), undefined, 4)}\n`);
    await ports.writeFile("alchemy.run.ts", source);
    await ports.writeFile("README.md", README(target, config, unsupported, ports.outputDirectory));

    return { files: ["export.ndjson", "wrangler.jsonc", "alchemy.run.ts", "README.md"], unsupported };
};

export { byoConfig, runEject };
export type { EjectPorts, EjectProject, EjectResult, EjectTarget };
