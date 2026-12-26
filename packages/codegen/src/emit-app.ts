import { compareCodeUnits } from "../../../shared/compare-code-units";
import { GENERATED_HEADER } from "./emit";
import { buildDeclarationBlocks, buildFieldLines, buildGlobalWriterMethod, buildMethodBlocks, buildShardFactoryBody } from "./emit/app-builder";
import type { EmitAppOptions, ResolvedAppOptions } from "./emit/app-helpers";
import { buildD1Helpers, buildGlobalHelpers, buildSchedulerHelper, buildStorageHelpers } from "./emit/app-helpers";
import buildImportLines from "./emit/app-imports";
import { buildBaseWorkerOptions, buildFrameworkHostLine, buildWorkerOptionLines } from "./emit/app-worker-options";
import toJsLiteral from "./js-literal";

/** The per-`env` identity memo store an assembled worker owns; emitted only with `.auth()`. */
const identityMemoStoreType = (hasAuth: boolean): string =>
    hasAuth
        ? `
/** The identity memo per \`env\` object, owned by one assembled worker. */
type IdentityMemoStore = WeakMap<object, ReturnType<typeof memoizeIdentity>>;
`
        : "";

/** Whether anything the worker reads only once a request arrives is loaded on demand (see {@link buildDeferredModules}). */
const hasDeferredModules = (options: ResolvedAppOptions): boolean => options.hasAuth;

/**
 * The modules the worker reads only while it is built on the first request:
 * `@lunora/auth` (better-auth, zod, jose, … — the largest closure an app pulls in).
 * An isolate evaluates the script's whole global scope before its first event, and
 * Cloudflare rejects a Worker whose startup takes more than 1 s of CPU (error
 * 10021), so it loads behind `import()` rather than a static import. The Durable
 * Object classes the same script exports never pay for it at all.
 *
 * The OpenAPI / OpenRPC / architecture documents are not here: only Studio's admin
 * routes read them, so the worker gets a loader per document instead (see
 * `buildBaseWorkerOptions`) and no ordinary request evaluates them.
 *
 * Every entry that can build the worker awaits the load and only then runs the
 * `worker ??= …`, so concurrent cold requests still build the worker once.
 */
const buildDeferredModules = (options: ResolvedAppOptions): string => {
    if (!hasDeferredModules(options)) {
        return "";
    }

    return `
/** What the worker reads only once a request arrives: loaded then, not at isolate startup (Cloudflare caps startup at 1 s of CPU). */
interface DeferredModules {
    auth: typeof LunoraAuthModule;
}

let deferredModules: Promise<DeferredModules> | undefined;

/** Loads {@link DeferredModules} once per isolate; every entry that builds the worker awaits it first. */
const loadDeferredModules = (): Promise<DeferredModules> =>
    (deferredModules ??= (async (): Promise<DeferredModules> => {
        return {
            auth: await import("./authModule.js"),
        };
    })());
`;
};

/**
 * How a cron, queue or email entry obtains its worker. Those events are often the host's own and
 * must not die because Lunora's auth failed to initialise: when auth is not ready the event gets a
 * worker built just for it and the cached one stays unset, so the next request retries auth rather
 * than inherit a worker built without it.
 */
const eventWorkerWiring = (
    hasAuth: boolean,
    deferredArgument: string,
): { ensureAuthCall: string; ensureRawAuthCall: string; eventWorker: string; eventWorkerLine: string } => {
    const build = `buildWorker(rawEnv as Env${deferredArgument})`;

    const ensureAuthCall = hasAuth ? `\n                await ensureAuth(env);` : "";
    const ensureRawAuthCall = hasAuth ? `\n                await ensureAuth(rawEnv as Env);` : "";

    return hasAuth
        ? {
              ensureAuthCall,
              ensureRawAuthCall,
              eventWorker: "target",
              eventWorkerLine: `\n                const target = (await authReady(rawEnv as Env)) ? (worker ??= ${build}) : ${build};`,
          }
        : { ensureAuthCall, ensureRawAuthCall, eventWorker: "worker", eventWorkerLine: `\n                worker ??= ${build};` };
};

/** The fragments that thread {@link buildDeferredModules}' load through the entries and `buildWorkerOptions`; all empty when nothing is deferred. */
const deferredWiring = (
    options: ResolvedAppOptions,
): { asyncIfDeferred: string; deferredArgument: string; deferredParameter: string; loadDeferredLine: string } =>
    hasDeferredModules(options)
        ? {
              asyncIfDeferred: "async ",
              deferredArgument: ", deferred",
              deferredParameter: ", deferred: DeferredModules",
              // Awaited BEFORE the `worker ??= …`, so concurrent cold requests still build one worker.
              loadDeferredLine: `\n                const deferred = await loadDeferredModules();`,
          }
        : { asyncIfDeferred: "", deferredArgument: "", deferredParameter: "", loadDeferredLine: "" };

/**
 * Emit `_generated/authModule.ts`: the `@lunora/auth` exports `app.ts` calls,
 * re-exported by name. `app.ts` loads this module with `import()` on the first
 * event. Importing the package itself that way would keep the whole barrel in the
 * bundle (about 4 MB more, the email-domain lists among it), because a bundler
 * cannot tree-shake a namespace object it hands out. Re-exported from
 * `@lunora/auth/worker`, not the barrel: everything this `import()` reaches is
 * wrapped in a lazy-init function, so routing it through the barrel would make
 * any static `@lunora/auth` import elsewhere in the app initialise all of it at
 * startup. `""` (not written) without `@lunora/auth`.
 */
const emitAuthModule = (hasAuth: boolean, hasGlobal: boolean): string => {
    if (!hasAuth) {
        return "";
    }

    const names = [
        "apiKeyCredentialHeaders",
        "authCanonicalEmailColumn",
        "authCredentialColumns",
        "authCredentialTableNames",
        "authDiscoveryPathsFor",
        "authTableNames",
        "createAuth",
        "createAuthAdmin",
        "createAuthAuditReader",
        "createAuthAuditWriter",
        "createDoAuthWiring",
        "createSqlAuthDataPort",
        "d1Executor",
        "effectiveCookieCache",
        // eslint-disable-next-line no-secrets/no-secrets -- an export name, not a credential
        "handleAuthDiscoveryRequest",
        "handleAuthRequest",
        "lunoraD1Adapter",
        "resolveSessionIdentity",
        // Only an app with D1 `.global()` tables has a schema that can declare the auth tables.
        ...(hasGlobal ? ["createSchemaOwnedAuth", "declaredAuthTables"] : []),
    ].toSorted(compareCodeUnits);

    return `${GENERATED_HEADER}export { ${names.join(", ")} } from "@lunora/auth/worker";\n`;
};

/**
 * Auto-wire the worker's `email()` handler for `defineAgent({ onEmail })` agents: received mail
 * starts a durable run via `dispatchAgentEmail` (`@lunora/agent/inbound`). Emitted as the DEFAULT
 * `composed.email`, ahead of the manual `.onEmail(...)` override, so a hand-registered handler
 * still wins. Empty when no `onEmail` agent is declared — email-free (and agent-free) output stays
 * byte-identical. With the lazy registry the agent definitions (and the `@lunora/agent` barrel
 * they import) load on the first message rather than at isolate startup.
 */
const buildEmailAgentsBlock = (options: ResolvedAppOptions): string => {
    const emailAgents = options.emailAgents ?? [];

    if (emailAgents.length === 0) {
        return "";
    }

    const targets = (indent: string): string =>
        emailAgents.map((agent) => `${indent}{ agent: lunoraAgentDefinitions.${agent.exportName}, className: ${toJsLiteral(agent.className)} },`).join("\n");

    if (options.lazyFunctions !== true) {
        return `        composed.email = dispatchAgentEmail([
${targets("            ")}
        ]);

`;
    }

    // Concurrent first messages may both load; `??=` keeps one dispatcher, and the module cache
    // makes the second load free.
    return `        let agentEmail: ReturnType<typeof dispatchAgentEmail> | undefined;

        composed.email = async (message, rawEnv, context) => {
            if (agentEmail === undefined) {
                const [{ dispatchAgentEmail: dispatch }, lunoraAgentDefinitions] = await Promise.all([import("@lunora/agent/inbound"), import("../agents.js")]);

                agentEmail ??= dispatch([
${targets("                    ")}
                ]);
            }

            return agentEmail(message, rawEnv, context);
        };

`;
};

/**
 * `LUNORA_SECURITY_HEADERS`, emitted only when `lunora.config` sets `security.headers`, so an app that does not
 * use it gets the same output as before the option existed.
 */
const buildSecurityHeadersConst = (options: ResolvedAppOptions): string =>
    options.securityHeaders === undefined
        ? ""
        : `
/**
 * \`security.headers\` from \`lunora.config\`: the baseline security headers the Worker sends, and the same values
 * the build writes into the static assets' \`_headers\`. An app that calls \`createWorker\` itself passes it as
 * \`security: { headers: LUNORA_SECURITY_HEADERS }\`.
 */
const LUNORA_SECURITY_HEADERS: SecurityOptions["headers"] = ${toJsLiteral(options.securityHeaders)};
`;

/** The `export type { ... }` list — only the declaration types that were emitted. */
const buildExportedTypes = (options: ResolvedAppOptions): string =>
    [
        ...(options.hasAuth ? ["AuthDeclaration"] : []),
        "ComposedApp",
        ...(options.hasGlobal ? ["GlobalDeclaration"] : []),
        ...(options.hasNamedGlobalDatabases ? ["GlobalDatabaseName"] : []),
        "LunoraConfig",
        ...(options.hasScheduler ? ["SchedulerDeclaration"] : []),
        "Selector",
        ...(options.hasStorage ? ["StorageDeclaration"] : []),
    ]
        .toSorted(compareCodeUnits)
        .join(", ");

/** The `getAuth` member of the `ComposedApp` interface; empty without `.auth()`. */
const composedAuthType = (hasAuth: boolean): string =>
    hasAuth
        ? `
    /** The D1-mode auth request instance, once an init has finished; \`null\` in Durable Object mode (better-auth runs inside the object) and when \`.auth()\` was never called. Rejects when the init failed. */
    getAuth: (env: unknown) => Promise<LunoraAuth | null>;`
        : "";

/** The `getAuth` member of the composed worker; empty without `.auth()`. */
const composedAuthMember = (hasAuth: boolean): string =>
    hasAuth
        ? `
            getAuth: async (env: unknown): Promise<LunoraAuth | null> => {
                await ensureAuth(env as Env);

                return auth;
            },`
        : "";

/** The error the init throws when no D1 binding resolves for \`.auth()\`; it mentions \`.global()\` only for an app that can have one. */
const buildNoAuthBindingMessage = (options: ResolvedAppOptions): string => {
    const hint = options.hasGlobal
        ? "declare `d1` on .auth(), or a .global({ d1 }) binding that exists in env"
        : "declare `d1` on .auth() with a binding that exists in env";

    return `the auth D1 binding resolved to undefined: ${hint}`;
};

/**
 * What the migrator path hands \`ensureMigrated\`. It also runs for a schema that declares only SOME of the auth tables or
 * columns, so it is told the schema and where the schema lives: the \`account.issuer\` cleanup then keeps a column the schema declares. A declared `account.issuer` is never dropped, even when \`.auth()\` and \`.global()\` resolve to different binding objects (which it then logs).
 */
const buildMigrateSettings = (options: ResolvedAppOptions): string =>
    options.hasGlobal
        ? "{ backfills: this.authDeclaration.backfills, schema, schemaDatabase: this.resolveGlobalD1(env) ?? null }"
        : "{ backfills: this.authDeclaration.backfills }";

/**
 * With a D1 \`.global()\` available, \`.auth()\` may omit \`d1\`, and \`.global({ d1 })\` may be declared after \`.auth()\`, so a
 * \`.auth()\` with no storage at all is rejected when the app is built.
 */
const buildAuthStorageCheck = (options: ResolvedAppOptions): string =>
    options.hasAuth && options.hasGlobal
        ? `        if (this.authDeclaration && !this.authDeclaration.d1 && !this.authDeclaration.namespace && !this.globalDeclaration) {
            throw new Error(".auth(): needs \`d1\` (D1-backed), \`namespace\` (Durable-Object-backed), or a \`.global({ d1 })\` binding to know where the auth tables live.");
        }

`
        : "";

/**
 * The schema-owned branch of `initAuth`. Only an app with D1 \`.global()\` tables has a schema to own the auth tables;
 * every other app keeps the migrator alone.
 *
 * Which party owns the tables (the schema, or better-auth's migrator), the data steps and the instance live in
 * \`createSchemaOwnedAuth\`, a tested function of \`@lunora/auth\`, rather than in emitted code. \`provision\` is passed in
 * because \`@lunora/d1\` is not a dependency of \`@lunora/auth\`. It runs through \`buildExec\`, like the ctx-db's own sweep, and is
 * scoped to the binding, the same object the \`.global()\` ctx-db scopes its provisioning to, so both share one sweep per isolate.
 */
const buildSchemaAuthBlock = (options: ResolvedAppOptions): string =>
    options.hasGlobal
        ? `
            const { createSchemaOwnedAuth } = (await loadDeferredModules()).auth;
            const binding = authBinding as D1DatabaseLike;
            const owned = await createSchemaOwnedAuth(binding, resolvedOptions, {
                backfills: this.authDeclaration.backfills,
                // The schema's tables are served from the \`.global()\` binding; provisioning them over any other binding would split them.
                schemaBinding: this.resolveGlobalD1(env) ?? null,
                // The executor the ctx-db provisions through (retrying, metered), not the bare auth one; the scope stays the binding.
                provision: async () => runD1GlobalTableMigrationsOnce(binding, buildExec(binding), schema as unknown as D1CtxDbOptions["schema"]),
                schema,
            });

            if (owned) {
                auth ??= owned;
                authOptions ??= resolvedOptions;

                return;
            }
`
        : "";

/**
 * Emit `_generated/app.ts` — a fluent, feature-specialized worker-composition
 * builder. Only the methods for capabilities THIS app uses are emitted, so the
 * builder's type surface (IntelliSense) lists exactly what can be configured.
 *
 * Each capability declaration is fanned into BOTH runtime surfaces: the DO-side
 * `createShardDO(...)` factory that backs `ctx.*`, and the worker-side
 * `createWorker(...)` options that back the studio/admin endpoints — so storage
 * / scheduler / global are declared once instead of twice. The builder is pure
 * sugar over the public `createWorker` / `createShardDO`; both stay usable.
 *
 * Lives in generated code (not `@lunora/runtime`, which is dependency-free) so
 * it can import the add-on packages the app installed (`@lunora/auth`,
 * `@lunora/storage`, …) directly.
 */

/**
 * Why the auth request instance is constructed before `ensureMigrated` (the
 * emitted comment is deliberately short — it ships into every user's generated
 * tree, where a description of another package's internals would rot unnoticed).
 *
 * `ensureMigrated` finishes by calling better-auth's
 * `invalidateSchemaChecks(database)`. That call is a NO-OP until something has
 * registered a schema check for the binding: it reads a `WeakMap` entry only
 * `createSchemaCheck` writes, and returns silently when there is none.
 *
 * The adapter-backed request instance is the only thing that registers one
 * (`@lunora/auth`'s `withAuthSchemaCheck`, keyed on the raw D1 binding — the same
 * object `ensureMigrated` invalidates). Building it AFTER the migration therefore
 * left that invalidation inert: a mismatch verdict observed against the
 * pre-migration schema stayed cached for the life of the isolate even though the
 * migration had just fixed it.
 *
 * The cost of the reorder is one pre-migration introspection sweep, and the
 * `console.error` better-auth's eager check logs on a first boot against an
 * unmigrated database. That is noise on a healthy cold start, not a fault.
 *
 * Verified against better-auth 1.7.3; `@better-auth/core/db/internal` is an
 * internal subpath, so re-check on a minor bump.
 */
/** The named databases the app wires, and the one predicate every emitter asks about them: nothing without D1 `.global()` tables. */
const resolveGlobalDatabases = (rawOptions: EmitAppOptions): Pick<ResolvedAppOptions, "globalDatabases" | "hasNamedGlobalDatabases"> => {
    const globalDatabases = rawOptions.hasGlobal ? (rawOptions.globalDatabases ?? []) : [];

    return { globalDatabases, hasNamedGlobalDatabases: globalDatabases.length > 0 };
};

const emitApp = (rawOptions: EmitAppOptions): string => {
    // `hasVectors` arrives as the platform gate's VERDICT and is consumed as
    // "emit `.vectors()`" — the AND with the app's own declaration happens once,
    // here, exactly as `emitServer` and `emitShard` make it against their
    // `schema`. Normalising up front keeps the three emitters on one convention
    // instead of leaving the conjunction to whichever call site remembered to
    // make it. The `vectors` usage flag (an `@lunora/bindings/vectors` import)
    // does not decide the method — no `appMethod` hangs off that row.
    const hasVectors = (rawOptions.hasVectors ?? true) && (rawOptions.vectorIndexCount ?? 0) > 0;
    const options: ResolvedAppOptions = { ...rawOptions, ...resolveGlobalDatabases(rawOptions), hasVectors };
    const { hasAuth } = options;

    const declarationBlocks = buildDeclarationBlocks(options);
    const workerOptionLines = buildWorkerOptionLines(options);

    // The auth lazy-init dance is woven through `build()` and `buildWorkerOptions`.
    const authState = hasAuth
        ? `        let auth: LunoraAuth | null = null;\n        // The options awaited by the init: every instance of the init and the worker options below read this one.\n        let authOptions: LunoraAuthOptions | null = null;\n        let authInitialised = false;\n        // One memo per env for THIS assembled worker: every worker it builds reuses it, but a second\n        // \`assemble()\` has its own auth closure and must not share.\n        const identityMemos: IdentityMemoStore = new WeakMap();\n`
        : "";
    const schemaAuthBlock = buildSchemaAuthBlock(options);
    const authStorageCheck = buildAuthStorageCheck(options);
    const migrateSettings = buildMigrateSettings(options);
    const ensureAuthBlock = hasAuth
        ? `
        const initAuth = async (env: Env): Promise<void> => {
            if (!this.authDeclaration) {
                return;
            }

            // Awaited once per init: the instances below and the worker options read this one object.
            // \`authOptions\` is set only once the init has produced what the worker reads, so an event that
            // builds the worker before then sees none.
            const resolvedOptions = await this.authDeclaration.options(env);

            // DO-backed mode builds no instance here: better-auth runs inside the
            // object, which materialises its own schema (the Kysely migrator below is
            // dialect-bound and cannot target DO storage).
            if (this.authDeclaration.namespace) {
                authOptions ??= resolvedOptions;

                return;
            }

            // One object per env (its own \`d1\`, else the \`.global()\` binding): the ownership check, the
            // provisioning scope and the adapter all see the same database.
            const authBinding = this.resolveAuthD1(env);

            if (!authBinding) {
                throw new Error("${buildNoAuthBindingMessage(options)}");
            }
${schemaAuthBlock}
            // Apply the better-auth schema lazily on first request (raw-D1 Kysely
            // migrator). For production run the migrate command ahead of deploy.
            // The migration instance takes the RAW binding: better-auth migrates
            // only through Kysely and rejects the adapter the request instance uses.
            //
            // CONSTRUCTED BEFORE THE MIGRATION, ASSIGNED AFTER IT. Both halves matter:
            // building it first gives \`ensureMigrated\`'s schema-check invalidation a
            // registered check to invalidate, and assigning it only afterwards keeps a
            // concurrent request from serving \`/api/auth/*\` against tables the
            // migrator has not created yet. See \`emit-app.ts\` in @lunora/codegen for
            // the full reasoning.
            //
            // On a first boot against an unmigrated database this means better-auth's
            // eager schema check runs BEFORE the migration, so one
            // "the auth tables do not match…" line on a cold start is expected.
            const { createAuth, lunoraD1Adapter } = (await loadDeferredModules()).auth;
            const requestAuth = createAuth({ ...resolvedOptions, database: lunoraD1Adapter(authBinding as never) });

            // Loaded on first request, not at module evaluation: the migrator pulls in kysely and
            // the better-auth migrator, which would otherwise sit in the worker startup closure.
            const { createMigrationAuth, ensureMigrated } = await import("@lunora/auth/migrate");
            await ensureMigrated(createMigrationAuth({ ...resolvedOptions, database: authBinding as never }), ${migrateSettings});

            auth ??= requestAuth;
            authOptions ??= resolvedOptions;
        };

        // NOT single-flighted on a promise. On Workers a promise can only settle inside the request
        // that created it: a first request cancelled mid cold start (a client disconnecting) would
        // leave a shared promise unsettled, and every later request in the isolate would then fail
        // awaiting it ("This promise was created by a request that has since ended"). So each request
        // that finds auth not yet initialised runs its own init, and only a finished one is
        // remembered. Concurrent cold starts are safe: \`ensureMigrated\` recovers when another run wins
        // the race to create a table or index, and the first instance to finish is the one every
        // reader sees (\`??=\` above). A failure is not remembered, so the next call retries.
        const ensureAuth = async (env: Env): Promise<void> => {
            if (authInitialised) {
                return;
            }

            try {
                await initAuth(env);
            } catch (error) {
                // Another concurrent request's init finished: this one's failure (a transient database error) is moot.
                if (authInitialised) {
                    return;
                }

                throw error;
            }

            authInitialised = true;
        };

        // For host-owned events (cron, queue, mail), which must not go down with auth. The failure is
        // logged each time: auth retries on the next event, and an isolate that only ever sees these
        // would otherwise repeat it with nothing saying why the admin and auth surfaces are missing.
        const authReady = (env: Env): Promise<boolean> =>
            ensureAuth(env).then(
                () => true,
                (error: unknown) => {
                    console.error("[lunora] auth failed to initialise; this event runs without auth:", error);

                    return false;
                },
            );
`
        : "";
    const { asyncIfDeferred, deferredArgument, deferredParameter, loadDeferredLine } = deferredWiring(options);
    // Every entry point that can build the worker awaits auth first: the worker is built once per
    // isolate and reads the auth instance while building (\`authAdmin\`), so a cron or queue batch that
    // built it first would leave auth unset for every later request.
    const { ensureAuthCall, ensureRawAuthCall, eventWorker, eventWorkerLine } = eventWorkerWiring(hasAuth, deferredArgument);
    const getAuthArgument = `${hasAuth ? `() => auth, () => authOptions, identityMemos` : `() => null`}${deferredArgument}`;
    const getAuthParameter = `${hasAuth ? `currentAuth: () => LunoraAuth | null, getAuthOptions: () => LunoraAuthOptions | null, identityMemos: IdentityMemoStore` : `_getAuth: () => null`}${deferredParameter}`;
    const buildWorkerParameters = `env: Env${deferredParameter}`;

    // The underlying `LunoraWorker` factory. With a framework adapter present,
    // `.buildFrameworkWorker(host)` passes a host and composition routes through
    // `withFrameworkWorker` (the host serves everything but `/_lunora/*`);
    // otherwise it's a standalone `createWorker`.
    const buildWorkerLine = options.hasFramework
        ? `        const buildWorker = (${buildWorkerParameters}): LunoraWorker =>
            host ? withFrameworkWorker(${buildFrameworkHostLine(options)}, (hostEnv) => this.buildWorkerOptions(hostEnv as Env, ${getAuthArgument})) : createWorker(this.buildWorkerOptions(env, ${getAuthArgument}));`
        : `        const buildWorker = (${buildWorkerParameters}): LunoraWorker => createWorker(this.buildWorkerOptions(env, ${getAuthArgument}));`;
    const assembleParameter = options.hasFramework ? `host?: FrameworkHostHandler` : ``;

    const emailAgentsBlock = buildEmailAgentsBlock(options);

    // Public terminals: always `build()`; `.buildFrameworkWorker(host)` only when
    // a worker-composition framework adapter is a dependency.
    const buildTerminals = `    /** Materialise the standalone Cloudflare worker + \`ShardDO\` class. */
    public build(): ComposedApp {
        return this.assemble();
    }${
        options.hasFramework
            ? `

    /** Compose Lunora's realtime plane INTO a meta-framework's Cloudflare handler (SvelteKit/Astro/Nuxt). The framework \`host\` serves everything except the reserved \`/_lunora/*\` endpoints; pass the adapter-emitted worker (e.g. SvelteKit's \`_worker.js\`, Astro's \`handle\`). */
    public buildFrameworkWorker(host: FrameworkHostHandler): ComposedApp {
        return this.assemble(host);
    }`
            : ``
    }`;

    return `${GENERATED_HEADER}${buildImportLines(options).join("\n")}

/** Read a value off the per-request \`env\`. Returns \`undefined\` to leave the capability unconfigured (its \`ctx.*\`/admin surface stays a clear-error stub). */
type Selector<Env, T> = (env: Env) => T | undefined;

/** The generated \`createShardDO\` config — \`.observability()\`, \`.maxRelationKeys()\` and the long-tail \`.ai()\` / \`.kv()\` / … methods pass straight through to it. */
type ShardConfig = NonNullable<Parameters<typeof createShardDO>[0]>;
${buildSecurityHeadersConst(options)}${identityMemoStoreType(hasAuth)}${buildDeferredModules(options)}${
        options.jurisdiction
            ? `
// Module scope, so every isolate loading this script (the worker and each Durable
// Object class it exports) knows the schema's jurisdiction before a request runs.
// \`@lunora/mail\` reads it to pin its shard RPC like every other DO path.
declareAppJurisdiction(${toJsLiteral(options.jurisdiction)});
`
            : ""
    }
${declarationBlocks.join("\n\n")}${declarationBlocks.length > 0 ? "\n\n" : ""}/** The composed app: a Cloudflare module worker (\`fetch\` / \`scheduled\` / optional \`email\`) plus the \`ShardDO\` class binding. */
interface ComposedApp extends LunoraWorker {
    /** Cloudflare Email Routing entry — present only when \`.onEmail(...)\` was configured. */
    email?: (message: unknown, env: unknown, context: ExecutionContextLike) => Promise<void>;
    /** The generated shard Durable Object class — re-export it as a named export so wrangler can bind it. */
    ShardDO: ReturnType<typeof createShardDO>;${composedAuthType(hasAuth)}
}

/**
 * Fluent worker-composition builder. Records each capability declaration, then
 * \`.build()\` fans them into the DO-side \`createShardDO\` factory and the
 * worker-side \`createWorker\` options — constructing the worker lazily on the
 * first request so per-isolate singletons are built once.
 */
class AppBuilder<Env extends object> {
${buildFieldLines(options).join("\n")}

    private emailHandler?: (env: Env) => (message: unknown, env: unknown, context: ExecutionContextLike) => Promise<void>;

${buildMethodBlocks(options).join("\n\n")}

${buildTerminals}

    /** Build the shard DO + compose the worker (standalone or framework-hosted), wrapping the lazy per-isolate singletons + auth init. */
    private assemble(${assembleParameter}): ComposedApp {
${authStorageCheck}        const ShardDO = createShardDO({${buildShardFactoryBody(options)}});

        // Per-isolate singletons: the worker (and auth instance) are expensive to
        // build, so the first request constructs them and every later request on
        // the same isolate reuses them.
        let worker: LunoraWorker | null = null;
${authState}${ensureAuthBlock}
${buildWorkerLine}

        const composed: ComposedApp = {
            ShardDO,${composedAuthMember(hasAuth)}
            fetch: async (request: Request, rawEnv: unknown, context: ExecutionContextLike): Promise<Response> => {
                const env = rawEnv as Env;${loadDeferredLine}${ensureAuthCall}
                worker ??= buildWorker(env${deferredArgument});

                return worker.fetch(request, rawEnv, context);
            },
            scheduled: async (controller: ScheduledControllerLike, rawEnv: unknown, context: ExecutionContextLike): Promise<void> => {${loadDeferredLine}${eventWorkerLine}

                return ${eventWorker}.scheduled(controller, rawEnv, context);
            },
            serverQuery: ${asyncIfDeferred}(request, rawEnv, reference, args, options) => {${loadDeferredLine}${ensureRawAuthCall}
                worker ??= buildWorker(rawEnv as Env${deferredArgument});

                return worker.serverQuery(request, rawEnv, reference, args, options);
            },${
                // Emitted for a framework-hosted app even with no push queues of its
                // own: `withFrameworkWorker` hands the FRAMEWORK host's `queue` back
                // out of the composed worker, and without this key wrangler never sees
                // it. On workerd a consumer that returns without throwing implicitly
                // acks, so the host's messages were not merely unprocessed — they were
                // acked and destroyed.
                options.hasQueue || options.hasFramework
                    ? `
            queue: async (batch: unknown, rawEnv: unknown, context: ExecutionContextLike): Promise<void> => {${loadDeferredLine}${eventWorkerLine}

                return ${eventWorker}.queue?.(batch, rawEnv, context);
            },`
                    : ""
            }
        };

${emailAgentsBlock}        if (this.emailHandler) {
            const handler = this.emailHandler;

            composed.email = (message, rawEnv, context) => handler(rawEnv as Env)(message, rawEnv, context);
        }
${
    options.hasFramework
        ? `
        // A framework host may export its own \`email\` (Nitro's \`cloudflare-module\`
        // does). Nothing in Lunora serves one, so when the app registered no handler
        // of its own the host's is the only one there is — forward to it rather than
        // dropping the entry.
        if (!composed.email && host && typeof host === "object" && typeof host.email === "function") {
            composed.email = ${asyncIfDeferred}(message, rawEnv, context) => {${loadDeferredLine}${eventWorkerLine}

                return ${eventWorker}.email?.(message, rawEnv, context) ?? Promise.resolve();
            };
        }
`
        : ""
}
        return composed;
    }
${buildSchedulerHelper(options)}${buildD1Helpers(options)}${buildGlobalWriterMethod(options)}${buildStorageHelpers(options.hasStorage)}
    /** Fan the recorded declarations into the worker-side \`createWorker\` options. */
    private buildWorkerOptions(env: Env, ${getAuthParameter}): WorkerOptions {
        const options: WorkerOptions = {
${buildBaseWorkerOptions(options).join("\n")}
        };

        const adminToken = this.adminToken?.(env);

        if (adminToken !== undefined) {
            options.adminToken = adminToken;
        }

${workerOptionLines.join("\n\n")}${workerOptionLines.length > 0 ? "\n\n" : ""}        for (const fn of this.extendFns) {
            Object.assign(options, fn(env, { ...options }));
        }
${
    options.securityHeaders === undefined
        ? ""
        : `
        // \`security.headers\` from lunora.config, unless code set its own. After \`.extend()\`, whose shallow
        // assign would otherwise drop it when an extension sets only \`security.cors\`.
        if (options.security?.headers === undefined) {
            options.security = { ...options.security, headers: LUNORA_SECURITY_HEADERS };
        }
`
}
        return options;
    }
}
${buildGlobalHelpers(options.hasGlobal, options.hasNamedGlobalDatabases)}
/**
 * Shape of the project's root \`lunora.config.*\`.
 *
 * Declared HERE, not in a package, so the \`app\` hook is typed against THIS
 * project's builder with no annotation to keep in step — and so the config file
 * needs only a type-only import, which is erased. That matters: the hook is
 * bundled into the worker, and a runtime import in that file ships with it.
 */
interface LunoraConfig<Env extends object = object> {
    /** Codegen's static advisor. \`minSeverity\` is the lowest level it reports and writes into \`_generated/shard.ts\`; an \`"error"\` is never dropped, so the gate that fails codegen stays on. \`accept\` demotes a reviewed finding to INFO when its rule, file, export and \`level\` (the level the reviewer saw, \`error\` when left out) all match, and \`table\` once a procedure has the finding for more than one table. A literal, for the same reason as \`target\`. */
    advisor?: { accept?: ReadonlyArray<{ exportName: string; file: string; level?: "error" | "info" | "warn"; reason: string; rule: string; table?: string }>; minSeverity?: "error" | "info" | "warn" };
    /** Receives this project's \`defineApp()\` builder and returns it — where a Vite-first app makes the builder calls its generated entry cannot derive. */
    app?: (app: AppBuilder<Env>) => AppBuilder<Env>;
    /** Codegen settings. \`exclude\` adds globs (relative to \`lunora/\`, e.g. \`"seed/**"\`) to skip on top of the built-in test-file patterns. \`lazyFunctions: true\` emits the per-module lazy function registry for every command and bundler plugin that generates or checks \`_generated/\`. Literals, for the same reason as \`target\`. */
    codegen?: { exclude?: string[]; lazyFunctions?: boolean };
    /** Host the shard, scheduler and shard registry in ONE Durable Object class (\`merge: true\`, plan 462) — before the first deploy only. A literal, for the same reason as \`target\`. */
    durableObjects?: { merge?: boolean };
    /** Secrets the app declares. \`optional\` names keys that are empty on purpose (a rotation key): \`lunora doctor\` and the deploy gate treat an empty value as set, not as an unfilled placeholder. A \`# lunora:optional\` comment above the key in \`.dev.vars.example\` says the same. Literals, for the same reason as \`target\`. */
    env?: { optional?: string[] };
    /** Apps that may call this one over a service binding, keyed by app id (each \`true\`). A request carrying a valid signed call token from a listed app is served with \`ctx.caller\` set to that app and no user; a token from any other app, or one that does not verify, is refused. Needs \`LUNORA_SERVICE_CALLER_KEYS\` (the callers' public keys). Literals, for the same reason as \`target\`. */
    incomingCalls?: Record<string, true | Record<string, never>>;
    /** Opt into remote-binding dev without \`--remote\` or \`LUNORA_REMOTE\` on every run. A literal, for the same reason as \`target\`. */
    remote?: boolean;
    /** This app's id in a service call token (the \`iss\` of calls it makes, the \`aud\` of calls it receives); the same in every environment. Defaults to the \`name\` in its wrangler config. A literal, for the same reason as \`target\`. */
    serviceApp?: string;
    /** Sibling Workers the app calls through service bindings — key → its folder and, for RPC, the exported \`WorkerEntrypoint\` class (\`rpc: false\` binds that class but calls it with plain \`fetch\`, without importing the service's sources). Setting \`identity\` to \`true\` (or to an object of \`audience\` and \`forwardHeaders\`) signs every call with this app's id and drops the end user's credentials first; not for an RPC entrypoint. Becomes \`ctx.services.<key>\` in actions, a wrangler \`services[]\` entry, one \`lunora dev\` session and a services-first \`lunora deploy\`. Literals, for the same reason as \`target\`. */
    services?: Record<string, { dir: string; entrypoint?: string; identity?: true | { audience?: string; forwardHeaders?: string[] }; rpc?: false }>;
    /** Baseline security headers for the Worker AND the static assets' generated \`_headers\` (\`crossOriginOpenerPolicy\`, \`frameAncestors\`, \`csp\`, …; \`false\` omits a header, \`headers: false\` all of them). A \`security.headers\` set in code wins. Literals, for the same reason as \`target\`. */
    security?: { headers?: SecurityOptions["headers"] };
    /** Studio settings. \`companion: true\` emits the companion Worker that serves the advisor procedure list to a hosted Studio, bound to the app as \`ADVISOR_COMPANION\`. A literal, for the same reason as \`target\`. */
    studio?: { companion?: boolean };
    /** Deploy target id — \`lunora deploy\`/\`verify\` read it when no \`--target\` is passed. Must be a literal: \`runCodegen\` resolves it synchronously by PARSING this file, so a computed value is not seen — \`lunora verify\` reports \`platform_unreadable_target\` rather than defaulting in silence. */
    target?: string;
}

/**
 * Start composing the app. Chain the capability methods, then \`.build()\`.
 *
 * \`Env\` is constrained to \`object\`, not \`Record<string, unknown>\`: an \`interface Env\`
 * — which is what wrangler's generated \`worker-configuration.d.ts\` gives you, and
 * what any app with its own bindings declares — is NOT assignable to an index
 * signature, so the stricter bound forced every real app to write
 * \`type AppEnv = Env & Record<string, unknown>\`. The builder only ever reads \`env\`
 * through the selectors you pass it, so the looser bound costs nothing.
 */
const defineApp = <Env extends object>(): AppBuilder<Env> => new AppBuilder<Env>();

export { AppBuilder, defineApp${options.securityHeaders === undefined ? "" : ", LUNORA_SECURITY_HEADERS"} };
export type { ${buildExportedTypes(options)} };
`;
};

export { emitApp, emitAuthModule };
export type { EmitAppOptions } from "./emit/app-helpers";
