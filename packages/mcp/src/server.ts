// eslint-disable-next-line sonarjs/deprecation -- the SDK deprecates the low-level `Server` but sanctions it for advanced use; it serves our plain-JSON-Schema tools without McpServer's per-tool zod dependency
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";

import pkg from "../package.json";
import type { AgentToolClient } from "./agent-tools";
import { agentToolDefinitions, callAgentTool, isAgentToolName, userAgentClient } from "./agent-tools";
import { humanApprovalFor } from "./elicitation";
import type { LunoraMcpServerOptions } from "./server-options";
import { resolveClient } from "./server-options";
import { reportToolCall } from "./tool-metrics";
import { callTool, toolDefinitions } from "./tools";

/**
 * Server name advertised in the MCP `initialize` handshake. The version defaults
 * to the `package.json` bundled at build time, which is stamped before
 * semantic-release bumps the manifest and so can lag one release behind on
 * Workers (it was `0.0.0` there before). The Node entry passes the installed
 * manifest's exact version via `version`.
 */
const SERVER_NAME = "lunora";

/**
 * Build an MCP `Server` whose tools talk to a Lunora deployment. Async like every other
 * server factory in this package, so a misconfiguration rejects instead of throwing. The server is
 * transport-agnostic — call `.connect(transport)` yourself, or use
 * `connectStdio` for the common stdio case.
 *
 * Tool calls are dispatched through `callTool`, which the deployment reaches
 * over HTTP RPC. No WebSocket is opened (the tools never subscribe), so this is
 * safe to run as a short-lived stdio process.
 */
// eslint-disable-next-line sonarjs/deprecation -- `Server` is SDK-deprecated but sanctioned for advanced use (plain-JSON-Schema tools, no per-tool zod)
const createLunoraMcpServer = async (options: LunoraMcpServerOptions): Promise<Server> => {
    const client = await resolveClient(options);
    const allowWrites = options.allowWrites ?? false;
    const allowAgents = options.allowAgents ?? false;
    const elicitWrites = options.elicitWrites === true;
    const agents = options.agents ?? [];
    // Built on an agent tool call only: the other tools never need it.
    const agentClient = (): AgentToolClient =>
        options.agentUserId === undefined || options.agentUserId.length === 0
            ? client
            : userAgentClient({
                  fetch: options.fetch ?? client.configuredFetch,
                  token: options.token ?? client.getAuthToken() ?? undefined,
                  url: options.url ?? client.url,
                  userId: options.agentUserId,
              });
    // The observability tools' gate: BOTH an explicit opt-in and a resolved admin
    // bearer. The bearer alone is not enough — every tool already needs it, so
    // deriving the gate from it made the privileged reads on by default on every
    // server. The token half still matters for the `client` injection seam, where
    // this server has not been told what the injected client can reach and the
    // fail-closed reading of "unknown" is "no privileged tools".
    const hasAdminToken = typeof options.token === "string" && options.token.length > 0;
    const allowObservability = options.allowObservability === true && hasAdminToken;
    // Its own gate, not folded into observability: log lines and raw table rows
    // are different data classes, and one opt-in must not silently grant both.
    const allowDataReads = options.allowDataReads === true && hasAdminToken;
    // eslint-disable-next-line sonarjs/deprecation -- the SDK deprecates the low-level `Server` but sanctions it for advanced use; it serves our plain-JSON-Schema tools without McpServer's per-tool zod dependency
    const server = new Server({ name: SERVER_NAME, version: options.version ?? pkg.version }, { capabilities: { tools: {} } });

    const definitions = [...toolDefinitions({ allowDataReads, allowObservability, allowWrites }), ...agentToolDefinitions(agents, allowAgents)];

    server.setRequestHandler(ListToolsRequestSchema, () => {
        return { tools: definitions };
    });

    server.setRequestHandler(CallToolRequestSchema, async (request, extra): Promise<CallToolResult> => {
        const { arguments: rawArguments, name } = request.params;
        const input = rawArguments ?? {};
        const tool = definitions.find((definition) => definition.name === name)?.name;

        // ToolResult is structurally a CallToolResult; the assertion bridges the
        // SDK's open-ended index signature (passthrough zod schema) which a
        // closed interface can't satisfy by inference alone.
        return reportToolCall(options.onToolCall, tool, async (): Promise<CallToolResult> =>
            isAgentToolName(name, agents)
                ? await callAgentTool(agentClient(), name, input, {
                      allowAgents,
                      exposures: agents,
                      ...(options.agentMaxWaitMs === undefined ? {} : { maxWaitMs: options.agentMaxWaitMs }),
                      ...(options.agentPollIntervalMs === undefined ? {} : { pollIntervalMs: options.agentPollIntervalMs }),
                  })
                : await callTool(client, name, input, {
                      allowWrites,
                      allowObservability,
                      allowDataReads,
                      approve: humanApprovalFor(server, extra, elicitWrites),
                  }),
        );
    });

    return server;
};

export type { LunoraMcpServerOptions } from "./server-options";
export { createLunoraMcpServer };
