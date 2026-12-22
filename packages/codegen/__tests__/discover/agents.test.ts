import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { agentComponent } from "@lunora/agent";
import { sensitiveArgumentNames } from "@lunora/values";
import { Project, SyntaxKind } from "ts-morph";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { discoverAgents } from "../../src/discover/agents";
import { emitAgents, emitApi, emitFunctions, emitServer, emitShard } from "../../src/emit";
import type { FunctionIR, SchemaIR } from "../../src/ir";

let workdir: string;

const newProject = (): Project => new Project({ skipAddingFilesFromTsConfig: true, useInMemoryFileSystem: false });

/**
 * The monorepo-relative path to the `@lunora/agent` runtime component SOURCE
 * (not the built `dist`, which type-erases every function's return shape onto
 * the opaque `AgentRegisteredFunction` — see `component-shared.ts`). Reading
 * the source syntactically (no type-checker pass needed) is the only way to
 * recover each public function's declared return type for the drift guard
 * below.
 */
const ComponentSourcePathAgentWorkflow = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "agent", "src", "component.ts");

/**
 * Read `const <constantName> = query|mutation.input({...}).query|mutation(async (...): Promise<T> => ...)`'s
 * declared return-type text out of `component.ts`, unwrapped of its outer
 * `Promise<…>` — mirroring codegen's own Promise-unwrap convention
 * (`unwrapHandlerReturn` in `discover/functions.ts`) so the comparison lines up
 * with what `syntheticAgentApiFunctions` hand-pins in `emit/api.ts`.
 */
const sourceReturnTypeOf = (constantName: string): string => {
    const project = new Project({ skipAddingFilesFromTsConfig: true, useInMemoryFileSystem: false });
    const source = project.addSourceFileAtPath(ComponentSourcePathAgentWorkflow);
    // `getVariableDeclaration` only searches the source file's TOP-LEVEL
    // statements — `agentMessages` et al. are declared inside the
    // `agentComponent()` function body, so the declaration must be found by
    // walking every descendant instead.
    const declaration = source.getDescendantsOfKind(SyntaxKind.VariableDeclaration).find((candidate) => candidate.getName() === constantName);

    if (!declaration) {
        throw new Error(`test: expected to find a variable declaration named "${constantName}" in component.ts`);
    }

    // The handler is the arrow passed straight to `.query(...)` or `.mutation(...)`. A typed
    // helper declared inside the handler (`const assertStillOwned = (request): void => …`) is
    // not one, so it must not count.
    const typedArrows = declaration.getDescendantsOfKind(SyntaxKind.ArrowFunction).filter((arrow) => {
        const call = arrow.getParentIfKind(SyntaxKind.CallExpression);

        return arrow.getReturnTypeNode() !== undefined && call !== undefined && /\.(?:query|mutation)$/.test(call.getExpression().getText());
    });

    if (typedArrows.length !== 1) {
        throw new Error(`test: expected exactly one typed handler arrow for "${constantName}", found ${String(typedArrows.length)}`);
    }

    const returnTypeText = typedArrows[0]!.getReturnTypeNodeOrThrow().getText();
    const promisePrefix = "Promise<";

    return returnTypeText.startsWith(promisePrefix) && returnTypeText.endsWith(">") ? returnTypeText.slice(promisePrefix.length, -1) : returnTypeText;
};

const writeAgents = (source: string): void => {
    writeFileSync(join(workdir, "agents.ts"), source);
};

/** Write a one-agent `agents.ts` and discover it (shared by the emit suites). */
const discoverSupportAgent = (): ReturnType<typeof discoverAgents> => {
    writeAgents(`
        import { defineAgent } from "@lunora/agent";
        export const support = defineAgent({ model: "m" });
    `);

    return discoverAgents(newProject(), workdir);
};

const EMPTY_SCHEMA: SchemaIR = { tables: [], vectorIndexes: [] };

/** Canonical, comparable shape of a `v.*` validator used as an agent-function arg. */
interface ArgShape {
    kind: string;
    literals?: unknown[];
    optional: boolean;
}

/**
 * Reduce a runtime `v.*` validator to its {@link ArgShape} by reading the same
 * `kind` + `_meta` surface codegen's IR mirrors (`inner` for `optional`,
 * `members`/`value` for `union`/`literal`). Lets the drift guard compare the
 * runtime component's validators against the shape emit/api.ts hand-pins.
 */
const describeValidator = (validator: unknown): ArgShape => {
    const node = validator as { _meta?: Record<string, unknown>; kind: string };

    if (node.kind === "optional") {
        return { ...describeValidator(node._meta?.inner), optional: true };
    }

    if (node.kind === "union") {
        const members = (node._meta?.members ?? []) as ReadonlyArray<{ _meta?: Record<string, unknown>; kind: string }>;
        const literals = members.filter((member) => member.kind === "literal").map((member) => member._meta?.value);

        return { kind: "union", literals, optional: false };
    }

    return { kind: node.kind, optional: false };
};

const describeArgs = (args: unknown): Record<string, ArgShape> =>
    Object.fromEntries(Object.entries(args as Record<string, unknown>).map(([name, validator]) => [name, describeValidator(validator)]));

describe("discover/agents", () => {
    beforeEach(() => {
        workdir = mkdtempSync(join(tmpdir(), "lunora-agent-disco-"));
    });

    afterEach(() => {
        rmSync(workdir, { force: true, recursive: true });
    });

    it("returns [] when lunora/agents.ts does not exist", () => {
        expect.assertions(1);

        expect(discoverAgents(newProject(), workdir)).toEqual([]);
    });

    it("lifts exported defineAgent declarations into IR, sorted by export name", () => {
        expect.assertions(1);

        writeAgents(`
            import { defineAgent } from "@lunora/agent";

            export const support = defineAgent({ instructions: "help", model: "m" });

            export const billing = defineAgent({ instructions: "bill", model: "m", name: "billing-bot" });
        `);

        expect(discoverAgents(newProject(), workdir)).toEqual([
            {
                className: "BillingAgentWorkflow",
                exportName: "billing",
                name: "billing-bot",
            },
            {
                className: "SupportAgentWorkflow",
                exportName: "support",
                name: "agent-support",
            },
        ]);
    });

    it("derives SNAKE binding and kebab name from a camelCase export", () => {
        expect.assertions(1);

        writeAgents(`
            import { defineAgent } from "@lunora/agent";
            export const supportBot = defineAgent({ model: "m" });
        `);

        expect(discoverAgents(newProject(), workdir)[0]).toEqual({
            className: "SupportBotAgentWorkflow",
            exportName: "supportBot",
            name: "agent-support-bot",
        });
    });

    it("lifts a defineAgent imported from the startup-light /core entry", () => {
        expect.assertions(1);

        writeAgents(`
            import { defineAgent } from "@lunora/agent/core";
            export const support = defineAgent({ model: "m" });
        `);

        expect(discoverAgents(newProject(), workdir).map((agent) => agent.exportName)).toEqual(["support"]);
    });

    it("does not lift a defineAgent imported from an unrelated module", () => {
        expect.assertions(1);

        writeAgents(`
            import { defineAgent } from "./my-agents";
            export const support = defineAgent({ model: "m" });
        `);

        expect(discoverAgents(newProject(), workdir)).toEqual([]);
    });

    it("tolerates a hand-written runtime-function re-export without lifting it", () => {
        expect.assertions(1);

        // Auto-registration makes this re-export unnecessary, but a user who
        // writes it anyway must not break discovery: the initializer is a
        // property access, not a defineAgent call, so only `support` is lifted.
        writeAgents(`
            import { agentComponent, defineAgent } from "@lunora/agent";

            export const support = defineAgent({ model: "m" });
            export const { agentAppendMessage, agentEnsureThread, agentMessages, agentPatchThread, agentThread } = agentComponent().functions;
        `);

        expect(discoverAgents(newProject(), workdir).map((agent) => agent.exportName)).toEqual(["support"]);
    });

    it("ignores non-defineAgent exports and unexported definitions", () => {
        expect.assertions(1);

        writeAgents(`
            import { defineAgent } from "@lunora/agent";

            export const notAnAgent = { model: "m" };
            const internalOnly = defineAgent({ model: "m" });
            export const support = defineAgent({ model: "m" });
        `);

        expect(discoverAgents(newProject(), workdir).map((agent) => agent.exportName)).toEqual(["support"]);
    });

    it("resolves an aliased defineAgent import", () => {
        expect.assertions(1);

        writeAgents(`
            import { defineAgent as da } from "@lunora/agent";

            export const support = da({ model: "m" });
        `);

        expect(discoverAgents(newProject(), workdir).map((agent) => agent.className)).toEqual(["SupportAgentWorkflow"]);
    });

    it("discovers a defineAgent initializer wrapped in satisfies/as/parens (CODEGEN-02)", () => {
        expect.assertions(1);

        writeAgents(`
            import { defineAgent, type AgentDefinition } from "@lunora/agent";

            export const viaSatisfies = defineAgent({ model: "m" }) satisfies AgentDefinition;
            export const viaAs = defineAgent({ model: "m" }) as AgentDefinition;
            export const viaParens = (defineAgent({ model: "m" }));
        `);

        expect(discoverAgents(newProject(), workdir).map((agent) => agent.exportName)).toEqual(["viaAs", "viaParens", "viaSatisfies"]);
    });

    it("rejects duplicate agent names/classes with a located diagnostic (CODEGEN-01)", () => {
        expect.assertions(2);

        writeAgents(`
            import { defineAgent } from "@lunora/agent";

            export const support = defineAgent({ model: "m", name: "helper" });
            export const helper = defineAgent({ model: "m", name: "helper" });
        `);

        expect(() => discoverAgents(newProject(), workdir)).toThrow(/Duplicate agent name "helper"/u);

        writeAgents(`
            import { defineAgent } from "@lunora/agent";

            export const aB = defineAgent({ model: "m", name: "one" });
            export const AB = defineAgent({ model: "m", name: "two" });
        `);

        expect(() => discoverAgents(newProject(), workdir)).toThrow(/Duplicate agent class "ABAgentWorkflow"/u);
    });

    it("rejects a non-literal name with a located diagnostic", () => {
        expect.assertions(1);

        writeAgents(`
            import { defineAgent } from "@lunora/agent";
            const label = "support";
            export const support = defineAgent({ model: "m", name: label });
        `);

        expect(() => discoverAgents(newProject(), workdir)).toThrow("`name` must be a static string literal");
    });

    it.each([
        ["name", 'const name = "support";'],
        ["publicRun", "const publicRun = true;"],
        ["voice", 'const voice = { greeting: "hi" };'],
    ])("refuses a shorthand `%s` instead of dropping it", (setting, declaration) => {
        expect.assertions(1);

        writeAgents(`
            import { defineAgent } from "@lunora/agent";
            ${declaration}
            export const support = defineAgent({ model: "m", ${setting} });
        `);

        expect(() => discoverAgents(newProject(), workdir)).toThrow(`agent "support": write \`${setting}\` inline`);
    });

    it("refuses a spread that can carry a setting, and keeps one that cannot", () => {
        expect.assertions(3);

        for (const [setting, value] of [
            ["onEmail", '() => ({ input: "", threadKey: "t" })'],
            ["voice", "{}"],
        ] as const) {
            writeAgents(`
            import { defineAgent } from "@lunora/agent";
            const base = { ${setting}: ${value} };
            export const support = defineAgent({ ...base, model: "m" });
        `);

            expect(() => discoverAgents(newProject(), workdir)).toThrow(`this spread can set \`${setting}\``);
        }

        writeAgents(`
            import { defineAgent } from "@lunora/agent";
            const base = { instructions: "Help.", model: "m" };
            export const support = defineAgent({ ...base });
        `);

        expect(discoverAgents(newProject(), workdir)).toHaveLength(1);
    });

    it("keeps a spread whose only matching member is a class getter, which a spread does not copy", () => {
        expect.assertions(2);

        writeAgents(`
            import { defineAgent } from "@lunora/agent";
            class Defaults {
                name = "support";
            }
            const base = new Defaults();
            export const support = defineAgent({ ...base, model: "m" });
        `);

        expect(() => discoverAgents(newProject(), workdir)).toThrow("this spread can set `name`");

        writeAgents(`
            import { defineAgent } from "@lunora/agent";
            class Defaults {
                instructions = "Help.";
                get name(): string {
                    return "ignored";
                }
            }
            const base = new Defaults();
            export const support = defineAgent({ ...base, model: "m" });
        `);

        expect(discoverAgents(newProject(), workdir)).toHaveLength(1);
    });

    it("lifts the publicRun opt-in into IR only when the literal is true", () => {
        expect.assertions(2);

        writeAgents(`
            import { defineAgent } from "@lunora/agent";

            export const opened = defineAgent({ model: "m", publicRun: true });
            export const closed = defineAgent({ model: "m", publicRun: false });
        `);

        const [closed, opened] = discoverAgents(newProject(), workdir);

        // A `true` literal sets the flag; `false` (like absent) leaves it off, so
        // the emitted spec stays byte-identical for a non-opted-in agent.
        expect(opened?.publicRun).toBe(true);
        expect(closed && "publicRun" in closed).toBe(false);
    });

    it("rejects a non-literal publicRun with a located diagnostic", () => {
        expect.assertions(1);

        writeAgents(`
            import { defineAgent } from "@lunora/agent";
            const flag = true;
            export const support = defineAgent({ model: "m", publicRun: flag });
        `);

        expect(() => discoverAgents(newProject(), workdir)).toThrow("`publicRun` must be a static boolean literal");
    });

    it("flags onEmail by AST presence in any property form, and leaves it off when absent", () => {
        expect.assertions(4);

        writeAgents(`
            import { defineAgent } from "@lunora/agent";

            export const arrow = defineAgent({ model: "m", onEmail: (email) => ({ input: email.subject ?? "", threadKey: "t" }) });
            export const method = defineAgent({ model: "m", onEmail(email) { return { input: email.subject ?? "", threadKey: "t" }; } });
            export const plain = defineAgent({ model: "m" });
        `);

        const byName = new Map(discoverAgents(newProject(), workdir).map((agent) => [agent.exportName, agent]));

        // The closure is never evaluated — presence in any form (assignment or
        // method) sets the flag.
        expect(byName.get("arrow")?.onEmail).toBe(true);
        expect(byName.get("method")?.onEmail).toBe(true);
        // Absent leaves the field off entirely, so email-free output is byte-identical.
        expect(byName.get("plain")?.onEmail).toBeUndefined();
        expect(byName.get("plain") && "onEmail" in byName.get("plain")!).toBe(false);
    });
});

describe("emit (agents)", () => {
    beforeEach(() => {
        workdir = mkdtempSync(join(tmpdir(), "lunora-agent-emit-"));
    });

    afterEach(() => {
        rmSync(workdir, { force: true, recursive: true });
    });

    it("emitAgents renders one WorkflowEntrypoint class per definition", () => {
        expect.assertions(5);

        const content = emitAgents(discoverSupportAgent());

        expect(content).toContain('import LunoraWorkflow from "@lunora/workflow/do";');
        expect(content).toContain('import { compileAgentWorkflow } from "@lunora/agent/core";');
        expect(content).toContain('import { support } from "../agents.js";');
        expect(content).toContain("export class SupportAgentWorkflow extends LunoraWorkflow<AgentRunInput, AgentRunResult> {");
        expect(content).toContain('super(ctx, env, compileAgentWorkflow(support, "support"), "support");');
    });

    it('emitAgents returns "" without agents', () => {
        expect.assertions(1);

        expect(emitAgents([])).toBe("");
    });

    it("emits a VoiceSessionDO subclass only when the agent declares a voice block", () => {
        expect.assertions(7);

        writeAgents(`
            import { defineAgent } from "@lunora/agent";
            export const support = defineAgent({ model: "m", voice: { greeting: "hi" } });
        `);

        const [agent] = discoverAgents(newProject(), workdir);

        expect(agent).toMatchObject({ voice: true, voiceBindingName: "VOICE_SUPPORT", voiceClassName: "SupportVoiceDO" });

        const content = emitAgents(discoverAgents(newProject(), workdir));

        expect(content).toContain('import { compileAgentWorkflow } from "@lunora/agent/core";\nimport { VoiceSessionDO } from "@lunora/agent";');
        expect(content).toContain("export class SupportVoiceDO extends VoiceSessionDO {");
        expect(content).toContain('super(ctx, env, support, "support");');
        // The workflow class is still emitted alongside the voice DO.
        expect(content).toContain("export class SupportAgentWorkflow extends LunoraWorkflow<AgentRunInput, AgentRunResult> {");

        // A voice-free agent emits neither the import nor the DO class (byte-identical path).
        const voiceless = emitAgents(discoverSupportAgent());

        expect(voiceless).toContain('import { compileAgentWorkflow } from "@lunora/agent/core";');
        expect(voiceless).not.toContain("VoiceSessionDO");
    });

    it("rejects a non-object voice literal with a located diagnostic", () => {
        expect.assertions(1);

        writeAgents(`
            import { defineAgent } from "@lunora/agent";
            export const support = defineAgent({ model: "m", voice: true });
        `);

        expect(() => discoverAgents(newProject(), workdir)).toThrow(/`voice` must be an inline object literal/u);
    });

    it("exposes agents.<name>Voice as a typed stream reference only for voice agents", () => {
        expect.assertions(2);

        writeAgents(`
            import { defineAgent } from "@lunora/agent";
            export const support = defineAgent({ model: "m", voice: {} });
        `);

        const content = emitApi({ agents: discoverAgents(newProject(), workdir), functions: [] });

        expect(content).toContain('supportVoice: FunctionReference<"stream", { threadKey: string }, Record<string, unknown>>;');
        // A voice-free agent adds no Voice member.
        expect(emitApi({ agents: discoverSupportAgent(), functions: [] })).not.toContain("Voice");
    });

    it("emitServer types ctx.agents on Mutation/Action only when agents exist", () => {
        expect.assertions(5);

        const withAgents = emitServer({ agents: discoverSupportAgent(), schema: EMPTY_SCHEMA });

        expect(withAgents).toContain('import type { AgentHandle } from "@lunora/agent/core";');
        expect(withAgents).toContain("export interface LunoraAgents {");
        expect(withAgents).toContain("readonly support: AgentHandle;");
        // The field lands on BOTH MutationCtx and ActionCtx.
        expect(withAgents.match(/readonly agents: LunoraAgents;/g)).toHaveLength(2);

        expect(emitServer({ schema: EMPTY_SCHEMA })).not.toContain("LunoraAgents");
    });

    it("emitServer adds no env binding for agents (they live on ctx.exports)", () => {
        expect.assertions(2);

        expect(emitServer({ agents: discoverSupportAgent(), schema: EMPTY_SCHEMA })).not.toContain("SupportAgentWorkflow?: unknown;");
        expect(emitServer({ schema: EMPTY_SCHEMA })).not.toContain("SupportAgentWorkflow");
    });

    it("emitShard wires createAgentContext into the built ctx", () => {
        expect.assertions(6);

        const shard = emitShard({ agents: discoverSupportAgent(), schema: EMPTY_SCHEMA });

        expect(shard).toContain('import { createAgentContext } from "@lunora/agent/core";');
        expect(shard).toContain('import { withAgentScheduleShard } from "@lunora/agent/core";');
        expect(shard).toContain('{ className: "SupportAgentWorkflow", exportName: "support" },');
        // The run carries the starting shard, so its tools reach that tenant's `.shardBy` rows.
        expect(shard).toContain("const agents = createAgentContext(env, LUNORA_AGENTS, { exports: this.state.exports, shardKey: this.currentShardKey() });");
        expect(shard).toContain("agents,");
        // A scheduled agent run starts on this shard too.
        expect(shard).toContain("withAgentScheduleShard((config.scheduler?.(env) ?? schedulerStub) as SchedulerLike, LUNORA_AGENTS, this.currentShardKey())");
    });

    it("emitShard stays agent-free without definitions", () => {
        expect.assertions(2);

        const shard = emitShard({ schema: EMPTY_SCHEMA });

        expect(shard).not.toContain("LUNORA_AGENTS");
        expect(shard).not.toContain("withAgentScheduleShard");
    });
});

describe("auto-registered agent runtime functions", () => {
    beforeEach(() => {
        workdir = mkdtempSync(join(tmpdir(), "lunora-agent-auto-"));
    });

    afterEach(() => {
        rmSync(workdir, { force: true, recursive: true });
    });

    /** A minimal app-registered function under the `agents` namespace. */
    const appAgentsFunction = (exportName: string): FunctionIR => {
        return { args: {}, exportName, filePath: "agents", kind: "query", returnType: "unknown" };
    };

    it("registers the runtime functions in the dispatch table, imported from @lunora/agent", () => {
        expect.assertions(27);

        const content = emitFunctions({ agents: discoverSupportAgent(), functions: [] });

        expect(content).toContain('import { agentComponent } from "@lunora/agent/component";');
        expect(content).toContain("const lunoraAgentRuntimeFunctions = agentComponent().functions;");

        for (const name of [
            "agentApprovalGranted",
            "agentApprovalGrants",
            "agentAppendMessage",
            "agentDeclineSecret",
            "agentDiscardSecret",
            "agentEnsureThread",
            "agentEpisodeRecall",
            "agentEpisodeUpsert",
            "agentGraphTraverse",
            "agentGraphUpsert",
            "agentMessages",
            "agentOpenSecretRequest",
            "agentPatchThread",
            "agentPendingApprovals",
            "agentResolveApproval",
            "agentRevokeApprovalGrant",
            "agentRun",
            "agentSecretRequests",
            "agentSetState",
            "agentSettleSecretRequest",
            "agentState",
            "agentSupplySecret",
            "agentTakeSecret",
            "agentThread",
        ]) {
            expect(content).toContain(`"agents:${name}": lunoraAgentRuntimeFunctions.${name} as unknown as RegisteredLunoraFunction,`);
        }

        expect(emitFunctions({ functions: [] })).not.toContain("@lunora/agent");
    });

    it("lets an app-registered agents:* function win over auto-registration", () => {
        expect.assertions(2);

        const content = emitFunctions({ agents: discoverSupportAgent(), functions: [appAgentsFunction("agentMessages")] });

        expect(content).not.toContain("lunoraAgentRuntimeFunctions.agentMessages");
        expect(content).toContain("lunoraAgentRuntimeFunctions.agentThread");
    });

    it("rejects an app registering one of the loop's INTERNAL dispatch names (CODEGEN-04)", () => {
        expect.assertions(1);

        // Unlike a PUBLIC name (`agentMessages`, silently won above),
        // `agentAppendMessage` is dispatched unconditionally BY PATH from the
        // durable loop — an app definition silently winning there would hijack
        // every thread-append the loop makes.
        expect(() => emitFunctions({ agents: discoverSupportAgent(), functions: [appAgentsFunction("agentAppendMessage")] })).toThrow(
            /"agents:agentAppendMessage" is reserved for the durable agent loop's internal dispatch/u,
        );
    });

    it("exposes the public thread queries and approval mutation as typed api references", () => {
        expect.assertions(13);

        const content = emitApi({ agents: discoverSupportAgent(), functions: [] });

        expect(content).toContain('agentMessages: FunctionReference<"query", { key: string; limit?: number }, Record<string, unknown>[]>;');
        expect(content).toContain('agentPendingApprovals: FunctionReference<"query", { limit?: number }, Record<string, unknown>[]>;');
        expect(content).toContain('agentState: FunctionReference<"query", { key: string }, Record<string, unknown> | undefined>;');
        expect(content).toContain('agentThread: FunctionReference<"query", { key: string }, Record<string, unknown> | undefined>;');
        expect(content).toContain(
            'agentResolveApproval: FunctionReference<"mutation", { approvalSlot: string; decision: "approve" | "approve_for_thread" | "reject"; instanceId: string; note?: string; threadKey: string; toolCallId: string }, { resolved: boolean }>;',
        );
        expect(content).toContain('agentApprovalGrants: FunctionReference<"query", { key: string }, { createdAt: number; toolName: string }[]>;');
        expect(content).toContain('agentRevokeApprovalGrant: FunctionReference<"mutation", { threadKey: string; toolName: string }, { revoked: boolean }>;');
        expect(content).toContain(
            'agentRun: FunctionReference<"mutation", { agent: string; input: string; threadKey: string; title?: string }, { id: string; threadKey: string }>;',
        );
        // The secret is the one sensitive argument: its reference is typed `sensitive`,
        // so the client refuses to queue it offline. Pinned here, and compared against
        // the runtime marker in the drift test below.
        expect(content).toContain(
            'agentSupplySecret: FunctionReference<"mutation", { secret: string; threadKey: string; toolCallId: string }, { resolved: boolean }> & { readonly sensitive: true };',
        );
        expect(content).toContain('agentDeclineSecret: FunctionReference<"mutation", { threadKey: string; toolCallId: string }, { resolved: boolean }>;');
        expect(content).toContain(
            'agentSecretRequests: FunctionReference<"query", { threadKey: string }, { createdAt: number; expiresAt: number; label?: string; status: "consumed" | "declined" | "expired" | "pending" | "supplied"; toolCallId: string; toolName: string }[]>;',
        );
        // The internal thread-write mutations never surface on the api objects.
        expect(content).not.toContain("agentAppendMessage");
        expect(emitApi({ functions: [] })).not.toContain("agentMessages");
    });

    it("does not duplicate an api member the app already registered", () => {
        expect.assertions(1);

        const content = emitApi({ agents: discoverSupportAgent(), functions: [appAgentsFunction("agentMessages")] });

        expect(content.match(/agentMessages: FunctionReference/gu)).toHaveLength(1);
    });

    it("stays in sync with the runtime component (drift guard)", () => {
        expect.assertions(3);

        const content = emitFunctions({ agents: discoverSupportAgent(), functions: [] });
        const emitted = [...content.matchAll(/"agents:(?<name>\w+)":/gu)]
            .map((match) => match.groups?.name)
            .toSorted((a, b) => String(a).localeCompare(String(b)));
        const runtime = agentComponent().functions;

        // Every runtime component function is auto-registered, and nothing else —
        // adding/removing/renaming a function in @lunora/agent must fail here
        // until the visibility literals below are updated to match.
        expect(emitted).toStrictEqual(Object.keys(runtime).toSorted((a, b) => a.localeCompare(b)));

        // The loop dispatches the mutations over the admin channel (internal);
        // the queries are the public client surface.
        expect(
            Object.entries(runtime)
                .filter(([, definition]) => definition.visibility === "internal")
                .map(([name]) => name)
                .toSorted((a, b) => a.localeCompare(b)),
        ).toStrictEqual([
            "agentAppendMessage",
            "agentApprovalGranted",
            "agentCompleteRun",
            "agentDeleteMessage",
            "agentDiscardSecret",
            "agentEnsureThread",
            "agentEpisodeRecall",
            "agentEpisodeUpsert",
            "agentGraphTraverse",
            "agentGraphUpsert",
            "agentHistory",
            "agentOpenSecretRequest",
            "agentPatchThread",
            "agentReleaseRun",
            "agentReleaseThread",
            "agentSetState",
            "agentSettleSecretRequest",
            "agentTakeSecret",
        ]);
        expect(
            Object.entries(runtime)
                .filter(([, definition]) => definition.visibility === undefined)
                .map(([name]) => name)
                .toSorted((a, b) => a.localeCompare(b)),
        ).toStrictEqual([
            "agentApprovalGrants",
            "agentDeclineSecret",
            "agentMessages",
            "agentPendingApprovals",
            "agentResolveApproval",
            "agentRevokeApprovalGrant",
            "agentRun",
            "agentSecretRequests",
            "agentState",
            "agentSupplySecret",
            "agentThread",
        ]);
    });

    it("pins the synthetic api arg shapes to the runtime component (drift guard)", () => {
        expect.assertions(12);

        // The api types for the public queries are hand-pinned in
        // syntheticAgentApiFunctions (codegen cannot read a published package's
        // types), so codegen and @lunora/agent's `component.ts` validators can
        // drift silently. Reduce each runtime arg validator to a canonical
        // {kind, optional, literals?} descriptor and assert it against the shape
        // syntheticAgentApiFunctions encodes — this catches not just an added or
        // removed arg (KEY SET) but an optionality flip (e.g. `limit`/`title`
        // becoming required), a scalar-kind change, or a `decision` union member
        // added/removed/renamed. Return TYPES are covered separately by the
        // "pins the synthetic api RETURN shapes…" test below (source-level,
        // since the runtime component's public `AgentRegisteredFunction` shape
        // erases return types).
        const runtime = agentComponent().functions;

        expect(describeArgs(runtime.agentMessages.args)).toStrictEqual({
            key: { kind: "string", optional: false },
            limit: { kind: "number", optional: true },
        });
        expect(describeArgs(runtime.agentPendingApprovals.args)).toStrictEqual({ limit: { kind: "number", optional: true } });
        expect(describeArgs(runtime.agentState.args)).toStrictEqual({ key: { kind: "string", optional: false } });
        expect(describeArgs(runtime.agentThread.args)).toStrictEqual({ key: { kind: "string", optional: false } });
        expect(describeArgs(runtime.agentResolveApproval.args)).toStrictEqual({
            approvalSlot: { kind: "string", optional: false },
            decision: { kind: "union", literals: ["approve", "approve_for_thread", "reject"], optional: false },
            instanceId: { kind: "string", optional: false },
            note: { kind: "string", optional: true },
            threadKey: { kind: "string", optional: false },
            toolCallId: { kind: "string", optional: false },
        });
        expect(describeArgs(runtime.agentApprovalGrants.args)).toStrictEqual({ key: { kind: "string", optional: false } });
        expect(describeArgs(runtime.agentRevokeApprovalGrant.args)).toStrictEqual({
            threadKey: { kind: "string", optional: false },
            toolName: { kind: "string", optional: false },
        });
        expect(describeArgs(runtime.agentRun.args)).toStrictEqual({
            agent: { kind: "string", optional: false },
            input: { kind: "string", optional: false },
            threadKey: { kind: "string", optional: false },
            title: { kind: "string", optional: true },
        });
        expect(describeArgs(runtime.agentSecretRequests.args)).toStrictEqual({ threadKey: { kind: "string", optional: false } });
        expect(describeArgs(runtime.agentSupplySecret.args)).toStrictEqual({
            secret: { kind: "string", optional: false },
            threadKey: { kind: "string", optional: false },
            toolCallId: { kind: "string", optional: false },
        });
        // The runtime marker must agree with the sensitive argument pinned in
        // `syntheticAgentApiFunctions`: `secret` alone, nothing else.
        expect([...sensitiveArgumentNames(runtime.agentSupplySecret.args as Record<string, unknown>)]).toStrictEqual(["secret"]);
        expect(describeArgs(runtime.agentDeclineSecret.args)).toStrictEqual({
            threadKey: { kind: "string", optional: false },
            toolCallId: { kind: "string", optional: false },
        });
    });

    it("pins the synthetic api RETURN shapes to the runtime component (drift guard)", () => {
        expect.assertions(10);

        // CODEGEN-04: unlike the args (validated at runtime, so `describeArgs`
        // above can introspect the LIVE `agentComponent().functions` object),
        // each public handler's return type is erased onto the opaque
        // `AgentRegisteredFunction.handler: (context, args) => unknown` shape —
        // codegen can't recover it from the built package at all. Read the
        // declared `: Promise<T>` annotation straight out of the `@lunora/agent`
        // SOURCE instead (syntactic, no type-checker pass) and assert it against
        // the same literal strings `syntheticAgentApiFunctions` hand-pins in
        // emit/api.ts (see the "exposes the public thread queries…" test), so a
        // return-shape change in component.ts fails here instead of silently
        // going stale in the generated `api.ts`.
        expect(sourceReturnTypeOf("agentMessages")).toBe("Record<string, unknown>[]");
        expect(sourceReturnTypeOf("agentPendingApprovals")).toBe("Record<string, unknown>[]");
        expect(sourceReturnTypeOf("agentState")).toBe("Record<string, unknown> | undefined");
        expect(sourceReturnTypeOf("agentThread")).toBe("Record<string, unknown> | undefined");
        expect(sourceReturnTypeOf("agentResolveApproval")).toBe("{ resolved: boolean }");
        expect(sourceReturnTypeOf("agentRun")).toBe("{ id: string; threadKey: string }");
        expect(sourceReturnTypeOf("agentApprovalGrants")).toBe("{ createdAt: number; toolName: string }[]");
        expect(sourceReturnTypeOf("agentRevokeApprovalGrant")).toBe("{ revoked: boolean }");
        expect(sourceReturnTypeOf("agentSupplySecret")).toBe("{ resolved: boolean }");
        expect(sourceReturnTypeOf("agentDeclineSecret")).toBe("{ resolved: boolean }");
    });
});
