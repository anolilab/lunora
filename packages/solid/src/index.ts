export { LunoraContext, useLunora } from "./context";
export type { ActionClient, ActionHandle } from "./create-action";
export { createAction, createActionForClient } from "./create-action";
export type { AgentThreadRecord, AgentThreadStatus, CreateAgentApi, CreateAgentOptions, CreateAgentResult } from "./create-agent";
export { createAgent } from "./create-agent";
export type {
    AgentApprovalGrant,
    AgentApprovalTarget,
    AgentChatMessage,
    AgentLiveEvent,
    AgentProgressEvent,
    AgentTokenDelta,
    CreateAgentChatApi,
    CreateAgentChatOptions,
    CreateAgentChatResult,
} from "./create-agent-chat";
export { createAgentChat } from "./create-agent-chat";
export type { CreateAgentStateApi, CreateAgentStateOptions, CreateAgentStateResult } from "./create-agent-state";
export { createAgentState } from "./create-agent-state";
export type { AgentToolEvent, CreateAgentToolEventsApi, CreateAgentToolEventsOptions, CreateAgentToolEventsResult } from "./create-agent-tool-events";
export { createAgentToolEvents } from "./create-agent-tool-events";
export type { UseAuthResult } from "./create-auth";
export { Authenticated, AuthLoading, createAuth, Unauthenticated } from "./create-auth";
export { default as createConnectionStatus } from "./create-connection-status";
export type { FlagReadOptions, FlagSchema, FlagValue } from "./create-flag";
export { createFlag, createFlags } from "./create-flag";
export type { CreateLiveTopicResult } from "./create-live-topic";
export { createLiveTopic } from "./create-live-topic";
export type { MutationClient, MutationHandle } from "./create-mutation";
export { createMutation, createMutationForClient } from "./create-mutation";
export type { MutatorHandle, MutatorHook, MutatorTransaction } from "./create-mutator";
export { createMutator } from "./create-mutator";
export type {
    CreateInfiniteQueryOptions,
    CreateInfiniteQueryResult,
    CreatePaginatedQueryOptions,
    CreatePaginatedQueryResult,
    PageItemOf,
    PaginatedArgs,
} from "./create-paginated-query";
export { createInfiniteQuery, createPaginatedQuery } from "./create-paginated-query";
export type { CreatePresenceOptions, CreatePresenceResult, HeartbeatReference, LeaveReference, ListPresentReference } from "./create-presence";
export { createPresence } from "./create-presence";
export type { CreateQueryOptions, CreateQuerySourceOptions } from "./create-query";
export { createQuery } from "./create-query";
export type { CreateQueryProvenanceOptions } from "./create-query-provenance";
export { createQueryProvenance } from "./create-query-provenance";
export type { CreateRateLimitOptions, CreateRateLimitResult } from "./create-rate-limit";
export { createRateLimit } from "./create-rate-limit";
export type { CreateStreamOptions, CreateStreamResult, CreateStreamStatus } from "./create-stream";
export { createStream } from "./create-stream";
export type { CreateSubscriptionResult } from "./create-subscription";
export { createSubscription } from "./create-subscription";
export type { CreateVoiceAgentOptions, CreateVoiceAgentResult, VoiceAudioFormat, VoiceReference, VoiceStatus } from "./create-voice-agent";
export { createVoiceAgent } from "./create-voice-agent";
// Server-side preloading (`createServerClient`, `preloadQuery`) lives in the socket-free
// `@lunora/solid/server` entry: call it from a SolidStart route loader and hand the
// `Preloaded` token to `hydratePreloaded`.
export { default as hydratePreloaded } from "./hydrate-preloaded";
export type { LunoraProviderProps } from "./lunora-provider";
export { LunoraProvider } from "./lunora-provider";
// The version-neutral element types this adapter's components are typed with —
// `solid-js` exports the `JSX` namespace in 1.x only, so the public surface
// cannot name it and stay installable on both majors. See ./solid-compat.
/*
 * `SolidElement` is deliberately NOT re-exported. It is `any` — see
 * `solid-compat.ts` for why nothing narrower can serve both majors in return
 * position — so as a public name it would hand callers `any` under a type-shaped
 * alias. The generated declarations render the components' return type as `any`
 * directly instead: ugly, honest, and impossible to annotate a variable with by
 * accident. `SolidChildren` is a real structural union and stays exported.
 */
export type { SolidChildren } from "./solid-compat";
// Re-export the core type surface so consumers can stay on a single import for
// function references, args/return inference, and the SSR `Preloaded` token.
export type {
    ArgsOf,
    FunctionReference,
    OptimisticUpdate,
    Preloaded,
    QueryProvenance,
    ReturnOf,
    SubscriptionAnswer,
    SubscriptionAnswerCallback,
    SubscriptionError,
    SubscriptionErrorCallback,
    Unsubscribe,
} from "@lunora/client";
export type { InitialAuth } from "@lunora/client/auth";
export type { LocalRow, LocalRowsOf, LocalValue, QuerySource, QueryValue } from "@lunora/client/query";
