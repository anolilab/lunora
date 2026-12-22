import type { FunctionDescriptor, FunctionReference } from "@lunora/client";
import type { LunoraAdminClient } from "@lunora/client/admin";
import { LunoraError } from "@lunora/errors";
import { ADMIN_FUNCTIONS } from "@lunora/shard-engine";
import { decodeWire, encodeWire } from "@lunora/wire";

import { callErrorTool, ERROR_TOOL_DEFINITIONS, ERROR_TOOL_NAMES } from "./error-tools";
import { callObservabilityTool, OBSERVABILITY_TOOL_DEFINITIONS, OBSERVABILITY_TOOL_NAMES } from "./observability-tools";
import { callRowReadTool, ROW_READ_TOOL_DEFINITIONS, ROW_READ_TOOL_NAMES } from "./row-read-tools";
import readShardKey from "./shard-key";
import { errorFromThrown, errorResult, ok } from "./tool-result";
import type { ToolDefinition, ToolInputSchema, ToolResult } from "./tool-types";
import type { HumanApproval } from "./write-confirmation";
import { confirmWrite, readConfirmation, WRITE_CONFIRMATION_PROPERTIES } from "./write-confirmation";

/**
 * The tool surface this MCP server exposes, and the router in front of it. Each
 * tool maps onto a method the `LunoraAdminClient` already provides, so an AI agent
 * can introspect a deployment (functions, global tables) and invoke its
 * functions over HTTP RPC.
 *
 * The surface is a TABLE of families ({@link TOOL_FAMILIES}), each one a
 * `{ definitions, names, call, gate? }` record. {@link toolDefinitions} is a
 * flatMap over the enabled families and {@link callTool} is "find the owning
 * family, check its gate, dispatch" — so a new family is one table row rather
 * than a name-set check plus a switch case plus a second gate check.
 *
 * Definitions and dispatch live here — separate from the server wiring — so the
 * behaviour is unit-testable against a mock client without driving a transport.
 */

const RUN_INPUT_SCHEMA: ToolInputSchema = {
    properties: {
        args: {
            description:
                'Arguments object passed to the function. A bigint or bytes value goes wire-tagged, at any depth: ["$lunora.wire$","bigint","42"], or ["$lunora.wire$","bytes","AQID"] with canonical padded base64.',
            type: "object",
        },
        functionPath: { description: 'Function reference, e.g. "messages:send"', type: "string" },
        shardKey: { description: "Optional shard key when the function is .shardBy()-partitioned", type: "string" },
    },
    required: ["functionPath"],
    type: "object",
};

const NO_INPUT_SCHEMA: ToolInputSchema = { properties: {}, type: "object" };

const FUNCTION_PATH_INPUT_SCHEMA: ToolInputSchema = {
    properties: {
        functionPath: { description: 'Function reference, e.g. "messages:send"', type: "string" },
    },
    required: ["functionPath"],
    type: "object",
};

const EXPLAIN_ACCESS_INPUT_SCHEMA: ToolInputSchema = {
    properties: {
        functionPath: { description: 'The procedure whose .use(rls(...)) steps decide, e.g. "messages:list"', type: "string" },
        identity: { description: "The caller's identity claims; a roles (or role) claim sets auth.roles. Needs userId. Omit for none.", type: "object" },
        nextRow: { description: "Required for update: the row after the write, checked as WITH CHECK.", type: "object" },
        operation: {
            description: "One of: read, insert, update, delete, restore (ctx.db.restore: the update policies on the current row only).",
            enum: ["read", "insert", "update", "delete", "restore"],
            type: "string",
        },
        row: {
            description:
                'For read: the row whose visibility to judge (omit to get the filter reads are narrowed by). Required for a write: the document an insert passes, or the current row. A live insert also judges the stored row once defaults fill it in: explain that row too when a default sets a policy column. A bigint, bytes or date value goes wire-tagged, e.g. ["$lunora.wire$","bigint","5"].',
            type: "object",
        },
        table: { description: "The table the operation touches.", type: "string" },
        userId: { description: "The caller's user id. Omit for the anonymous caller.", type: "string" },
    },
    required: ["functionPath", "table", "operation"],
    type: "object",
};

/** Introspection and queries touch no state; every call goes to the deployment. */
const READ_ONLY_ANNOTATIONS = { destructiveHint: false, idempotentHint: true, openWorldHint: true, readOnlyHint: true } as const;

/** The read-only tool surface: introspection + query. Always exposed. */
const READ_ONLY_TOOL_DEFINITIONS: ReadonlyArray<ToolDefinition> = [
    {
        annotations: { ...READ_ONLY_ANNOTATIONS, title: "List deployment functions" },
        description: "List the deployment's public functions (queries, mutations, actions) with their kinds.",
        inputSchema: NO_INPUT_SCHEMA,
        name: "lunora_list_functions",
    },
    {
        annotations: { ...READ_ONLY_ANNOTATIONS, title: "List global tables" },
        description: "List the deployment's .global() tables with their row counts. Names and row counts only — no column shapes.",
        inputSchema: NO_INPUT_SCHEMA,
        name: "lunora_list_tables",
    },
    {
        annotations: { ...READ_ONLY_ANNOTATIONS, title: "Describe a function's arguments" },
        description:
            "Return a function's argument descriptors (name, validator kind, whether it is optional) and its kind, so a caller can construct a valid arguments object. Call lunora_list_functions first to discover available function paths.",
        inputSchema: FUNCTION_PATH_INPUT_SCHEMA,
        name: "lunora_get_function_schema",
    },
    {
        annotations: { ...READ_ONLY_ANNOTATIONS, title: "Explain an RLS decision" },
        description:
            "Explain whether row-level security lets a caller read or write a table through a procedure: the decision (allow, deny, or the filter reads are narrowed to), its reason, and which policies matched or refused. Runs the policies and any mask() bypass predicate only, never the procedure, and reads no stored rows. Use it to find out why a call was denied or returned fewer rows than expected. A bigint, bytes or date value in the result comes wire-tagged, as inputs do.",
        inputSchema: EXPLAIN_ACCESS_INPUT_SCHEMA,
        name: "lunora_explain_access",
    },
    {
        annotations: { ...READ_ONLY_ANNOTATIONS, title: "Run a query" },
        description: "Run a query and return its result. Read-only.",
        inputSchema: RUN_INPUT_SCHEMA,
        name: "lunora_run_query",
    },
];

/** Names of the read-only tools — used to route dispatch to {@link callReadOnlyTool}. */
const READ_ONLY_TOOL_NAMES: ReadonlySet<string> = new Set(READ_ONLY_TOOL_DEFINITIONS.map((tool) => tool.name));

/**
 * The write tools' input schema: the shared run-tool triple plus the
 * confirmation handshake fields (`confirmed`, `actionDigest`, `idempotencyKey`).
 * Only `functionPath` stays required — the first call is the one that PROPOSES
 * the write, so a schema demanding a digest up front would be unsatisfiable.
 */
const WRITE_RUN_INPUT_SCHEMA: ToolInputSchema = {
    properties: { ...RUN_INPUT_SCHEMA.properties, ...WRITE_CONFIRMATION_PROPERTIES },
    required: ["functionPath"],
    type: "object",
};

/** How a write is confirmed, restated in every write tool's description because that is what the model actually reads. */
const HANDSHAKE_DESCRIPTION =
    'CONFIRMATION: when the client can prompt the person, the server asks them directly and the call returns once they answer: it runs only if they accept, and confirmed/actionDigest are ignored. Otherwise TWO-STEP: the first call does NOT execute. It returns status "action_required" with the proposed action, an actionDigest and the expiresAt it is good until; show that to a human, then call again before expiresAt with the IDENTICAL functionPath/args/shardKey plus confirmed: true and that actionDigest. Any change to the target or the arguments produces a different digest and needs a fresh review, and an expired digest is refused rather than re-proposed.';

/** The write tool surface (mutations + actions). Exposed ONLY when writes are enabled. */
const WRITE_TOOL_DEFINITIONS: ReadonlyArray<ToolDefinition> = [
    {
        // Not idempotent and not read-only: this is the distinction the whole
        // `allowWrites` gate exists for, now legible to a client's UI.
        annotations: { destructiveHint: true, idempotentHint: false, openWorldHint: true, readOnlyHint: false, title: "Run a mutation (writes data)" },
        description: `Run a mutation. Writes data. ${HANDSHAKE_DESCRIPTION}`,
        inputSchema: WRITE_RUN_INPUT_SCHEMA,
        name: "lunora_run_mutation",
    },
    {
        annotations: {
            destructiveHint: true,
            idempotentHint: false,
            openWorldHint: true,
            readOnlyHint: false,
            title: "Run an action (may call external services)",
        },
        description: `Run an action. May call external services — send mail, charge a card, hit a third-party API — so the confirmation is the only thing between a proposal and a real-world side effect. ${HANDSHAKE_DESCRIPTION}`,
        inputSchema: WRITE_RUN_INPUT_SCHEMA,
        name: "lunora_run_action",
    },
];

/** Names of the write tools — used to route dispatch and to gate them out of a read-only server. */
const WRITE_TOOL_NAMES: ReadonlySet<string> = new Set(WRITE_TOOL_DEFINITIONS.map((tool) => tool.name));

/** Extract and validate `functionPath` from an MCP `arguments` bag. */
const readFunctionPath = (input: Record<string, unknown>): string => {
    const { functionPath } = input;

    if (typeof functionPath !== "string" || functionPath.length === 0) {
        // BAD_REQUEST, not INTERNAL: the value comes from the model's own
        // `arguments` bag, so it is the caller's mistake — same as the
        // `readArgumentsBag` refusals below, and what the docs document.
        throw new LunoraError("BAD_REQUEST", '"functionPath" is required and must be a non-empty string');
    }

    return functionPath;
};

/** True for a JSON object (`{}`), excluding `null` and arrays (both are `typeof "object"`). */
const isPlainObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/** A short human label for a rejected `args` value, for the error message. */
const describeArgs = (value: unknown): string => (Array.isArray(value) ? "an array" : `a ${typeof value}`);

/**
 * Resolve the `args` bag for a run tool. Absent (`undefined`/`null`) → an empty
 * bag so an all-optional function runs with its defaults. A JSON-stringified
 * object (which LLMs very commonly emit, e.g. `args: "{\"limit\":5}"`) is parsed
 * and accepted. Anything else — a number, boolean, array, or a string that isn't
 * a JSON object — is REJECTED with a clear error rather than silently coerced to
 * `{}`, so the model gets a signal naming the actual mistake (wrong `args` type)
 * instead of a silent success with defaults, or a misdirecting "missing argument"
 * from the server validator.
 */
const readArgumentsBag = (raw: unknown): Record<string, unknown> => {
    if (raw === undefined || raw === null) {
        return {};
    }

    if (typeof raw === "string") {
        let parsed: unknown;

        try {
            parsed = JSON.parse(raw);
        } catch {
            throw new LunoraError("BAD_REQUEST", `"args" must be a JSON object; received a string that is not valid JSON`);
        }

        if (!isPlainObject(parsed)) {
            throw new LunoraError("BAD_REQUEST", `"args" must be a JSON object; the provided string decoded to ${describeArgs(parsed)}`);
        }

        return parsed;
    }

    if (!isPlainObject(raw)) {
        throw new LunoraError("BAD_REQUEST", `"args" must be a JSON object, got ${describeArgs(raw)}`);
    }

    return raw;
};

/** One run-tool call, read from its MCP `arguments` bag. */
interface RunArguments {
    /** The arguments as sent. A write's proposal and digest use these: a bigint or ArrayBuffer cannot be canonicalised or shown. */
    args: Record<string, unknown>;
    /** The same arguments with their wire tags decoded, as the function receives them. */
    decodedArgs: Record<string, unknown>;
    functionPath: string;
    shardKey: string | undefined;
}

const readRunArguments = (input: Record<string, unknown>): RunArguments => {
    const functionPath = readFunctionPath(input);
    const args = readArgumentsBag(input.args);
    let decodedArgs: Record<string, unknown>;

    try {
        decodedArgs = decodeWire(args) as Record<string, unknown>;
    } catch {
        throw new LunoraError("BAD_REQUEST", '"args" holds a value that is not valid wire encoding');
    }

    return { args, decodedArgs, functionPath, shardKey: readShardKey(input) };
};

const reference = (functionPath: string): FunctionReference => {
    return { __lunoraRef: functionPath };
};

/**
 * The deployment's public-function registry is static per deploy, but every run
 * tool (via {@link assertRunnable}) and `lunora_get_function_schema` needs it —
 * two sequential admin round trips per tool call without caching. Memoize
 * `listFunctions()` per client for a short TTL (freshness only matters across
 * redeploys) and cache the in-flight promise so a burst of concurrent tool calls
 * shares one fetch. A rejected fetch is evicted so the next call retries rather
 * than replaying the failure. Keyed by client via a `WeakMap` so a discarded
 * client's entry is collectable and separate servers don't share a cache.
 */
const FUNCTIONS_CACHE_TTL_MS = 30_000;

interface FunctionsCacheEntry {
    expiresAt: number;
    promise: Promise<FunctionDescriptor[]>;
}

const functionsCache = new WeakMap<LunoraAdminClient, FunctionsCacheEntry>();

const listFunctionsCached = (client: LunoraAdminClient): Promise<FunctionDescriptor[]> => {
    const now = Date.now();
    const cached = functionsCache.get(client);

    if (cached !== undefined && cached.expiresAt > now) {
        return cached.promise;
    }

    const promise = client.listFunctions().catch((error: unknown) => {
        // Don't leave a rejected fetch cached — evict this entry (unless a newer
        // one already replaced it) so the next call retries.
        if (functionsCache.get(client)?.promise === promise) {
            functionsCache.delete(client);
        }

        throw error;
    });

    functionsCache.set(client, { expiresAt: now + FUNCTIONS_CACHE_TTL_MS, promise });

    return promise;
};

/**
 * Resolve `functionPath` against the deployment's DISCOVERED public functions and
 * assert it exists and matches the expected kind. This is the allowlist: a run
 * tool can only invoke a path `lunora_list_functions` would surface, so an agent
 * can't reach internal/non-public function paths it invented, and can't run a
 * mutation/action through the query tool (or vice-versa). Throws on any mismatch.
 */
const assertRunnable = async (client: LunoraAdminClient, functionPath: string, expectedKind: "action" | "mutation" | "query"): Promise<FunctionDescriptor> => {
    const functions = await listFunctionsCached(client);
    const descriptor: FunctionDescriptor | undefined = functions.find((function_) => function_.path === functionPath);

    if (descriptor === undefined) {
        throw new LunoraError("NOT_FOUND", `function not found or not public: ${functionPath}`);
    }

    if (descriptor.kind !== expectedKind) {
        throw new LunoraError("BAD_REQUEST", `function ${functionPath} is a ${descriptor.kind}, not a ${expectedKind}`);
    }

    return descriptor;
};

/**
 * The confirmation handshake in front of one write. Returns the result to hand
 * back — the `action_required` proposal on an unconfirmed call, or a refusal
 * when the supplied digest does not verify — and `undefined` when the call is
 * confirmed and may execute. See `./write-confirmation`.
 *
 * Runs AFTER {@link assertRunnable}, so a proposal only ever describes a
 * function the deployment really exposes at the kind the tool claims: the
 * proposal a human reviews states that kind, and asking someone to approve a
 * call that would have failed anyway is worse than the error.
 */
const screenWrite = async (
    client: LunoraAdminClient,
    tool: string,
    kind: "action" | "mutation",
    run: { args: Record<string, unknown>; functionPath: string; shardKey: string | undefined },
    input: Record<string, unknown>,
    sensitiveArgs: ReadonlyArray<string>,
    approve: HumanApproval | undefined,
): Promise<ToolResult | undefined> => {
    const confirmation = readConfirmation(input);

    const proposal = { ...run, idempotencyKey: confirmation.idempotencyKey, kind, tool };

    return confirmWrite(client, proposal, sensitiveArgs, { approve, confirmation });
};

/**
 * The names of a function's `v.sensitive` arguments, from the discovery descriptor.
 * The proposal shows them masked, and the call is made through a sensitive reference
 * so the client never queues it offline.
 */
const sensitiveArgumentNamesOf = (descriptor: FunctionDescriptor): string[] =>
    (descriptor.args ?? []).filter((argument) => argument.sensitive === true).map((argument) => argument.name);

/** Dispatch a read-only tool: introspection and query, no gate. */
const callReadOnlyTool = async (client: LunoraAdminClient, name: string, input: Record<string, unknown>): Promise<ToolResult> => {
    switch (name) {
        case "lunora_explain_access": {
            // The deployment validates the rest; only the arguments bag shape is checked here, as for the run tools.
            // Decoded first, as the Studio and the CLI do: the client would encode a wire tag as a literal array.
            const functionPath = readFunctionPath(input);
            let args: Record<string, unknown>;

            try {
                args = decodeWire({ ...input, functionPath }) as Record<string, unknown>;
            } catch {
                throw new LunoraError("BAD_REQUEST", "the arguments are not valid wire-encoded values");
            }

            // Re-tagged, so a bigint or bytes operand in a filter does not read as the string it prints as.
            return ok(encodeWire(await client.query(reference(ADMIN_FUNCTIONS.explainAccess), args)));
        }
        case "lunora_get_function_schema": {
            const functionPath = readFunctionPath(input);
            const functions = await listFunctionsCached(client);
            const descriptor: FunctionDescriptor | undefined = functions.find((function_) => function_.path === functionPath);

            if (descriptor === undefined) {
                return errorResult("NOT_FOUND", `function not found: ${functionPath}`);
            }

            return ok({ args: descriptor.args ?? [], kind: descriptor.kind, path: descriptor.path });
        }
        case "lunora_list_functions": {
            return ok(await listFunctionsCached(client));
        }
        case "lunora_list_tables": {
            return ok(await client.listGlobalTables());
        }
        case "lunora_run_query": {
            const { decodedArgs, functionPath, shardKey } = readRunArguments(input);

            await assertRunnable(client, functionPath, "query");

            return ok(await client.query(reference(functionPath), decodedArgs, { shardKey }));
        }
        default: {
            throw new LunoraError("INTERNAL", `unknown read-only tool: ${name}`);
        }
    }
};

/**
 * Dispatch a write tool.
 *
 * The `allowWrites` gate has already passed by the time this runs — it gates the
 * SURFACE. Each individual write additionally goes through {@link screenWrite}'s
 * two-step confirmation here, so "this server may write" and "this write was
 * reviewed" stay separate questions.
 */
const callWriteTool = async (client: LunoraAdminClient, name: string, input: Record<string, unknown>, approve?: HumanApproval): Promise<ToolResult> => {
    if (name !== "lunora_run_action" && name !== "lunora_run_mutation") {
        throw new LunoraError("INTERNAL", `unknown write tool: ${name}`);
    }

    const kind = name === "lunora_run_action" ? "action" : "mutation";
    const { args, decodedArgs, functionPath, shardKey } = readRunArguments(input);

    // Read fresh: a redeploy within the cache window may have marked an argument sensitive, and
    // the proposal built below must mask it. Writes are rare and confirmed by a person, so the
    // extra fetch costs nothing that matters.
    functionsCache.delete(client);

    const descriptor = await assertRunnable(client, functionPath, kind);
    const sensitiveArgs = sensitiveArgumentNamesOf(descriptor);

    const gate = await screenWrite(client, name, kind, { args, functionPath, shardKey }, input, sensitiveArgs, approve);

    if (gate !== undefined) {
        return gate;
    }

    const target = sensitiveArgs.length === 0 ? reference(functionPath) : { __lunoraRef: functionPath, sensitive: true as const };

    // A tool call wants its answer now, so a mutation is never queued for later. That also keeps
    // an argument that became sensitive after the cached descriptor was read from reaching an
    // offline queue: the descriptor decides how the call is MASKED, not whether it may be stored.
    return ok(
        kind === "action" ? await client.action(target, decodedArgs, { shardKey }) : await client.mutation(target, decodedArgs, { onlineOnly: true, shardKey }),
    );
};

/** The opt-in flags `toolDefinitions` and `callTool` accept, by name. */
type ToolGate = "allowDataReads" | "allowObservability" | "allowWrites";

/**
 * The scopes a verified token must carry before the authed path opens the raw-row
 * and observability families. Declared once here: the authed path reads them to
 * derive the flags per request, and the challenge names them. Lunora does not
 * issue these scopes. The OAuth server must list them in its `mcp({ scopes })`.
 */
const DATA_READ_SCOPE = "lunora:data-read";
const OBSERVABILITY_SCOPE = "lunora:observability";

/**
 * The opt-in flags as the caller actually passed them.
 *
 * Deliberately `unknown` rather than `boolean`: both consumers are exported and
 * reachable from plain JS and from env plumbing, so a truthy string like
 * `"false"` or `"0"` must not opt in. {@link isOptedIn} is the one place that
 * decides, and an `unknown` bag is what keeps that comparison honest instead of
 * one the compiler (and the lint rule) believes is redundant.
 */
type ToolGates = Partial<Record<ToolGate, unknown>>;

/** Fail closed: only the boolean `true` opts in, whatever a caller actually passed. */
const isOptedIn = (value: unknown): boolean => value === true;

/** The opt-in guarding one family, and the refusal a call to it earns without that opt-in. */
interface ToolGateSpec {
    flag: ToolGate;
    refuse: (name: string) => string;
    /** The token scope that also opens this family on the authed path. Absent for families gated by no scope. */
    scope?: string;
}

/**
 * One family of tools: the definitions it advertises, the names it owns, how it
 * dispatches, and the opt-in guarding it.
 *
 * The gate is declared ONCE and consumed twice — {@link toolDefinitions} omits a
 * closed family's definitions, {@link callTool} refuses its names at dispatch.
 * Both halves are that guarantee: an AI agent can't invoke what it can't see,
 * and a client that ignores the advertised list must still be refused. A gate
 * that lived in only one of the two places would satisfy exactly half of it.
 */
interface ToolFamily {
    /**
     * Dispatch a call this family owns. May throw; {@link callTool} turns that into an error result.
     * `approve` asks the person to approve a write, and only the write family reads it.
     */
    call: (client: LunoraAdminClient, name: string, input: Record<string, unknown>, approve?: HumanApproval) => Promise<ToolResult> | ToolResult;
    definitions: ReadonlyArray<ToolDefinition>;
    /** Absent for the always-exposed tiers. */
    gate?: ToolGateSpec;
    names: ReadonlySet<string>;
}

/**
 * The surface, in the order it is advertised: the two always-on tiers first,
 * then each gated one.
 *
 * The error tools are always on for a different reason than the read-only ones:
 * they answer from `@lunora/errors`' compiled-in catalog, so they carry no user
 * data, need no admin bearer, and are reachable with NO deployment at all (see
 * `./local`, which registers them on every local server).
 */
const TOOL_FAMILIES: ReadonlyArray<ToolFamily> = [
    { call: callReadOnlyTool, definitions: READ_ONLY_TOOL_DEFINITIONS, names: READ_ONLY_TOOL_NAMES },
    { call: (_client, name, input) => callErrorTool(name, input), definitions: ERROR_TOOL_DEFINITIONS, names: ERROR_TOOL_NAMES },
    {
        call: callRowReadTool,
        definitions: ROW_READ_TOOL_DEFINITIONS,
        gate: {
            flag: "allowDataReads",
            refuse: (name) =>
                `tool "${name}" is disabled: it returns raw table rows read through the deployment's ADMIN writer, so RLS policies and column masks do not apply. Enable it with the LUNORA_MCP_ALLOW_DATA_READS env var or the allowDataReads option; on the authed path the token also needs the ${DATA_READ_SCOPE} scope.`,
            scope: DATA_READ_SCOPE,
        },
        names: ROW_READ_TOOL_NAMES,
    },
    {
        call: callObservabilityTool,
        definitions: OBSERVABILITY_TOOL_DEFINITIONS,
        gate: {
            flag: "allowObservability",
            refuse: (name) =>
                `tool "${name}" is disabled: it reads the deployment's logs, request metadata and grouped errors — user data that would land at the model provider. Enable it with the LUNORA_MCP_ALLOW_OBSERVABILITY env var or the allowObservability option; on the authed path the token also needs the ${OBSERVABILITY_SCOPE} scope.`,
            scope: OBSERVABILITY_SCOPE,
        },
        names: OBSERVABILITY_TOOL_NAMES,
    },
    {
        call: callWriteTool,
        definitions: WRITE_TOOL_DEFINITIONS,
        gate: {
            flag: "allowWrites",
            refuse: (name) => `tool "${name}" is disabled: this MCP server is read-only. Enable writes with the LUNORA_MCP_ALLOW_WRITES env var.`,
        },
        names: WRITE_TOOL_NAMES,
    },
];

/**
 * The gate holding `family` back for `gates`, or `undefined` when it is open —
 * the single decision both halves of the omit-and-refuse guarantee read.
 */
const closedGate = (family: ToolFamily, gates: ToolGates): ToolGateSpec | undefined =>
    family.gate !== undefined && !isOptedIn(gates[family.gate.flag]) ? family.gate : undefined;

/**
 * The tools this server advertises: every family whose gate is open, in table
 * order. A gated family is OMITTED rather than refused — an AI agent can't
 * invoke what it can't see — and {@link callTool} re-checks the same gate at
 * dispatch, so the guarantee does not depend on a client honouring this list.
 */
const toolDefinitions = (gates: ToolGates = {}): ReadonlyArray<ToolDefinition> =>
    TOOL_FAMILIES.filter((family) => closedGate(family, gates) === undefined).flatMap((family) => family.definitions);

/** What {@link callTool} is told besides the call itself: the opt-in gates, and how a write is confirmed. */
interface CallToolOptions extends ToolGates {
    /** Asks the person to approve a write, and only the write family reads it. Absent, a write is confirmed by the digest handshake. */
    approve?: HumanApproval;
}

/**
 * Dispatch a tool call against `client`: find the family that owns `name`, check
 * its gate, hand off. Unknown tools and thrown errors are returned as `isError`
 * results (rather than rejections) so the calling model sees the failure as tool
 * output, per the MCP convention.
 *
 * Each gate is enforced HERE as well as in {@link toolDefinitions}, so a call to
 * a gated tool is refused even if the client somehow names one it was never
 * shown.
 */
const callTool = async (client: LunoraAdminClient, name: string, input: Record<string, unknown>, options: CallToolOptions = {}): Promise<ToolResult> => {
    const { allowDataReads = false, allowObservability = false, allowWrites = false, approve } = options;
    const family = TOOL_FAMILIES.find((candidate) => candidate.names.has(name));

    if (family === undefined) {
        return errorResult("NOT_FOUND", `unknown tool: ${name}`);
    }

    const closed = closedGate(family, { allowDataReads, allowObservability, allowWrites });

    if (closed !== undefined) {
        return errorResult("FORBIDDEN", closed.refuse(name));
    }

    try {
        return await family.call(client, name, input, approve);
    } catch (error: unknown) {
        return errorFromThrown(error);
    }
};

/**
 * The scope a tool needs on the authed path, or `undefined` when none is needed:
 * no scope gates it, or its family is closed under `gates`. A closed family is
 * refused at dispatch regardless of the token, so demanding a scope for it would
 * only send the client to re-authorize for nothing.
 */
const scopeForTool = (name: string, gates: ToolGates): string | undefined => {
    const family = TOOL_FAMILIES.find((candidate) => candidate.names.has(name));

    if (family?.gate?.scope === undefined || closedGate(family, gates) !== undefined) {
        return undefined;
    }

    return family.gate.scope;
};

/**
 * Each family a token scope can open, as the opt-in flag it sets and the scope
 * that pairs with it. Derived from {@link TOOL_FAMILIES}, so a new scoped family
 * is declared once.
 */
const SCOPED_GATES: ReadonlyArray<{ flag: ToolGate; scope: string }> = TOOL_FAMILIES.flatMap((family) =>
    family.gate?.scope === undefined ? [] : [{ flag: family.gate.flag, scope: family.gate.scope }],
);

export {
    callTool,
    DATA_READ_SCOPE,
    OBSERVABILITY_SCOPE,
    READ_ONLY_TOOL_DEFINITIONS,
    readArgumentsBag,
    SCOPED_GATES,
    scopeForTool,
    toolDefinitions,
    WRITE_TOOL_DEFINITIONS,
    WRITE_TOOL_NAMES,
};
export type { CallToolOptions, ToolGate, ToolGates };

export { OBSERVABILITY_TOOL_DEFINITIONS } from "./observability-tools";
export { ROW_READ_TOOL_DEFINITIONS } from "./row-read-tools";
export { type ToolDefinition, type ToolInputSchema, type ToolOutputSchema, type ToolResult } from "./tool-types";
