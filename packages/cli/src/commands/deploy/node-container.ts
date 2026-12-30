/**
 * `lunora deploy --target node`: the app as a container build context.
 *
 * The Node driver has no control plane to publish to, so "deploying" means
 * producing something an operator can run anywhere: one bundled `server.mjs`
 * (a generated entry composing `@lunora/platform-node` around the app's worker
 * entry), a `package.json` carrying only the native `better-sqlite3` the bundle
 * cannot inline, a `Dockerfile` and a `.dockerignore`, plus a README naming the
 * environment the server reads. Nothing is pushed anywhere.
 *
 * The same host runs on Node or on Bun (`--runtime`). The bundle is built for one
 * of them: `@lunora/platform-node` picks its SQLite and HTTP drivers by import
 * condition, so the Bun bundle uses Bun's own and needs no native module at all.
 *
 * esbuild and `@lunora/platform-node` are resolved from the project, as `lunora
 * dev --target node` resolves the latter: both are heavy (a per-platform binary
 * and a native addon), and every other `lunora` install would pay for them.
 */
import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, relative, resolve, sep } from "node:path";

import { COMPOSED_WORKER_ENTRY, resolveSchemaDirectory } from "@lunora/config";
import { findWranglerFile, readWranglerJsonc } from "@lunora/config/cloudflare";

import { assertNoSymlinkInside, writeFileInside } from "../../util/no-follow-write";
import {
    bindingNames,
    declaredVariables,
    durableObjectEntries,
    hyperdriveBindingNames,
    isDeclared,
    isRecord,
    MAIL_QUEUE_NAME,
    mailQueueBindings,
    queueEntries,
    refuseEnvCollisions,
    refusePrototypeKeys,
    refuseWorkerEnvOverride,
    requiredSecretNames,
    shardBindingOf,
    unboundSections,
    WORKER_ENV,
} from "../../util/node-target-bindings";
import type { Spawner } from "../../util/spawn";
import type { ContainerRuntime, NodeTargetRuntime } from "./container-runtimes";
import { CONTAINER_RUNTIMES, DEFAULT_PORT, installedVersion } from "./container-runtimes";

/** Where the build context is written, relative to the project root. `.lunora/` is already the CLI's gitignored state directory. */
const NODE_DEPLOY_DIRECTORY = join(".lunora", "deploy", "node");

/** How long a shutdown drains before it closes the databases anyway; under `docker stop`'s default 10 s grace. */
const DEFAULT_SHUTDOWN_TIMEOUT_MS = 8000;

/** The variable that overrides {@link DEFAULT_SHUTDOWN_TIMEOUT_MS}. */
const SHUTDOWN_TIMEOUT_VARIABLE = ["LUNORA", "SHUTDOWN", "TIMEOUT", "MS"].join("_");

/** The variable that sets each Durable Object binding's open-shard cap; unset, the registry's own default applies. */
const MAX_OPEN_SHARDS_VARIABLE = ["LUNORA", "MAX", "OPEN", "SHARDS"].join("_");

/** The registry's own cap, which the threads share when the variable is unset. */
const DEFAULT_MAX_OPEN_SHARDS = 256;

/** The variable that sets how many threads the server spreads its shards over; unset, one. */
const THREADS_VARIABLE = ["LUNORA", "THREADS"].join("_");

/** What the mail host reads to deliver: the sender, and Resend's key, the only transport the container has. */
const MAIL_ENV = ["MAIL_FROM", "RESEND_API_KEY"] as const;

/** How often the server polls the mail queue. A queued reset link waits at most this long before its first attempt. */
const MAIL_POLL_INTERVAL_MS = 1000;

/** The prefix of the env vars the runtime reads as plain strings; `createNodeSecretBindings` refuses it as a secret name. */
const RUNTIME_ENV_PREFIX = "LUNORA_";

interface NodeWranglerConfig {
    durable_objects?: unknown;
    hyperdrive?: unknown;
    main?: unknown;
    queues?: unknown;
    secrets?: unknown;
    secrets_store_secrets?: unknown;
    vars?: unknown;
}

/** What the generated server entry composes, read from the project's wrangler config. */
interface NodeDeployProject {
    /** Wrangler's `alias`, with relative targets resolved from the project root as wrangler resolves them from its config. */
    alias: Record<string, string>;
    /** Wrangler's `triggers.crons`: on Cloudflare each reaches the worker's `scheduled()`, which this server never calls. */
    cronTriggers: string[];
    /** Wrangler's `define`: identifiers replaced with JavaScript expressions at bundle time, as wrangler's own build does. */
    define: Record<string, string>;
    /** The `durable_objects.bindings[]` the server constructs. The shard binding (class `ShardDO` or `LunoraDO`) also carries crons. */
    durableObjects: { className: string; name: string }[];
    /** The worker entry wrangler's `main` names, absolute. */
    entry: string;
    /** The Hyperdrive binding built from `DATABASE_URL`, when the app declares one. */
    hyperdrive: string | undefined;

    /**
     * The `queues.producers[]` bindings for {@link MAIL_QUEUE_NAME}, empty when the app queues no mail: each bound to the
     * platform's mail queue, which the server polls and delivers through Resend.
     */
    mailQueues: string[];
    /** `secrets_store_secrets[].binding`: the names `ctx.secrets` reads, bound over env vars of the same name. */
    storeSecrets: string[];
    /** Declared wrangler bindings the entry leaves unbound: a section key, or `durable_objects.NAME` for an external class. */
    unbound: string[];
    /** Wrangler `vars` as declared (a JSON object stays an object, as on Cloudflare), baked in as defaults the environment overrides. */
    vars: Record<string, unknown>;
    /** `secrets.required`: plain-string secrets the worker reads from `env`. */
    workerSecrets: string[];
}

/** An environment variable the server reads, as listed in the README and the CLI's summary. */
interface NodeDeployEnvVariable {
    description: string;
    name: string;
    required: boolean;
}

interface NodeContainerArtifact {
    /** Wrangler's `triggers.crons`, for the caller to compare with {@link NodeContainerArtifact.deliveredCrons}. */
    cronTriggers: string[];
    /** The schedules the server delivers: the keys of the generated `LUNORA_CRONS` map. */
    deliveredCrons: string[];
    /** The build context, absolute. */
    directory: string;
    env: NodeDeployEnvVariable[];
    /** Every file this run wrote, relative to {@link NodeContainerArtifact.directory}. */
    files: string[];
    /** Declared wrangler bindings the server does not compose. */
    unbound: string[];
}

/**
 * Refuse a worker the Node deploy cannot bundle. A framework project's worker is produced by a Cloudflare-targeted framework
 * build — `@lunora/vite` composing `virtual:lunora/worker`, or an adapter's output wrapped by the composed `src/worker.ts` — and
 * this deploy runs no framework build, so it would bundle a file that does not exist or the adapter without Lunora's routes.
 */
const frameworkRefusal = (projectRoot: string, main: string, configName: string): string | undefined => {
    const reason = (detail: string): string =>
        `--target node bundles the worker file \`main\` names in ${configName}, and ${detail}. The Node container deploy does not run framework builds: point \`main\` at a hand-written worker entry that default-exports the fetch handler and exports ShardDO (the standalone template's shape), or deploy this app to Cloudflare`;

    if (main.startsWith("virtual:")) {
        return reason(`\`${main}\` is composed by a framework build, not a file`);
    }

    const entry = resolve(projectRoot, main);

    if (existsSync(join(projectRoot, COMPOSED_WORKER_ENTRY)) && entry !== resolve(projectRoot, COMPOSED_WORKER_ENTRY)) {
        return reason(`\`${main}\` is a framework adapter's output, which ${COMPOSED_WORKER_ENTRY} wraps for Cloudflare`);
    }

    if (!existsSync(entry)) {
        return reason(`\`${main}\` does not exist (a framework build writes it)`);
    }

    return undefined;
};

/** `define` or `alias`: an object of string values, refused otherwise rather than passed to the bundler half-read. */
const stringMap = (value: unknown, section: string, configName: string): Record<string, string> => {
    if (value === undefined || value === null) {
        return {};
    }

    if (!isRecord(value) || !Object.values(value).every((entry) => typeof entry === "string")) {
        throw new TypeError(
            `--target node passes ${section} in ${configName} to its bundler, and it must be an object of strings, not ${JSON.stringify(value)}`,
        );
    }

    return value as Record<string, string>;
};

/** `triggers.crons`: each a cron expression string. */
const cronTriggerList = (value: unknown, configName: string): string[] => {
    const crons = isRecord(value) ? value.crons : undefined;

    if (crons === undefined || crons === null) {
        return [];
    }

    if (!Array.isArray(crons) || !crons.every((cron) => typeof cron === "string")) {
        throw new TypeError(`--target node reads triggers.crons in ${configName} as a list of cron expressions, and it is ${JSON.stringify(crons)}`);
    }

    return crons;
};

/** The schedules the generated `LUNORA_CRONS` map delivers. A self-contained module, so loading it runs nothing of the app's. */
const deliveredCronSchedules = async (cronsModule: string): Promise<string[]> => {
    const { createJiti } = await import("jiti");
    const crons = await createJiti(cronsModule).import<{ LUNORA_CRONS?: Record<string, unknown> }>(cronsModule);

    return Object.keys(crons.LUNORA_CRONS ?? {});
};

/**
 * What of `queues` the server leaves unbound, given the mail producers it binds. A {@link MAIL_QUEUE_NAME} producer is
 * composed. A {@link MAIL_QUEUE_NAME} consumer is not: the mail host consumes that queue itself, so the worker's own queue
 * handler is never called for it, and it is named for that. Any other queue leaves `queues` unbound as a whole, since the
 * container serves no app queue.
 */
const unboundQueues = (queues: unknown, mailQueues: ReadonlyArray<string>): string[] => {
    if (!isDeclared(queues)) {
        return [];
    }

    if (mailQueues.length === 0) {
        return ["queues"];
    }

    const lists = isRecord(queues) ? Object.entries(queues) : [];
    const onlyMail =
        isRecord(queues) &&
        lists.every(
            ([kind, list]) =>
                (kind === "consumers" || kind === "producers") &&
                Array.isArray(list) &&
                list.every((entry) => isRecord(entry) && entry.queue === MAIL_QUEUE_NAME),
        );
    const consumesMail = queueEntries(queues, "consumers").some((entry) => entry.queue === MAIL_QUEUE_NAME);

    return [
        ...(onlyMail ? [] : ["queues"]),
        ...(consumesMail ? [`queues.consumers ${MAIL_QUEUE_NAME} (the mail host consumes it; the worker's queue handler never runs for it)`] : []),
    ];
};

/**
 * Read what the server entry has to compose, or throw naming what is missing or unservable. Reads the wrangler config only, so the
 * deploy runs it before codegen writes anything.
 * @param projectRoot Directory containing the wrangler config.
 */
const readNodeDeployProject = (projectRoot: string): NodeDeployProject => {
    const configPath = findWranglerFile(projectRoot);

    if (configPath === undefined) {
        throw new Error("--target node bundles the worker entry wrangler.jsonc names in `main`, and this project has no wrangler config");
    }

    const configName = relative(projectRoot, configPath);
    const { parsed } = readWranglerJsonc<NodeWranglerConfig>(configPath);

    if (parsed === undefined || typeof parsed.main !== "string") {
        throw new Error(`--target node bundles the worker entry \`main\` names, and ${configName} has no \`main\``);
    }

    refusePrototypeKeys(readFileSync(configPath, "utf8"), configName);

    const refusal = frameworkRefusal(projectRoot, parsed.main, configName);

    if (refusal !== undefined) {
        throw new Error(refusal);
    }

    const durableObjects: NodeDeployProject["durableObjects"] = [];
    const external: string[] = [];

    for (const binding of durableObjectEntries(parsed.durable_objects, configName)) {
        // A binding to another worker's class has no class in this entry to construct, and no other worker runs here.
        if (binding.scriptName === undefined) {
            durableObjects.push({ className: binding.className, name: binding.name });
        } else {
            external.push(`durable_objects.${binding.name}`);
        }
    }

    if (durableObjects.length === 0) {
        throw new Error(`--target node serves the app's shard Durable Object, and ${configName} declares no durable_objects binding of its own`);
    }

    const hyperdrive = hyperdriveBindingNames(parsed.hyperdrive, configName);

    const storeSecrets = bindingNames(parsed.secrets_store_secrets, "secrets_store_secrets", configName);
    const reserved = storeSecrets.filter((name) => name.startsWith(RUNTIME_ENV_PREFIX));

    // `createNodeSecretBindings` throws on these at startup; refusing here keeps the deploy from writing an image that cannot start.
    if (reserved.length > 0) {
        throw new Error(
            `--target node binds secrets_store_secrets over env vars of the same name, and ${reserved.join(", ")} uses the reserved ${RUNTIME_ENV_PREFIX} prefix, which the runtime reads as a plain string. Rename the binding in ${configName}`,
        );
    }

    const workerSecrets = requiredSecretNames(parsed.secrets, configName, "environment");
    const variables = declaredVariables(parsed.vars, configName, "environment");
    const mailQueues = mailQueueBindings(parsed.queues, configName);

    const envSources = [
        { names: Object.keys(variables), source: "vars" },
        { names: workerSecrets, repeatable: true, source: "secrets.required" },
        { names: storeSecrets, source: "secrets_store_secrets" },
        { names: hyperdrive, source: "hyperdrive" },
        { names: durableObjects.map((binding) => binding.name), source: "durable_objects.bindings" },
        { names: mailQueues, source: `the ${MAIL_QUEUE_NAME} queue producers` },
        // The variables the mail host reads, which the server adds to env unless the app declares them itself: a producer
        // bound under one of these names would overwrite the sender or the key.
        {
            names: mailQueues.length === 0 ? [] : MAIL_ENV.filter((name) => !Object.hasOwn(variables, name) && !workerSecrets.includes(name)),
            source: "the mail host's settings",
        },
    ];

    refuseEnvCollisions(envSources, configName);
    refuseWorkerEnvOverride(envSources, configName, "production");

    const declared = parsed as Record<string, unknown>;

    return {
        alias: Object.fromEntries(
            Object.entries(stringMap(declared.alias, "alias", configName)).map(([name, target]) => [
                name,
                target.startsWith(".") ? resolve(projectRoot, target) : target,
            ]),
        ),
        cronTriggers: cronTriggerList(declared.triggers, configName),
        define: stringMap(declared.define, "define", configName),
        durableObjects,
        entry: resolve(projectRoot, parsed.main),
        hyperdrive: hyperdrive[0],
        mailQueues,
        storeSecrets,
        // Every mail-queue producer is composed by the mail host; any other queue is unbound.
        unbound: [...unboundSections({ ...declared, queues: undefined }), ...unboundQueues(declared.queues, mailQueues), ...external],
        vars: variables,
        workerSecrets,
    };
};

/** The mail variables the server reads that the app does not already declare as a var or a secret: required, when it queues mail. */
const mailEnvNames = (project: NodeDeployProject): string[] =>
    project.mailQueues.length === 0 ? [] : MAIL_ENV.filter((name) => !Object.hasOwn(project.vars, name) && !project.workerSecrets.includes(name));

/** The environment the generated server reads, in the order the README lists it. */
const nodeDeployEnv = (project: NodeDeployProject): NodeDeployEnvVariable[] => [
    {
        description: "The public URL users open, e.g. `https://app.example`. Required whenever `HOST` is not loopback, which the image's `0.0.0.0` is.",
        name: "LUNORA_ORIGIN_URL",
        required: true,
    },
    { description: `Port to listen on, a whole number from 1 to 65535 (default \`${String(DEFAULT_PORT)}\`).`, name: "PORT", required: false },
    { description: "Interface to bind (default `127.0.0.1`; the image sets `0.0.0.0`).", name: "HOST", required: false },
    {
        description: `How long a shutdown waits for in-flight work before closing the databases anyway (default \`${String(DEFAULT_SHUTDOWN_TIMEOUT_MS)}\`). Keep it below the container's stop timeout.`,
        name: SHUTDOWN_TIMEOUT_VARIABLE,
        required: false,
    },
    {
        description: "Directory the SQLite databases live in (default `./data`; the image sets `/data`, its volume). Back it up; it is the app's data.",
        name: "LUNORA_DATA_DIR",
        required: false,
    },
    {
        description:
            "How many shard databases each Durable Object binding may keep open before idle ones are closed, a whole number from 1 (default `256`). Busy shards can keep a binding above it. Each open shard holds about 3 file descriptors; raise it together with the container's descriptor limit.",
        name: MAX_OPEN_SHARDS_VARIABLE,
        required: false,
    },
    {
        description:
            "How many threads the server spreads its shards over: a whole number from 1 (the default), or `auto` for one per CPU the container may use. Experimental, and Linux only. See Threads below.",
        name: THREADS_VARIABLE,
        required: false,
    },
    ...(project.hyperdrive === undefined
        ? []
        : [
              {
                  description: `Postgres or MySQL URL the \`${project.hyperdrive}\` Hyperdrive binding connects to. The server refuses to start without it.`,
                  name: "DATABASE_URL",
                  required: true,
              },
          ]),
    ...mailEnvNames(project).map((name) => {
        return {
            description:
                name === "MAIL_FROM"
                    ? "The default sender of queued mail, e.g. `Acme <noreply@acme.app>`. The server refuses to start without it."
                    : "Resend API key the server delivers queued mail with. The server refuses to start without it.",
            name,
            required: true,
        };
    }),
    ...project.storeSecrets.map((name) => {
        return { description: "Read through `ctx.secrets`; rejected when unset or empty.", name, required: true };
    }),
    ...project.workerSecrets.map((name) => {
        return { description: "Worker secret (`secrets.required` in wrangler.jsonc). The server refuses to start without it.", name, required: true };
    }),
    ...Object.keys(project.vars).map((name) => {
        return { description: "A wrangler `var`; the bundled value applies unless this is set (an override is a string).", name, required: false };
    }),
];

/** A relative `import` specifier for `path`, resolved from the project root: esbuild resolves stdin there and takes no file URLs. */
const projectSpecifier = (projectRoot: string, path: string): string => `./${relative(projectRoot, path).split(sep).join("/")}`;

/**
 * The server entry: one process serving the worker over `@lunora/platform-node`.
 *
 * The shard binding's registry is the one `createNodePlatform` builds, so a cron tick reaches the same `ShardDO` instances HTTP
 * requests do. Every other binding gets a registry of its own. One instance per shard lives for the process, as the runtime keeps
 * one per object: an instance built per request would lose its in-memory subscribers between a subscribe and the write that
 * should reach them.
 *
 * Shutdown runs in a fixed order, each step whether or not an earlier one failed: refuse new requests, wait for the in-flight
 * ones to be written, close the listener (ending event streams and WebSockets), drain the worker's `waitUntil` work, drain every shard (in-flight requests, alarms, cron deliveries
 * and their `waitUntil` work), then close the databases. Only names reach this file, never a secret's value.
 */
const renderServerEntry = (projectRoot: string, project: NodeDeployProject, cronsModule: string): string => {
    const config = {
        durableObjects: project.durableObjects,
        hyperdrive: project.hyperdrive,
        mailEnv: mailEnvNames(project),
        mailQueues: project.mailQueues,
        requiredEnv: [...project.workerSecrets, ...(project.hyperdrive === undefined ? [] : ["DATABASE_URL"]), ...mailEnvNames(project)],
        workerSecrets: project.workerSecrets,
        storeSecrets: project.storeSecrets,
        vars: project.vars,
    };
    // Crons and scheduled jobs are delivered to the shard binding, chosen by class whatever it is named.
    const primary = shardBindingOf(project.durableObjects);
    // Named, not a namespace import: esbuild then fails the bundle when the entry does not export one of them, so an entry that
    // is not a Lunora worker (a framework adapter exporting only \`fetch\`) is refused at deploy time instead of at startup.
    const classNames = [...new Set(project.durableObjects.map((binding) => binding.className))];
    const classImports = classNames.map((className, index) => `${className} as __lunoraDurableObject${String(index)}`).join(", ");
    const classTable = classNames.map((className, index) => `${JSON.stringify(className)}: __lunoraDurableObject${String(index)}`).join(", ");

    return `import { existsSync, mkdirSync, realpathSync } from "node:fs";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { isMainThread } from "node:worker_threads";

import {
    createNodeDurableObjectFactory,
    createNodeHttpServer,
    createNodeHyperdrive,
    createNodePlatform,
    createNodeSecretBindings,
    createNodeShardNamespace,
    createNodeShardRegistry,
    createNodeThreads,
    createShardFetch,
    DEFAULT_DRAIN_TIMEOUT_MS,
    isPortFree,
    parseThreadCount,
} from "@lunora/platform-node";

import handler, { ${classImports} } from ${JSON.stringify(projectSpecifier(projectRoot, project.entry))};
import { LUNORA_CRONS } from ${JSON.stringify(projectSpecifier(projectRoot, cronsModule))};

// A version guard, not a value this file uses: a platform-node without deadline-bounded drains has no such export, so the
// bundle fails at deploy time instead of every shutdown failing in the container.
void DEFAULT_DRAIN_TIMEOUT_MS;

const CONFIG = ${JSON.stringify(config, undefined, 4)};
const PRIMARY_BINDING = ${JSON.stringify(primary?.name)};

// The error object, not its message: console.error prints its stack and its cause chain. Every log here passes a literal
// format string and its values as arguments, so a value that contains %s or %o prints as itself.
const logError = (message, error) => {
    console.error("lunora: %s", message, error);
};

// Own entries only, read and written: process.env and a plain env both inherit names such as constructor from Object.prototype,
// so a bare lookup would find a function for an unset variable, and a plain assignment of __proto__ would set a prototype.
const readEnvironment = (name) => (Object.hasOwn(process.env, name) ? process.env[name] : undefined);
const setEnv = (name, value) => {
    Object.defineProperty(env, name, { configurable: true, enumerable: true, value, writable: true });
};

const missing = CONFIG.requiredEnv.filter((name) => readEnvironment(name) === undefined || readEnvironment(name) === "");

if (missing.length > 0) {
    console.error("lunora: refusing to start, these required environment variables are not set: %s", missing.join(", "));
    process.exit(1);
}

// The whole drain shares one deadline, kept under \`docker stop\`'s default 10 s grace so the databases are closed before a kill.
// Checked here, before anything listens: Number() reads "8s" as NaN and "" as 0, either of which would skip the drain entirely.
const timeoutName = ${JSON.stringify(SHUTDOWN_TIMEOUT_VARIABLE)};
const rawShutdownTimeout = process.env[timeoutName];

// Node runs any timer delay above 2147483647 ms after 1 ms, so a larger value would cut the drain off at once.
const MAX_TIMER_DELAY_MS = 2_147_483_647;

if (rawShutdownTimeout !== undefined && !(/^\\d+$/u.test(rawShutdownTimeout) && Number(rawShutdownTimeout) <= MAX_TIMER_DELAY_MS)) {
    console.error(
        "lunora: refusing to start, %s must be a whole number of milliseconds from 0 to %d, such as ${String(DEFAULT_SHUTDOWN_TIMEOUT_MS)}, and it is %j",
        timeoutName,
        MAX_TIMER_DELAY_MS,
        rawShutdownTimeout,
    );
    process.exit(1);
}

const shutdownTimeoutMs = rawShutdownTimeout === undefined ? ${String(DEFAULT_SHUTDOWN_TIMEOUT_MS)} : Number(rawShutdownTimeout);

// Empty is unset, as a blank \`-e PORT=\` leaves it; Number() would read it as 0, a random port nothing routes to.
const rawPort = process.env.PORT === "" ? undefined : process.env.PORT;

// 0 is refused too: Node would listen on a random port, which no published container port maps to.
if (rawPort !== undefined && !(/^\\d+$/u.test(rawPort) && Number(rawPort) >= 1 && Number(rawPort) <= 65_535)) {
    // The value is not printed: a platform can pass a secret-bearing variable through, and a log line would expose it.
    console.error("lunora: refusing to start, PORT is not a whole number from 1 to 65535 (such as ${String(DEFAULT_PORT)})");
    process.exit(1);
}

const port = rawPort === undefined ? ${String(DEFAULT_PORT)} : Number(rawPort);

// Empty is unset, as for PORT; Number() would read it as 0. Checked before any database opens, so a typo fails startup rather
// than every shard's first request.
const maxOpenShardsName = ${JSON.stringify(MAX_OPEN_SHARDS_VARIABLE)};
const rawMaxOpenShards = readEnvironment(maxOpenShardsName) === "" ? undefined : readEnvironment(maxOpenShardsName);

if (rawMaxOpenShards !== undefined && !(/^\\d+$/u.test(rawMaxOpenShards) && Number.isSafeInteger(Number(rawMaxOpenShards)) && Number(rawMaxOpenShards) >= 1)) {
    console.error("lunora: refusing to start, %s must be a whole number of shards from 1 (the default is 256), and it is %j", maxOpenShardsName, rawMaxOpenShards);
    process.exit(1);
}

const threadsName = ${JSON.stringify(THREADS_VARIABLE)};
const threadCount = parseThreadCount(readEnvironment(threadsName));

if (threadCount === undefined) {
    console.error("lunora: refusing to start, %s must be a whole number of threads from 1 to 999, or auto, and it is %j", threadsName, readEnvironment(threadsName));
    process.exit(1);
}

if (threadCount > 1 && process.platform !== "linux") {
    console.error("lunora: refusing to start, %s is %d and threads share the port on Linux only (this is %s). Unset it, or run the container", threadsName, threadCount, process.platform);
    process.exit(1);
}

// Threads share the port, so the system would let a second server on it start too, with the same databases.
if (threadCount > 1 && isMainThread && !(await isPortFree({ host: process.env.HOST ?? "127.0.0.1", port }))) {
    console.error("lunora: refusing to start, port %d is in use", port);
    process.exit(1);
}

// Everything above is checked before the other threads start. Each of them runs this same file from the top, and holds a part
// of the shards; with one thread this starts nothing.
const threads = createNodeThreads({ count: threadCount, entry: new URL(import.meta.url) });
// What a server does once (crons, the mail poll, signals, what it prints) is the first thread's.
const isFirstThread = threads.index === 0;
// The variable is for the whole server, so each thread gets its part, of the registry's default too.
const maxOpenShards =
    rawMaxOpenShards === undefined && threads.count === 1 ? undefined : Math.ceil(Number(rawMaxOpenShards ?? ${String(DEFAULT_MAX_OPEN_SHARDS)}) / threads.count);

const DURABLE_OBJECT_CLASSES = { ${classTable} };

if (typeof handler?.fetch !== "function") {
    throw new TypeError("lunora: the worker entry has no default export with a fetch handler");
}

const dataDirectory = resolve(process.env.LUNORA_DATA_DIR ?? "data");

mkdirSync(dataDirectory, { recursive: true });

// The volume as it really is on disk, so a shard directory is checked after symlinks, which resolve() does not follow.
const realDataDirectory = realpathSync(dataDirectory);

// By path segment, not by prefix: /data-other is not inside /data.
const insideDataDirectory = (path) => {
    const fromData = relative(realDataDirectory, path);

    return fromData !== "" && fromData !== ".." && !fromData.startsWith(".." + sep) && !isAbsolute(fromData);
};

// Only declared names reach env, as on Cloudflare: the wrangler vars, the secrets.required names, and what the runtime reads
// itself (LUNORA_*, PORT, DATABASE_URL). A container host's other variables (cloud credentials, another service's token) stay
// out of reach of app code. A var set in the environment overrides the bundled value as a string.
const RUNTIME_ENV = ["PORT", "DATABASE_URL"];
const env = { ${WORKER_ENV}: "production", ...CONFIG.vars };
const declaredNames = new Set([
    ...Object.keys(CONFIG.vars),
    ...CONFIG.workerSecrets,
    ...CONFIG.mailEnv,
    ...RUNTIME_ENV,
    ...Object.keys(process.env).filter((name) => name.startsWith("LUNORA_")),
]);

for (const name of declaredNames) {
    const value = readEnvironment(name);

    if (value !== undefined) {
        setEnv(name, value);
    }
}

for (const [name, binding] of Object.entries(createNodeSecretBindings(CONFIG.storeSecrets))) {
    setEnv(name, binding);
}

if (CONFIG.hyperdrive !== undefined) {
    setEnv(CONFIG.hyperdrive, createNodeHyperdrive(process.env.DATABASE_URL));
}

const instanceFactory = (className) => {
    const DurableObject = DURABLE_OBJECT_CLASSES[className];

    if (typeof DurableObject !== "function") {
        throw new TypeError(\`lunora: the worker entry does not export Durable Object class \${className}\`);
    }

    // The same instances createNodeAppHost keeps: one per shard, ready only once the constructor's blockConcurrencyWhile work
    // has finished, and dropped (the event failing with its error) when that work fails.
    return createNodeDurableObjectFactory(DurableObject, env);
};

let platform;
const registries = [];

for (const binding of CONFIG.durableObjects) {
    const instanceFor = instanceFactory(binding.className);
    // Checked again here: the binding name was validated at deploy time, and the data directory must contain every shard file.
    const shardDirectory = resolve(dataDirectory, binding.name);

    // A directory that already exists is checked through its symlinks too: a link out of the volume would put the shard files
    // somewhere the volume does not keep.
    if (!shardDirectory.startsWith(dataDirectory + sep) || (existsSync(shardDirectory) && !insideDataDirectory(realpathSync(shardDirectory)))) {
        throw new Error(\`lunora: Durable Object binding \${JSON.stringify(binding.name)} would store shards outside \${dataDirectory}\`);
    }

    // Shared by both builders below: the primary binding's createNodePlatform and every other binding's createNodeShardRegistry.
    const handlers = {
        directory: shardDirectory,
        maxOpenShards,
        // The platform's own host fires this with no shard; only registry shards carry a Durable Object.
        onAlarm: async (shard) => {
            if (shard !== undefined) {
                await (await instanceFor(shard)).alarm?.();
            }
        },
        onFetch: createShardFetch(instanceFor),
        remote: threads.remote(binding.name),
    };

    if (binding.name === PRIMARY_BINDING) {
        platform = createNodePlatform({
            ...handlers,
            // Undefined, not empty: an empty map would delete the crons the first thread declares.
            crons: isFirstThread ? LUNORA_CRONS : undefined,
            // Beside platform.sqlite3, outside every shard directory, in the volume: queued mail survives a restart.
            ...(CONFIG.mailQueues.length === 0 ? {} : { mail: { env, path: join(dataDirectory, "mail.sqlite3") } }),
            // The scheduler's rows belong to the thread that runs the crons; the others keep an unused one in memory.
            path: isFirstThread ? join(dataDirectory, "platform.sqlite3") : undefined,
        });
        threads.serve(binding.name, platform.directory);
        setEnv(binding.name, createNodeShardNamespace(platform.directory));

        // Every lunora-mail producer binding, as on Cloudflare: \`mailer.queue()\` writes to the platform's durable mail queue.
        for (const name of CONFIG.mailQueues) {
            setEnv(name, platform.mail.queue);
        }
    } else {
        const registry = createNodeShardRegistry(handlers);

        registries.push(registry);
        threads.serve(binding.name, registry.directory);
        setEnv(binding.name, createNodeShardNamespace(registry.directory));
    }
}

// Each set holds a settled-only copy of the work, so draining it never rejects; the work itself still reports its failure.
const track = (set, work) => {
    const settled = work.then(
        () => undefined,
        () => undefined,
    );

    set.add(settled);
    settled.finally(() => set.delete(settled));
};

/** Wait until \`set\` stays empty (work can add more work while it runs), or until the deadline passes. */
const drainSet = async (set, { timeoutMs }) => {
    let timer;
    const expired = new Promise((resolve) => {
        timer = setTimeout(() => resolve(false), timeoutMs);
    });

    try {
        while (set.size > 0) {
            if (!(await Promise.race([Promise.all(set).then(() => true), expired]))) {
                console.error("lunora: shutdown deadline passed with %d waitUntil task(s) still running", set.size);

                return { failed: drainFailures(), pending: [...set].map(() => "waitUntil work"), timedOut: true };
            }
        }

        return { failed: drainFailures(), pending: [], timedOut: false };
    } finally {
        clearTimeout(timer);
    }
};

const background = new Set();
// waitUntil work that failed while the shutdown drained it: each is logged as it happens, and only these make the exit code 1.
// A failure from long before the shutdown was logged then and says nothing about whether this shutdown is clean, so it is not
// counted, and a counter, unlike a list, cannot grow for the life of the process.
let failedWhileDraining = 0;

const drainFailures = () => (failedWhileDraining === 0 ? [] : [\`\${String(failedWhileDraining)} waitUntil task(s) failed during shutdown\`]);
const context = {
    passThroughOnException: () => undefined,
    waitUntil: (promise) => {
        track(
            background,
            Promise.resolve(promise).catch((error) => {
                logError("work handed to waitUntil failed", error);

                if (stopping) {
                    failedWhileDraining += 1;
                }
            }),
        );
    },
};

let stopping = false;

// Every thread's shards are reachable from here on. A re-armed alarm can call a shard in another thread, so this comes first.
await threads.ready();

// Before any traffic: a shard's stored alarm re-arms only when the shard is opened, so a restart would otherwise leave every
// alarm on a shard nobody calls unfired.
platform?.rearmPersistedAlarms();

for (const registry of registries) {
    registry.rearmPersistedAlarms();
}

// Queued mail is delivered by polling, as nothing else here consumes a queue. One poll at a time; one in flight when the
// shutdown starts is waited for by the platform's drain, which covers mail.
let mailPoll;

const pollMail = () => {
    if (stopping || platform?.mail === undefined || mailPoll !== undefined) {
        return;
    }

    mailPoll = platform.mail
        .poll()
        .catch((error) => {
            logError("polling the mail queue failed", error);
        })
        .finally(() => {
            mailPoll = undefined;
        });
};

const mailTimer = platform?.mail === undefined || !isFirstThread ? undefined : setInterval(pollMail, ${String(MAIL_POLL_INTERVAL_MS)});

if (isFirstThread) {
    pollMail();
}

const server = await createNodeHttpServer({
    fetch: async (request) => {
        if (stopping) {
            return new Response("lunora: shutting down", { headers: { connection: "close", "retry-after": "1" }, status: 503 });
        }

        return handler.fetch(request, env, context);
    },
    host: process.env.HOST,
    origin: process.env.LUNORA_ORIGIN_URL,
    port,
    reusePort: threads.count > 1,
});

// One exit code for the whole process: a fatal error raised while a shutdown is already running must still end it non-zero.
let exitCode = 0;

const markFailed = () => {
    exitCode = 1;
};

const shutdown = async (code) => {
    if (code !== 0) {
        markFailed();
    }

    if (stopping) {
        return;
    }

    stopping = true;
    // Each thread stops accepting and drains, all at the same time; the one that started it tells the others.
    threads.stop(code);
    // No new mail poll from here; the platform drain waits for the one in flight.
    clearInterval(mailTimer);

    if (isFirstThread) {
        console.log("lunora: shutting down, draining in-flight work");
    }

    // Until the last step has run, any exit is an incomplete shutdown: if the event loop runs empty while a step still waits
    // (a promise nothing will ever settle), Node ends the process itself, and it must neither look successful nor go unexplained.
    let currentStep = "starting the shutdown";
    let finished = false;

    process.exitCode = 1;
    process.once("exit", () => {
        if (!finished) {
            console.error("lunora: the process exited before the shutdown finished, while %s; the databases may not have been closed", currentStep);
        }
    });

    const deadlineAt = Date.now() + shutdownTimeoutMs;
    const remaining = () => ({ timeoutMs: Math.max(0, deadlineAt - Date.now()) });

    // A failed step is logged and the rest still run, so the databases are closed whatever went wrong before them.
    const step = async (label, run) => {
        currentStep = label;

        try {
            const results = [await run()].flat();

            // Work a drain cut off, or that failed while it waited (each logged where it happened), means an unclean shutdown.
            if (results.some((result) => result?.timedOut === true || (result?.failed?.length ?? 0) > 0)) {
                markFailed();
            }
        } catch (error) {
            markFailed();
            logError(\`\${label} failed during shutdown\`, error);
        }
    };

    // Stops the listener, then waits for the responses in flight when it began; event streams and WebSockets are left to close().
    await step("waiting for in-flight requests", () => server.drain(remaining()));
    await step("closing the HTTP server", () => server.close());
    await step("draining waitUntil work", () => drainSet(background, remaining()));
    // Together, until every registry is idle in one pass: work on one can hand work to another after that one drained. Alarm
    // timers stop first (the platform stops its own and the scheduler's as its drain starts), so none fires between the drain
    // and the forced closes; their rows are kept and re-armed after a restart. With several threads it is done only once all of
    // them are idle, so no thread closes a database another one's request still needs.
    await step("draining shards", () => {
        for (const registry of registries) {
            registry.suspendAlarms();
        }

        return threads.drain([...(platform === undefined ? [] : [platform]), ...registries], remaining());
    });
    // Forced: the drains above have finished or reached their deadline, so a close handler still running now never settles, and
    // its shard's database must not stay open at exit. platform-node logs any shard it closes that way.
    // Each close is its own step: one that throws (a database refusing to close) is logged and makes the exit 1, and the
    // later closes still run, so one busy shard cannot leave the others' databases open.
    for (const [index, registry] of registries.entries()) {
        await step(\`closing shard registry \${String(index + 1)} of \${String(registries.length)}\`, () => registry.close({ force: true }));
    }

    await step("closing the platform", () => platform?.close({ force: true }));

    // The last steps can settle on microtasks alone, and Node reports an unhandled rejection only once the event loop turns:
    // one turn here lets a fatal error raised at the very end of the drain reach its handler and the exit code.
    await new Promise((resolve) => {
        setImmediate(resolve);
    });

    // The first thread waits here until the others have closed their databases, since its exit ends them.
    currentStep = "waiting for the other threads to stop";

    const worst = await threads.stopped(exitCode);

    // Compared only now: a fatal error raised during that wait has set it too.
    exitCode = Math.max(exitCode, worst);
    finished = true;

    if (isFirstThread) {
        console.log("lunora: stopped");
    }

    process.exit(exitCode);
};

threads.onStop((code) => {
    void shutdown(code);
});

// Signals reach the first thread only.
for (const signal of ["SIGINT", "SIGTERM"]) {
    process.on(signal, () => {
        if (stopping) {
            // A second signal is the operator insisting: stop waiting for work that may never settle.
            console.error("lunora: %s again, exiting without waiting", signal);
            process.exit(1);
        }

        void shutdown(0);
    });
}

process.on("unhandledRejection", (reason) => {
    logError("unhandled rejection", reason);
    void shutdown(1);
});

process.on("uncaughtException", (error) => {
    logError("uncaught exception", error);
    void shutdown(1);
});

// Printed last, once the signal and error handlers exist: a SIGTERM sent as soon as this line appears must reach the graceful
// shutdown, not the default action that kills the process outright.
const publicUrl = process.env.LUNORA_ORIGIN_URL;

// Once more, now that each listens: the line below means every thread does.
await threads.ready();

if (!isFirstThread) {
    // The first thread says it for all of them.
} else if (publicUrl === undefined || publicUrl === "") {
    console.log("lunora: listening on %s", server.origin);
} else {
    // The normalized origin, never the raw value: it can carry \`user:pass@\` or a query token, which do not belong in a log.
    console.log("lunora: listening on %s (public URL %s)", server.origin, new URL(publicUrl).origin);
}
`;
};

/** The context files the Dockerfile itself does not copy. */
const NOT_COPIED: ReadonlySet<string> = new Set([".dockerignore", "Dockerfile", "README.md"]);

// An allowlist: the context is reused across deploys, so a file left in it (a copied database, a .env) must not reach the builder.
const renderDockerignore = ({
    files,
}: ContainerRuntime): string => `# Generated by \`lunora deploy --target node\`. Only what the Dockerfile copies reaches the build context.
*
${files
    .filter((file) => !NOT_COPIED.has(file))
    .map((file) => `!${file}\n`)
    .join("")}`;

const renderReadme = (env: ReadonlyArray<NodeDeployEnvVariable>, mailQueues: ReadonlyArray<string>, runtime: ContainerRuntime): string => {
    const producers = mailQueues.map((name) => `\`${name}\``).join(", ");
    const bound = mailQueues.length === 1 ? `${producers} queue producer is` : `${producers} queue producers are`;
    const mailSection =
        mailQueues.length === 0
            ? ""
            : `## Mail

The app's ${bound} bound to a durable mail queue in \`mail.sqlite3\`, which the server polls every
${String(MAIL_POLL_INTERVAL_MS)} ms and delivers through Resend (\`RESEND_API_KEY\`, from \`MAIL_FROM\`). A send that fails for a passing
reason (a timeout, a 429 or 5xx) is retried and then parked in dead letters; one the provider refuses outright (a bad
recipient, a malformed body) is logged as \`lunora.mail.send_refused\` and dropped, since no retry would change it. A shutdown waits for a poll in flight before closing the database. A \`lunora-mail\` consumer the
app declares is never called: the server consumes that queue itself.

`;
    const rows = env.map((variable) => `| \`${variable.name}\` | ${variable.required ? "yes" : "no"} | ${variable.description} |`);

    return `# Lunora ${runtime.label} container

Generated by \`${runtime.command}\`; rerun it to rebuild. Every file here is overwritten.

\`\`\`sh
docker build -t my-app .
docker run -p ${String(DEFAULT_PORT)}:${String(DEFAULT_PORT)} -v my-app-data:/data -e LUNORA_ORIGIN_URL=http://localhost:${String(DEFAULT_PORT)} my-app
\`\`\`

${runtime.withoutDocker}

## Data

Every shard, the scheduler, the crons and queued mail (\`mail.sqlite3\`, when the app queues mail) live in SQLite
files under \`LUNORA_DATA_DIR\` (\`/data\` in the image, declared as a volume). Mount a persistent volume there; a container without one loses every row when
it is removed. Run one container per volume: two processes on the same files both fire every cron, and neither sees the other's live
updates. To use more CPU cores, give the one container more threads (below).

Once a Durable Object binding has more than \`${MAX_OPEN_SHARDS_VARIABLE}\` shard databases open (default 256), it closes idle ones,
least recently used first, and reopens each on its next request; busy shards stay open, so a binding can sit above it for a while. Each open shard holds about 3 file descriptors; a host with more shards than that in
steady use closes and reopens them continuously, so raise the variable and the container's descriptor limit together.

The image runs as its \`${runtime.user}\` user (uid 1000). A named volume inherits the image's \`/data\` ownership; a
bind-mounted host directory must be writable by uid 1000, or the server fails at startup.

## Threads

The server runs on one CPU core unless \`${THREADS_VARIABLE}\` says otherwise. With \`${THREADS_VARIABLE}=4\` it runs four copies of itself
as threads of this one process, on one port. Each shard belongs to one of them, and a request that arrives in another is
passed on. \`auto\` starts one per CPU the container may use. This is experimental, and it needs Linux, which the image is.

It helps an app that spreads its data over shards (\`.shardBy()\`). The queries of one shard always run on one core, so an app
with a single shard gains little. Each thread holds its own copy of the app in memory (on Node some 200 MB more under load, on
Bun some 60 MB) and its own connections to \`DATABASE_URL\`, so the database sees that many times the connections. A thread
that crashes ends the process, as a crash without threads does.

${mailSection}## Shutdown

On SIGTERM or SIGINT the server stops accepting connections, waits for the requests in flight at that moment,
then waits for background work, alarms and cron runs before closing the databases and exiting. Event streams
and WebSockets are closed rather than waited for. The whole drain is bounded by \`${SHUTDOWN_TIMEOUT_VARIABLE}\`
(default ${String(DEFAULT_SHUTDOWN_TIMEOUT_MS)} ms, under \`docker stop\`'s 10 s grace); work still running then is logged by name
and the server exits with code 1. A second signal exits without waiting.

## Environment

Only declared names reach the worker's \`env\`, as on Cloudflare: the wrangler \`vars\`, the \`secrets.required\`
names, the \`secrets_store_secrets\` bindings, and what the runtime reads itself (\`LUNORA_*\`, \`PORT\`,
\`DATABASE_URL\`). No other variable is passed through \`env\`, so a secret the app reads must be listed in
\`secrets.required\` in wrangler.jsonc. That is not a sandbox: \`process.env\` stays readable to the app and every
dependency in this process, so inject only the variables the app needs. No secret value is written into \`server.mjs\`, this
README or the Dockerfile: secrets appear by name only. The wrangler \`vars\` are the exception by design: their
values are bundled into \`server.mjs\` as defaults (an environment variable of the same name overrides one), so
keep secrets out of \`vars\`.

The worker's \`scheduled()\` export is never called here. The app's declared crons run on the platform scheduler,
but wrangler \`triggers.crons\` meant only for \`scheduled()\` (\`createWorker({ backupCron })\` or
\`createWorker({ crons })\`) do not fire; the deploy names any it finds.

| Variable | Required | |
| --- | --- | --- |
${rows.join("\n")}
`;
};

/** Resolve `specifier` as the project would, or `undefined` when it is not installed there. */
const resolveFromProject = (projectRoot: string, specifier: string): string | undefined => {
    try {
        return createRequire(join(projectRoot, "package.json")).resolve(specifier);
    } catch {
        return undefined;
    }
};

/** The esbuild error for a module nothing installs, or one aliased to such a module, named so the deploy can say which it is. */
const UNRESOLVED_MODULE = /^Could not resolve "([^"]+)"(?: \(originally "([^"]+)"\))?$/u;

interface EsbuildApi {
    build: (options: Record<string, unknown>) => Promise<{ errors: unknown[]; outputFiles?: ReadonlyArray<{ text: string }> }>;
}

interface EsbuildFailure {
    errors?: ReadonlyArray<{ text?: string }>;
}

/** `path` with symlinks resolved, or as given when it does not exist. */
const realPath = (path: string): string => {
    try {
        return realpathSync(path);
    } catch {
        return path;
    }
};

/** The name esbuild gives the generated server entry it reads from stdin. */
const SERVER_SOURCEFILE = "lunora-node-server.mjs";

/** Whether `path` is a file on disk, not a virtual module or a directory. */
const isFile = (path: string): boolean => {
    try {
        return statSync(path).isFile();
    } catch {
        return false;
    }
};

const isInside = (path: string, directory: string): boolean => path === directory || path.startsWith(`${directory}${sep}`);

const MISSING_EXPORT = /^No matching export in "([^"]+)" for import "([^"]+)"$/u;

/**
 * The deploy's own message for an entry that lacks the default fetch handler or a bound Durable Object class: esbuild's
 * "No matching export" names the symptom, this names the cause and the fix. `undefined` for any other failure.
 */
const missingExportRefusal = (error: unknown, project: NodeDeployProject, projectRoot: string, platformNodeDirectory: string): Error | undefined => {
    const unmatched = ((error as EsbuildFailure).errors ?? []).flatMap((entry) => {
        const match = MISSING_EXPORT.exec(entry.text ?? "");

        return match?.[1] === undefined || match[2] === undefined ? [] : [{ file: match[1], name: match[2] }];
    });

    // A missing platform-node export means the project's copy is older than this deploy needs, not that the entry is wrong.
    // Matched by where the file really is, inside that package's directory, not by name: an app file named
    // src/platform-node-worker.ts gets the ordinary missing-export message.
    const fromPlatform = unmatched.filter((entry) => isInside(realPath(resolve(entry.file)), platformNodeDirectory)).map((entry) => entry.name);

    if (fromPlatform.length > 0) {
        const version = installedVersion(join(projectRoot, "package.json"), "@lunora/platform-node") ?? "unknown";

        return new Error(
            `--target node needs an @lunora/platform-node that exports ${[...new Set(fromPlatform)].join(", ")} (deadline-bounded drains, and Durable Objects whose failed setup fails their events), and this project installs ${version}, which predates them. Upgrade @lunora/platform-node to the release this CLI came with.`,
            { cause: error },
        );
    }

    const missing = unmatched.map((entry) => (entry.name === "default" ? "a default export with the fetch handler" : entry.name));

    if (missing.length === 0) {
        return undefined;
    }

    return new Error(
        `--target node serves the worker entry \`main\` names (${relative(projectRoot, project.entry)}), and it does not export ${missing.join(", ")}. The entry must default-export the fetch handler and export every Durable Object class wrangler binds, as the standalone template's src/server.ts does. A framework adapter's output is not such an entry: the Node container deploy does not run framework builds, so deploy this app to Cloudflare or point \`main\` at a hand-written worker entry`,
        { cause: error },
    );
};

/** The deploy's message for an app import of a native module the image will not have. */
const unresolvedNativeRefusal = (error: unknown, runtime: ContainerRuntime): Error | undefined => {
    const missing = ((error as EsbuildFailure).errors ?? [])
        .map((entry) => {
            const match = UNRESOLVED_MODULE.exec(entry.text ?? "");

            return match?.[2] ?? match?.[1];
        })
        .filter((name): name is string => name !== undefined && runtime.nativeModules.includes(name));

    return missing.length === 0 ? undefined : new Error(runtime.missingNative(missing.join(", ")), { cause: error });
};

/** What this file uses of esbuild's plugin API: an onLoad and an onResolve hook, and resolving a path the way esbuild would. */
interface EsbuildPluginBuild {
    onLoad: (
        options: { filter: RegExp },
        callback: (args: { path: string }) => Promise<{ contents: string; loader: string; resolveDir: string } | undefined>,
    ) => void;
    onResolve: (
        options: { filter: RegExp },
        callback: (args: { importer: string; kind: string; path: string; pluginData?: unknown; resolveDir: string }) => Promise<unknown>,
    ) => void;
    resolve: (path: string, options: { kind: string; pluginData: unknown; resolveDir: string }) => Promise<unknown>;
}

// esbuild plugin filters are Go regular expressions, which reject the `u` flag.
const ANY_PATH = /.*/;
const SCRIPT_FILE = /\.[cm]?[jt]sx?$/;

/** Marks the resolve the alias hook starts itself, so it is not aliased a second time. */
const ALIASED = Symbol("lunora-aliased");

/** The alias entry `specifier` matches: the key itself, or a subpath of it (`key/...`), as esbuild's own alias matches. */
const aliasTarget = (alias: Record<string, string>, specifier: string): string | undefined => {
    // The longest key first, as esbuild matches: with `pkg` and `pkg/special` both declared, `pkg/special` takes its own target.
    for (const [name, target] of Object.entries(alias).toSorted(([a], [b]) => b.length - a.length)) {
        if (specifier === name) {
            return target;
        }

        if (specifier.startsWith(`${name}/`)) {
            return `${target}${specifier.slice(name.length)}`;
        }
    }

    return undefined;
};

/**
 * Wrangler's define and alias, applied to the app's own files only, in the one bundle with the generated server: a define such
 * as `process.env` applied to the whole bundle would rewrite the server's own environment checks and platform-node. So
 * `define` is applied by compiling each app file on its own, `alias` by resolving an app file's imports, and everything
 * else, packages and CommonJS included, bundles as normal. Unlike wrangler, neither reaches dependencies.
 */
const appScopedPlugin = (
    esbuild: EsbuildApi,
    projectRoot: string,
    platformNodeDirectory: string,
    project: NodeDeployProject,
): { name: string; setup: (build: EsbuildPluginBuild) => void } => {
    // The generated server is esbuild's stdin, which it places at projectRoot/SERVER_SOURCEFILE though no such file exists: it
    // and any other path not on disk are the deploy's own, never app code.
    const serverEntry = join(projectRoot, SERVER_SOURCEFILE);
    const isAppFile = (path: string): boolean =>
        path !== serverEntry &&
        isInside(path, projectRoot) &&
        !path.split(sep).includes("node_modules") &&
        isFile(path) &&
        !isInside(realPath(path), platformNodeDirectory);

    return {
        name: "lunora-app-define-alias",
        setup: (build) => {
            if (Object.keys(project.alias).length > 0) {
                build.onResolve({ filter: ANY_PATH }, async (args) => {
                    const target = aliasTarget(project.alias, args.path);

                    // pluginData marks the resolve this hook starts itself, so it is not aliased a second time.
                    if (target === undefined || args.pluginData === ALIASED || !isAppFile(args.importer)) {
                        return undefined;
                    }

                    return build.resolve(target, { kind: args.kind, pluginData: ALIASED, resolveDir: args.resolveDir });
                });
            }

            if (Object.keys(project.define).length > 0) {
                build.onLoad({ filter: SCRIPT_FILE }, async (args) => {
                    if (!isAppFile(args.path)) {
                        return undefined;
                    }

                    // A build of the one file, not a transform: a build reads the file's tsconfig (following `extends`) and picks the
                    // loader by extension, as the server bundle does, so JSX and decorator settings stay the app's own.
                    const compiled = await esbuild.build({
                        bundle: false,
                        define: project.define,
                        entryPoints: [args.path],
                        logLevel: "silent",
                        platform: "node",
                        target: "node22",
                        write: false,
                    });

                    // Always plain JavaScript, so the "js" loader fits: esbuild ignores a tsconfig's `jsx: "preserve"` (only its own
                    // `jsx` option preserves), and this build passes none.
                    return { contents: compiled.outputFiles?.[0]?.text ?? "", loader: "js", resolveDir: dirname(args.path) };
                });
            }
        },
    };
};

/** Bundle the generated entry and the app into `server.mjs`. */
const bundleServer = async (
    esbuild: EsbuildApi,
    directory: string,
    contents: string,
    project: NodeDeployProject,
    paths: { platformNodeDirectory: string; projectRoot: string },
    runtime: ContainerRuntime,
): Promise<void> => {
    const scoped = Object.keys(project.define).length > 0 || Object.keys(project.alias).length > 0;

    await esbuild.build({
        // CommonJS dependencies bundled into ESM still call `require` for Node built-ins.
        banner: { js: `import { createRequire as __lunoraCreateRequire } from "node:module";\nconst require = __lunoraCreateRequire(import.meta.url);` },
        bundle: true,
        ...runtime.bundle(paths.projectRoot),
        format: "esm",
        legalComments: "none",
        logLevel: "silent",
        outfile: join(directory, "server.mjs"),
        platform: "node",
        plugins: scoped ? [appScopedPlugin(esbuild, paths.projectRoot, paths.platformNodeDirectory, project)] : [],
        stdin: { contents, loader: "js", resolveDir: paths.projectRoot, sourcefile: SERVER_SOURCEFILE },
        target: "node22",
    });
};

/**
 * Build the container context for the app at `projectRoot`. Codegen must already have run for the node target: the entry imports
 * `_generated/*`.
 * @throws when the wrangler config names no entry or no Durable Object, or esbuild or `@lunora/platform-node` is not installed.
 */
const buildNodeContainer = async (projectRoot: string, spawner: Spawner, name: NodeTargetRuntime): Promise<NodeContainerArtifact> => {
    const runtime = CONTAINER_RUNTIMES[name];
    const project = readNodeDeployProject(projectRoot);
    const platformNodeManifest = resolveFromProject(projectRoot, "@lunora/platform-node/package.json");

    if (platformNodeManifest === undefined) {
        throw new Error("--target node runs the app on @lunora/platform-node, which this project does not install. Add it as a dependency.");
    }

    const refusal = runtime.refusePlatform?.(platformNodeManifest);

    if (refusal !== undefined) {
        throw new Error(refusal);
    }

    const esbuildPath = resolveFromProject(projectRoot, "esbuild");

    if (esbuildPath === undefined) {
        throw new Error("--target node bundles the server with esbuild, which this project does not install. Add it as a dev dependency.");
    }

    // esbuild ships CommonJS, and a `require` scoped to the project needs no dynamic `import()` of a computed path, which the
    // CLI's bundler cannot analyse.
    const esbuild = createRequire(join(projectRoot, "package.json"))(esbuildPath) as EsbuildApi;
    const cronsModule = join(resolve(projectRoot, resolveSchemaDirectory(projectRoot)), "_generated", "crons.ts");

    if (!existsSync(cronsModule)) {
        throw new Error(`--target node bundles ${relative(projectRoot, cronsModule)}, which codegen did not write — run \`lunora codegen --target node\``);
    }

    const directory = join(projectRoot, NODE_DEPLOY_DIRECTORY);

    // esbuild and npm write two of these, and neither refuses a symlink the
    // checkout committed at the path or at `.lunora/`, so all of them are checked
    // before the first is written.
    for (const file of runtime.files) {
        assertNoSymlinkInside(projectRoot, join(directory, file));
    }

    mkdirSync(directory, { recursive: true });

    try {
        await bundleServer(
            esbuild,
            directory,
            renderServerEntry(projectRoot, project, cronsModule),
            project,
            { platformNodeDirectory: realPath(dirname(platformNodeManifest)), projectRoot },
            runtime,
        );
    } catch (error: unknown) {
        throw missingExportRefusal(error, project, projectRoot, realPath(dirname(platformNodeManifest))) ?? unresolvedNativeRefusal(error, runtime) ?? error;
    }

    const env = nodeDeployEnv(project);

    writeFileInside(
        projectRoot,
        join(directory, "package.json"),
        `${JSON.stringify({ ...runtime.manifest(projectRoot, platformNodeManifest), name: "lunora-node-server", private: true, type: "module" }, undefined, 4)}\n`,
    );
    // A previous deploy's lockfile would pin the previous manifest; npm would reuse what still fits rather than resolve afresh.
    rmSync(join(directory, "package-lock.json"), { force: true });

    await runtime.lock?.(directory, spawner);

    writeFileInside(projectRoot, join(directory, "Dockerfile"), runtime.dockerfile);
    writeFileInside(projectRoot, join(directory, ".dockerignore"), renderDockerignore(runtime));
    writeFileInside(projectRoot, join(directory, "README.md"), renderReadme(env, project.mailQueues, runtime));

    return {
        directory,
        env,
        cronTriggers: project.cronTriggers,
        deliveredCrons: await deliveredCronSchedules(cronsModule),
        files: [...runtime.files],
        unbound: project.unbound,
    };
};

export type { NodeContainerArtifact, NodeDeployEnvVariable };
export { buildNodeContainer, NODE_DEPLOY_DIRECTORY, readNodeDeployProject };
