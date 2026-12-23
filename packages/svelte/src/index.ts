export type { ActionHandle } from "./action";
export { action } from "./action";
export type { AgentApi, AgentHandle, AgentOptions, AgentThreadRecord, AgentThreadStatus } from "./agent";
export { agent } from "./agent";
export type {
    AgentApprovalGrant,
    AgentApprovalTarget,
    AgentChatApi,
    AgentChatHandle,
    AgentChatMessage,
    AgentChatOptions,
    AgentLiveEvent,
    AgentProgressEvent,
    AgentTokenDelta,
} from "./agent-chat";
export { agentChat } from "./agent-chat";
export type { AgentStateApi, AgentStateHandle, AgentStateOptions } from "./agent-state";
export { agentState } from "./agent-state";
export type { AgentToolEvent, AgentToolEventsApi, AgentToolEventsHandle, AgentToolEventsOptions } from "./agent-tool-events";
export { agentToolEvents } from "./agent-tool-events";
export type { AuthGateStore, AuthStore } from "./auth";
export { auth, authGate } from "./auth";
export type { ConnectionStatusStore } from "./connection-status";
export { connectionStatus } from "./connection-status";

/**
 * Svelte adapter for Lunora (`@lunora/svelte`).
 *
 * Thin, idiomatic glue over the framework-neutral `@lunora/client` (no React):
 * live readable stores you read with `$store`, an optimistic mutation helper,
 * and the reactive-loader handoff (`hydratePreloaded`). The contract mirrors
 * `@lunora/react`, re-expressed in Svelte stores: `setLunoraClient` /
 * `getLunoraClient` are the context provider/consumer; `query` is a live
 * readable store (React's `useQuery`); `mutation` is an optimistic
 * `{ data, error, pending, mutate, reset }` (React's `useMutation`); and
 * `hydratePreloaded` is the SSR-seed-to-live-store handoff (React's
 * `usePreloadedQuery`).
 *
 * The package is plain `.ts` over stores — no `.svelte` component compiler is
 * required to build or test it.
 *
 * Server-side preload helpers (`createServerClient`, `preloadQuery`) live in the
 * socket-free `@lunora/svelte/server` entry (a re-export of `@lunora/client/ssr`, the
 * framework-neutral server contract) — import them there in your SvelteKit
 * `+page.ts` / `+layout.ts` load.
 */
export type { SetLunoraClientOptions } from "./context";
export { getLunoraClient, setLunoraClient } from "./context";
export type { FlagReadOptions, FlagSchema, FlagValue } from "./flag";
export { flag, flags } from "./flag";
export { hydratePreloaded } from "./hydrate-preloaded";
export type { LiveTopicState } from "./live-topic";
export { liveTopic } from "./live-topic";
export type { MutationHandle } from "./mutation";
export { mutation } from "./mutation";
export type { MutatorHandle, MutatorHandleStore, MutatorTransaction } from "./mutator";
export { mutator } from "./mutator";
export type {
    InfiniteQueryHandle,
    InfiniteQueryOptions,
    PageItemOf,
    PaginatedArgs,
    PaginatedQueryHandle,
    PaginatedQueryOptions,
    ReactivePaginatedArgs,
} from "./paginated-query";
export { infiniteQuery, paginatedQuery } from "./paginated-query";
export type { HeartbeatReference, LeaveReference, ListPresentReference, PresenceHandle, PresenceOptions } from "./presence";
export { presence } from "./presence";
export type { QueryStore, QueryStoreOptions, ReactiveArgs } from "./query";
export { query } from "./query";
export type { QueryProvenanceOptions } from "./query-provenance";
export { queryProvenance } from "./query-provenance";
export type { RateLimitHandle, RateLimitOptions } from "./rate-limit";
export { rateLimit } from "./rate-limit";
export type { StreamHandle, StreamStatus, StreamStoreOptions } from "./stream";
export { stream } from "./stream";
export type { SubscriptionHandle, SubscriptionStoreOptions } from "./subscription";
export { subscription } from "./subscription";
export type { VoiceAgentHandle, VoiceAgentOptions, VoiceAudioFormat, VoiceReference, VoiceStatus } from "./voice-agent";
export { voiceAgent } from "./voice-agent";
// Re-export the core types adapters lean on, so consumers import them from one place.
export type { ArgsOf, ConnectionStatus, FunctionReference, LunoraClient, MutationCallOptions, Preloaded, QueryProvenance, ReturnOf } from "@lunora/client";
export type { InitialAuth } from "@lunora/client/auth";
export type { LocalRow, LocalRowsOf, LocalValue, QuerySource, QueryValue } from "@lunora/client/query";
