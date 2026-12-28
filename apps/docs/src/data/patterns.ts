/**
 * The architecture patterns under `/patterns`.
 *
 * Each entry mirrors one production architecture as a Lunora app: the diagram
 * uses Lunora primitives rather than raw bindings, `mapping` lists what each
 * Cloudflare building block becomes, and the MDX page under
 * `src/content/patterns/<slug>.mdx` carries the explanation and code.
 *
 * The data stays plain TypeScript with no runtime imports so
 * `scripts/generate-og-images.mjs` can import it under Node.
 */

type PatternKind =
    | "ai"
    | "analytics"
    | "client"
    | "container"
    | "cron"
    | "database"
    | "external"
    | "function"
    | "kv"
    | "mcp"
    | "pipeline"
    | "queue"
    | "service"
    | "shard"
    | "storage"
    | "vector"
    | "workflow";

type PatternUse =
    | "ai"
    | "analytics"
    | "auth"
    | "caching"
    | "containers"
    | "d1"
    | "functions"
    | "http"
    | "kv"
    | "mcp"
    | "pipelines"
    | "queues"
    | "r2sql"
    | "ratelimit"
    | "realtime"
    | "scheduler"
    | "services"
    | "shards"
    | "storage"
    | "vectors"
    | "workflows";

interface PatternNode {
    /** Left-to-right layer, starting at 0. */
    col: number;
    id: string;
    kind: PatternKind;
    label: string;
    /** Row inside the layer, starting at 0. */
    row: number;
}

interface PatternEdge {
    async?: boolean;
    from: string;
    label: string;
    to: string;
}

interface PatternDiagram {
    edges: PatternEdge[];
    nodes: PatternNode[];
}

interface PatternMapping {
    cloudflare: string;
    lunora: string;
}

interface Pattern {
    /** One sentence, used on cards, OG images and the page header. */
    description: string;
    diagram: PatternDiagram;
    mapping: PatternMapping[];
    /** Related Lunora documentation pages. */
    related: { label: string; to: string }[];
    /** The page's route under `/patterns/` and its MDX file name. */
    slug: string;
    title: string;
    /** Lunora capabilities the page uses; drives the index filters. */
    uses: PatternUse[];
}

const patterns: Pattern[] = [
    {
        slug: "api-gateway",
        title: "API gateway with service bindings",
        description:
            "Split an API that outgrew one Worker: a public gateway routes /v1/* by prefix to private sibling Workers over service bindings, with one request id across every hop.",
        uses: ["http", "services", "functions"],
        diagram: {
            nodes: [
                { id: "client", kind: "client", label: "API client", col: 0, row: 0 },
                { id: "gateway", kind: "function", label: "Gateway app", col: 1, row: 0 },
                { id: "users", kind: "service", label: "Users", col: 2, row: 0 },
                { id: "orders", kind: "service", label: "Orders", col: 2, row: 1 },
                { id: "billing", kind: "service", label: "Billing", col: 2, row: 2 },
                { id: "search", kind: "service", label: "Search", col: 2, row: 3 },
            ],
            edges: [
                { from: "client", to: "gateway", label: "api.example.com/v1" },
                { from: "gateway", to: "users", label: "/v1/users" },
                { from: "gateway", to: "orders", label: "/v1/orders" },
                { from: "gateway", to: "billing", label: "/v1/billing" },
                { from: "gateway", to: "search", label: "/v1/search" },
            ],
        },
        mapping: [
            { cloudflare: "Public gateway Worker", lunora: "One Lunora app with `httpRouter` routes" },
            { cloudflare: "Service bindings", lunora: "`services` in `lunora.config.ts` → `ctx.services.<key>` in actions" },
            { cloudflare: "Private services", lunora: "Sibling Workers with `workers_dev: false`" },
            { cloudflare: "Merged OpenAPI doc", lunora: "Generated OpenAPI from `.expose({ rest: true })` procedures and `httpRoute`s" },
        ],
        related: [
            { label: "HTTP endpoints", to: "/docs/concepts/http-endpoints" },
            { label: "Services", to: "/docs/concepts/services" },
            { label: "Public REST API", to: "/docs/concepts/rest-api" },
        ],
    },
    {
        slug: "background-jobs",
        title: "Background jobs with a dead letter queue",
        description:
            "Cloudflare Queues for background jobs: answer immediately, retry each job with backoff, and park the ones that keep failing in a dead letter queue.",
        uses: ["queues", "functions"],
        diagram: {
            nodes: [
                { id: "caller", kind: "client", label: "Caller", col: 0, row: 0 },
                { id: "api", kind: "function", label: "Jobs function", col: 1, row: 0 },
                { id: "queue", kind: "queue", label: "jobs queue", col: 2, row: 0 },
                { id: "consumer", kind: "function", label: "Queue consumer", col: 1, row: 1 },
                { id: "webhook", kind: "external", label: "Webhook target", col: 2, row: 1 },
                { id: "dlq", kind: "queue", label: "jobs-dead-letters", col: 3, row: 0 },
            ],
            edges: [
                { from: "caller", to: "api", label: "enqueue job" },
                { from: "api", to: "queue", label: "ctx.queues.jobs.send", async: true },
                { from: "queue", to: "consumer", label: "batch of 10", async: true },
                { from: "consumer", to: "webhook", label: "POST + idempotency key" },
                { from: "queue", to: "dlq", label: "after 5 retries", async: true },
            ],
        },
        mapping: [
            { cloudflare: "Queue producer + consumer", lunora: "`defineQueue` in `lunora/queues.ts`, one export for both sides" },
            { cloudflare: "`env.JOBS.send()` + 202", lunora: "`ctx.queues.jobs.send()` from a mutation or action" },
            { cloudflare: "`ack()` / `retry()` per message", lunora: "`message.ack()` / `message.retry({ delaySeconds })`, with `message.run()` dedup" },
            { cloudflare: "`max_retries` + dead letter queue", lunora: "`maxRetries` and `deadLetterQueue` on `defineQueue`" },
        ],
        related: [
            { label: "Queues", to: "/docs/packages/queue" },
            { label: "Scheduling", to: "/docs/concepts/scheduling" },
            { label: "Workflows", to: "/docs/packages/workflow" },
        ],
    },
    {
        slug: "data-lake",
        title: "Event lake on R2 with Pipelines and Iceberg",
        description:
            "Send structured events to Cloudflare Pipelines, which commits them as Apache Iceberg tables on R2 — queryable from R2 SQL, DuckDB, Spark or PyIceberg.",
        uses: ["pipelines", "scheduler", "r2sql", "d1"],
        diagram: {
            nodes: [
                { id: "workers", kind: "client", label: "Your app", col: 0, row: 0 },
                { id: "cron", kind: "cron", label: "Every 5 minutes", col: 0, row: 1 },
                { id: "ingest", kind: "function", label: "Ingest action", col: 1, row: 0 },
                { id: "stream", kind: "pipeline", label: "lake_events_stream", col: 2, row: 0 },
                { id: "lake", kind: "storage", label: "Iceberg on R2", col: 3, row: 0 },
                { id: "sql", kind: "analytics", label: "R2 SQL", col: 2, row: 1 },
                { id: "engines", kind: "external", label: "DuckDB, Spark", col: 3, row: 1 },
            ],
            edges: [
                { from: "workers", to: "ingest", label: "POST /events" },
                { from: "cron", to: "ingest", label: "heartbeat" },
                { from: "ingest", to: "stream", label: "ctx.pipelines.send(), 4 MB chunks", async: true },
                { from: "stream", to: "lake", label: "Parquet every 60s", async: true },
                { from: "ingest", to: "sql", label: "ctx.r2sql freshness check" },
                { from: "sql", to: "lake", label: "scan by __ingest_ts" },
                { from: "engines", to: "lake", label: "Iceberg REST catalog" },
            ],
        },
        mapping: [
            { cloudflare: "Pipelines stream binding", lunora: "`ctx.pipelines.send(rows)` on actions" },
            { cloudflare: "Cron Trigger heartbeat", lunora: "`cronJobs()` in `lunora/crons.ts`" },
            { cloudflare: "R2 SQL query API", lunora: "`ctx.r2sql` from an action (configurable timeout)" },
            { cloudflare: "D1 ingest log", lunora: "`.global()` table in D1, read with `ctx.db`" },
        ],
        related: [
            { label: "Bindings", to: "/docs/packages/bindings" },
            { label: "Scheduler", to: "/docs/packages/scheduler" },
            { label: "Global tables", to: "/docs/concepts/sharding" },
        ],
    },
    {
        slug: "kv-cache-api",
        title: "Cache an upstream API in Workers KV",
        description:
            "A stale-while-revalidate cache in Workers KV in front of a slow, expensive or rate-limited API: hashed keys, fresh and stale TTLs, background refresh and stale on error.",
        uses: ["kv", "http", "functions"],
        diagram: {
            nodes: [
                { id: "client", kind: "client", label: "Client", col: 0, row: 0 },
                { id: "api", kind: "function", label: "Cache route + actions", col: 1, row: 0 },
                { id: "kv", kind: "kv", label: "CACHE (ctx.kv)", col: 2, row: 0 },
                { id: "upstream", kind: "external", label: "Upstream API", col: 2, row: 1 },
            ],
            edges: [
                { from: "client", to: "api", label: "GET /api/*" },
                { from: "api", to: "kv", label: "ctx.kv.get / put" },
                { from: "api", to: "upstream", label: "miss or refresh" },
            ],
        },
        mapping: [
            { cloudflare: "KV namespace + entry JSON", lunora: "`ctx.kv.get<T>(key, { cacheTtl })` / `ctx.kv.put(key, value, { expirationTtl })`" },
            { cloudflare: "Hashed cache key", lunora: "A small `cacheKey(url)` helper using Web Crypto SHA-256" },
            { cloudflare: "`ctx.waitUntil()` background refresh", lunora: "`ctx.waitUntil(ctx.runAction(...))` from the HTTP route" },
            { cloudflare: "501 error on miss", lunora: "The action returns `{ ok: false }`; the route answers 502 instead of an empty 200" },
        ],
        related: [
            { label: "Bindings", to: "/docs/packages/bindings" },
            { label: "HTTP endpoints", to: "/docs/concepts/http-endpoints" },
            { label: "Caching", to: "/docs/concepts/caching" },
        ],
    },
    {
        slug: "layered-cache",
        title: "A layered read-through cache",
        description:
            "A read-through cache in three layers: Workers Cache at the edge, Workers KV with a local cache TTL, and the source of truth in D1 or a Durable Object — with writes that invalidate every layer.",
        uses: ["caching", "kv", "http", "d1"],
        diagram: {
            nodes: [
                { id: "client", kind: "client", label: "Client", col: 0, row: 0 },
                { id: "edge", kind: "function", label: "Workers Cache", col: 1, row: 0 },
                { id: "query", kind: "function", label: "Product query", col: 2, row: 0 },
                { id: "kv", kind: "kv", label: "KV cache", col: 3, row: 0 },
                { id: "db", kind: "database", label: "ctx.db products", col: 3, row: 1 },
            ],
            edges: [
                { from: "client", to: "edge", label: "GET /api/products/:id" },
                { from: "edge", to: "query", label: "on miss, cacheTag products" },
                { from: "query", to: "kv", label: "cacheTtl 60" },
                { from: "query", to: "db", label: "on miss" },
            ],
        },
        mapping: [
            { cloudflare: "Isolate Map + Cache API", lunora: '`httpRoute.cacheControl(...).cacheTag("products")` with Workers Cache enabled' },
            { cloudflare: "KV with `cacheTtl`", lunora: "`ctx.kv.get(key, { cacheTtl: 60 })` inside the query" },
            { cloudflare: "D1 source of truth", lunora: "`ctx.db` on a `.global()` table or a shard" },
            { cloudflare: "Write-through + cache delete", lunora: 'Mutation deletes the KV key; HTTP route calls `ctx.cache.purge({ tags: ["products"] })`' },
        ],
        related: [
            { label: "Caching", to: "/docs/concepts/caching" },
            { label: "Bindings", to: "/docs/packages/bindings" },
            { label: "Schema", to: "/docs/concepts/schema" },
        ],
    },
    {
        slug: "ai-classification",
        title: "Classify and route with Workers AI",
        description:
            "Triage support tickets with Clef on Workers AI: a route and confidence checked strictly, retried on a larger model when the ticket is too long, with a safe default when the answer is unsure.",
        uses: ["ai", "functions"],
        diagram: {
            nodes: [
                { id: "helpdesk", kind: "client", label: "Helpdesk webhook", col: 0, row: 0 },
                { id: "triage", kind: "function", label: "Triage action", col: 1, row: 0 },
                { id: "gateway", kind: "ai", label: "ctx.ai + AI Gateway", col: 2, row: 0 },
                { id: "flash", kind: "ai", label: "clef-flash", col: 3, row: 0 },
                { id: "clef2", kind: "ai", label: "clef-2 (long tickets)", col: 3, row: 1 },
            ],
            edges: [
                { from: "helpdesk", to: "triage", label: "POST /triage" },
                { from: "triage", to: "gateway", label: "ctx.ai.run()" },
                { from: "gateway", to: "flash", label: "every ticket" },
                { from: "gateway", to: "clef2", label: "if too long for flash" },
            ],
        },
        mapping: [
            { cloudflare: "`env.AI.run()` + AI Gateway", lunora: "`ctx.ai.run()` on an action; `LUNORA_AI_GATEWAY_ID` routes every call through your gateway" },
            { cloudflare: "Strict answer parsing", lunora: "A typed `readAnswer()` that throws on an impossible answer and falls back to `queue`" },
            { cloudflare: "Webhook timeout", lunora: "`AbortSignal.timeout()` passed in `ctx.ai.run`'s options" },
            { cloudflare: "Input cap", lunora: "`v.string().max(...)` on the action's `input`" },
        ],
        related: [
            { label: "AI", to: "/docs/packages/ai" },
            { label: "Actions", to: "/docs/concepts/actions" },
            { label: "Validation", to: "/docs/concepts/validation" },
        ],
    },
    {
        slug: "event-analytics",
        title: "Event analytics with Pipelines and Analytics Engine",
        description:
            "Every event lands in an Iceberg table on R2 through Pipelines, while a weighted sample goes to Analytics Engine so dashboards load in under a second.",
        uses: ["pipelines", "analytics", "r2sql"],
        diagram: {
            nodes: [
                { id: "app", kind: "client", label: "Your app", col: 0, row: 0 },
                { id: "dashboard", kind: "client", label: "Dashboard", col: 0, row: 1 },
                { id: "events", kind: "function", label: "Events action", col: 1, row: 0 },
                { id: "stream", kind: "pipeline", label: "events_stream", col: 2, row: 0 },
                { id: "lake", kind: "storage", label: "Iceberg on R2", col: 3, row: 0 },
                { id: "stats", kind: "analytics", label: "events_stats", col: 2, row: 1 },
            ],
            edges: [
                { from: "app", to: "events", label: "POST /events" },
                { from: "dashboard", to: "events", label: "GET /stats or /events" },
                { from: "events", to: "stream", label: "every event, async", async: true },
                { from: "stream", to: "lake", label: "Parquet every 60s", async: true },
                { from: "events", to: "stats", label: "weighted sample, async", async: true },
            ],
        },
        mapping: [
            { cloudflare: "Pipelines `send()`", lunora: "`ctx.pipelines.send(rows)` in an action, chunked by measured bytes" },
            { cloudflare: "Analytics Engine `writeDataPoint()`", lunora: "`ctx.analytics.writeDataPoint({ blobs, doubles, indexes })`" },
            { cloudflare: "Analytics Engine SQL API", lunora: "`ctx.analyticsSql.query(sql, params)` (action only)" },
            { cloudflare: "R2 SQL row reads", lunora: "`ctx.r2sql.query()` with the `sql` tagged template (action only)" },
        ],
        related: [
            { label: "Bindings", to: "/docs/packages/bindings" },
            { label: "Actions", to: "/docs/concepts/actions" },
            { label: "Observability", to: "/docs/concepts/observability" },
        ],
    },
    {
        slug: "realtime-rooms",
        title: "Realtime chat rooms with hibernating WebSockets",
        description:
            "Chat rooms where one sharded Durable Object per room holds the state, every client sees new messages without polling, and idle sockets cost almost nothing.",
        uses: ["realtime", "shards", "functions"],
        diagram: {
            nodes: [
                { id: "browsers", kind: "client", label: "Browsers", col: 0, row: 0 },
                { id: "fn", kind: "function", label: "messages.list / send", col: 1, row: 0 },
                { id: "room", kind: "shard", label: 'ShardDO: room "lobby"', col: 2, row: 0 },
                { id: "sqlite", kind: "database", label: "SQLite history", col: 3, row: 0 },
            ],
            edges: [
                { from: "browsers", to: "fn", label: "useQuery / useMutation" },
                { from: "fn", to: "room", label: "shardKey: roomId" },
                { from: "room", to: "sqlite", label: "insert + history query" },
                { from: "room", to: "browsers", label: "re-run live query", async: true },
            ],
        },
        mapping: [
            { cloudflare: "Router Worker → Room object", lunora: '`.shardBy("roomId")` on `messages`; the runtime routes by `shardKey`' },
            {
                cloudflare: "`ctx.acceptWebSocket()` + `webSocketMessage()`",
                lunora: "`useQuery` / `useMutation` or `client.subscribe()` over the multiplexed socket",
            },
            { cloudflare: "Last 50 messages in SQLite", lunora: 'A `.withIndex(...).order("desc").take(50)` query on the room\'s shard' },
            { cloudflare: "SQLite / ephemeral cursor relay", lunora: "Ephemeral broadcasts via `client.whisper()` with `onWhisper` authorization" },
        ],
        related: [
            { label: "Real-time", to: "/docs/concepts/realtime" },
            { label: "Sharding", to: "/docs/concepts/sharding" },
            { label: "React", to: "/docs/packages/react" },
            { label: "Choosing a data channel", to: "/docs/concepts/choosing-a-data-channel" },
        ],
    },
    {
        slug: "email-sequence",
        title: "A multi-day onboarding email sequence",
        description:
            "A durable workflow for an onboarding email sequence: a welcome email now, a nudge three days later, retries on every step and no cron jobs.",
        uses: ["workflows", "functions"],
        diagram: {
            nodes: [
                { id: "app", kind: "client", label: "Your app", col: 0, row: 0 },
                { id: "api", kind: "function", label: "POST /signups", col: 1, row: 0 },
                { id: "flow", kind: "workflow", label: "Onboarding workflow", col: 2, row: 0 },
                { id: "email", kind: "external", label: "Email API", col: 3, row: 0 },
                { id: "db", kind: "database", label: "users table", col: 3, row: 1 },
            ],
            edges: [
                { from: "app", to: "api", label: "signup" },
                { from: "api", to: "flow", label: "ctx.workflows.get(...).create()", async: true },
                { from: "flow", to: "email", label: "welcome, nudge" },
                { from: "flow", to: "db", label: "mark welcomed, check activity" },
            ],
        },
        mapping: [
            { cloudflare: "Workflow `create()` + instance id", lunora: '`ctx.workflows.get("onboarding").create({ id, params })`' },
            { cloudflare: "`step.do()` / `step.sleep()`", lunora: "`context.run()` / `context.step.sleep()` in `defineWorkflow`" },
            { cloudflare: "Idempotency key per step", lunora: "Replay-dedup ids on `context.run` (pass `dedupId` inside a raw `step.do`)" },
            { cloudflare: "Step retry budget", lunora: "`defineStep` `config.retries` or `context.step.do(name, options, fn)`" },
        ],
        related: [
            { label: "Workflows", to: "/docs/packages/workflow" },
            { label: "Actions", to: "/docs/concepts/actions" },
            { label: "Scheduling", to: "/docs/concepts/scheduling" },
        ],
    },
    {
        slug: "code-mode",
        title: "Code-mode MCP tools for your app",
        description:
            "Expose a Lunora app to an MCP client with one typed tool per function, and let an agent compose several calls in one turn with code mode — without a per-route schema wall.",
        uses: ["mcp", "ai", "functions"],
        diagram: {
            nodes: [
                { id: "client", kind: "client", label: "MCP client", col: 0, row: 0 },
                { id: "mcp", kind: "mcp", label: "Function MCP server", col: 1, row: 0 },
                { id: "fn", kind: "function", label: "Lunora functions", col: 2, row: 0 },
                { id: "data", kind: "database", label: "Tables", col: 3, row: 0 },
            ],
            edges: [
                { from: "client", to: "mcp", label: "tools/list · tools/call" },
                { from: "mcp", to: "fn", label: "one tool per function" },
                { from: "fn", to: "data", label: "ctx.db" },
            ],
        },
        mapping: [
            { cloudflare: "MCP Worker + two tools", lunora: "`createFunctionMcpServer` + `serveStateless` from `@lunora/mcp/worker`" },
            { cloudflare: "One tool per OpenAPI route", lunora: 'Generated OpenRPC (`apiSpec: "openrpc"`) → one MCP tool per public function' },
            {
                cloudflare: "Code-mode sandbox",
                lunora: "`codeTool` in `@lunora/agent` composes `functionTool` steps in one turn; `jsCodeTool` runs model-written JS in a Worker Loader isolate",
            },
            { cloudflare: "Token kept on the host", lunora: "The per-request MCP server holds the caller's bearer; tools never see it" },
        ],
        related: [
            { label: "MCP", to: "/docs/packages/mcp" },
            { label: "Agent", to: "/docs/packages/agent" },
            { label: "AI tooling", to: "/docs/concepts/ai-tooling" },
        ],
    },
    {
        slug: "custom-domains",
        title: "Custom domains for a multi-tenant SaaS",
        description:
            "Every customer serves your app on their own domain: Cloudflare for SaaS custom hostnames issue the certificates, and one Worker maps each Host header to a tenant.",
        uses: ["http", "d1", "kv", "auth"],
        diagram: {
            nodes: [
                { id: "dashboard", kind: "client", label: "Your dashboard", col: 0, row: 0 },
                { id: "worker", kind: "function", label: "Lunora app", col: 1, row: 0 },
                { id: "api", kind: "external", label: "Cloudflare API", col: 2, row: 0 },
                { id: "visitor", kind: "client", label: "Visitor", col: 0, row: 1 },
                { id: "db", kind: "database", label: "tenants + hostnames", col: 2, row: 1 },
                { id: "kv", kind: "kv", label: "host → tenant cache", col: 2, row: 2 },
            ],
            edges: [
                { from: "dashboard", to: "worker", label: "POST /api/tenants/:id/hostnames" },
                { from: "worker", to: "api", label: "ctx.fetch custom_hostnames" },
                { from: "visitor", to: "worker", label: "status.acme.com" },
                { from: "worker", to: "db", label: "global Host → tenant" },
                { from: "worker", to: "kv", label: "cacheTtl 60" },
            ],
        },
        mapping: [
            { cloudflare: "D1 `tenants` + `hostnames`", lunora: "`.global()` tables, queried with `ctx.db` and unique indexes" },
            { cloudflare: "Isolate Map + `caches.default` + D1", lunora: "KV cache with `cacheTtl: 60` in the resolve query, then D1" },
            { cloudflare: "Cloudflare API `custom_hostnames`", lunora: "`ctx.fetch` + `ctx.secrets.get()` inside an admin action" },
            { cloudflare: "Wildcard route `*/*`", lunora: "Hono catch-all in `lunora/http.ts`, with ACME paths forwarded first" },
        ],
        related: [
            { label: "HTTP endpoints", to: "/docs/concepts/http-endpoints" },
            { label: "Authentication", to: "/docs/concepts/authentication" },
            { label: "Sharding", to: "/docs/concepts/sharding" },
            { label: "File storage", to: "/docs/concepts/file-storage" },
        ],
    },
    {
        slug: "metric-forecast",
        title: "Forecast hourly metrics and flag anomalies",
        description:
            "Forecast hourly metrics with Clairic on Workers AI from a cron job, keep the p10–p90 band in global tables, and flag the hours that land outside it.",
        uses: ["scheduler", "ai", "d1"],
        diagram: {
            nodes: [
                { id: "cron", kind: "cron", label: "Hourly at :05", col: 0, row: 0 },
                { id: "worker", kind: "function", label: "Forecast action", col: 1, row: 0 },
                { id: "gateway", kind: "ai", label: "ctx.ai + AI Gateway", col: 2, row: 0 },
                { id: "clairic", kind: "ai", label: "clairic", col: 3, row: 0 },
                { id: "dashboard", kind: "client", label: "Dashboard", col: 0, row: 1 },
                { id: "db", kind: "database", label: "observations · forecasts · breaches", col: 2, row: 1 },
            ],
            edges: [
                { from: "cron", to: "worker", label: "cronJobs hourly" },
                { from: "worker", to: "gateway", label: "ctx.ai.run()" },
                { from: "gateway", to: "clairic", label: "one metric per call" },
                { from: "worker", to: "db", label: "read history, save band" },
                { from: "dashboard", to: "worker", label: "GET forecast" },
            ],
        },
        mapping: [
            { cloudflare: "`scheduled()` cron handler", lunora: "`cronJobs().hourly(...)` in `lunora/crons.ts`" },
            { cloudflare: "`env.AI.run()` + AI Gateway", lunora: "`ctx.ai.run()` in an internal action" },
            { cloudflare: "D1 tables", lunora: "`.global()` tables with unique indexes, read through `ctx.db`" },
            { cloudflare: "HTTP read endpoint", lunora: "An `httpRoute` or `.expose({ rest: true })` action" },
        ],
        related: [
            { label: "Scheduler", to: "/docs/packages/scheduler" },
            { label: "AI", to: "/docs/packages/ai" },
            { label: "Global tables", to: "/docs/concepts/sharding" },
        ],
    },
    {
        slug: "human-approval",
        title: "Human approval steps in a workflow",
        description:
            "A durable workflow that pauses for a person to approve or reject, with reminders and a timeout, then carries on — and an endpoint that sends the decision.",
        uses: ["workflows", "functions"],
        diagram: {
            nodes: [
                { id: "app", kind: "client", label: "Your app", col: 0, row: 0 },
                { id: "api", kind: "function", label: "Request + decision routes", col: 1, row: 0 },
                { id: "flow", kind: "workflow", label: "Approval workflow", col: 2, row: 0 },
                { id: "notify", kind: "external", label: "Chat or email", col: 3, row: 0 },
                { id: "approver", kind: "client", label: "Approver", col: 0, row: 1 },
                { id: "target", kind: "external", label: "System to change", col: 3, row: 1 },
            ],
            edges: [
                { from: "app", to: "api", label: "POST /requests" },
                { from: "api", to: "flow", label: "create instance", async: true },
                { from: "flow", to: "notify", label: "notify, remind" },
                { from: "approver", to: "api", label: "POST decision" },
                { from: "api", to: "flow", label: "sendEvent(...)", async: true },
                { from: "flow", to: "target", label: "apply if approved" },
            ],
        },
        mapping: [
            { cloudflare: "`Workflow.create()` + `sendEvent()`", lunora: '`ctx.workflows.get("approval").create()` / `.sendEvent()`' },
            { cloudflare: "`step.waitForEvent()`", lunora: "`context.waitForEvent(decisionEvent, { name, timeout })`" },
            { cloudflare: "Typed event payload", lunora: '`defineWorkflowEvent("decision", validator)` shared by sender and waiter' },
            { cloudflare: "Timeout + reminder loop", lunora: "Bounded 3-pass loop catching `WorkflowTimeoutError`" },
        ],
        related: [
            { label: "Workflows", to: "/docs/packages/workflow" },
            { label: "Actions", to: "/docs/concepts/actions" },
            { label: "Agent approvals", to: "/docs/packages/agent" },
        ],
    },
    {
        slug: "multi-tenant-rag",
        title: "Multi-tenant RAG with Vectorize and Workers AI",
        description:
            "Retrieval-augmented generation for many customers on one Vectorize index: a namespace per tenant, Workers AI embeddings and answers that cite their sources.",
        uses: ["vectors", "ai", "functions"],
        diagram: {
            nodes: [
                { id: "app", kind: "client", label: "Your app", col: 0, row: 0 },
                { id: "rag", kind: "function", label: "RAG actions", col: 1, row: 0 },
                { id: "embed", kind: "ai", label: "bge-base embeddings", col: 2, row: 0 },
                { id: "index", kind: "vector", label: "docs (namespace per tenant)", col: 2, row: 1 },
                { id: "llm", kind: "ai", label: "llama answer", col: 2, row: 2 },
            ],
            edges: [
                { from: "app", to: "rag", label: "documents, ask" },
                { from: "rag", to: "embed", label: "ctx.ai embeddingModel" },
                { from: "rag", to: "index", label: "defineRag index / retrieve" },
                { from: "rag", to: "llm", label: "generateText" },
            ],
        },
        mapping: [
            { cloudflare: "Vectorize namespace + upsert", lunora: "`defineRag({ index, requireNamespace: true })` on an action" },
            { cloudflare: "Workers AI embeddings", lunora: '`embeddingModel: "@cf/baai/bge-base-en-v1.5"` declared once on `defineRag`' },
            { cloudflare: "LLM answer with sources", lunora: "`generateText({ model: ctx.ai.model(...) })` with `retrieve().sources`" },
            { cloudflare: "Prefixing ids per tenant", lunora: "`defineRag` derives chunk ids from your source id; namespace isolates search" },
        ],
        related: [
            { label: "Vector search", to: "/docs/concepts/vector-search" },
            { label: "AI", to: "/docs/packages/ai" },
            { label: "Bindings", to: "/docs/packages/bindings" },
        ],
    },
    {
        slug: "upload-events",
        title: "Index R2 uploads asynchronously",
        description: "R2 event notifications send every new upload to a Queue, and a consumer indexes it in D1 without slowing the upload.",
        uses: ["storage", "queues", "d1"],
        diagram: {
            nodes: [
                { id: "uploader", kind: "client", label: "Uploader", col: 0, row: 0 },
                { id: "upload", kind: "function", label: "Upload action", col: 1, row: 0 },
                { id: "bucket", kind: "storage", label: "uploads bucket", col: 2, row: 0 },
                { id: "events", kind: "queue", label: "upload-events", col: 3, row: 0 },
                { id: "indexer", kind: "function", label: "Indexer queue", col: 3, row: 1 },
                { id: "db", kind: "database", label: "objects (D1)", col: 2, row: 1 },
            ],
            edges: [
                { from: "uploader", to: "upload", label: "signed upload URL" },
                { from: "upload", to: "bucket", label: "PUT / store" },
                { from: "bucket", to: "events", label: "object-create notification", async: true },
                { from: "events", to: "indexer", label: "batch", async: true },
                { from: "indexer", to: "db", label: "getMetadata + upsert" },
            ],
        },
        mapping: [
            { cloudflare: "`PUT /uploads/...` Worker route", lunora: "`ctx.storage.generateUploadUrl()` (or `getPresignedUrl()`) from an action" },
            { cloudflare: "R2 event notification → Queue", lunora: "`wrangler r2 bucket notification create` → a `defineQueue<R2Event>`" },
            { cloudflare: "`env.UPLOADS.head()` + D1 upsert", lunora: "`ctx.storage.getMetadata(key)` inside the mutation the queue calls" },
            { cloudflare: "Delete marker in D1", lunora: "`deletedAt` patched on the matching `.global()` row" },
        ],
        related: [
            { label: "Storage", to: "/docs/packages/storage" },
            { label: "File storage", to: "/docs/concepts/file-storage" },
            { label: "Queues", to: "/docs/packages/queue" },
        ],
    },
    {
        slug: "r2-sql",
        title: "Query an R2 data lake with R2 SQL",
        description:
            "Query Iceberg tables on R2 from a Lunora action with a timeout, a retry for shed scans and a size cap — so a slow scan becomes a clean error, not a dead isolate.",
        uses: ["r2sql", "http", "functions"],
        diagram: {
            nodes: [
                { id: "dashboard", kind: "client", label: "Dashboard", col: 0, row: 0 },
                { id: "api", kind: "function", label: "Query action", col: 1, row: 0 },
                { id: "sql", kind: "analytics", label: "ctx.r2sql client", col: 2, row: 0 },
                { id: "lake", kind: "storage", label: "Iceberg table", col: 3, row: 0 },
            ],
            edges: [
                { from: "dashboard", to: "api", label: "GET /events?type=" },
                { from: "api", to: "sql", label: "ctx.r2sql.query, 30s timeout" },
                { from: "sql", to: "lake", label: "scan Parquet" },
            ],
        },
        mapping: [
            { cloudflare: "R2 SQL REST call", lunora: "`ctx.r2sql.query()` / `ctx.r2sql.from()` in an action" },
            { cloudflare: "30s timeout", lunora: "`defineApp().r2sql((env) => createR2Sql({ ..., timeoutMs: 30_000 }))`" },
            { cloudflare: "Retry a shed 422", lunora: "A small retry around `R2SqlError` where `status === 422`" },
            { cloudflare: "Query validation", lunora: "`v.*` validators on the action input; the `sql` tagged template escapes every value" },
        ],
        related: [
            { label: "Bindings", to: "/docs/packages/bindings" },
            { label: "Actions", to: "/docs/concepts/actions" },
            { label: "Observability", to: "/docs/concepts/observability" },
        ],
    },
    {
        slug: "rate-limiting",
        title: "Exact global rate limiting",
        description:
            "Rate limit an API by key or IP with a durable token bucket, so the count is exact across every data centre and a rejected call tells the client when to retry.",
        uses: ["ratelimit", "d1", "functions"],
        diagram: {
            nodes: [
                { id: "client", kind: "client", label: "API client", col: 0, row: 0 },
                { id: "api", kind: "function", label: "Rate-limited action", col: 1, row: 0 },
                { id: "table", kind: "database", label: "rateLimits (global table)", col: 2, row: 0 },
                { id: "origin", kind: "external", label: "Your API", col: 2, row: 1 },
            ],
            edges: [
                { from: "client", to: "api", label: "request" },
                { from: "api", to: "table", label: "dbRateLimit token bucket" },
                { from: "api", to: "origin", label: "if allowed" },
            ],
        },
        mapping: [
            { cloudflare: "Durable Object per key", lunora: "`@lunora/ratelimit` `RateLimiter` over `createDbStore`" },
            { cloudflare: "Token bucket state", lunora: "A `.global()` `rateLimits` table, indexed by key" },
            { cloudflare: "429 + `retry-after`", lunora: "`RateLimitError` → `429`, with `data.retryAfterMs` on the wire" },
            { cloudflare: "Middleware on the gateway", lunora: '`dbRateLimit(config, "api", { key, failOpen })` on `.use(...)`' },
        ],
        related: [
            { label: "Rate limiting", to: "/docs/packages/ratelimit" },
            { label: "Global tables", to: "/docs/concepts/sharding" },
            { label: "Authentication", to: "/docs/concepts/authentication" },
        ],
    },
    {
        slug: "mcp-server",
        title: "A remote MCP server for your app",
        description:
            "A stateless Streamable HTTP MCP server that exposes your app's own functions as tools, with input validation, a body cap and a small result surface.",
        uses: ["mcp", "functions", "auth"],
        diagram: {
            nodes: [
                { id: "client", kind: "client", label: "MCP client", col: 0, row: 0 },
                { id: "mcp", kind: "mcp", label: "serveStateless handler", col: 1, row: 0 },
                { id: "fn", kind: "function", label: "searchDocs · getDoc", col: 2, row: 0 },
                { id: "data", kind: "database", label: "ctx.db", col: 3, row: 0 },
            ],
            edges: [
                { from: "client", to: "mcp", label: "POST /mcp" },
                { from: "mcp", to: "fn", label: "one tool per function" },
                { from: "fn", to: "data", label: "indexed query" },
            ],
        },
        mapping: [
            { cloudflare: "Hand-written JSON-RPC handler", lunora: "`serveStateless(server, request, { maxRequestBytes })` from `@lunora/mcp/worker`" },
            { cloudflare: "Tool schemas in `src/tools.ts`", lunora: "`createFunctionMcpServer` with generated `openRpcSpec`" },
            { cloudflare: "Strict body and error checks", lunora: "`readBoundedText` (128 KiB default), `isError` results for fixable input" },
            { cloudflare: "Result cap", lunora: "Project small fields and `.take(...)` in the query itself; stream results are capped by the server" },
        ],
        related: [
            { label: "MCP", to: "/docs/packages/mcp" },
            { label: "HTTP endpoints", to: "/docs/concepts/http-endpoints" },
            { label: "Authentication", to: "/docs/concepts/authentication" },
        ],
    },
    {
        slug: "containers",
        title: "Run containers behind a Durable Object",
        description:
            "Run Cloudflare Containers behind a Durable Object: one container per name, started on demand, kept warm while it is busy and stopped for free when it sleeps.",
        uses: ["containers", "functions"],
        diagram: {
            nodes: [
                { id: "client", kind: "client", label: "Client", col: 0, row: 0 },
                { id: "worker", kind: "function", label: "Route / action", col: 1, row: 0 },
                { id: "object", kind: "container", label: "AppContainer", col: 2, row: 0 },
                { id: "container", kind: "container", label: "Node server :8080", col: 3, row: 0 },
            ],
            edges: [
                { from: "client", to: "worker", label: "/:name/*" },
                { from: "worker", to: "object", label: 'getContainer(env, "app", name)' },
                { from: "object", to: "container", label: "fetch / exec / spawn" },
            ],
        },
        mapping: [
            { cloudflare: "Durable Object container class", lunora: "`defineContainer` in `lunora/containers.ts`" },
            { cloudflare: "`getByName(name)` + fetch", lunora: "`ctx.containers.app.get(name).fetch(...)` in an action, `getContainer(...)` in an HTTP route" },
            { cloudflare: "Readiness / cold start", lunora: "Built-in port wait and cold-start retry on `.get()` / `.any()`" },
            { cloudflare: "Inactivity timeout", lunora: "`sleepAfter`, plus `hardTimeout` for a total lifetime cap" },
        ],
        related: [
            { label: "Containers", to: "/docs/packages/container" },
            { label: "HTTP endpoints", to: "/docs/concepts/http-endpoints" },
            { label: "Storage", to: "/docs/packages/storage" },
        ],
    },
    {
        slug: "sandbox",
        title: "Run untrusted code in a sandbox",
        description:
            "Run untrusted Python in a container that one Durable Object owns: no internet, a hard deadline, capped output and a new container when one breaks.",
        uses: ["containers", "functions"],
        diagram: {
            nodes: [
                { id: "app", kind: "client", label: "Your app", col: 0, row: 0 },
                { id: "runner", kind: "function", label: "Runner action / route", col: 1, row: 0 },
                { id: "object", kind: "container", label: "CodeSandbox per user", col: 2, row: 0 },
                { id: "container", kind: "container", label: "Python sandbox", col: 3, row: 0 },
            ],
            edges: [
                { from: "app", to: "runner", label: "POST /run" },
                { from: "runner", to: "object", label: "ctx.containers.codeRunner.get(userId)" },
                { from: "object", to: "container", label: "files.writeFile · exec" },
            ],
        },
        mapping: [
            { cloudflare: "Sandbox container + Durable Object", lunora: "`defineContainer({ sandbox: true, enableInternet: false })`" },
            { cloudflare: "`Files` helper from `@cloudflare/sandbox`", lunora: "`box.files.mkdir` / `writeFile` / `readFile`" },
            {
                cloudflare: '`exec("timeout … python3")`',
                lunora: '`box.exec("timeout", { args: ["-k", "2", seconds, "python3", …], timeoutMs, maxOutputBytes })`',
            },
            { cloudflare: "Destroy on fork bomb / deadline", lunora: "`box.destroy()`; a broken container is replaced on the next run" },
        ],
        related: [
            { label: "Containers", to: "/docs/packages/container" },
            { label: "Limits", to: "/docs/limits" },
            { label: "Agent sandbox tools", to: "/docs/packages/agent" },
        ],
    },
    {
        slug: "durable-rpc",
        title: "Share Durable Object state across Workers",
        description:
            "Keep the per-account ledger in one Lunora app and call it from other Workers over a service binding — typed end to end, with error codes intact.",
        uses: ["services", "shards", "functions"],
        diagram: {
            nodes: [
                { id: "consumer", kind: "service", label: "Consumer Worker", col: 0, row: 0 },
                { id: "client", kind: "function", label: "createServiceClient(env.BACKEND)", col: 1, row: 0 },
                { id: "host", kind: "function", label: "Ledger Lunora app", col: 2, row: 0 },
                { id: "shard", kind: "shard", label: "ShardDO per account", col: 3, row: 0 },
            ],
            edges: [
                { from: "consumer", to: "client", label: "service binding" },
                { from: "client", to: "host", label: "query / mutation / action" },
                { from: "host", to: "shard", label: "shardKey: account" },
            ],
        },
        mapping: [
            { cloudflare: "Durable Object class in one Worker", lunora: '`.shardBy("accountId")` tables in one Lunora host app' },
            { cloudflare: "Cross-script RPC binding", lunora: "`createServiceClient(env.BACKEND)` from `@lunora/client/service`" },
            { cloudflare: "Custom error encoding (`RpcException`)", lunora: "Throw `LunoraError` with a code/status; the client reconstructs it" },
            { cloudflare: "Paged RPC results", lunora: "Cursor query (`.take(200)`) instead of returning every row" },
        ],
        related: [
            { label: "Services", to: "/docs/concepts/services" },
            { label: "Client", to: "/docs/packages/client" },
            { label: "Sharding", to: "/docs/concepts/sharding" },
            { label: "Error handling", to: "/docs/concepts/error-handling" },
        ],
    },
];

const patternBySlug = new Map(patterns.map((pattern) => [pattern.slug, pattern]));

const getPattern = (slug: string): Pattern | undefined => patternBySlug.get(slug);

const USE_LABEL: Record<PatternUse, string> = {
    ai: "AI",
    analytics: "Analytics Engine",
    auth: "Auth",
    caching: "Edge cache",
    containers: "Containers",
    d1: "D1",
    functions: "Functions",
    http: "HTTP routes",
    kv: "Workers KV",
    mcp: "MCP",
    pipelines: "Pipelines",
    queues: "Queues",
    r2sql: "R2 SQL",
    ratelimit: "Rate limiting",
    realtime: "Realtime",
    scheduler: "Cron / scheduler",
    services: "Service bindings",
    shards: "Sharded DOs",
    storage: "R2 storage",
    vectors: "Vectorize",
    workflows: "Workflows",
};

export const ALL_USES: PatternUse[] = Object.keys(USE_LABEL) as PatternUse[];
export { getPattern, patterns, USE_LABEL };
export type { Pattern, PatternDiagram, PatternEdge, PatternKind, PatternMapping, PatternNode, PatternUse };
