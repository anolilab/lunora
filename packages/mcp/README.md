<!-- START_PACKAGE_OG_IMAGE_PLACEHOLDER -->

<a href="https://www.anolilab.com/open-source" align="center">

  <img src="__assets__/package-og.svg" alt="mcp" />

</a>

<h3 align="center">Model Context Protocol server exposing a Lunora deployment to AI agents</h3>

<!-- END_PACKAGE_OG_IMAGE_PLACEHOLDER -->

<br />

<div align="center">

[![typescript-image][typescript-badge]][typescript-url]
[![Apache-2.0 licence][license-badge]][license]
[![npm version][npm-version-badge]][npm-version]
[![npm downloads][npm-downloads-badge]][npm-downloads]
[![PRs Welcome][prs-welcome-badge]][prs-welcome]

</div>

---

<div align="center">
    <p>
        <sup>
            Daniel Bannert's open source work is supported by the community on <a href="https://github.com/sponsors/prisis">GitHub Sponsors</a>
        </sup>
    </p>
</div>

---

[Model Context Protocol](https://modelcontextprotocol.io) servers for Lunora, in two flavours:

- **Deployment** (the main entry) — exposes a deployed Lunora app to AI agents: introspection tools (`lunora_list_functions`, `lunora_list_tables`, `lunora_get_function_schema`, `lunora_explain_access`) and invocation tools (`lunora_run_query`, `lunora_run_mutation`, `lunora_run_action`), each backed by `@lunora/client` over HTTP RPC. Needs an admin token.
- **Documentation** ([`@lunora/mcp/docs`](#documentation-server)) — exposes the framework's _docs_ so an agent writing Lunora code can look up the real API instead of guessing. Credential-free, and safe to host publicly; Lunora runs it at `https://lunora.sh/mcp`.

Most users never install this package directly — `lunora mcp install` wires both servers into their editor. See [`@lunora/cli`](https://www.npmjs.com/package/@lunora/cli).

Part of the [Lunora](https://github.com/anolilab/lunora) framework — a type-safe, real-time backend on Cloudflare Workers + Durable Objects with a Vite-first DX.

## Tools

| Tool                           | Description                                                                                                                                                                     |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `lunora_list_functions`        | List the deployment's public functions (queries, mutations, actions) with their kinds.                                                                                          |
| `lunora_list_tables`           | List the deployment's `.global()` tables with their row counts.                                                                                                                 |
| `lunora_get_function_schema`   | Return a function's argument descriptors and kind by path, so a caller can construct a valid arguments object.                                                                  |
| `lunora_explain_access`        | Explain whether RLS lets a caller read or write a table through a procedure, and which policies matched. Runs the policies and mask() bypass predicates only; reads no rows.    |
| `lunora_run_query`             | Run a query and return its result. Read-only.                                                                                                                                   |
| `lunora_explain_error`         | Explain a Lunora error code or message from the static error catalog. Needs no deployment.                                                                                      |
| `lunora_run_mutation`          | Run a mutation. Writes data. Asks the person through the client when it can, else two-step: propose, then confirm with the returned `actionDigest`.                             |
| `lunora_run_action`            | Run an action. May call external services. Asks the person through the client when it can, else two-step: propose, then confirm with the returned `actionDigest`.               |
| `lunora_get_logs`              | Read the deployment's recent log entries (newest first). Requires an admin token.                                                                                               |
| `lunora_get_issues`            | List errors grouped into Issues by fingerprint, with counts and triage status. Requires an admin token.                                                                         |
| `lunora_get_alerts`            | The alert rules, the incidents they notified and each firing's delivery state. Requires an admin token.                                                                         |
| `lunora_get_advisories`        | List the deployment's schema/query advisories. Requires an admin token.                                                                                                         |
| `lunora_get_query_insights`    | Per-statement execution counts and latency over a recent window. Requires an admin token.                                                                                       |
| `lunora_get_migration_status`  | Which migrations are applied and which are pending. Requires an admin token.                                                                                                    |
| `lunora_get_schedule_outbox`   | Deferred `ctx.scheduler` jobs the scheduler has not accepted yet, retrying or parked. Requires an admin token.                                                                  |
| `lunora_get_vector_sync_queue` | Rows whose vector index entry is not synced yet, retrying or parked. Requires an admin token.                                                                                   |
| `lunora_find_related`          | Follow foreign keys out of one row and return the connected rows. Reads through the admin writer, so RLS and column masks do not apply. Requires `LUNORA_MCP_ALLOW_DATA_READS`. |
| `agent_<name>`                 | Start a durable [`@lunora/agent`](https://www.npmjs.com/package/@lunora/agent) run and await its answer. One tool per exposed agent. Requires agents enabled.                   |
| `lunora_agent_status`          | Poll a running agent by `threadKey` and return its answer once finished. Requires agents enabled.                                                                               |

### Recommended agent flow

```
1. lunora_list_functions          → discover available paths and their kinds
2. lunora_get_function_schema     → retrieve the argument descriptors for a specific path
3. lunora_run_query / lunora_run_mutation / lunora_run_action
                                  → call the function with a well-formed arguments object
                                    (the two write tools take a second, confirming call)
```

### Write confirmation

`LUNORA_MCP_ALLOW_WRITES` decides whether this server may write at **all**. It
never said anything about whether a _particular_ write was reviewed, so past that
gate `lunora_run_mutation` and `lunora_run_action` confirm each write one of two
ways: by asking the person through the client, or by a two-call digest handshake.

#### Asking the person directly (elicitation)

When the client declared the MCP `elicitation` capability at `initialize`, and the
server runs over a transport that carries a session, the server asks the client to
prompt the person and waits for the answer. That is the `lunora-mcp` binary,
`lunora mcp serve`, and `connectStdio`, `connectFunctionStdio` and
`connectLocalStdio`. The prompt shows the tool, the operation with a
`[DESTRUCTIVE]` marker, the function, the shard key and idempotency key, and every
argument with its size ("array of 400") and a clipped preview. A `v.sensitive`
argument shows as `«sensitive»`.

- **Accept** runs the write, once.
- **Decline** or **cancel** refuses it (`WRITE_DECLINED` or `WRITE_CANCELLED`) and runs nothing.
- A client error, a timeout (the ten-minute review window) or a cancelled call refuses it too (`CONFIRMATION_UNAVAILABLE`). It never falls back to the digest.
- The window is also capped by the **client's own tool-call timeout** (60 seconds by default in the MCP SDK), which the server cannot see. While the person reads, a call that carries a `progressToken` sends a progress notification every 20 seconds, so a client that resets its timeout on progress keeps waiting. A client that does not gives up at its own limit and cancels the call; nothing is written, but the model sees the client's generic timeout, may retry, and the person is asked again. Raise the client's timeout (or enable reset-on-progress) to get the full window.

The call returns when the person answers. There is no digest to carry, so
`confirmed` and `actionDigest` are ignored: a digest the model holds can never
stand in for the person's answer. The accepted prompt and the executed call are the
same call, so an acceptance cannot be applied to a different operation or replayed
later, and two identical calls ask twice.

Everything the model controls in the prompt is shown as JSON, clipped to 160
characters per value and 12 arguments (what is cut is counted, never dropped
silently) and escaped: control, bidi and zero-width characters, the grapheme joiner
and variation selectors, blank-drawing fillers, `<`, `>`, `&`, backticks, `*`, `~`
and parentheses become `\uXXXX`, so a value cannot hide text, forge a line or
become markup. A clipped view is a real limit:
for a very large argument the person sees a preview and its size, not the whole
value, and when anything was cut the prompt says `PARTIAL VIEW` and that the write
runs with the full arguments.

Elicitation changes how an allowed write is **confirmed**, never what is allowed:
`allowWrites`, the token scopes and the function allowlist run first. To keep the digest handshake on a stdio
server, set `LUNORA_MCP_DIGEST_WRITES=1` for `lunora-mcp`, pass `--digest-writes` to `lunora mcp serve`, or pass
`elicitWrites: false` to `connectStdio`, `connectLocalStdio` or `connectFunctionStdio`. A
session transport you wire yourself (`createLunoraMcpServer` plus your own
transport) opts in with `elicitWrites: true`. The stateless HTTP handlers
(`createMcpFetchHandler` and `createAuthedMcpFetchHandler`, including through the
Worker entry) serve one request per server with no session, so they cannot ask and
always use the digest handshake below, whatever the client declares.

#### The digest handshake (no elicitation, and stateless HTTP)

The first call **executes nothing**. It returns the proposed action and a digest:

```jsonc
{
    "status": "action_required",
    "actionDigest": "1789129912052.0ZR2…",
    "expiresAt": "2026-09-11T14:41:52.052Z",
    "proposedAction": {
        "tool": "lunora_run_mutation",
        "kind": "mutation",
        "functionPath": "messages:send",
        "args": { "roomId": "r1", "text": "hi" },
    },
    "nextStep": "Show proposedAction to a human. To execute, call …",
}
```

Render `proposedAction` for a human, then call the same tool again — before
`expiresAt` — with the identical `functionPath` / `args` / `shardKey` /
`idempotencyKey`, plus `confirmed: true` and that `actionDigest`. Only then does
the write happen.

The digest is `<expiresAt>.<signature>`, where the signature is an HMAC over a
canonical (sorted-key) encoding of the tool name, function path, arguments, shard
key, idempotency key **and that deadline**, keyed by the deployment's own
identity. A per-function server adds a fingerprint of the function's argument schema,
which the person is not shown, so a reload that changes the schema between the proposal and the confirmation
needs a fresh proposal. So:

- **Argument key order is irrelevant** — re-serializing `args` does not invalidate a confirmation.
- **Any real edit invalidates it.** A different target, argument, or shard key produces a different digest, and the confirmation is refused with nothing written. That is the guarantee: what executes is exactly what was reviewed.
- **It expires after 10 minutes.** The deadline travels in the clear (the verifying instance has to read it) but is signed alongside the proposal, so moving it breaks the signature. An expired digest is refused, not silently re-proposed — call again without `confirmed` for a fresh one.
- **No server state is involved.** The HTTP handler serves statelessly (a fresh server per request), so a confirmation is revalidated by recomputation on whichever instance receives it, not looked up in a store.

`idempotencyKey` is optional and is folded into the digest. A client that timed
out can resubmit the confirmation it already holds, for as long as that digest is
inside its window, without asking for a second review; and a deliberately-repeated
identical write under a **new** key gets its own review instead of riding the
first one. It does **not** deduplicate the write: this server keeps no state
between requests and never forwards the key to your function, so a resubmitted
confirmed call executes again. Make the function itself idempotent if the write
must happen at most once.

#### What the digest handshake does not do

It binds **intent, not human presence**, and the difference matters when you
decide whether to enable writes at all.

A verified digest proves the call about to run is exactly the call that was
proposed, on this deployment, inside its window. It does **not** prove a human
saw it, and no server-side check can: the digest travels through the model, and
the stateless HTTP handler has no session, end-user identity or UI to ask
through. MCP puts the human-in-the-loop at the **host**. The client is what
renders a tool call for approval. A client that asks nobody can take the digest it
was just handed, send it straight back with `confirmed: true`, and the write runs.
Elicitation above is the way past this where a session exists.

That is why writes are off by default and refused at dispatch as well as omitted
from `ListTools`: enabling `LUNORA_MCP_ALLOW_WRITES` is **your** statement that
the client on the other end does the asking. Treat the handshake as a client-UI
affordance and an audit record of what was proposed, not as a gate against the
model.

Two more scope limits, stated rather than implied:

- **The digest is deployment-wide, not principal-bound.** Its key is the domain separator, the deployment URL and the admin bearer — nothing identifying a user. On an OAuth-fronted server (`createAuthedMcpFetchHandler`) every principal shares that bearer, so within the 10-minute window any principal holding write scope can confirm another's identical proposal. Binding it to a person would mean folding the verified `sub` claim into the signing key, which this package does not do today.
- **It survives an admin-bearer rotation only as long as the bearer does.** Rotating `LUNORA_ADMIN_TOKEN`, or moving the deployment URL, invalidates every outstanding digest — which is the intended behaviour, not a bug to work around.

### Observability tools (privileged)

The eight `lunora_get_*` observability tools are read-only, but they surface the
deployment's **operational data** — log lines, request metadata, and grouped
error messages, all of which may contain user data, and all of which land in the
model's context (and therefore at its provider). They are therefore **off by
default**: set `LUNORA_MCP_ALLOW_OBSERVABILITY=1` (or pass
`allowObservability: true`) to expose them. Without it they are omitted from
`ListTools` entirely and refused at dispatch, the same omit-don't-refuse rule the
write tools use. They are independent of `LUNORA_MCP_ALLOW_WRITES` (`lunora mcp serve --allow-writes`), which is about
changing data, not reading operational data — and independent of the admin
bearer, which every tool already needs, so holding it is not the opt-in.

They return `structuredContent` alongside the usual text block, described by each
tool's `outputSchema` (MCP revision `2025-06-18` and later; older clients keep
reading the text block). All but `lunora_get_migration_status` take a `limit`
clamped server-side; migration status takes only `shardKey` and returns every
migration, because truncating that list would hide the pending one. Each also
takes an optional `shardKey` — on a `.shardBy()`-partitioned deployment these
reads are **per-shard**, not deployment-wide. A `shardKey` that is not a string is
refused with `BAD_REQUEST`, here and on the run tools, rather than read as the
default shard; omitted, `null` or `""` means the default shard.

### Raw row reads (privileged)

`lunora_find_related` is off by default and gated separately by
`LUNORA_MCP_ALLOW_DATA_READS=1` (or `allowDataReads: true`). It reads through the
deployment's admin writer, so RLS policies and column masks do **not** apply to the
rows it returns. It walks everything reachable within `depth` hops (maximum 4) of the
start row and returns it a page at a time (`limit`, default 50, maximum 200); pass the
returned `continueCursor` back as `cursor` until `isDone` is `true` to get the rest. Log lines and table rows are different data classes, so enabling
observability does not enable it. It takes `table` and `id`, and optionally `depth`,
`direction`, `edges`, `limit`, `cursor` and `shardKey`.

`lunora_get_function_schema` returns a JSON object with three fields:

- `path` — the function path (e.g. `"messages:send"`)
- `kind` — `"query"`, `"mutation"`, or `"action"`
- `args` — an array of argument descriptors (`name`, `kind`, `optional`, and optionally `element` or `table`)

The run tools take `args` as JSON, which has no bigint or bytes. Write one wire-tagged,
at any depth: `["$lunora.wire$","bigint","42"]` for `v.bigint()` and
`["$lunora.wire$","bytes","AQID"]` (canonical padded base64) for `v.bytes()`. A malformed
tag is refused with `BAD_REQUEST`, before a write is proposed. The per-function server
takes the untagged string instead, because it decodes by the function's schema.

## Install

```sh
npm install @lunora/mcp
```

Paid MCP tools (`createPaidMcpServer`) additionally need the optional peer [`@lunora/x402`](https://www.npmjs.com/package/@lunora/x402); it is loaded lazily, so installs that never charge for a tool don't pay for its dependency tree.

```sh
yarn add @lunora/mcp
```

```sh
pnpm add @lunora/mcp
```

## Usage

MCP clients spawn the `lunora-mcp` binary over stdio. Configuration comes from `LUNORA_URL` and `LUNORA_ADMIN_TOKEN` — both required (see [Tokens](#tokens)):

```jsonc
{
    "mcpServers": {
        "lunora": {
            "command": "lunora-mcp",
            "env": {
                "LUNORA_URL": "https://app.example.workers.dev",
                "LUNORA_ADMIN_TOKEN": "...",
            },
        },
    },
}
```

Or build a transport-agnostic server programmatically:

```ts
import { createLunoraMcpServer } from "@lunora/mcp";

const server = await createLunoraMcpServer({ url: "https://app.example.workers.dev", token: "..." });
await server.connect(myTransport);
```

## Expose your app's functions

`createLunoraMcpServer` fronts a deployment with generic tools (`lunora_run_query`, `lunora_run_mutation`, …). To give a model one tool per function in **your** app, with typed arguments, build the server from the OpenRPC document your app generates:

```ts
import { createFunctionMcpServer } from "@lunora/mcp";
import { openRpcSpec } from "./lunora/_generated/openrpc";

const server = await createFunctionMcpServer({
    url: env.LUNORA_URL,
    token: caller.token, // the caller's bearer, not an admin token
    openRpcSpec,
    allowWrites: false,
});
```

For a Worker that serves MCP over HTTP, build the server per request, with the signed-in user's token, and hand it to `serveStateless`:

```ts
import { createFunctionMcpServer, serveStateless } from "@lunora/mcp/worker";

export default {
    async fetch(request: Request, env: Env): Promise<Response> {
        const user = await resolveUser(request); // your own session check
        const server = await createFunctionMcpServer({ url: env.LUNORA_URL, token: user.token, openRpcSpec });

        return serveStateless(server, request);
    },
};
```

Requirements and behaviour:

- **Generate the document.** Pass `apiSpec: "openrpc"` (or `"both"`) to the Vite plugin, or run `lunora codegen --api-spec openrpc`. Without it, `_generated/openrpc.ts` is not emitted and the import fails.
- **Identity is the caller's.** Each tool runs as `token` through the public RPC path, so auth and row-level security apply as they do in the app. Nothing calls `/_lunora/admin/*`, so no admin token is needed.
- **One tool per query, mutation, action and stream.** Internal functions are not listed. The tool name is the function path with non-identifier characters replaced by `_` (`billing/invoices:create` → `billing_invoices_create`). Construction rejects if two functions map to one name or a name exceeds 64 characters.
- **The MCP SDK loads on first use.** `createFunctionMcpServer`, `createToolServer` and the docs and local servers are async: they `import()` `@modelcontextprotocol/sdk` when the first server is built, so a Worker that mounts MCP does not evaluate the SDK at startup. `createPaidMcpServer` stays synchronous (register tools at module scope as before); its `fetchHandler` loads the SDK on the first request. `@lunora/client` loads the same way, not at startup: the HTTP handlers build their client on the first request, and a function server builds its own on the first `tools/call` that has a URL (`tools/list` makes no network call and builds none). A handler given fixed options still throws when it is built if they cannot yield a client (no `url`, no `token`), rather than on the first request. A `server` function passed to `createAuthedMcpFetchHandler` is resolved after each authorized request arrives, so a missing `url` or `token` in what it returns fails then, not at construction.
- **Descriptions come from the doc comment** above `export const name = query(…)`. A function without one gets a generated sentence.
- **Writes are off by default.** With `allowWrites: false`, mutation and action tools are not listed and a direct call is refused. With it on, each write is confirmed as in [Write confirmation](#write-confirmation): the person is asked through the client when it supports elicitation, else the two-step digest handshake runs. Writes need a `token` on either path: the digest is keyed by it, and a write without one is refused before the person is asked. A write tool has no `outputSchema`, because a digest call's first result is a proposal rather than the function's result.
- **Arguments are decoded.** A `v.bigint()` argument arrives as a decimal string and is converted back to a `bigint`; a `v.bytes()` argument arrives as base64 and is converted to an `ArrayBuffer`. A nullable or union argument is decoded through the one branch the value fits: its JSON type, its `const`, the `const` properties of an object (a discriminator), and the carrier of a string (a decimal for `v.bigint()`, canonical base64 for `v.bytes()`). A value that still fits several branches (`v.union(v.string(), v.bigint())` with `"5"`) is sent as it is, because picking one would guess. A decimal string whose length is a multiple of four is also canonical base64, so a `v.bigint()`-or-`v.bytes()` union leaves it as it is.
- **Results match `.output()`.** A declared object output is returned as `structuredContent` and checked against the `outputSchema`. A non-object output is wrapped as `{ result }`, because MCP requires an object root. `result` is not required in that wrapper, since a handler whose output is optional returns `undefined`, which arrives as an empty object. An object output that returns `undefined` is sent as `{}`, and its `outputSchema` admits the empty object, because the document does not say whether an output can be absent. The same schema therefore accepts `{}` for a required object output too. A function with no `.output()` has no `outputSchema`.
- **A changed document is announced on the next request.** `openRpcSpec` may be a function that returns the document, and it is read on each `tools/list` and `tools/call`. The tools are rebuilt, and the client is told its tool list changed, when a request finds the document different. A host that wants the change announced before any request has to make a request itself, or watch the file as `lunora mcp serve --functions` does.
- **A stream is a read-only tool that collects its chunks.** The call runs the stream to completion and returns every chunk, in order, as the text block, with no `outputSchema` and no wrapping. A mid-stream error is an error result. When the caller aborts, the stream is cancelled on the Lunora socket. A stream is capped at 10,000 chunks (`MAX_STREAM_CHUNKS`): the chunk past the cap cancels the stream and returns a `PAYLOAD_TOO_LARGE` error with no chunks. A stream is also capped at 16 MiB of collected chunk JSON (`MAX_STREAM_BYTES`), and the chunk past that cap cancels it the same way. Neither cap bounds the time a stream may run.
- **Sensitive arguments** (`v.sensitive`) are masked in a write proposal, whole argument at a time, wherever the sensitive value sits inside it. The call is sent on a reference that the client never queues offline.
- **The deployment URL can resolve late.** `url` may be a function, read on every call. While it returns `undefined`, a call returns `SERVICE_UNAVAILABLE` and the server keeps running. A stream cancelled by the caller returns a `CANCELLED` error, not the chunks it had.
- **Over stdio, for an editor:** `connectFunctionStdio(options)`, from the root entry or `@lunora/mcp/node`, builds the server and connects it to stdio. The CLI does the same with `lunora mcp serve --functions --token <your bearer>`, and it starts before `lunora dev` is running. The `--token` is the only bearer that mode uses: the project's admin token is never sent to these tools.
- **Stream progress** is one `notifications/progress` per chunk (the progress value is the chunk's index, with no total), sent only when the request carries a `progressToken`. It reaches the caller only over a transport that delivers notifications during the call. `serveStateless` answers each request as a single JSON body, so there the chunks still arrive in the result, but no progress does.
- **Not yet supported:** `shardKey` is always accepted even for an unsharded function.

## Count tool calls

Every server factory takes `onToolCall`: `createToolServer` in its last argument, the others in their options. It is told about each finished `tools/call`: the tool, whether the call failed, and how long it took. It gets no arguments and nothing about the caller.

An MCP endpoint is an HTTP route, and an HTTP route has no `ctx.metrics`. Pass the call to a mutation and record it there with `recordToolCall`:

```ts
// lunora/usage.ts
import { recordToolCall } from "@lunora/mcp/worker";

import { internalMutation, v } from "./_generated/server";

export const toolCalled = internalMutation.input({ durationMs: v.number(), ok: v.boolean(), tool: v.string() }).mutation(async ({ args, ctx }) => {
    recordToolCall(ctx.metrics, args);
});
```

```ts
// in the route
const server = await createToolServer(info, tools, undefined, {
    onToolCall: async (call) => {
        const recorded = ctx.runMutation(internal.usage.toolCalled, call);

        ctx.waitUntil?.(recorded);
        await recorded;
    },
});
```

- `recordToolCall` writes `mcp.server.operation.duration`, a histogram in seconds, with the tool in `gen_ai.tool.name`.
- A call that names a tool the server does not have is reported as `unknown`. The caller chose that text, and each one would start a series of its own.
- The answer never waits for the callback, and an error from it is dropped. On Workers, hold its work with `ctx.waitUntil`, or it is cancelled once the response is sent.
- The Studio can chart the last 24 hours when the shard keeps a metric history (`metricHistory: true`). For longer periods, write a counter of your own in the same mutation.

## Expose an agent

A deployment's durable [`@lunora/agent`](https://www.npmjs.com/package/@lunora/agent) agents can be fronted as MCP tools. This is **opt-in and fail-closed**, mirroring `allowWrites`: starting an agent run is a side effect, so the agent tools are omitted from the advertised list _and_ refused at dispatch unless you explicitly enable them. `@lunora/mcp` takes no dependency on `@lunora/agent` — it reaches the agent's public `agents:agentRun` mutation over RPC like any other function.

Two opt-ins are needed, on **both** sides:

1. **On the agent**, `defineAgent({ publicRun: true })`. `agents:agentRun` refuses
   any agent without it (`FORBIDDEN`), because starting a durable run from
   outside the deployment is a side effect the agent's author has to allow. The
   env vars below do not grant it — an agent exposed here but not marked
   `publicRun` is advertised and fails on its first call.
2. **On this server**, the env vars (or the matching `createLunoraMcpServer` options):

- `LUNORA_MCP_ALLOW_AGENTS` — set to `1`/`true`/`yes`/`on` to expose the agent tools. Default: agents disabled.
- `LUNORA_MCP_AGENTS` — a `;`-separated list of `name:description` pairs selecting which agents to expose, e.g. `"support:Support questions;billing:Billing help"`.
- `LUNORA_MCP_AGENT_TIMEOUT_MS` (optional) — wall-clock budget a single `agent_<name>` call awaits before returning a pending result to poll.

```jsonc
{
    "mcpServers": {
        "lunora": {
            "command": "lunora-mcp",
            "env": {
                "LUNORA_URL": "https://app.example.workers.dev",
                "LUNORA_ADMIN_TOKEN": "...",
                "LUNORA_MCP_ALLOW_AGENTS": "1",
                "LUNORA_MCP_AGENTS": "support:Support questions;billing:Billing help",
            },
        },
    },
}
```

Each exposed agent gets an `agent_<name>` tool taking `prompt` (required), an optional `threadKey` (reuse to continue a conversation; omit to start a new thread), and an optional `title`. The tool starts a durable run and awaits it up to the timeout budget; if the run outlasts the budget it returns a pending result whose `threadKey` you feed to the generic `lunora_agent_status` tool to poll for the final answer.

**Limit:** a run paused for a tool approval or a secret request (`requestSecretTool`) cannot be resumed through MCP. MCP has no operation to approve, reject, supply or decline it, so the run waits for its owner to answer it in the app and otherwise expires. The status reports the run as `awaiting_input`, and that result's `hint` says the decision belongs in the app.

Who owns a run depends on how the server is reached. Behind the OAuth-protected `createAuthedMcpFetchHandler`, a run is **owned by the access token's user** (its `sub`): the agent tools dispatch with that user forwarded beside the admin bearer, so only that user can read or continue the thread, over MCP or in the app. That route takes the deployment's root admin token, not a named one. A token with no `sub` gets no agent tools, and a thread started before runs were owned this way has no owner, so it can no longer be continued here. An unauthenticated server (stdio, or `createMcpFetchHandler`) calls with the admin bearer alone, which resolves to **no** user, so the threads it starts have no owner and anyone who holds a `threadKey` can read and continue them; set `agentUserId` to a user you have verified to change that, and treat the `threadKey` as a secret otherwise.

### Tokens

`LUNORA_ADMIN_TOKEN` must be the deployment's **admin bearer**. It cannot be scoped down: `lunora_list_functions`, `lunora_list_tables`, and the allowlist precheck that runs before _every_ `lunora_run_*` call all hit admin-gated `/_lunora/admin/*` routes, so a least-privilege token returns `ADMIN_FORBIDDEN` on the first tool call. Constructing a server without one fails fast rather than advertising tools that cannot work.

The read-only guarantee therefore does **not** come from the token's scope — it comes from `LUNORA_MCP_ALLOW_WRITES` defaulting off, which omits the write tools from `tools/list` _and_ refuses them at dispatch. Treat the MCP server itself as the trust boundary: give it the admin token, and gate who can reach it (the OAuth-protected `createAuthedMcpFetchHandler` is the supported way to expose it beyond a local stdio process).

## Resources and annotations

Both servers implement MCP **tools**; the documentation server additionally exposes every page as an MCP **resource** (`lunora-docs:/docs/…`, `text/markdown`), so a client can enumerate and attach a page directly instead of the model having to guess a search query first.

Every tool carries **annotations** — `readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint` and a human-facing `title` — so a client can badge the read-only surface and confirm before a write. They are hints; the actual guarantee is still made at dispatch, where a write tool is refused unless writes are enabled.

## Documentation server

`@lunora/mcp/docs` is a second, independent surface: it serves **published documentation**, not a deployment. No credentials, no writes, no `@lunora/client` — and no Node built-ins, so it runs unchanged on Workers, Netlify/Vercel functions, Deno, and Bun.

| Tool                 | Description                                                           |
| -------------------- | --------------------------------------------------------------------- |
| `lunora_search_docs` | Search the docs; returns matching pages and sections with their URLs. |
| `lunora_get_doc`     | Return one page in full, as Markdown.                                 |
| `lunora_list_docs`   | List every page with its title and description.                       |

The tools read a `DocsIndex`, which has two implementations. A docs site wires up its own in-process index and mounts the server as an HTTP route:

```ts
import { createDocsMcpFetchHandler } from "@lunora/mcp/docs";

const handle = createDocsMcpFetchHandler({ index: myDocsIndex });

// e.g. in a Worker: export default { fetch: handle }
```

Anything else reads a published site over HTTP:

```ts
import { createDocsMcpServer, createRemoteDocsIndex } from "@lunora/mcp/docs";

const server = await createDocsMcpServer({ index: createRemoteDocsIndex({ baseUrl: "https://lunora.sh" }) });
```

Point a client at the hosted endpoint with no install at all:

```sh
claude mcp add --transport http lunora-docs https://lunora.sh/mcp
```

### Hosting it safely

`createDocsMcpFetchHandler` screens each request before the transport sees it, because this surface is meant to be public and unauthenticated:

- **Bodies are capped** (128 KiB by default; override with `maxRequestBytes`).
- **JSON-RPC batches are refused.** The stateless transport buffers a whole batch's replies into one response, so a single small request carrying thousands of `tools/call` messages would amplify into hundreds of megabytes out, with no session to rate-limit against. A docs client gains nothing from batching.
- `lunora_search_docs` bounds its `query`, and `lunora_list_docs` caps how many pages it serialises.

## Local development server

`createLocalMcpServer` / `connectLocalStdio` compose the docs tools, the deployment tools, and any extra tools a host supplies into one stdio server — this is what `lunora mcp serve` runs.

```ts
import { connectLocalStdio } from "@lunora/mcp";

await connectLocalStdio({
    // Consulted per tool call, so a dev server started later is picked up
    // without reconnecting.
    deployment: () => readMyDevServer(),
    docs: { baseUrl: "https://lunora.sh" },
    extraTools: myLocalTools,
});
```

The deployment tools are advertised even when the resolver currently returns nothing — MCP clients cache the tool list, so a surface that appeared only when the dev server happened to be up would stay invisible for the rest of the session. Calling one with nothing running returns an actionable error instead.

The observability tools are the exception: their gate is snapshotted when the tool list is built, so a session started before `lunora dev` never advertises them (and the cached list keeps them absent afterwards). Restart the MCP server once the dev server is up.

> This README covers the basics. For the full API, options, and guides, see the **[documentation](https://lunora.sh/docs)**.

## Related

- [`@lunora/client`](https://www.npmjs.com/package/@lunora/client) — the HTTP RPC client backing every tool.
- [`@lunora/cli`](https://www.npmjs.com/package/@lunora/cli) — deploy the app the server introspects and invokes.
- [`@lunora/server`](https://www.npmjs.com/package/@lunora/server) — defines the queries, mutations, and actions the tools call.
- [`@lunora/agent`](https://www.npmjs.com/package/@lunora/agent) — the durable agents the `agent_<name>` tools front over RPC.

## Supported Node.js Versions

Libraries in this ecosystem make the best effort to track [Node.js' release schedule](https://github.com/nodejs/release#release-schedule).
Here's [a post on why we think this is important](https://medium.com/the-node-js-collection/maintainers-should-consider-following-node-js-release-schedule-ab08ed4de71a).

## Contributing

If you would like to help take a look at the [list of issues](https://github.com/anolilab/lunora/issues) and check our [Contributing](https://github.com/anolilab/lunora/blob/alpha/.github/CONTRIBUTING.md) guidelines.

> **Note:** please note that this project is released with a Contributor Code of Conduct. By participating in this project you agree to abide by its terms.

## Credits

- [Daniel Bannert](https://github.com/prisis)
- [All Contributors](https://github.com/anolilab/lunora/graphs/contributors)

## Made with ❤️ at Anolilab

This is an open source project and will always remain free to use. If you think it's cool, please star it 🌟. [Anolilab](https://www.anolilab.com/open-source) is a Development and AI Studio. Contact us at [hello@anolilab.com](mailto:hello@anolilab.com) if you need any help with these technologies or just want to say hi!

## License

The Lunora mcp package is open-sourced software licensed under the [Apache-2.0][license].

<!-- badges -->

[license-badge]: https://img.shields.io/badge/license-Apache--2.0-blue.svg?style=for-the-badge
[license]: https://github.com/anolilab/lunora/blob/alpha/LICENSE.md
[npm-version-badge]: https://img.shields.io/npm/v/@lunora/mcp?style=for-the-badge
[npm-version]: https://www.npmjs.com/package/@lunora/mcp
[npm-downloads-badge]: https://img.shields.io/npm/dm/@lunora/mcp?style=for-the-badge
[npm-downloads]: https://www.npmjs.com/package/@lunora/mcp
[prs-welcome-badge]: https://img.shields.io/badge/PRs-welcome-brightgreen.svg?style=for-the-badge
[prs-welcome]: https://github.com/anolilab/lunora/blob/alpha/.github/CONTRIBUTING.md
[typescript-badge]: https://img.shields.io/badge/Typescript-294E80.svg?style=for-the-badge&logo=typescript
[typescript-url]: https://www.typescriptlang.org/
