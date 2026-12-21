import type { Command, CommandExecute, CreateOptions, Toolbox } from "@visulima/cerebro";

/**
 * `lunora mcp` — connect AI coding agents to Lunora over the Model Context
 * Protocol. `install` writes the server entries into an editor's MCP config;
 * `serve` is the stdio server those entries spawn.
 */
const mcpCommand: Command = {
    argument: { description: "install [client…] | uninstall [client…] | serve", name: "args", type: String },
    description: "Connect your AI editor to Lunora over MCP (docs search + this project's dev server)",
    examples: [
        ["lunora mcp install", "Install into every MCP client already configured here"],
        ["lunora mcp install claude-code cursor", "Install into specific clients"],
        ["lunora mcp install --list", "List the supported clients and their config files"],
        ["lunora mcp install --docs-only", "Install only the hosted documentation server"],
        ["lunora mcp install --print", "Show the config that would be written, without writing it"],
        ["lunora mcp install --global", "Force every server into the machine-wide config"],
        ["lunora mcp uninstall", "Remove Lunora's MCP servers from every supported client"],
        ["lunora mcp uninstall cursor", "Remove them from one client"],
        ["lunora mcp uninstall --print", "Show what would be removed, without removing it"],
        ["lunora mcp serve", "Run the stdio MCP server (this is what your editor spawns)"],
        ["lunora mcp serve --allow-writes", "Also expose the mutation/action tools"],
        ["lunora mcp serve --allow-writes --digest-writes", "Confirm writes with the digest handshake instead of asking the person"],
        ["lunora mcp serve --functions --token $MY_USER_TOKEN", "Expose one tool per app function, running as that user (needs apiSpec openrpc)"],
        ["lunora mcp serve --token $LUNORA_ADMIN_TOKEN", "Expose the observability tools (logs, issues, advisories, insights, migrations) too"],
    ],
    group: "Develop",
    loader: () =>
        import("./handler").then((m) => {
            return { default: m.execute as CommandExecute<Toolbox> };
        }),
    name: "mcp",
    options: [
        { description: "install: replace entries that already exist", name: "force", type: Boolean },
        { description: "install: list the supported clients and their config files", name: "list", type: Boolean },
        { description: "install/uninstall: print what would change instead of writing it", name: "print", type: Boolean },
        { description: "install/uninstall: only the hosted documentation server", name: "docs-only", type: Boolean },
        { description: "install/uninstall: only this project's local server", name: "local-only", type: Boolean },
        {
            description: "install/uninstall: the machine-wide config (install default: docs server global, local server per-project)",
            name: "global",
            type: Boolean,
        },
        { description: "install/uninstall: this project's config instead of the machine-wide one", name: "project", type: Boolean },
        { description: "serve: also expose the mutation/action tools (default: read-only)", name: "allow-writes", type: Boolean },
        {
            description:
                "serve: confirm a write with the digest handshake even when the client can ask the person to approve it (default: ask the person whenever the client declared it can be asked)",
            name: "digest-writes",
            type: Boolean,
        },
        {
            description:
                "serve: one tool per app function, from lunora/_generated/openrpc.json, run as the bearer given by --token. Never uses the admin token. Needs apiSpec openrpc",
            name: "functions",
            type: Boolean,
        },
        // Both halves declared: a `no-*`-only declaration makes cerebro synthesize
        // `--docs` by cloning this description, so `--help` showed the positive
        // flag as "skip the documentation tools".
        { description: "serve: expose the documentation tools (default)", name: "docs", type: Boolean },
        { description: "serve: skip the documentation tools", name: "no-docs", type: Boolean },
        { description: "Docs site origin backing the documentation tools (default https://lunora.sh)", name: "docs-url", type: String },
        { description: "serve: deployment URL to expose (default: the running dev server)", name: "url", type: String },
        {
            description:
                "serve: bearer token (default: LUNORA_ADMIN_TOKEN from the environment or .dev.vars). Also gates the observability tools (logs, issues, advisories, query insights, migration status) — without a token they are not exposed at all",
            name: "token",
            type: String,
        },
    ],
};

export { mcpCommand };

export type McpOptions = CreateOptions<{
    "allow-writes": boolean | undefined;
    "digest-writes": boolean | undefined;
    // `docs` is declared TWICE in `options` (`--docs` and `--no-docs`, each with
    // its own description); cerebro exposes both under this one positive key.
    docs: boolean | undefined;
    "docs-only": boolean | undefined;
    "docs-url": string | undefined;
    force: boolean | undefined;
    functions: boolean | undefined;
    global: boolean | undefined;
    list: boolean | undefined;
    "local-only": boolean | undefined;
    print: boolean | undefined;
    project: boolean | undefined;
    token: string | undefined;
    url: string | undefined;
}>;
