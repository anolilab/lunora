/**
 * `@lunora/platform-node` — a Node implementation of the `@lunora/platform`
 * host contracts (`ShardHost`, `SocketHost`, `ShardDirectory`, `ShardKvStore`,
 * `SchedulerHost`) over `better-sqlite3` and an in-process socket/directory/
 * scheduler registry.
 *
 * **Emulated here**, and rated accordingly in `NODE_CAPABILITIES`
 * (`@lunora/platform`): queues, R2 buckets, workflows and cross-shard fan-out.
 * Cloudflare product bindings with no local equivalent (Vectorize, Workers AI,
 * Browser Rendering and the like) are absent.
 * `createNodePlatform` binds the `queues`, `workflows` and
 * `objectStorageDirectory` declarations: a capability rated `emulated` with
 * nothing bound fails at runtime with no diagnostic before it.
 */

export type { Drainable, DrainOptions, DrainResult, DrainTimer } from "./drain-deadline";
export { DEFAULT_DRAIN_TIMEOUT_MS, drainTogether } from "./drain-deadline";
export type { NodeAppDurableObjectBinding, NodeAppHost, NodeAppHostOptions } from "./node-app-host";
export { checkNodeAppHost, createNodeAppHost } from "./node-app-host";
export type { NodeDispatchInvocation, NodeDispatchRouteOptions } from "./node-dispatch-route";
export { createNodeDispatchRoute, NODE_SCHEDULER_DISPATCH_PATH } from "./node-dispatch-route";
export type { NodeDurableObjectClass, NodeDurableObjectInstance } from "./node-durable-object";
export { createNodeDurableObjectFactory } from "./node-durable-object";
export type { NodeGlobalContextDatabaseOptions, NodeGlobalStore, NodeGlobalStoreOptions } from "./node-global-store";
export { createNodeGlobalStore, createNodeSqlExec } from "./node-global-store";
export type { NodeHttpServer, NodeHttpServerOptions } from "./node-http-server";
export { createNodeHttpServer } from "./node-http-server";
export type { NodeHyperdriveBinding } from "./node-hyperdrive";
export { createNodeHyperdrive } from "./node-hyperdrive";
export type { NodeShardKvListOptions, NodeShardKvStore } from "./node-kv-store";
export { createNodeShardKvStore } from "./node-kv-store";
export type { MailParkReason, NodeMailHost, NodeMailHostOptions } from "./node-mail-host";
export { createNodeMailHost } from "./node-mail-host";
export type { NodeCronJob, NodePlatform, NodePlatformDispatchOptions, NodePlatformMailOptions, NodePlatformOptions } from "./node-platform";
export { createNodePlatform } from "./node-platform";
export type { NodeProfileHandler, NodeProfileHandlerOptions } from "./node-profile-handler";
export { createNodeProfileHandler } from "./node-profile-handler";
export type { NodeQueueHost, NodeQueueHostOptions } from "./node-queue-host";
export { createNodeQueueHost } from "./node-queue-host";
export type { NodeR2BucketOptions } from "./node-r2-bucket";
export { createNodeR2Bucket } from "./node-r2-bucket";
export type { NodeDeclaredCron, NodeSchedulerHost, NodeSchedulerHostOptions } from "./node-scheduler-host";
export { createNodeSchedulerHost } from "./node-scheduler-host";
export type { NodeSecretBinding } from "./node-secrets";
export { createNodeSecretBindings } from "./node-secrets";
export type { NodeShardHostOptions } from "./node-shard-host";
export { createNodeShardHost } from "./node-shard-host";
export { createNodeShardNamespace } from "./node-shard-namespace";
export type { NodeShard, NodeShardRegistry, NodeShardRegistryOptions } from "./node-shard-registry";
export { createNodeShardRegistry } from "./node-shard-registry";
export type { NodeShardState, ShardSocketHooks } from "./node-shard-state";
export { bindShardSockets, createNodeShardState } from "./node-shard-state";
export type { NodeSocketHost } from "./node-socket-host";
export { createNodeSocketHost } from "./node-socket-host";
export type { NodeThreads, NodeThreadsOptions } from "./node-threads";
export { createNodeThreads, isPortFree, parseThreadCount } from "./node-threads";
export type { NodeWorkflowHost, NodeWorkflowHostOptions } from "./node-workflow-host";
export { createNodeWorkflowHost } from "./node-workflow-host";
export { createNodeWorkflowStore } from "./node-workflow-store";
export { createShardFetch } from "./shard-request";
