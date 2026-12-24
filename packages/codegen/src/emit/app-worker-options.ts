import type { TableIR } from "../ir";
import toJsLiteral from "../js-literal";
import type { ResolvedAppOptions } from "./app-helpers";
import { hasLiveStreamMounts, hasShardedTables } from "./app-helpers";
import { assertIdentifier, IMPORT_PATH_RE, jurisdictionLiteral } from "./shared";

/** The declared claim names as a TS array literal, or `undefined` when the app declares none. */
const authClaimsLiteral = (options: ResolvedAppOptions): string | undefined =>
    options.authClaims === undefined || options.authClaims.length === 0 ? undefined : toJsLiteral(options.authClaims);

/** The trailing `, [...]` argument for the D1 `resolveSessionIdentity` call, or empty when the app declares none. */
const d1ClaimsArgument = (options: ResolvedAppOptions): string => {
    const literal = authClaimsLiteral(options);

    return literal === undefined ? "" : `, ${literal}`;
};

/** The `claims:` line of the object-route wiring, or empty when the app declares none. */
const doAuthClaimsLine = (options: ResolvedAppOptions): string => {
    const literal = authClaimsLiteral(options);

    return literal === undefined
        ? ""
        : `
                claims: ${literal},`;
};

/**
 * The schema's jurisdiction, pinned onto the DO-backed auth object: it holds
 * users, sessions, and credentials, so it must live where every other DO does.
 * Only once the move is acknowledged — see `EmitAppOptions.jurisdictionPinsAuth`.
 */
const doAuthJurisdictionLine = (options: ResolvedAppOptions): string =>
    options.jurisdiction && options.jurisdictionPinsAuth === true
        ? `
                // The schema's jurisdiction pins the auth object like every other DO. \`env\` lets
                // the local runtime, which cannot pin, tell development from a deployed worker
                // (spread, so an older \`@lunora/auth\` without the option still typechecks).
                ...{ env },
                jurisdiction: ${toJsLiteral(options.jurisdiction)},`
        : "";

/** A table's IR shard mode as a runtime `ShardingInfo` literal. */
const shardingLiteral = (shardMode: TableIR["shardMode"]): string =>
    typeof shardMode === "string" ? `{ mode: { kind: ${toJsLiteral(shardMode)} } }` : `{ mode: { field: ${toJsLiteral(shardMode.field)}, kind: "shardBy" } }`;

/**
 * The worker's view of the schema's tables: the literal table map behind
 * `listSchemaTables` / `resolveTableSharding`, and — for a schema with
 * `.shardBy()` tables — the coordinator over the declared shard registry.
 */
const buildTableShardingLines = (options: ResolvedAppOptions): string[] => [
    // Export's answer to "every table". Shard discovery unions each named table's
    // live shard keys, so an export that names none discovers none — which is how
    // `lunora export` with no `--tables`, and the scheduled backup with
    // `backupTables` omitted, used to write a file holding only `.global()` rows.
    // The same map answers `resolveTableSharding`: without it every import row
    // routes to the default shard, and the worker's default shard registry cannot
    // tell a `.shardBy()` table (which it must refuse) from a root one (which it
    // can serve). Emitted for every app (a literal, so it needs no `schema`
    // import) and skipped only for an empty schema.
    ...(options.tables.length > 0
        ? [
              `        const tableSharding = new Map<string, ShardingInfo>([
${options.tables.map((table) => `            [${toJsLiteral(table.name)}, ${shardingLiteral(table.shardMode)}],`).join("\n")}
        ]);

        options.listSchemaTables = () => [...tableSharding.keys()];
        options.resolveTableSharding = (table) => tableSharding.get(table);`,
          ]
        : []),
    // A declared registry replaces the worker's default one, which refuses every
    // `.shardBy()` table because it cannot know which shard keys hold rows.
    ...(hasShardedTables(options)
        ? [
              `        const shardRegistry = this.shardRegistrySelector?.(env);

        if (shardRegistry) {
            options.queryCoordinator = createQueryCoordinator({ registry: createDynamicShardRegistry({ jurisdiction: ${jurisdictionLiteral(options.jurisdiction)}, env, namespace: shardRegistry }) });
        }`,
          ]
        : []),
];

/**
 * The admin revocation store, when the builder was given one. Emitted for every
 * app: named admin tokens are a runtime feature, so no schema signal gates it.
 * Without it the worker refuses to create a named token and refuses any that exist.
 */
const ADMIN_REVOCATIONS_LINES = [
    `        const adminRevocations = this.adminRevocationsSelector?.(env);

        if (adminRevocations) {
            options.adminRevocations = adminRevocations;
        }`,
];

/**
 * One `liveStreamRouter` mount per declared stream, as the lines of an array literal. Each stream's module loads on its
 * first request, so a worker starts without evaluating the live modules.
 */
const liveStreamMountEntries = (options: ResolvedAppOptions): string[] =>
    (options.liveStreamDeclarations ?? []).map((stream) => {
        assertIdentifier(stream.exportName, "live stream export name");

        if (!IMPORT_PATH_RE.test(stream.filePath)) {
            throw new Error(`@lunora/codegen: live stream file path is not safe to import: ${JSON.stringify(stream.filePath)}`);
        }

        return `                { id: ${toJsLiteral(stream.id)}, load: () => import("../${stream.filePath}.js").then((m) => m.${stream.exportName}) },`;
    });

/**
 * The worker's `httpRouter`. With live streams to mount, the router serves each declared stream's connect and control
 * routes and hands every other request to the app's own router. A framework host ignores this key and composes its
 * own router, so {@link buildFrameworkHostLine} wraps the host instead.
 */
const buildHttpRouterLines = (options: ResolvedAppOptions): string[] => {
    if (!hasLiveStreamMounts(options)) {
        return [`            ...(this.httpRouterApp ? { httpRouter: this.httpRouterApp } : {}),`];
    }

    return [`            httpRouter: liveStreamRouter([`, ...liveStreamMountEntries(options), `            ], this.httpRouterApp),`];
};

/**
 * The `"METHOD path"` keys of the declared stream routes, so the runtime dispatches them ahead of the app's explicit
 * `.route()` entries. The paths are the ones `@lunora/server` derives from each stream's `id`.
 */
const buildLiveStreamRouteLines = (options: ResolvedAppOptions): string[] =>
    hasLiveStreamMounts(options)
        ? [
              `            liveStreamRoutes: [`,
              ...(options.liveStreamDeclarations ?? []).flatMap((stream) => [
                  `                ${toJsLiteral(`GET /live/${stream.id}/connect`)},`,
                  `                ${toJsLiteral(`POST /live/${stream.id}/control`)},`,
              ]),
              `            ],`,
          ]
        : [];

/**
 * The router a framework host is composed with, as an expression. The live-stream routes come first, so `/live/...`
 * reaches the worker before the host's own handler sees it. Without live streams the host is used as it is.
 */
const buildFrameworkHostLine = (options: ResolvedAppOptions): string =>
    hasLiveStreamMounts(options) ? `liveStreamRouter([\n${liveStreamMountEntries(options).join("\n")}\n            ], host)` : "host";

/**
 * Agent workflow class names: a scheduled job that starts one has its run shard stamped
 * from the signed scheduler record, never from the job's args. An app with no agents still
 * declares its empty list, so its plain scheduled workflows keep their args; an undeclared
 * list would strip their `shardKey` as if any of them could be an agent run.
 */
const buildAgentWorkflowLines = (options: ResolvedAppOptions): string[] =>
    options.agentWorkflows === undefined ? [] : [`        options.agentWorkflows = ${toJsLiteral(options.agentWorkflows)};`];

/** The Cloudflare Access wiring of `buildWorkerOptions`: the resolver, and the get-session probe in front of any auth handler. */
const buildAccessWorkerLines = (options: ResolvedAppOptions): string[] =>
    // Cloudflare Access — runs AFTER the auth block so it can compose ahead of
    // the better-auth resolver rather than clobber it. With `.auth()` present,
    // a request carrying a verified Access JWT is authenticated by Access and
    // everyone else falls through to the app session; without it, Access is the
    // sole resolver.
    options.hasAccess
        ? [
              `        if (this.accessSelector) {
            const accessResolver = memoizeIdentityPerRequest(createAccessResolver(this.accessSelector(env)));
${
    options.hasAuth
        ? `            const fallback = options.resolveIdentity;

            options.resolveIdentity = fallback ? composeResolvers(accessResolver, fallback) : accessResolver;`
        : "            options.resolveIdentity = accessResolver;"
}
            // Answers the browser's \`/api/auth/get-session\` probe: a better-auth session first, then the Access identity.
            // Anything else under the auth base path is the previous handler's, or the app's when there is none.
            const previousAuthHandler = options.authHandler;
            options.authHandler = async (request, context) =>
                answerSession(request, accessResolver, env, context, await previousAuthHandler?.(request, context));
        }`,
          ]
        : [];

/** The per-capability blocks of `buildWorkerOptions` (the worker-side fan-out). */

/** The six admin planes' wiring: each routes by table when the schema names more than one database, or reads the one binding. */
const GLOBAL_PLANE_CALLS = {
    named: {
        applyGlobals: 'refuseGlobalPlane("point-in-time apply")',
        exportGlobals: "createRoutedGlobalExporter(globalSchema, execs)",
        globalIntrospector: "createRoutedGlobalIntrospector(globalSchema, execs)",
        importGlobals: "createRoutedGlobalImporter(globalSchema, execs, this.cdcEnabled)",
        importGlobalsStaging: "createRoutedGlobalImportStaging(globalSchema, execs, this.cdcEnabled)",
        syncGlobals: 'refuseGlobalPlane("changelog sync")',
    },
    single: {
        applyGlobals: "buildGlobalCdcApplier(database, this.cdcEnabled)",
        exportGlobals: "buildGlobalExporter(database)",
        globalIntrospector: "buildGlobalIntrospector(database)",
        importGlobals: "buildGlobalImporter(database, this.cdcEnabled)",
        importGlobalsStaging: "buildGlobalImportStaging(database, this.cdcEnabled)",
        syncGlobals: "buildGlobalCdcSync(database)",
    },
} as const;

/**
 * Every plane is assigned once, to the routed call or the single-binding one, never left unset: an unset plane fails
 * silently (an export that quietly omits a database, a sync that never sees its writes). The planes with one changelog
 * cursor answer \`GLOBAL_DATABASE_PLANE_UNSUPPORTED\` when the schema names more than one database.
 */
const globalPlane = (options: ResolvedAppOptions, plane: keyof typeof GLOBAL_PLANE_CALLS.single): string =>
    (options.hasNamedGlobalDatabases ? GLOBAL_PLANE_CALLS.named : GLOBAL_PLANE_CALLS.single)[plane];

/** The bindings the planes read: the one binding, or every database's with one \`D1Exec\` each (the metering and retry wrappers live in \`buildExec\`). */
const globalBindingLines = (options: ResolvedAppOptions): string =>
    options.hasNamedGlobalDatabases
        ? `const bindings = this.globalDatabaseBindings(env);
            const execs = Object.fromEntries(Object.entries(bindings).map(([name, binding]) => [name, buildExec(binding)]));
            const globalSchema = schema as unknown as D1CtxDbOptions["schema"];
            const database = bindings["default"];`
        : "const database = this.resolveGlobalD1(env);";

/** The scheduler binding, and the per-shard instance name when the app declares scheduler instances. */
const schedulerLines = (options: ResolvedAppOptions): string[] =>
    options.hasScheduler
        ? [
              `        if (this.schedulerDeclaration) {
            options.schedulerDO = this.schedulerDeclaration.namespace(env);${
                options.hasSchedulerInstances === false
                    ? ""
                    : `

            if (this.schedulerDeclaration.instanceName) {
                options.schedulerInstanceForShard = this.schedulerDeclaration.instanceName;
            }`
            }
        }`,
          ]
        : [];

const buildWorkerOptionLines = (options: ResolvedAppOptions): string[] => [
    ...buildTableShardingLines(options),
    ...(options.hasAdminRevocations === false ? [] : ADMIN_REVOCATIONS_LINES),
    // Only for an app that declares `incomingCalls`; without it the worker never reads a call token.
    ...(options.incomingCalls === undefined
        ? []
        : [`        options.incomingCalls = { accept: ${toJsLiteral(options.incomingCalls.accept)}, app: ${toJsLiteral(options.incomingCalls.app)} };`]),
    ...schedulerLines(options),
    ...(options.hasWorkflow
        ? [
              // Resolve the Workflows REST client from the request env so the studio's
              // \`/_lunora/admin/workflows*\` proxy can read instance/step state; returns
              // undefined (→ "not configured") until the CF account id + API token are set.
              `        options.workflowsClient = (workflowEnv) => {
            const source = workflowEnv as Record<string, unknown>;
            const accountId = source["CLOUDFLARE_ACCOUNT_ID"];
            const apiToken = source["CLOUDFLARE_API_TOKEN"];

            return typeof accountId === "string" && accountId !== "" && typeof apiToken === "string" && apiToken !== ""
                ? createWorkflowsRestClient({ accountId, apiToken })
                : undefined;
        };`,
          ]
        : []),
    ...(options.hasGlobal
        ? [
              `        if (this.globalDeclaration) {
            ${globalBindingLines(options)}

            if (database) {
                options.globalIntrospector = ${globalPlane(options, "globalIntrospector")};
                // \`importGlobals\` wires the admin bulk-import endpoint's global
                // plane: the rows \`resolveTableSharding\` classifies as \`.global()\`
                // land here, and without it they are reported, not written.
                options.importGlobals = ${globalPlane(options, "importGlobals")};
                options.importGlobalsStaging = ${globalPlane(options, "importGlobalsStaging")};
                // The importer above skips the write for a dry run, overwrites an
                // existing \`_id\` under \`onConflict: "replace"\`, and removes the row
                // an \`op: "delete"\` row names.
                options.importGlobalsSupportsDryRun = true;
                options.importGlobalsSupportsReplace = true;
                options.importGlobalsSupportsDelete = true;
                // The read/replay half of the same admin plane. Each one is the
                // only reason its endpoint can see the global storage plane at
                // all, and every one of them fails SILENTLY when unset — export
                // and \`lunora backup create\` answer 200 having written only
                // shard-local rows (an export→import round trip then restores
                // cleanly minus every global row), CDC sync answers with only
                // shard changes, and point-in-time apply reports
                // \`globalApplied: 0\`. Nothing here is project-specific either.
                options.exportGlobals = ${globalPlane(options, "exportGlobals")};
                options.syncGlobals = ${globalPlane(options, "syncGlobals")};
                options.applyGlobals = ${globalPlane(options, "applyGlobals")};
                // \`lunora migrate apply\` runs the generated SQL files against this binding, recording each in
                // \`__lunora_sql_migrations\`. A file runs once per stage, and nothing else runs it. The schema lets a
                // column a file adds be filled the way the runtime fills it, so its rows never read NULL.
                options.applySqlMigrations = (request) =>
                    applySqlMigrationFiles(database, request.files, { ...request, schema: schema as unknown as D1CtxDbOptions["schema"] });
            }
        }`,
          ]
        : []),
    // The Hyperdrive twin of the D1 admin plane above — same six options, same
    // reason each one exists. \`declaration.exec(env)\` is called inside every
    // request's closure, never hoisted: a Postgres/MySQL socket opened while
    // serving one request cannot do I/O for another on Workers.
    ...(options.hasHyperdriveGlobal
        ? [
              `        const hyperdriveDeclaration = this.hyperdriveGlobalDeclaration;

        if (hyperdriveDeclaration) {
            const engine = hyperdriveDeclaration.engine;
            const hyperdriveSchema = schema as unknown as SqlCtxDbOptions["schema"];
            const exec = (): SqlExec => hyperdriveDeclaration.exec(env);
            const cdc = this.cdcEnabled;

            options.globalIntrospector = {
                facetColumn: (request) => createHyperdriveGlobalIntrospector(engine, exec(), hyperdriveSchema).facetColumn(request),
                listTables: () => createHyperdriveGlobalIntrospector(engine, exec(), hyperdriveSchema).listTables(),
                readTablePage: (request) => createHyperdriveGlobalIntrospector(engine, exec(), hyperdriveSchema).readTablePage(request),
            };
            options.importGlobals = (request) =>
                importHyperdriveGlobalRows({
                    cdc,
                    dryRun: request.dryRun === true,
                    engine,
                    exec: exec(),
                    onConflict: request.onConflict ?? "skip",
                    rows: request.rows,
                    schema: hyperdriveSchema,
                    ...(request.startLine === undefined ? {} : { startLine: request.startLine }),
                });
            options.importGlobalsSupportsDryRun = true;
            options.importGlobalsSupportsReplace = true;
            options.importGlobalsSupportsDelete = true;
            options.exportGlobals = (request) => exportHyperdriveGlobalRows({ engine, exec: exec(), schema: hyperdriveSchema, tables: request.tables });
            options.syncGlobals = async (request) => {
                const page = await readHyperdriveGlobalCdc(engine, exec(), request);

                // \`as unknown as\`: \`CdcChange\` is an interface, which carries no implicit index signature.
                return { changes: page.changes as unknown as ReadonlyArray<Record<string, unknown>>, cursor: page.cursor };
            };
            options.applyGlobals = (request) =>
                applyHyperdriveGlobalCdc({
                    cdc,
                    changes: request.changes as unknown as Parameters<typeof applyHyperdriveGlobalCdc>[0]["changes"],
                    engine,
                    exec: exec(),
                    schema: hyperdriveSchema,
                });
        }`,
          ]
        : []),
    ...(options.hasStorage
        ? [
              // The admin ops back the studio file browser; \`storage\` is the
              // app-facing capability, and is what gives an HTTP action a
              // \`ctx.storage\` without a hop through a scheduled action.
              `        if (this.storageDeclaration) {
            Object.assign(options, this.buildStorageAdmin(env));
            options.storage = (rawEnv: unknown, origin?: string) => this.resolveStorage(rawEnv as Env, origin);
        }`,
          ]
        : []),
    // The studio's KV browser is wired zero-config: `createKvIntrospectorFromEnv`
    // scans `env` for every bound Workers KV namespace, so each `kv_namespaces`
    // entry in wrangler.jsonc appears under its binding name (any name, any count)
    // with no manual `createKvIntrospector` call. A deployment with no KV binding
    // yields an empty namespace list rather than crashing.
    ...(options.hasKvIntrospector ? [`        options.kvIntrospector = createKvIntrospectorFromEnv(env);`] : []),
    // The studio's Vectorize browser, on the SAME flag that emits the `.vectors()`
    // builder and that `studioFeatures.vectors` gates the nav tab on — so a visible
    // Vectors tab always has a working backend, never the reverse. Without this the
    // page and the home-screen "Vectorize Indexes" card both call
    // `/_lunora/admin/vector/indexes` and get 400 `VECTORS_NOT_CONFIGURED`.
    //
    // The index map is the app's OWN `.vectors(...)` selector — the same
    // `name → binding` mapping the DO uses — rather than a re-scan of `env`, so an
    // arbitrary binding name resolves to its logical index without guessing.
    // Embedders live on the schema's `.vectorize()` options and are not reachable
    // from here, so `queryIndex` is withheld and similarity search reports
    // `VECTOR_QUERY_UNSUPPORTED`; listing indexes and their live stats works.
    ...(options.hasVectors
        ? [
              `        if (this.shardExtras.vectors) {
            options.vectorIntrospector = createVectorAdminIntrospector({
                indexes: this.shardExtras.vectors(env as unknown as Record<string, unknown>),
                registry: LUNORA_VECTOR_INDEXES,
            });
        } else {
            // Emitted only when the schema declares an index, so reaching here
            // means the app declared one and never bound it. The studio's
            // Vectors tab is on (its flag is the same index count) and every
            // request to it would answer VECTORS_NOT_CONFIGURED, while
            // \`ctx.vectors\` is the throwing stub — so this is already broken,
            // just later and less legibly. Same shape as \`.auth()\`'s guards.
            throw new Error(
                ".vectors(): the schema declares vector index(es) but no binding map was chained. Pass \`.vectors((env) => ({ <indexName>: env.<BINDING> }))\` so \`ctx.vectors\` resolves and the studio's Vectors tab can list them.",
            );
        }`,
          ]
        : []),
    // The studio's Notifications page reads the app's registered `@lunora/notify`
    // device subscriptions through the SAME store the handlers register into. The
    // store is built from `env` via `lunora/notify.ts`'s `defineNotify({ store })`;
    // when no `store` is configured (the in-memory default), the gated
    // `__lunora_admin__:listPushSubscriptions` RPC returns an empty device list.
    // The `env` cast is load-bearing: `defineApp`'s `Env` is bound to `object` (so a
    // wrangler-generated `interface Env` is accepted), while `defineNotify`'s `store`
    // factory takes `NotifyEnv` — an index signature an interface does not satisfy.
    // Without it every app with a `lunora/notify.ts` emits an app.ts that fails tsc.
    ...(options.hasNotify
        ? [
              `        if (notifyConfig.store) {
            options.notifySubscriptionStore = notifyConfig.store(env as Record<string, unknown>);
        }`,
          ]
        : []),
    // The studio's Logs → Archive feed is wired zero-config: when the operator sets
    // `LUNORA_LOG_ARCHIVE_TABLE` (the R2 Data Catalog table `pipelineLogSink` writes
    // to), the durable archive becomes readable; unset ⇒ `undefined` ⇒ the feed
    // reports "not configured". The R2 SQL credentials come from `R2_SQL_*` env vars.
    `        const logArchive = resolveLogArchiveFromEnv(env);

        if (logArchive !== undefined) {
            options.logArchive = logArchive;
        }`,
    ...(options.hasAuth
        ? [
              `        // Captured before the branch so the narrowing survives — reading
        // \`this.authDeclaration.namespace\` again below would be optional all over again.
        const authDeclaration = this.authDeclaration;
        const { apiKeyCredentialHeaders, authCanonicalEmailColumn, authCredentialColumns, authCredentialTableNames, authDiscoveryPathsFor, authTableNames, createAuthAdmin, createAuthAuditReader, createAuthAuditWriter, createDoAuthWiring, createSqlAuthDataPort, d1Executor, effectiveCookieCache, handleAuthDiscoveryRequest, handleAuthRequest, resolveSessionIdentity } = deferred.auth;
        const authNamespace = authDeclaration?.namespace;
        // One object per env, whether \`d1\` was declared or taken from \`.global()\`. Absent when the binding is missing from \`env\`:
        // the auth wiring is then left out, so an event-only worker still builds (\`initAuth\` reports the missing binding).
        const authD1Binding = authDeclaration && !authNamespace ? this.resolveAuthD1(env) : undefined;

        // The options the init awaited, \`null\` until it has finished (or when it failed); that leaves the auth wiring out for the event.
        const authOptions = getAuthOptions();
${
    options.hasGlobal
        ? `
        if (authDeclaration && !authNamespace) {
            options.globalAuthTables = deferred.auth.declaredAuthTables(schema, authOptions);
        }
`
        : ""
}
        if (authDeclaration && authNamespace && authOptions) {
            // DO-backed mode. The auth tables live inside the object and DO storage is
            // unreachable from here, so better-auth runs in there and this worker talks
            // to it. \`createDoAuthWiring\` is a tested function in \`@lunora/auth\` rather
            // than more emitted code: request-path logic in generated output can only be
            // typechecked, never unit-tested.
            const discoveryPaths = authDiscoveryPathsFor(authOptions);
            const internalSecret = authDeclaration.internalSecret?.(env);
            const namespace = authNamespace(env);
            const objectName = authDeclaration.objectName?.(env);
            const authWiring = createDoAuthWiring({
                // The OAuth discovery documents (an \`mcp()\` resource's metadata, the
                // issuer's) are derived here from the declared options, so the worker
                // forwards only those exact paths and no other probe reaches the object.
                // Memoised on the options object the init awaited: each worker built for a new
                // \`env\` runs this again.
                discoveryPaths,
                internalSecret,${doAuthJurisdictionLine(options)}${doAuthClaimsLine(options)}
                namespace,
                ...(objectName === undefined ? {} : { objectName }),
            });

            options.authHandler = authWiring.authHandler;
            options.authDiscoveryHandler = authWiring.discoveryHandler;
            options.resolveIdentity = authWiring.resolveIdentity;
            // The audit log lives in the object like every other auth table, so the feed
            // reads through it rather than querying D1.
            options.authAuditReader = authWiring.auditReader;
            // Set only once auth is pinned to a jurisdiction: copies the users left in the
            // un-pinned object across (\`__lunora_admin__:copyAuthToJurisdiction\`).
            options.authJurisdictionMove = authWiring.jurisdictionMove;
            // Every table of the object, for the admin export / import (\`$auth\`), so a
            // backup, restore or eject carries users and sessions with the app's data.
            options.authData = authWiring.dataPort;
            // \`authAdmin\` stays D1-only: its ~30 methods read the auth tables directly
            // from the worker, which DO storage does not allow. The studio's auth pages
            // therefore report "not configured" in this mode rather than silently
            // returning empty data.
        } else if (authDeclaration && !authNamespace && authD1Binding) {

            options.authHandler = (request) => {
                const auth = currentAuth();

                return auth ? handleAuthRequest(auth, request) : Promise.resolve(undefined);
            };
            // The OAuth discovery documents outside \`/api/auth\` (served only with an
            // \`mcp()\` or \`oauthProvider()\` plugin, and only after the app's own routes).
            options.authDiscoveryHandler = (request) => {
                const auth = currentAuth();

                return auth ? handleAuthDiscoveryRequest(auth, request) : Promise.resolve(undefined);
            };
            options.resolveIdentity = async (request) => {
                const auth = currentAuth();

                if (!auth) {
                    return null;
                }

                // \`resolveSessionIdentity\` is shared with the DO wiring, so both modes put
                // the same claims (role, expiry, profile, and the active organization and
                // team checked against membership) on the identity, and it is unit-tested
                // where this template cannot be.
                return resolveSessionIdentity(auth, (request as Request).headers${d1ClaimsArgument(options)});
            };
            const authInstance = currentAuth();

            if (authInstance) {
                options.authAdmin = createAuthAdmin(authInstance);
            }
            // One executor for both: the audit table's provisioning is memoised per executor object.
            const authAuditExecutor = d1Executor(authD1Binding as never);

            options.authAuditReader = createAuthAuditReader(authAuditExecutor);
            // \`authAdmin\` writes the auth tables directly, past the audit hook; its routes record through this,
            // with the hook's own retention and \`onRecord\`, found through the instance.
            options.authAuditWriter = createAuthAuditWriter(authAuditExecutor, authInstance);
            // better-auth's tables for the admin export / import (\`$auth\`). A table the
            // schema declares (\`authTables(...)\`) already travels as a \`.global()\` row.
            options.authData = authInstance
                ? createSqlAuthDataPort(
                      d1Executor(authD1Binding as never),
                      authTableNames(authInstance.options).filter((table) => options.resolveTableSharding?.(table) === undefined),
                      authCredentialTableNames(authInstance.options).filter((table) => options.resolveTableSharding?.(table) === undefined),
                      authCredentialColumns(authInstance.options),
                      authCanonicalEmailColumn(authInstance.options),
                  )
                : undefined;
        }

        // Both modes pay a session lookup per request (the auth object hop, or a D1
        // read), and the runtime resolves identity once per RPC and per fan-out leg.
        // Memoise per credential. The default window is the shorter of 60s and
        // better-auth's cookie-cache \`maxAge\`; \`LUNORA_IDENTITY_CACHE_MS\` overrides it, \`0\`
        // disables the cross-request cache, and an unknown API-key source disables it regardless.
        // The memoised \`getSession\` result may itself come from better-auth's cookie cache,
        // so the worst case is the two stacked: a revoked session or a changed role can
        // resolve for up to the memo window PLUS the cookie-cache \`maxAge\` (about 120s
        // with the presets).
        //
        // An app that switched the cookie cache OFF (the \`strict\` session preset) asked
        // for fast revocation, so its default is per-request memoisation only; the env var
        // still opts back in. Read from the declared options at runtime, the one place
        // the chosen policy is visible.
        //
        // Built once per \`env\` object and kept for this assembled worker: a framework-hosted
        // worker rebuilds these options on every request, and a fresh memo per build
        // would never hit. A different \`env\` object gets its own memo.
        if (options.resolveIdentity) {
            let memo = identityMemos.get(env);

            if (!memo) {
                // A wrangler var may be a JSON number (\`0\`) or a string. A blank string is
                // unset, not \`0\` (\`Number("")\` is 0); anything else non-numeric is unset too.
                const identityCacheRaw = (env as { LUNORA_IDENTITY_CACHE_MS?: unknown }).LUNORA_IDENTITY_CACHE_MS;
                let identityCacheMs = Number.NaN;

                if (typeof identityCacheRaw === "number") {
                    identityCacheMs = identityCacheRaw;
                } else if (typeof identityCacheRaw === "string" && identityCacheRaw.trim() !== "") {
                    identityCacheMs = Number(identityCacheRaw);
                }

                // Reading the policy must not make a scheduled, queue or serverQuery event fail to
                // construct, so a throw is caught rather than escaping.
                let defaultMs: number;
                // Every header an API key can arrive on, or \`undefined\` when the key source is not
                // known (a custom key getter, a plugin not built by the wrapper, options not readable).
                let keyHeaders: ReadonlyArray<string> | undefined;
                // \`null\` until auth init has finished: a cron or queue event can build the worker first.
                const declared = getAuthOptions();

                try {
                    keyHeaders = declared === null ? undefined : apiKeyCredentialHeaders(declared);
                    // The cache createAuth actually runs with, which an unset \`cookieCache\` alone does not say: with
                    // \`admin()\` it is off, and the memo must not hold a banned user's identity in its place.
                    const cookieCache = declared === null ? undefined : effectiveCookieCache(declared);
                    // better-auth's \`maxAge\` is in SECONDS; its own default is longer, so an unset one reads as 60.
                    const cookieCacheSeconds = typeof cookieCache?.maxAge === "number" && cookieCache.maxAge >= 0 ? cookieCache.maxAge : 60;

                    // A partial object without \`enabled: true\` has NO cookie cache, so the memo stays per-request there.
                    // Options the init never produced (it failed) have no policy to read: per-request, as when it is unreadable.
                    defaultMs = declared !== null && (cookieCache === undefined || cookieCache.enabled === true) ? Math.min(60_000, cookieCacheSeconds * 1000) : 0;
                } catch {
                    // The policy is unreadable. Fall back to PER-REQUEST memoisation, not the 60s
                    // window: a 60s cross-request cache would let a revoked session keep
                    // resolving for a minute, which is exactly what the \`strict\` preset turned
                    // off. Construction still does not fail, so the event still runs.
                    defaultMs = 0;
                }

                memo = memoizeIdentity(options.resolveIdentity, {
                    // better-auth resolves the session from ALL request headers, so the key
                    // must cover every header a supported plugin authenticates on: the
                    // session cookie and \`Authorization\` (bearer / jwt). API-key requests are never keyed (see below).
                    cacheKey: (request: Request) => {
                        // With \`enableSessionForAPIKeys\` a key resolves ahead of the cookie, so a key
                        // request keyed on its cookie would hand the key's owner to a cookie-only request
                        // and keep a deleted key resolving for the window. A key request is never memoised
                        // across requests; the lookup is one row read per call. An unknown key source
                        // never reaches here: its \`ttlMs\` is 0.
                        if (keyHeaders?.some((name) => request.headers.get(name) !== null)) {
                            return undefined;
                        }

                        const parts = ["authorization", "cookie"].map((name) => request.headers.get(name) ?? "");

                        if (parts.every((part) => part === "")) {
                            return undefined;
                        }

                        const key = parts.join("\\u0000");

                        // The map is bounded in ENTRIES, not in key size, so a client with one
                        // valid session could add a junk cookie per request and grow it without
                        // bound. Skip the cache for an oversized credential set rather than
                        // truncating the key, which could collide with a different credential and
                        // hand back the wrong identity.
                        return key.length > 4_096 ? undefined : key;
                    },
                    maxEntries: 2_000,
                    // An unknown key source is a correctness limit, not a latency choice, so
                    // \`LUNORA_IDENTITY_CACHE_MS\` cannot reopen the cross-request cache there.
                    ttlMs: keyHeaders === undefined ? 0 : Number.isFinite(identityCacheMs) && identityCacheMs >= 0 ? identityCacheMs : defaultMs,
                });

                // Not kept while the options are unavailable: that memo has no cache window, and would
                // stay that way for this env after auth recovers.
                if (declared !== null) {
                    identityMemos.set(env, memo);
                }
            }

            options.resolveIdentity = memo;
        }`,
          ]
        : []),
    ...buildAccessWorkerLines(options),
    ...buildAgentWorkflowLines(options),
    // Voice-enabled agents: map each export name to its `VOICE_*` Durable Object
    // namespace so the runtime serves `/_lunora/voice/<exportName>`. Read off
    // `env` structurally (the binding is provisioned by the config layer's
    // reconcile step, so it may not be on the generated `Env` type). Emitted only
    // when at least one agent opted into voice — voice-free output is unchanged.
    ...(options.voiceAgents && options.voiceAgents.length > 0
        ? [
              `        options.voiceAgents = {
${options.voiceAgents
    .map((agent) => `            ${toJsLiteral(agent.exportName)}: (env as Record<string, unknown>)[${toJsLiteral(agent.bindingName)}] as ShardNamespaceLike,`)
    .join("\n")}
        };`,
          ]
        : []),
];

/** The queue registry, as an expression: imported on the first batch under the lazy function registry. */
const queueRegistryExpression = (options: ResolvedAppOptions): string =>
    options.lazyFunctions === true ? `(await import("./queues.js")).LUNORA_QUEUE_REGISTRY` : "LUNORA_QUEUE_REGISTRY";

/** The dispatch options' `capture` + `env` lines, shared by the native consumer and the forwarded-batch handler. */
const queueCaptureLines = (options: ResolvedAppOptions): string[] => [
    `                    capture: shouldCaptureQueue(queueEnv as Record<string, unknown>)`,
    `                        ? createQueueCaptureSink(queueEnv as Record<string, unknown>, { jurisdiction: ${jurisdictionLiteral(options.jurisdiction)} })`,
    `                        : undefined,`,
    `                    env: queueEnv as Record<string, unknown>,`,
];

/**
 * The push-consumer handler backing the worker's `queue(batch, …)` entry:
 * routes each delivered batch to its `defineQueue` handler. Built from
 * `@lunora/queue` here (keeping the runtime decoupled) and wired only when the
 * app declares push queues in `lunora/queues.ts`. In a dev environment (or with
 * `LUNORA_QUEUE_CAPTURE`), every consumed message is recorded into the studio's
 * Queues log via the root shard's `recordQueueMessage` admin RPC.
 * `ctx.live.publish` reaches the handler only for an app that declares a live
 * stream the target serves: the runtime always offers the Worker's shard-forwarding
 * publisher as the fifth argument, and this forwards it only when `liveStreams` is set.
 * Otherwise the handler's `ctx.live` is absent, matching a target without live streams.
 * The same registry backs `queueHandler`, the forwarded-batch path of `POST /_lunora/queue`.
 */
const buildQueueConsumerLines = (options: ResolvedAppOptions): string[] => {
    if (!options.hasQueue) {
        return [];
    }

    const asyncPrefix = options.lazyFunctions === true ? "async " : "";

    return [
        // The runtime hands the handler the Worker's shard-forwarding publisher (fifth)
        // and the host's `ctx.run` fetch (sixth, `undefined` on Cloudflare).
        // Lazy: the registry statically imports every queue-declaring module, so it loads on the
        // first batch (all of them at once, cached by the module system) instead of at startup.
        `            queue: ${asyncPrefix}(batch: unknown, queueEnv: unknown, _context: ExecutionContextLike, trigger: TriggerTrace, ${options.liveStreams ? "queueLive" : "_live"}: Parameters<typeof dispatchQueueBatch>[2]["live"], queueFetch: Parameters<typeof dispatchQueueBatch>[2]["fetchImpl"]): Promise<void> =>`,
        `                dispatchQueueBatch(batch as Parameters<typeof dispatchQueueBatch>[0], ${queueRegistryExpression(options)}, {`,
        ...queueCaptureLines(options),
        // Set only while the deployment is paused: the consumer re-enqueues each
        // message instead of running it.
        `                    holdSeconds: trigger.holdSeconds,`,
        // The consumer's `ctx.run` joins the queue invocation's trace instead
        // of minting a fresh one per dispatched function.
        `                    traceparent: trigger.traceparent,`,
        `                    fetchImpl: queueFetch,`,
        ...(options.liveStreams ? [`                    live: queueLive,`] : []),
        `                }),`,
        // A Workers-for-Platforms tenant cannot be a queue consumer: the platform drains its
        // queues and forwards each batch to `POST /_lunora/queue`, which answers 400 without this.
        `            queueHandler: ${asyncPrefix}(forwarded: Parameters<typeof dispatchForwardedQueueBatch>[0], queueEnv: unknown, _context: ExecutionContextLike, hold?: { holdSeconds: number }): ReturnType<typeof dispatchForwardedQueueBatch> =>`,
        `                dispatchForwardedQueueBatch(forwarded, ${queueRegistryExpression(options)}, {`,
        ...queueCaptureLines(options),
        // Set only while the deployment is paused, as for the native consumer above.
        `                    holdSeconds: hold?.holdSeconds,`,
        `                }),`,
        // Without it a paused deployment never calls the handler above and retries every message instead.
        `            queueHandlerHolds: true,`,
    ];
};

/**
 * Studio's documents, as loaders: only its admin routes read them, and they grow
 * with the app. Shipped as assets, each is read through the binding on that
 * route's first request, and the Worker script never contains it. Otherwise the
 * `import()` keeps each in its own chunk (or, under wrangler's single-file
 * bundle, behind a lazy initializer), evaluated on that route's first request
 * rather than on the isolate's first event.
 */
const buildStudioDocumentLines = (options: ResolvedAppOptions): string[] => {
    const documents = [
        [options.wantsArchitecture, "architecture", "architecture", "architecture"],
        [options.wantsOpenApi, "openApiSpec", "openapi", "openApiSpec"],
        [options.wantsOpenRpc, "openRpcSpec", "openrpc", "openRpcSpec"],
    ] as const;
    const { studioAssetsBinding } = options;

    return documents.flatMap(([wanted, option, file, exportName]) => {
        if (!wanted) {
            return [];
        }

        return studioAssetsBinding === undefined
            ? [`            ${option}: () => import("./${file}.js").then((module) => module.${exportName}),`]
            : [`            ${option}: () => loadStudioDocument((env as Record<string, unknown>)[${toJsLiteral(studioAssetsBinding)}], ${toJsLiteral(file)}),`];
    });
};

/** The `shardDO` + spec fields the worker always (or conditionally) carries. */
const buildBaseWorkerOptions = (options: ResolvedAppOptions): string[] => [
    // The `env` object's `AI` binding, for the studio's chat assistant
    // (`__lunora_admin__:aiChat`). Read off `env` exactly as the shard DO reads it
    // for the three one-shot assistant RPCs — that op is served at the WORKER, so
    // it cannot reach `env` any other way, and without this it degrades to
    // "no AI binding" on every app regardless of what is bound.
    //
    // Unconditional and untyped-by-name: an app with no `AI` binding yields
    // `undefined`, which is exactly the not-configured signal the op expects.
    `            aiChatBinding: (env as Record<string, unknown>)["AI"] as WorkerOptions["aiChatBinding"],`,
    // How much the chat assistant may read, as a wrangler var rather than a code
    // change. Read off `env` like the binding above; an app that sets nothing gets
    // `undefined`, and the runtime's `asOptInLevel` falls back to the safe default.
    `            aiOptInLevel: (env as Record<string, unknown>)["LUNORA_AI_OPT_IN"] as WorkerOptions["aiOptInLevel"],`,
    `            cronJobs: LUNORA_CRONS,`,
    `            functions: LUNORA_FUNCTIONS,`,
    // A lazy registry's entries are stubs until their module loads; `explainAccess` reads the
    // policies the module carries, so the worker needs the loader. Eager output stays unchanged.
    ...(options.lazyFunctions === true ? [`            loadFunction,`] : []),
    ...(options.rlsProtectedTables === undefined ? [] : [`            rlsProtectedTables: ${toJsLiteral(options.rlsProtectedTables)},`]),
    // The declared `defineIdentity(...)` contract — wires the runtime trust
    // boundary so `wrapResolverWithContract` validates every resolved identity
    // against it before it becomes `ctx.auth`. Emitted only when the app declares
    // a contract, so apps without one keep unchanged output.
    ...(options.identity ? [`            identity: lunoraIdentityContract.${options.identity.exportName},`] : []),
    // Schema `.jurisdiction("…")` pins every DO the worker reaches to the
    // Cloudflare data-residency region. An app that declares none passes `false`:
    // an omitted option follows the isolate's declaration, which may be a sibling app's.
    //
    // `env` rides along with it: the local runtime cannot pin a jurisdiction, so the
    // runtime needs the Worker's environment to tell that development case (runs
    // un-pinned, one logged line) from a deployed worker (must pin or fail). Spread,
    // so an app on an older `@lunora/runtime`, whose `WorkerOptions` has no `env`,
    // still typechecks; that runtime ignores the key and keeps pinning strictly.
    ...(options.jurisdiction
        ? [`            ...{ env },`, `            jurisdiction: ${toJsLiteral(options.jurisdiction)},`]
        : [`            jurisdiction: false,`]),
    ...buildStudioDocumentLines(options),
    ...buildQueueConsumerLines(options),
    // Spread so an unset `.httpRouter()` leaves the key absent rather than
    // explicitly `undefined` — `createWorker` treats the two the same, but the
    // emitted options object reads as "not configured" either way.
    ...buildHttpRouterLines(options),
    ...buildLiveStreamRouteLines(options),
    `            routes: this.routeMap,`,
    ...(options.liveStreamsWithheld ? [`            liveStreams: false,`] : []),
    `            shardDO: this.shardSelector?.(env) ?? (undefined as unknown as ShardNamespaceLike),`,
    // A single-page app routes every path to the Worker first; what no route serves goes to its assets binding.
    // Each wrangler environment may name its own, so the first one this deployment has wins.
    // Emitted only for such an app, so every other app keeps unchanged output.
    ...(options.spaAssetsBindings === undefined || options.spaAssetsBindings.length === 0
        ? []
        : [
              `            spaAssets: (${options.spaAssetsBindings
                  .map((binding) => `(env as Record<string, unknown>)[${toJsLiteral(binding)}]`)
                  .join(" ?? ")}) as WorkerOptions["spaAssets"],`,
          ]),
];

export { buildBaseWorkerOptions, buildFrameworkHostLine, buildWorkerOptionLines };
