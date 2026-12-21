import type { Finding } from "@lunora/advisor";
import { LunoraError } from "@lunora/errors";
import type { QueuesResult, WorkflowsResult } from "@lunora/shard-engine";

import type {
    AgentIR,
    ContainerIR,
    JurisdictionIR,
    QueueIR,
    ServiceBindingIR,
    ServiceIdentityIR,
    TopicIR,
    WorkflowEventIR,
    WorkflowIR,
    WranglerQueueProducerIR,
} from "../ir";
import { subscriptionsOf } from "../ir";
import renderJsonData from "../json-data";
import { renderThrowingStub } from "./shard-bindings";
import { assertIdentifier, GENERATED_HEADER, IMPORT_PATH_RE, jurisdictionLiteral } from "./shared";

/**
 * Emit `_generated/containers.ts` — one container-enabled Durable Object class
 * per `defineContainer` export, each a thin subclass of `LunoraContainer`
 * (`@lunora/container/do`) constructed with the user's definition object. The
 * worker entry must re-export these classes: wrangler requires every
 * `containers[].class_name` to be exported by the deployed worker. Returns ""
 * when the project declares no containers (the file is not written then).
 */
const emitContainers = (containers: ReadonlyArray<ContainerIR>, jurisdiction?: JurisdictionIR): string => {
    if (containers.length === 0) {
        return "";
    }

    // Schema `.jurisdiction("…")` pins the container's best-effort lifecycle
    // report to the same region as the root shard (`false` when undeclared).
    const jurisdictionArgument = `, ${jurisdictionLiteral(jurisdiction)}`;

    const classes = containers
        .map((container) => {
            assertIdentifier(container.exportName, `container export "${container.exportName}"`);
            assertIdentifier(container.className, `container class "${container.className}"`);

            // A `sandbox: true` container gets the Sandbox SDK helpers from its base.
            const base = container.sandbox === true ? "LunoraSandboxContainer" : "LunoraContainer";

            return `/** Container DO for the \`${container.exportName}\` definition (binding \`${container.bindingName}\`). */
export class ${container.className} extends ${base} {
    public constructor(ctx: ConstructorParameters<typeof ${base}>[0], env: Record<string, unknown>) {
        super(ctx, env, ${container.exportName}, "${container.exportName}"${jurisdictionArgument});
    }
}
`;
        })
        .join("\n");

    const imports = containers.map((container) => container.exportName).join(", ");
    // Only when a container opts in, so an app that never does neither exports
    // the gateways nor loads `@cloudflare/sandbox`.
    const hasSandbox = containers.some((container) => container.sandbox === true);
    const plainImport = containers.some((container) => container.sandbox !== true) ? `import { LunoraContainer } from "@lunora/container/do";\n` : "";
    const sandboxImport = hasSandbox ? `import { LunoraSandboxContainer } from "@lunora/container/sandbox";\n` : "";
    const sandboxExports = hasSandbox
        ? `
/**
 * \`DirectoryBackup\` and \`S3Mount\` route a \`sandbox: true\` container's storage
 * traffic through these WorkerEntrypoints, so the deployed worker must export them.
 */
export { DirectoryBackupGateway, S3Gateway } from "@lunora/container/sandbox";
`
        : "";

    return `${GENERATED_HEADER}/**
 * Container-enabled Durable Object classes for the containers declared in
 * \`lunora/containers.ts\`. Re-export them from your worker entry — wrangler
 * requires each \`containers[].class_name\` to be exported by the worker:
 *
 * \`export * from "./lunora/_generated/containers.js";\`
 *
 * \`ContainerProxy\` is re-exported alongside them: the egress-interception path
 * (\`allowedHosts\`/\`deniedHosts\`/\`interceptHttps\` and the runtime
 * \`handle.egress\` controls) routes container outbound traffic through this
 * WorkerEntrypoint, so it too must be exported by the deployed worker.
 */
${plainImport}${sandboxImport}
import { ${imports} } from "../containers.js";

export { ContainerProxy } from "@lunora/container/do";
${sandboxExports}
${classes}`;
};

/**
 * The `ctx.containers` code fragments woven into the generated ShardDO, or
 * empty strings when the project declares no containers. Mirrors the
 * capability fragment emitters in `shard-bindings.ts`: the gating lives here, not as inline ternaries in
 * `emitShard`. The spec list is emitted as a `LUNORA_CONTAINERS` const
 * and handed to `createContainerContext`, which resolves the `CONTAINER_*`
 * Durable Object bindings off `env` lazily (a missing binding only throws when
 * the handle is used).
 */
const emitContainerFragments = (
    containers: ReadonlyArray<ContainerIR>,
    jurisdiction?: JurisdictionIR,
): { build: string; contextField: string; importLines: string[]; specs: string } => {
    if (containers.length === 0) {
        return { build: "", contextField: "", importLines: [], specs: "" };
    }

    for (const container of containers) {
        assertIdentifier(container.exportName, `container export "${container.exportName}"`);
        assertIdentifier(container.bindingName, `container binding "${container.bindingName}"`);
    }

    const specEntries = containers
        .map((container) => {
            // The `.any()` pool size; a `durable_object` container has no cap to size it by.
            const maxInstances =
                container.schedulingPolicy !== undefined || container.maxInstances === undefined ? "" : `, maxInstances: ${String(container.maxInstances)}`;

            return `    { binding: "${container.bindingName}", exportName: "${container.exportName}"${maxInstances} },`;
        })
        .join("\n");

    return {
        // Schema `.jurisdiction("…")` pins every container DO this shard reaches
        // to the data-residency region (`false` when undeclared). The two
        // trailing arguments forward this dispatch's telemetry verdict onto
        // outbound container fetches: `getCurrentTraceparent()` so the
        // container's spans join the trace, and `getCurrentSampleErrors()` so it
        // exports on the verdict the worker settled rather than on its own
        // environment. The traceparent is the inbound one or, when the dispatch
        // carried none (an alarm, a non-Lunora caller), the shard's own minted
        // anchor, so it is `undefined` only outside a dispatch. The sample-errors
        // verdict is `undefined` whenever none was propagated (read as keep).
        build: `
            const containers = createContainerContext(env, LUNORA_CONTAINERS, ${jurisdictionLiteral(jurisdiction)}, this.getCurrentTraceparent(), this.getCurrentSampleErrors());
`,
        contextField: `\n                containers,`,
        importLines: [`import type { ContainerBindingSpec } from "@lunora/container";`, `import { createContainerContext } from "@lunora/container";`],
        specs: `
/** Wiring specs for \`ctx.containers\` (codegen-derived from \`lunora/containers.ts\`). */
const LUNORA_CONTAINERS: ReadonlyArray<ContainerBindingSpec> = [
${specEntries}
];
`,
    };
};

/**
 * Emit `_generated/workflows.ts` — one `WorkflowEntrypoint` class per
 * `defineWorkflow` export, each a thin subclass of `LunoraWorkflow`
 * (`@lunora/workflow/do`) constructed with the user's definition object. The
 * worker entry must re-export these classes: wrangler requires every
 * `workflows[].class_name` to be exported by the deployed worker. Returns ""
 * when the project declares no workflows (the file is not written then).
 */
const emitWorkflows = (workflows: ReadonlyArray<WorkflowIR>, options: { lazy?: boolean } = {}): string => {
    if (workflows.length === 0) {
        return "";
    }

    const lazy = options.lazy === true;
    const classes = workflows
        .map((workflow) => {
            assertIdentifier(workflow.exportName, `workflow export "${workflow.exportName}"`);
            assertIdentifier(workflow.className, `workflow class "${workflow.className}"`);

            // Lazy: `LunoraWorkflow` awaits the loader at the top of `run`, so `../workflows.js` and
            // everything it imports evaluate on the first run instead of at isolate startup.
            const definition = lazy ? `async () => (await import("../workflows.js")).${workflow.exportName}` : workflow.exportName;

            return `/** WorkflowEntrypoint for the \`${workflow.exportName}\` definition, reached as \`ctx.exports.${workflow.className}\`. */
export class ${workflow.className} extends LunoraWorkflow<WorkflowParamsOf<typeof ${workflow.exportName}>, WorkflowOutputOf<typeof ${workflow.exportName}>> {
    public constructor(ctx: ConstructorParameters<typeof LunoraWorkflow>[0], env: Record<string, unknown>) {
        super(ctx, env, ${definition}, "${workflow.exportName}");
    }
}
`;
        })
        .join("\n");

    const imports = workflows.map((workflow) => workflow.exportName).join(", ");

    return `${GENERATED_HEADER}/**
 * WorkflowEntrypoint classes for the workflows declared in
 * \`lunora/workflows.ts\`. Re-export them from your worker entry — wrangler
 * requires each \`workflows[].class_name\` to be exported by the worker:
 *
 * \`export * from "./lunora/_generated/workflows.js";\`
 */
import LunoraWorkflow from "@lunora/workflow/do";

import ${lazy ? "type " : ""}{ ${imports} } from "../workflows.js";

/** Params type carried by a \`defineWorkflow\` definition (its phantom \`__params\`), so each entrypoint keeps the authored \`ctx.params\` type. */
type WorkflowParamsOf<Definition> = Definition extends { __params?: infer Params }
    ? unknown extends Params
        ? Record<string, unknown>
        : NonNullable<Params>
    : Record<string, unknown>;

/** Output type carried by a \`defineWorkflow\` definition (its phantom \`__output\`), so each entrypoint keeps the authored return type. */
type WorkflowOutputOf<Definition> = Definition extends { __output?: infer Output } ? Output : unknown;

${classes}`;
};

/**
 * Emit `_generated/agents.ts` — one `WorkflowEntrypoint` class per `defineAgent`
 * export, each a thin subclass of `LunoraWorkflow` (`@lunora/workflow/do`)
 * constructed with the compiled agent tool-loop (`compileAgentWorkflow`). Like
 * `_generated/workflows.ts`, the worker entry must re-export these classes:
 * wrangler requires every `workflows[].class_name` to be exported by the
 * deployed worker. Returns "" when the project declares no agents (the file is
 * not written then).
 */
const emitAgents = (agents: ReadonlyArray<AgentIR>, options: { lazy?: boolean } = {}): string => {
    if (agents.length === 0) {
        return "";
    }

    const voiceAgents = agents.filter((agent) => agent.voice);
    const hasVoice = voiceAgents.length > 0;
    // A voice session is a Durable Object whose constructor and synchronous `fetch` read the agent
    // definition, so it cannot wait for a loader: with a voice agent `../agents.js` stays eager and
    // the workflow classes keep the eager shape too (a loader would defer nothing).
    const lazy = options.lazy === true && !hasVoice;

    const classes = agents
        .map((agent) => {
            assertIdentifier(agent.exportName, `agent export "${agent.exportName}"`);
            assertIdentifier(agent.className, `agent class "${agent.className}"`);

            const workflowClass = `/** WorkflowEntrypoint for the \`${agent.exportName}\` agent, reached as \`ctx.exports.${agent.className}\`. */
export class ${agent.className} extends LunoraWorkflow<AgentRunInput, AgentRunResult> {
    public constructor(ctx: ConstructorParameters<typeof LunoraWorkflow>[0], env: Record<string, unknown>) {
        super(ctx, env, ${
            lazy
                ? `async () => {
            const [{ compileAgentWorkflow }, { ${agent.exportName}: definition }] = await Promise.all([import("@lunora/agent"), import("../agents.js")]);

            return compileAgentWorkflow(definition, "${agent.exportName}");
        }`
                : `compileAgentWorkflow(${agent.exportName}, "${agent.exportName}")`
        }, "${agent.exportName}");
    }
}
`;

            if (!agent.voice) {
                return workflowClass;
            }

            const voiceClassName = agent.voiceClassName ?? "";
            const voiceBindingName = agent.voiceBindingName ?? "";

            assertIdentifier(voiceClassName, `agent voice class "${voiceClassName}"`);

            // The voice session is a Durable Object (not a Workflow): a thin
            // VoiceSessionDO subclass constructed with the same agent definition +
            // export name the runtime pipeline reads. Bound as `${voiceBindingName}`.
            const voiceClass = `
/** Voice-session Durable Object for the \`${agent.exportName}\` agent (binding \`${voiceBindingName}\`). */
export class ${voiceClassName} extends VoiceSessionDO {
    public constructor(ctx: ConstructorParameters<typeof VoiceSessionDO>[0], env: Record<string, unknown>) {
        super(ctx, env, ${agent.exportName}, "${agent.exportName}");
    }
}
`;

            return `${workflowClass}${voiceClass}`;
        })
        .join("\n");

    const imports = agents.map((agent) => agent.exportName).join(", ");
    // `/core` keeps the agent loop and the AI SDK out of the Worker's startup graph. The `@lunora/agent` barrel is only
    // imported where a voice session needs it, since `VoiceSessionDO` builds its model adapters in its constructor.
    let runtimeImport = `import { compileAgentWorkflow } from "@lunora/agent/core";`;

    if (hasVoice) {
        runtimeImport = `import { compileAgentWorkflow } from "@lunora/agent/core";\nimport { VoiceSessionDO } from "@lunora/agent";`;
    } else if (lazy) {
        // The `@lunora/agent` barrel (agent loop, model SDKs) loads with the definitions, on the first run.
        runtimeImport = "";
    }

    const voiceHeaderNote = hasVoice
        ? `\n *\n * Voice-enabled agents ALSO get a \`VoiceSessionDO\` subclass here — a real\n * Durable Object (unlike the Workflow), so wrangler needs both its\n * \`durable_objects\` binding and its \`class_name\` export (the same re-export\n * line covers it).`
        : "";

    return `${GENERATED_HEADER}/**
 * WorkflowEntrypoint classes for the agents declared in \`lunora/agents.ts\`.
 * Each \`defineAgent\` compiles a replay-safe tool-loop onto a Cloudflare
 * Workflow. Re-export them from your worker entry — wrangler requires each
 * \`workflows[].class_name\` to be exported by the worker:
 *
 * \`export * from "./lunora/_generated/agents.js";\`${voiceHeaderNote}
 */
import LunoraWorkflow from "@lunora/workflow/do";
${runtimeImport === "" ? "" : `${runtimeImport}\n`}import type { AgentRunInput, AgentRunResult } from "@lunora/agent/core";
${lazy ? "" : `\nimport { ${imports} } from "../agents.js";\n`}
${classes}`;
};

/** Where a `queues.producers[]` entry sits, for a message: `env.preview` or the top level. */
const producerScope = (producer: WranglerQueueProducerIR): string => (producer.env === undefined ? "the top level" : `env.${producer.env}`);

/**
 * Map every wrangler queue name a batch can arrive under to the push queue that
 * handles it: each push queue's declared name, plus every name a producer maps
 * that queue's binding to (`jobs-preview` for `jobs`), so a per-environment
 * rename still routes.
 *
 * Unlike `reconcileEnvQueues`, which matches within one `env.<name>` block, this
 * merges every scope into the one registry the worker ships, so a name can be
 * claimed twice. Declared names always win, then the first producer. Each name
 * that loses that way is reported in `conflicts`: an alias equal to another
 * queue's declared name, or one name aliased to two different queues.
 */
const resolveQueueRoutes = (
    queues: ReadonlyArray<QueueIR>,
    producers: ReadonlyArray<WranglerQueueProducerIR>,
): { conflicts: string[]; routes: Map<string, QueueIR> } => {
    const pushQueues = queues.filter((queue) => queue.mode === "push");
    const byBinding = new Map(pushQueues.map((queue) => [queue.bindingName, queue]));
    const declared = new Map(queues.map((queue) => [queue.name, queue]));
    const routes = new Map(pushQueues.map((queue) => [queue.name, queue]));
    const claimedBy = new Map<string, WranglerQueueProducerIR>();
    const conflicts: string[] = [];

    for (const producer of producers) {
        const queue = byBinding.get(producer.binding);

        if (queue === undefined || producer.queue === queue.name) {
            continue;
        }

        const owner = declared.get(producer.queue);

        if (owner !== undefined) {
            conflicts.push(
                `${producerScope(producer)} maps \`${producer.binding}\` to "${producer.queue}", the declared name of queue \`${owner.exportName}\` — batches for "${producer.queue}" go to \`${owner.exportName}\`, never \`${queue.exportName}\`.`,
            );
            continue;
        }

        const claimed = routes.get(producer.queue);

        if (claimed === undefined) {
            routes.set(producer.queue, queue);
            claimedBy.set(producer.queue, producer);
        } else if (claimed !== queue) {
            const first = claimedBy.get(producer.queue);

            conflicts.push(
                `"${producer.queue}" is aliased to \`${claimed.exportName}\` by ${first === undefined ? "an earlier producer" : producerScope(first)} and to \`${queue.exportName}\` by ${producerScope(producer)} — batches for it go to \`${claimed.exportName}\`.`,
            );
        }
    }

    return { conflicts, routes };
};

/**
 * Codegen findings for the queue names {@link resolveQueueRoutes} could not route
 * as wrangler.jsonc asks: one warning per conflicting producer.
 */
const queueAliasFindings = (queues: ReadonlyArray<QueueIR>, producers: ReadonlyArray<WranglerQueueProducerIR>): Finding[] =>
    resolveQueueRoutes(queues, producers).conflicts.map((detail) => {
        return {
            cacheKey: `queue_alias_conflict:${detail}`,
            categories: ["SCHEMA"],
            description:
                "Codegen routes a delivered batch by its queue name. A wrangler.jsonc producer that maps a queue's binding to another name adds that name as a route, so it must not be another queue's declared name or an alias another scope gives a different queue.",
            detail,
            facing: "INTERNAL",
            level: "WARN",
            metadata: {},
            name: "queue_alias_conflict",
            remediation: "Give each queue a distinct name in every `env.<name>` block of wrangler.jsonc, then rerun codegen.",
            title: "Queue name routes to a different handler than wrangler.jsonc implies",
        };
    });

/**
 * Emit `_generated/queues.ts` — the push-consumer registry the worker `queue()`
 * handler dispatches through. Maps each wrangler queue name a batch can arrive
 * under (`batch.queue`, see {@link resolveQueueRoutes}) to its `defineQueue`
 * definition + export name. Pull queues are consumed by an external worker, so
 * they carry no handler and are omitted here. Returns "" (and the file is not
 * written) when no push queues are declared — a pull-only or queue-free app
 * keeps a clean `_generated/`.
 */
const emitQueues = (queues: ReadonlyArray<QueueIR>, producers: ReadonlyArray<WranglerQueueProducerIR> = []): string => {
    const pushQueues = queues.filter((queue) => queue.mode === "push");

    if (pushQueues.length === 0) {
        return "";
    }

    for (const queue of pushQueues) {
        assertIdentifier(queue.exportName, `queue export "${queue.exportName}"`);
    }

    // One import per declaring file: `lunora/queues.ts` or a module's own `queues.ts`.
    const imports = [...Map.groupBy(pushQueues, (queue) => queue.filePath)]
        .map(([filePath, declared]) => `import { ${declared.map((queue) => queue.exportName).join(", ")} } from "../${filePath}.js";`)
        .join("\n");
    const { routes } = resolveQueueRoutes(queues, producers);

    const entries = [...routes]
        .map(
            ([name, queue]) =>
                `    ${JSON.stringify(name)}: { binding: ${JSON.stringify(queue.bindingName)}, definition: ${queue.exportName}, exportName: ${JSON.stringify(queue.exportName)} },`,
        )
        .join("\n");

    return `${GENERATED_HEADER}/**
 * Push-consumer registry for the queues declared in \`lunora/queues.ts\`. The
 * composed worker's \`queue(batch, env, ctx)\` entry routes each delivered batch
 * by \`batch.queue\` to the matching \`defineQueue\` handler. Wired automatically
 * by \`defineApp\` — you don't import this directly.
 */
import type { QueueRegistry } from "@lunora/queue";

${imports}

/** Wrangler queue name (declared, or a per-environment rename) → { binding, definition, exportName } for batch routing. */
export const LUNORA_QUEUE_REGISTRY: QueueRegistry = {
${entries}
};
`;
};

/**
 * The `ctx.workflows` code fragments woven into the generated ShardDO, or empty
 * strings when the project declares no workflows. Mirrors
 * {@link emitContainerFragments}: the spec list is emitted as a
 * `LUNORA_WORKFLOWS` const and handed to `createWorkflowContext` with the shard
 * DO's `ctx.exports`, which resolves each workflow by its class name lazily (a
 * missing one only throws when the handle is used).
 */
const emitWorkflowFragments = (workflows: ReadonlyArray<WorkflowIR>): { build: string; contextField: string; importLines: string[]; specs: string } => {
    if (workflows.length === 0) {
        return { build: "", contextField: "", importLines: [], specs: "" };
    }

    for (const workflow of workflows) {
        assertIdentifier(workflow.exportName, `workflow export "${workflow.exportName}"`);
        assertIdentifier(workflow.className, `workflow class "${workflow.className}"`);
    }

    const specEntries = workflows.map((workflow) => `    { className: "${workflow.className}", exportName: "${workflow.exportName}" },`).join("\n");

    return {
        build: `
            const workflows = createWorkflowContext(env, LUNORA_WORKFLOWS, this.state.exports);
`,
        contextField: `\n                workflows,`,
        importLines: [`import type { WorkflowBindingSpec } from "@lunora/workflow";`, `import { createWorkflowContext } from "@lunora/workflow";`],
        specs: `
/** Wiring specs for \`ctx.workflows\` (codegen-derived from \`lunora/workflows.ts\`). */
const LUNORA_WORKFLOWS: ReadonlyArray<WorkflowBindingSpec> = [
${specEntries}
];
`,
    };
};

/**
 * The `loadSchema` spec field for a queue or topic that declares a `schema`: a
 * dynamic import, so the shard's static graph does not pull in `lunora/queues.ts`
 * (which imports `_generated/api`). Empty
 * when no schema is declared, which keeps a schema-free app's shard unchanged.
 */
const schemaLoaderField = (entry: { exportName: string; filePath: string; hasSchema?: true }): string => {
    if (entry.hasSchema !== true) {
        return "";
    }

    if (!IMPORT_PATH_RE.test(entry.filePath)) {
        throw new LunoraError("INTERNAL", `@lunora/codegen: refusing to emit import for unsafe queue file path: ${JSON.stringify(entry.filePath)}`);
    }

    return `, loadSchema: () => import("../${entry.filePath}.js").then((module) => module.${entry.exportName}.schema)`;
};

/**
 * The `ctx.queues` producer fragments, mirroring {@link emitWorkflowFragments}.
 * Every queue passed here (push or pull) gets a producer binding, so all of them
 * land in `LUNORA_QUEUES` and are resolved off `env` by `createQueueContext`. The
 * caller passes `plainQueues(queues)`: a topic subscription is published to only
 * through `ctx.topics` ({@link emitTopicFragments}). `ctx.queues` rides Mutation +
 * Action contexts (enqueue is a side effect — the type omits it from QueryCtx),
 * but at runtime it is woven onto the shared ctx literal exactly like `ctx.workflows`.
 */
const emitQueueFragments = (queues: ReadonlyArray<QueueIR>): { build: string; contextField: string; importLines: string[]; specs: string } => {
    if (queues.length === 0) {
        return { build: "", contextField: "", importLines: [], specs: "" };
    }

    for (const queue of queues) {
        assertIdentifier(queue.exportName, `queue export "${queue.exportName}"`);
        assertIdentifier(queue.bindingName, `queue binding "${queue.bindingName}"`);
    }

    const specEntries = queues
        .map(
            (queue) =>
                `    { binding: "${queue.bindingName}", exportName: "${queue.exportName}"${schemaLoaderField(queue)}, name: ${JSON.stringify(queue.name)} },`,
        )
        .join("\n");

    return {
        build: `
            const queues = createQueueContext(env, LUNORA_QUEUES);
`,
        contextField: `\n                queues,`,
        importLines: [`import type { QueueBindingSpec } from "@lunora/queue";`, `import { createQueueContext } from "@lunora/queue";`],
        specs: `
/** Wiring specs for \`ctx.queues\` (codegen-derived from \`lunora/queues.ts\`). */
const LUNORA_QUEUES: ReadonlyArray<QueueBindingSpec> = [
${specEntries}
];
`,
    };
};

/**
 * The `ctx.topics` publisher fragments, mirroring {@link emitQueueFragments}: one
 * `LUNORA_TOPICS` spec per topic, listing the binding of every subscription queue
 * a publish fans out to. Same contexts as `ctx.queues`.
 */
const emitTopicFragments = (
    topics: ReadonlyArray<TopicIR>,
    queues: ReadonlyArray<QueueIR>,
): { build: string; contextField: string; importLines: string[]; specs: string } => {
    if (topics.length === 0) {
        return { build: "", contextField: "", importLines: [], specs: "" };
    }

    const specEntries = topics
        .map((topic) => {
            assertIdentifier(topic.exportName, `topic export "${topic.exportName}"`);

            const subscriptions = subscriptionsOf(queues, topic.exportName)
                .map((queue) => `{ binding: "${queue.bindingName}", exportName: "${queue.exportName}" }`)
                .join(", ");

            return `    { exportName: "${topic.exportName}"${schemaLoaderField(topic)}, subscriptions: [${subscriptions}] },`;
        })
        .join("\n");

    return {
        build: `
            const topics = createTopicContext(env, LUNORA_TOPICS);
`,
        contextField: `\n                topics,`,
        importLines: [`import type { TopicBindingSpec } from "@lunora/queue";`, `import { createTopicContext } from "@lunora/queue";`],
        specs: `
/** Wiring specs for \`ctx.topics\` (codegen-derived from \`lunora/queues.ts\`): each topic's subscription queues. */
const LUNORA_TOPICS: ReadonlyArray<TopicBindingSpec> = [
${specEntries}
];
`,
    };
};

/** A service's `identity` spec as the generated source writes it; only a service that declares `identity` carries one. */
const serviceIdentitySpec = (identity: NonNullable<ServiceBindingIR["identity"]>): string => {
    const forwardHeaders = identity.forwardHeaders === undefined ? "" : `, forwardHeaders: ${JSON.stringify(identity.forwardHeaders)}`;

    return `{ audience: ${JSON.stringify(identity.audience)}${forwardHeaders} }`;
};

/**
 * The `ctx.services` fragments (plan 457): a `LUNORA_SERVICES` spec list and the
 * `createServices` build, woven onto the action ctx only — a cross-Worker call
 * is non-deterministic I/O, the same reason `ctx.browser` is action-only.
 */
const emitServiceFragments = (
    services: ReadonlyArray<ServiceBindingIR>,
    serverSpecifier: string,
    serviceIdentity?: ServiceIdentityIR,
): { build: string; importLines: string[]; specs: string } => {
    if (services.length === 0) {
        return { build: "", importLines: [], specs: "" };
    }

    const specEntries = services
        .map((service) => {
            assertIdentifier(service.name, `service "${service.name}"`);
            assertIdentifier(service.binding, `service binding "${service.binding}"`);

            const identity = service.identity === undefined ? "" : `, identity: ${serviceIdentitySpec(service.identity)}`;

            return `    { binding: "${service.binding}"${identity}, name: "${service.name}"${service.rpcEntrypoint === undefined ? "" : ", rpc: true"} },`;
        })
        .join("\n");

    // The calling app's id and how deep this request already is, resolved now off the caller this ctx was built for.
    const signed = services.some((service) => service.identity !== undefined) && serviceIdentity !== undefined;
    const identityArgument = signed ? `, { app: ${JSON.stringify(serviceIdentity.app)}, callerDepth: caller.serviceCaller?.depth ?? 0 }` : "";

    return {
        build: `
            const services = createServices(env, LUNORA_SERVICES${identityArgument});
`,
        importLines: [`import type { ServiceBindingSpec } from "${serverSpecifier}";`, `import { createServices } from "${serverSpecifier}";`],
        specs: `
/** Wiring specs for \`ctx.services\` (codegen-derived from \`lunora.config\` \`services\`). */
const LUNORA_SERVICES: ReadonlyArray<ServiceBindingSpec> = [
${specEntries}
];
`,
    };
};

/** The shard ctx's scheduler before the read-stamping and deferral facades wrap it. */
const PLAIN_SCHEDULER_SOURCE = "(config.scheduler?.(env) ?? schedulerStub) as SchedulerLike";

/**
 * The `ctx.agents` producer fragments, mirroring {@link emitQueueFragments}.
 * Every declared agent resolves off the shard DO's `ctx.exports` lazily
 * (via `createAgentContext`), so a missing binding only throws when that agent
 * is actually started. `ctx.agents` rides Mutation + Action contexts (starting a
 * run is a side effect — the type omits it from QueryCtx), but at runtime it is
 * woven onto the shared ctx literal exactly like `ctx.workflows` / `ctx.queues`.
 */
const emitAgentFragments = (
    agents: ReadonlyArray<AgentIR>,
    hasSecretValues: boolean,
): { build: string; contextField: string; importLines: string[]; schedulerSource: string; specs: string; stampsOutbox: boolean } => {
    if (agents.length === 0) {
        return { build: "", contextField: "", importLines: [], schedulerSource: PLAIN_SCHEDULER_SOURCE, specs: "", stampsOutbox: false };
    }

    for (const agent of agents) {
        assertIdentifier(agent.exportName, `agent export "${agent.exportName}"`);
        assertIdentifier(agent.className, `agent class "${agent.className}"`);
    }

    const specEntries = agents
        .map((agent) => `    { className: "${agent.className}", exportName: "${agent.exportName}"${agent.publicRun === true ? ", publicRun: true" : ""} },`)
        .join("\n");

    return {
        build: `
            const agents = createAgentContext(env, LUNORA_AGENTS, { exports: this.state.exports, shardKey: this.currentShardKey() });
`,
        // `agentSecrets` is the shard's secret-value store, woven only when the target can
        // hold one and the app imports `requestSecretTool`. Left off otherwise, so the
        // secret mutations refuse with a typed error rather than reaching an undefined field.
        contextField: hasSecretValues ? `\n                agents,\n                agentSecrets: this.secretValues,` : `\n                agents,`,
        importLines: [
            `import { createAgentContext } from "@lunora/agent/core";`,
            `import { withAgentScheduleShard } from "@lunora/agent/core";`,
            `import type { AgentBindingSpec } from "@lunora/agent/core";`,
        ],
        // A scheduled agent run starts on this shard, like `ctx.agents.<name>.run` from here.
        schedulerSource: `withAgentScheduleShard(${PLAIN_SCHEDULER_SOURCE}, LUNORA_AGENTS, this.currentShardKey())`,
        // The schedule outbox retry scheduler is stamped the same way (see `dispatchMethods`).
        stampsOutbox: true,
        specs: `
/** Wiring specs for \`ctx.agents\` (codegen-derived from \`lunora/agents.ts\`). */
const LUNORA_AGENTS: ReadonlyArray<AgentBindingSpec> = [
${specEntries}
];
`,
    };
};

/**
 * The shared skeleton of the studio metadata fragments: a doc'd
 * `const <name>: <Type> = <JSON>` constant plus the `<method>()` override that
 * returns it.
 */
const renderMetadataFragments = (name: string, type: string, method: string, metadata: unknown, document_: string): { constant: string; override: string } => {
    return {
        constant: `
${document_}
const ${name} = ${renderJsonData(metadata, type)};
`,
        override: `
        protected override ${method}(): ${type} {
            return ${name};
        }
`,
    };
};

/**
 * Read-only declared-workflow metadata fragments for the studio's workflows view:
 * the `LUNORA_WORKFLOWS_INFO` constant (the discovered {@link WorkflowIR} set
 * mapped to the DO's `WorkflowMetadata` wire shape) and the `workflowsMetadata()`
 * override that returns it. Both are empty strings unless the project declares
 * workflows — when it has none the base-class hook (an empty list) stands, so the
 * generated shard stays byte-identical to a workflow-free app.
 */
const emitWorkflowsMetadataFragments = (
    workflows: ReadonlyArray<WorkflowIR>,
    events: ReadonlyArray<WorkflowEventIR>,
): { constant: string; override: string } => {
    if (workflows.length === 0) {
        return { constant: "", override: "" };
    }

    const metadata: WorkflowsResult = {
        // Omitted rather than `[]` when none are declared, so an event-free app's shard is unchanged.
        ...(events.length === 0 ? {} : { eventTypes: events.map((event) => event.type) }),
        workflows: workflows.map((workflow) => {
            return {
                className: workflow.className,
                exportName: workflow.exportName,
                name: workflow.name,
            };
        }),
    };

    return renderMetadataFragments(
        "LUNORA_WORKFLOWS_INFO",
        "WorkflowsResult",
        "workflowsMetadata",
        metadata,
        `/** Read-only declared-workflow metadata (discovered from \`lunora/workflows.ts\`) served via \`__lunora_admin__:listWorkflows\` for the studio's workflows view. */`,
    );
};

/**
 * The registry the admin `sendWorkflowEvent` RPC parses a payload against: each declared event
 * type mapped to a loader for its `defineWorkflowEvent` export, and the `workflowEvent(type)`
 * override reading it. A dynamic import in both function-loading modes keeps the definitions'
 * modules out of a lazy shard's startup. Empty without workflows (nothing could receive the
 * event) or without events (the base hook refuses every type).
 */
const emitWorkflowEventFragments = (workflows: ReadonlyArray<WorkflowIR>, events: ReadonlyArray<WorkflowEventIR>): { constant: string; override: string } => {
    if (workflows.length === 0 || events.length === 0) {
        return { constant: "", override: "" };
    }

    for (const event of events) {
        assertIdentifier(event.exportName, "workflow event export name");

        if (!IMPORT_PATH_RE.test(event.filePath)) {
            throw new LunoraError(
                "INTERNAL",
                `@lunora/codegen: refusing to emit import for unsafe workflow event file path: ${JSON.stringify(event.filePath)}`,
            );
        }
    }

    return {
        constant: `
/** Declared workflow events (\`defineWorkflowEvent\` exports), loaded by type when an admin \`sendWorkflowEvent\` parses its payload. */
const LUNORA_WORKFLOW_EVENTS: ReadonlyMap<string, () => Promise<{ payload: { parse: (value: unknown) => unknown } }>> = new Map([
${events.map((event) => `    [${JSON.stringify(event.type)}, () => import("../${event.filePath}.js").then((module) => module.${event.exportName})],`).join("\n")}
]);
`,
        override: `
        protected override async workflowEvent(type: string): Promise<{ payload: { parse: (value: unknown) => unknown } } | undefined> {
            return LUNORA_WORKFLOW_EVENTS.get(type)?.();
        }
`,
    };
};

/**
 * Read-only declared-queue metadata fragments for the studio's queues view: the
 * `LUNORA_QUEUES_INFO` constant (the discovered {@link QueueIR} set mapped to the
 * DO's `QueueMetadata` wire shape) and the `queuesMetadata()` override that
 * returns it. Both are empty strings unless the project declares queues — when it
 * has none the base-class hook (an empty list) stands, so the generated shard
 * stays byte-identical to a queue-free app.
 */
const emitQueuesMetadataFragments = (queues: ReadonlyArray<QueueIR>): { constant: string; override: string } => {
    if (queues.length === 0) {
        return { constant: "", override: "" };
    }

    const metadata: QueuesResult = {
        queues: queues.map((queue) => {
            return {
                binding: queue.bindingName,
                ...(queue.tuning.deadLetterQueue === undefined ? {} : { deadLetterQueue: queue.tuning.deadLetterQueue }),
                exportName: queue.exportName,
                mode: queue.mode,
                name: queue.name,
                ...(queue.topic === undefined ? {} : { topic: queue.topic }),
            };
        }),
    };

    return renderMetadataFragments(
        "LUNORA_QUEUES_INFO",
        "QueuesResult",
        "queuesMetadata",
        metadata,
        `/** Read-only declared-queue metadata (discovered from \`lunora/queues.ts\`) served via \`__lunora_admin__:listQueues\` for the studio's queues view. */`,
    );
};

/** Every callable member of `LunoraPayment` — the stub's cast hides a missing one (payment's `codegen-stub` test pins it). */
const PAYMENT_METHODS = [
    "attach",
    "cancelPayment",
    "cancelSubscription",
    "capturePayment",
    "check",
    "createCheckout",
    "createPortalSession",
    "getSubscriptionStatus",
    "handleWebhook",
    "listBalances",
    "listSubscriptions",
    "refundPayment",
    "resumeSubscription",
    "scoped",
    "settlePendingRefund",
    "track",
    "updateSubscription",
] as const;

/** The `LunoraPayment` members that are data rather than methods; the stub throws when one is read. */
const PAYMENT_PROPERTIES = ["provider", "store"] as const;

/**
 * The `ctx.payments` code fragments woven into the generated ShardDO, or empty strings when the
 * project doesn't use payments. Unlike `ctx.ai` (a stateless binding), the facade is stateful —
 * its store rides the request's `ctx.db` — so it is a getter on the ctx literal (built on first read)
 * via `paymentsFromContext` (the per-context wiring lives in `@lunora/payment`, not this string).
 */
const emitPaymentFragments = (
    hasPayments: boolean,
): { build: string; configField: string; contextField: string; imports: ReadonlyArray<string>; stub: string } => {
    if (!hasPayments) {
        return { build: "", configField: "", contextField: "", imports: [], stub: "" };
    }

    return {
        imports: [
            `import type { LunoraDatabaseLike as LunoraPaymentDbLike, LunoraPayment, PaymentsFromContextOptions } from "@lunora/payment";`,
            `import { paymentsFromContext } from "@lunora/payment";`,
        ],
        // Built LAZILY, on the first `ctx.payments` read, and memoised for the context: the
        // `config.payment` thunk (adapter + SDK client, carrying provider secrets) costs nothing for
        // a handler that never touches payments, and a thunk that throws on a missing key fails
        // only the handlers that use it. The facade rides `db` (the store) and `userId` (the
        // default authorizer ties a referenceId to the caller). Falls back to `paymentStub`.
        build: `
            const paymentsByContext = new WeakMap<object, LunoraPayment>();
`,
        configField: `\n    payment?: (env: Record<string, unknown>) => PaymentsFromContextOptions;`,
        contextField: `
                get payments(): LunoraPayment {
                    let payments = paymentsByContext.get(this);

                    if (payments === undefined) {
                        payments = config.payment
                            ? paymentsFromContext({ auth: { userId: readUserId() ?? null }, db: this.db as unknown as LunoraPaymentDbLike }, config.payment(env))
                            : paymentStub;
                        paymentsByContext.set(this, payments);
                    }

                    return payments;
                },`,
        stub: renderThrowingStub("paymentStub: LunoraPayment", "ctx.payments: no payment configured. Pass `payment` to createShardDO().", PAYMENT_METHODS, {
            cast: " as unknown as LunoraPayment",
            getters: PAYMENT_PROPERTIES,
            sync: true,
        }),
    };
};

/**
 * The `@lunora/do` type names the generated shard imports. The base set is always
 * present; `WorkflowsResult` / `QueuesResult` are added only when the project
 * declares workflows / queues (their `*Metadata()` overrides reference them),
 * `SearchBackfillProgress` only when it has shard-local search indexes (the
 * `backfillSearch` override's return type) and `WriteHook` only when it has
 * vector indexes (the auto-sync write hook), so a workflow-/queue-/search-/
 * vector-free app's import line stays minimal.
 */
const buildDoTypeImports = (hasVectors: boolean, hasWorkflows: boolean, hasQueues: boolean, hasFlags: boolean, hasShardSearchIndexes: boolean): string[] => [
    "AdvisoryFinding",
    "DatabaseWriterLike",
    "DataMigrationLike",
    "DispatchBookmark",
    "ExportRow",
    ...(hasFlags ? ["FlagsResult"] : []),
    "ImportShardResult",
    "KeyRange",
    "MaskPoliciesResult",
    "MigrationRunResult",
    "QueryReadScope",
    ...(hasQueues ? ["QueuesResult"] : []),
    "RelatedPage",
    "RunShardApplyCdcArgs",
    "RunShardExportArgs",
    "RunShardFindRelatedArgs",
    "RunShardImportArgs",
    "RunShardMigrationArgs",
    "RlsPoliciesResult",
    "RunShardRankBeforeArgs",
    "RunShardRankPageArgs",
    "RunShardWriteArgs",
    "RunShardWriteResult",
    "SchedulerLike",
    "SensitiveScope",
    ...(hasShardSearchIndexes ? ["SearchBackfillProgress"] : []),
    "TransactionHeadroomTracker",
    "SchemaLike",
    "ShardDOState",
    "DeliveryAuthorization",
    "ShardRankPageResult",
    "SqlExec",
    "StorageRulesResult",
    "StudioFeaturesResult",
    "SubscriptionIdentity",
    "SystemReaderStorageLike",
    "TelemetrySink",
    "TransactionCaller",
    ...(hasVectors ? ["VectorBackfillProgress"] : []),
    ...(hasWorkflows ? ["WorkflowsResult"] : []),
    ...(hasVectors ? ["WriteHook"] : []),
];

export {
    buildDoTypeImports,
    emitAgentFragments,
    emitAgents,
    emitContainerFragments,
    emitContainers,
    emitPaymentFragments,
    emitQueueFragments,
    emitQueues,
    emitQueuesMetadataFragments,
    emitServiceFragments,
    emitTopicFragments,
    emitWorkflowEventFragments,
    emitWorkflowFragments,
    emitWorkflows,
    emitWorkflowsMetadataFragments,
    queueAliasFindings,
};
