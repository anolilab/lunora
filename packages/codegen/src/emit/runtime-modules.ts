import { compareCodeUnits } from "../../../../shared/compare-code-units";
import type { CronJobIR, JurisdictionIR, TableIR, VectorIndexIR } from "../ir";
import { isShardByTable } from "../ir";
import { baseSpecifiers, GENERATED_HEADER } from "./shared";

/**
 * Emit `_generated/scheduler.ts` — the `SchedulerDO` class re-export, or `""`
 * when the app has no scheduler (the file is not written then).
 *
 * `@lunora/vite` composes the `.scheduler()` call and the worker entry's re-export off THIS FILE's
 * existence (not the wrangler binding), so it is emitted off the same `hasScheduler` as the builder method.
 *
 * `@lunora/scheduler` stays scoped — the umbrella ships no `./scheduler`
 * subpath — and `assertRequiredPackages` already demands the dependency off the
 * same signal, so the specifier cannot go unresolvable.
 */
const emitScheduler = (hasScheduler: boolean): string => {
    if (!hasScheduler) {
        return "";
    }

    return `${GENERATED_HEADER}/**
 * The \`SchedulerDO\` Durable Object class, re-exported so a worker entry can
 * forward it — wrangler binds only what the entry exports:
 *
 * \`export * from "./lunora/_generated/scheduler.js";\`
 *
 * A Vite-first (class-A) app needs no such line: the generated worker entry
 * forwards this module for you whenever it exists.
 */
export { SchedulerDO } from "@lunora/scheduler";
`;
};

/**
 * `_generated/shardRegistry.ts` — the `ShardRegistryDO` class, emitted only for a
 * schema with `.shardBy()` tables (the file is not written otherwise).
 *
 * The scheduler module's twin, for the same reason: the class-A composed entry
 * forwards this module and adds the builder's `.shardRegistry(...)` call off
 * this FILE's existence, and binding inference provisions `SHARD_REGISTRY` off
 * the same signal — so none of the three can disagree about whether the app has
 * a registry.
 */
const emitShardRegistry = (tables: ReadonlyArray<Pick<TableIR, "shardMode">>, useUmbrella: boolean, jurisdiction?: JurisdictionIR): string => {
    if (!tables.some((table) => isShardByTable(table))) {
        return "";
    }

    // Schema `.jurisdiction("…")` pins the entrypoint's registry to the same region as the shards that register with it.
    const registryJurisdiction = jurisdiction ? JSON.stringify(jurisdiction) : "undefined";

    return `${GENERATED_HEADER}import { WorkerEntrypoint } from "cloudflare:workers";
import { hostedShardRegistry } from "${baseSpecifiers(useUmbrella).do}";

/**
 * The \`ShardRegistryDO\` Durable Object class — the live set of shard keys per
 * \`.shardBy()\` table, which cross-shard export, CDC sync and migrations fan out
 * to. Re-exported so a worker entry can forward it (wrangler binds only what the
 * entry exports), next to \`.shardRegistry((env) => env.SHARD_REGISTRY)\`:
 *
 * \`export { ShardRegistryDO } from "./lunora/_generated/shardRegistry.js";\`
 *
 * Name the class in a hand-written entry: binding inference provisions
 * \`SHARD_REGISTRY\` off the entry's named exports, and cannot see through an
 * \`export *\`. A Vite-first (class-A) app needs neither line — its generated
 * worker entry does both whenever this module exists.
 */
export { ShardRegistryDO } from "${baseSpecifiers(useUmbrella).do}";

/**
 * The registry's RPC surface. A worker that calls a registry this worker hosts binds
 * this class with a service binding (\`services: [{ binding, service, entrypoint:
 * "ShardRegistryEntrypoint" }]\`), so it needs no secret: the binding is the capability.
 * The host signs its own calls into the registry with its \`LUNORA_RELAY_SECRET\`.
 */
export class ShardRegistryEntrypoint extends WorkerEntrypoint<{ SHARD_REGISTRY: unknown; LUNORA_RELAY_SECRET?: string }> {
    public register(table: string, shardKey: string): Promise<void> {
        return hostedShardRegistry(this.env, ${registryJurisdiction}).register(table, shardKey);
    }

    public unregister(table: string, shardKey: string): Promise<void> {
        return hostedShardRegistry(this.env, ${registryJurisdiction}).unregister(table, shardKey);
    }

    public listShardKeys(table: string): Promise<string[]> {
        return hostedShardRegistry(this.env, ${registryJurisdiction}).listShardKeys(table);
    }

    public snapshot(): Promise<Record<string, string[]>> {
        return hostedShardRegistry(this.env, ${registryJurisdiction}).snapshot();
    }
}
`;
};

/**
 * `_generated/adminRevocations.ts` — the `AdminRevocationDO` class, written for
 * every app (named admin tokens are a runtime feature, not a schema one).
 *
 * The scheduler and registry modules' twin: the class-A composed entry forwards
 * this module and adds the builder's `.adminRevocations(...)` call off this
 * FILE's existence, and binding inference provisions `ADMIN_REVOCATIONS` and its
 * migration off the same signal, so a project needs no setup. The store records
 * which named admin tokens were revoked outside the default shard's database,
 * so a point-in-time restore of that shard cannot bring a revoked token back.
 */
const emitAdminRevocations = (useUmbrella: boolean): string => `${GENERATED_HEADER}/**
 * The \`AdminRevocationDO\` Durable Object class: remembers revoked named admin
 * tokens where a point-in-time restore of the default shard cannot rewind them.
 * Re-exported so a worker entry can forward it (wrangler binds only what the
 * entry exports), next to \`.adminRevocations((env) => env.ADMIN_REVOCATIONS)\`:
 *
 * \`export { AdminRevocationDO } from "./lunora/_generated/adminRevocations.js";\`
 *
 * Name the class in a hand-written entry: binding inference provisions
 * \`ADMIN_REVOCATIONS\` off the entry's named exports, and cannot see through an
 * \`export *\`. A Vite-first (class-A) app needs neither line. Without the
 * binding no named admin token can be created, and any that exist are refused.
 */
export { AdminRevocationDO } from "${baseSpecifiers(useUmbrella).do}";
`;

/**
 * `_generated/durableObjects.ts`, written when `lunora.config` sets
 * `durableObjects: { merge: true }` (plan 462). Its existence is the signal the
 * composed entry, binding inference and the validator all read.
 */
const emitDurableObjects = (useUmbrella: boolean): string => `${GENERATED_HEADER}/**
 * Host the shard, the scheduler, the shard registry and the admin revocation
 * store in ONE Durable Object class, so the app spends one of the account's
 * classes instead of four. A
 * Vite-first (class-A) app needs nothing more: its generated worker entry builds
 * \`LunoraDO\` from these. A hand-written entry does the same by hand:
 *
 * \`export const LunoraDO = mergeDurableObjects({ shard: app.ShardDO, scheduler: SchedulerDO, shardRegistry: ShardRegistryDO, adminRevocations: AdminRevocationDO });\`
 *
 * and passes \`roleNamespace(env.SHARD, "scheduler")\` / \`roleNamespace(env.SHARD, "shardRegistry")\` /
 * \`roleNamespace(env.SHARD, "adminRevocations")\` to \`.scheduler()\` / \`.shardRegistry()\` / \`.adminRevocations()\`. Merge before the first deploy only:
 * data already in \`ShardDO\` does not move, and a deployed merge cannot be undone.
 */
export { mergeDurableObjects, roleNamespace } from "${baseSpecifiers(useUmbrella).do}";
`;

/**
 * Emit `_generated/crons.ts` from the discovered cron jobs.
 *
 * `LUNORA_CRON_TRIGGERS` is the deduplicated schedule array, in first-seen order,
 * that lands in wrangler's `triggers.crons`. `LUNORA_CRONS` is the dispatcher map
 * keyed by cron expression; `scheduled()` receives only the cron string, so every
 * job sharing one must fire, hence a list per key.
 */
const emitCrons = (crons: ReadonlyArray<CronJobIR>): string => {
    const byExpression = new Map<string, CronJobIR[]>();

    for (const cron of crons) {
        const existing = byExpression.get(cron.cron);

        if (existing) {
            existing.push(cron);
        } else {
            byExpression.set(cron.cron, [cron]);
        }
    }

    const triggerEntries = [...byExpression.keys()].map((expression) => `    ${JSON.stringify(expression)},`).join("\n");
    const triggerBody = triggerEntries.length > 0 ? `\n${triggerEntries}\n` : "";

    const mapEntries = [...byExpression.entries()]
        .map(([expression, jobs]) => {
            const jobEntries = jobs
                .map((job) => {
                    // A workflow target starts a durable instance per fire (args ⇒
                    // its `params`); a function target dispatches `namespace:fn` to
                    // the shard. The two are mutually exclusive in the emitted entry.
                    const targetField = job.workflow
                        ? `workflow: ${JSON.stringify(job.workflow.className)}`
                        : `functionPath: ${JSON.stringify(job.functionPath)}`;

                    return `        { name: ${JSON.stringify(job.name)}, ${targetField}, args: ${JSON.stringify(job.args)} },`;
                })
                .join("\n");

            return `    ${JSON.stringify(expression)}: [\n${jobEntries}\n    ],`;
        })
        .join("\n");

    const mapBody = mapEntries.length > 0 ? `\n${mapEntries}\n` : "";

    return `${GENERATED_HEADER}/**
 * One scheduled cron invocation. Exactly one target is set: \`functionPath\` is
 * the \`namespace:fn\` dispatch ref (matches \`__lunoraRef\`), invoked on the
 * shard; \`workflow\` is a workflow class name (its \`ctx.exports\` key) whose durable workflow is
 * started fresh per fire. \`args\` are forwarded verbatim (a workflow's become
 * its \`params\`).
 */
export interface LunoraCronJob {
    args: Record<string, unknown>;
    functionPath?: string;
    name: string;
    workflow?: string;
}

/**
 * Deduplicated cron schedules — mirror of wrangler's \`triggers.crons\`. The
 * Lunora vite plugin keeps \`wrangler.jsonc\` in sync with this array.
 */
export const LUNORA_CRON_TRIGGERS: ReadonlyArray<string> = [${triggerBody}];

/**
 * Dispatcher map keyed by cron expression. The Worker's \`scheduled()\` handler
 * looks up \`event.cron\` here and dispatches every job in the list.
 */
export const LUNORA_CRONS: Record<string, ReadonlyArray<LunoraCronJob>> = {${mapBody}};
`;
};

/**
 * Render `_generated/vectors.ts` — the static registry of every vector index
 * declared in `schema.ts` (inline `.vectorize()` columns + standalone
 * `defineVectorIndex()` definitions).
 *
 * Cloudflare Vectorize exposes no way to enumerate an account's indexes at
 * runtime — a binding can `describe()` itself but the worker can't ask "which
 * indexes exist". So this generated array is the source of truth the studio's
 * vector browser lists, and the worker's admin route pairs each entry with its
 * live `describe()` stats. Entries are sorted by name for deterministic output.
 */
const emitVectors = (vectorIndexes: ReadonlyArray<VectorIndexIR>): string => {
    const entries = [...vectorIndexes]
        .toSorted((a, b) => compareCodeUnits(a.name, b.name))
        .map((index) => {
            const parts = [`name: ${JSON.stringify(index.name)}`, `table: ${JSON.stringify(index.table)}`];

            if (index.field !== undefined) {
                parts.push(`field: ${JSON.stringify(index.field)}`);
            }

            if (index.dimensions !== undefined) {
                parts.push(`dimensions: ${JSON.stringify(index.dimensions)}`);
            }

            if (index.metric !== undefined) {
                parts.push(`metric: ${JSON.stringify(index.metric)}`);
            }

            if (index.metadata !== undefined) {
                parts.push(`metadata: ${JSON.stringify(index.metadata)}`);
            }

            return `    { ${parts.join(", ")} },`;
        })
        .join("\n");

    const body = entries.length > 0 ? `\n${entries}\n` : "";

    return `${GENERATED_HEADER}/**
 * One vector index declared in \`schema.ts\` — an inline \`.vectorize()\` column
 * or a standalone \`defineVectorIndex()\`. \`field\` is the source column (absent
 * for a \`select\`-derived Shape B index); \`metadata\` lists the row fields
 * mirrored into Vectorize for filtering.
 */
export interface LunoraVectorIndex {
    dimensions?: number;
    field?: string;
    metadata?: ReadonlyArray<string>;
    metric?: "cosine" | "dot-product" | "euclidean";
    name: string;
    table: string;
}

/**
 * Static registry of every vector index in the schema, sorted by name.
 * Vectorize cannot enumerate indexes at runtime, so the worker passes this to
 * \`createWorker({ vectorIntrospector })\` to back the studio's vector browser.
 */
export const LUNORA_VECTOR_INDEXES: ReadonlyArray<LunoraVectorIndex> = [${body}];
`;
};

/** The deduplicated cron expressions, in first-seen order. */
const emitWranglerCronTriggers = (crons: ReadonlyArray<CronJobIR>): string[] => [...new Set(crons.map((cron) => cron.cron))];

export { emitAdminRevocations, emitCrons, emitDurableObjects, emitScheduler, emitShardRegistry, emitVectors, emitWranglerCronTriggers };
