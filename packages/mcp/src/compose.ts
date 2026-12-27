/**
 * Compose several independent tool surfaces into one MCP server.
 *
 * `createLunoraMcpServer` hard-wires the deployment surface because it also has
 * to route dynamically-named `agent_<name>` tools. Everything else in this
 * package — the documentation tools, and the CLI's local dev tools — is a flat
 * list of `(definition, handler)` pairs, and those compose by concatenation.
 * {@link createToolServer} is that composition: one `ListTools` answer, one
 * `CallTool` dispatch table, no knowledge of what any individual tool does.
 *
 * Deliberately free of `@lunora/client` and of Node built-ins, so a surface
 * built on it (notably `./docs`) runs unchanged on Workers and in the browser.
 */
// eslint-disable-next-line sonarjs/deprecation -- the SDK deprecates the low-level `Server` but sanctions it for advanced use; it serves our plain-JSON-Schema tools without McpServer's per-tool zod dependency
import type { Server } from "@modelcontextprotocol/sdk/server/index.js";
import type { CallToolResult, ListResourcesResult, ReadResourceResult } from "@modelcontextprotocol/sdk/types.js";

import { humanApprovalFor } from "./elicitation";
import loadMcpSdk from "./sdk";
import type { OnToolCall } from "./tool-metrics";
import { reportToolCall } from "./tool-metrics";
import { errorFromThrown, errorResult, withErrorShape } from "./tool-result";
import type { ToolDefinition, ToolResult } from "./tool-types";
import type { HumanApproval } from "./write-confirmation";

/** What the server knows about one call, beyond its arguments. */
interface McpToolContext {
    /** Asks the person to approve a write. Present only on a session whose client can be asked (see `createToolServer`'s `elicitWrites`). */
    approve?: HumanApproval;
}

/** A tool: what to advertise in `ListTools`, and what to run on `CallTool`. */
interface McpTool {
    definition: ToolDefinition;
    handle: (input: Record<string, unknown>, context?: McpToolContext) => Promise<ToolResult>;
}

/** Name/version pair reported in the MCP `initialize` handshake. */
interface McpServerInfo {
    name: string;
    version: string;
}

/** One addressable document a client can list and read directly. */
interface McpResourceSummary {
    description?: string;
    mimeType?: string;
    name: string;
    uri: string;
}

/**
 * A set of resources the server exposes alongside its tools.
 *
 * Tools are calls a model chooses to make; resources are documents a *client*
 * can enumerate and attach on its own — the user picking a page to put in
 * context, without the model having to guess a search query first. The same
 * corpus is worth offering both ways.
 */
interface McpResourceProvider {
    /** Every resource, for `resources/list`. */
    list: () => Promise<ReadonlyArray<McpResourceSummary>>;
    /** One resource's body, or `undefined` when the uri is unknown. */
    read: (uri: string) => Promise<{ mimeType?: string; text: string } | undefined>;
}

/**
 * Build an MCP `Server` that advertises and dispatches `tools`.
 *
 * On duplicate names the FIRST wins, so a caller can layer surfaces in
 * precedence order without the later list silently shadowing the earlier one.
 * Thrown errors become `isError` results rather than rejections, per the MCP
 * convention that a tool failure is output the model can read and react to,
 * not a protocol-level fault.
 *
 * Async because it loads the MCP SDK (see `./sdk`): building the server is what needs it, so a
 * module that only defines tools stays free of the SDK until the first server is built.
 *
 * `options.elicitWrites` hands each tool a `context.approve` when the connected client can be
 * asked to approve a write; leave it off on a transport with no session. `options.onToolCall` is
 * told about every finished call (see `./tool-metrics`).
 */
const createToolServer = async (
    info: McpServerInfo,
    tools: ReadonlyArray<McpTool>,
    resources?: McpResourceProvider,
    options: { elicitWrites?: boolean; onToolCall?: OnToolCall } = {},
    // eslint-disable-next-line sonarjs/deprecation -- the SDK deprecates the low-level `Server` but sanctions it for advanced use; it serves our plain-JSON-Schema tools without McpServer's per-tool zod dependency
): Promise<Server> => {
    const { CallToolRequestSchema, ListResourcesRequestSchema, ListToolsRequestSchema, ReadResourceRequestSchema, Server } = await loadMcpSdk();
    const dispatch = new Map<string, McpTool>();

    for (const tool of tools) {
        if (!dispatch.has(tool.definition.name)) {
            dispatch.set(tool.definition.name, tool);
        }
    }

    // A failure carries `{ code, message }` as structured content, and a client validates it against
    // the tool's `outputSchema`, so a composed tool's success-only schema is widened to admit it.
    const definitions = [...dispatch.values()].map(({ definition }) =>
        definition.outputSchema === undefined ? definition : { ...definition, outputSchema: withErrorShape(definition.outputSchema) },
    );
    // Only advertise what we actually serve: a client that sees a `resources`
    // capability will call `resources/list`, and answering that with an error
    // is worse than never claiming it.
    const server = new Server(info, { capabilities: resources === undefined ? { tools: {} } : { resources: {}, tools: {} } });

    server.setRequestHandler(ListToolsRequestSchema, () => {
        return { tools: definitions };
    });

    server.setRequestHandler(CallToolRequestSchema, async (request, extra): Promise<CallToolResult> => {
        const { arguments: rawArguments, name } = request.params;
        const tool = dispatch.get(name);

        return reportToolCall(options.onToolCall, tool?.definition.name, async (): Promise<CallToolResult> => {
            if (tool === undefined) {
                return errorResult("NOT_FOUND", `unknown tool: ${name}`);
            }

            try {
                // ToolResult is structurally a CallToolResult; the assertion bridges
                // the SDK's open-ended index signature (passthrough zod schema),
                // which a closed interface can't satisfy by inference alone.
                const approve = humanApprovalFor(server, extra, options.elicitWrites === true);

                return await (approve === undefined ? tool.handle(rawArguments ?? {}) : tool.handle(rawArguments ?? {}, { approve }));
            } catch (error: unknown) {
                return errorFromThrown(error);
            }
        });
    });

    if (resources !== undefined) {
        server.setRequestHandler(ListResourcesRequestSchema, async (): Promise<ListResourcesResult> => {
            return { resources: [...(await resources.list())] };
        });

        server.setRequestHandler(ReadResourceRequestSchema, async (request): Promise<ReadResourceResult> => {
            const { uri } = request.params;
            const found = await resources.read(uri);

            if (found === undefined) {
                throw new Error(`unknown resource: ${uri}`);
            }

            return { contents: [{ mimeType: found.mimeType ?? "text/plain", text: found.text, uri }] };
        });
    }

    return server;
};

export type { McpResourceProvider, McpResourceSummary, McpServerInfo, McpTool, McpToolContext };
export { createToolServer };
