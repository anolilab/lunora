"use client";

// The hook/provider exports in this barrel are client-side — they call
// `useState`/`useEffect`/`use(...)` and own a live WS connection, so each source
// module here declares `"use client"` and is meant to run only in Client
// Components. In a Next.js / RSC app, import these from your own `"use client"`
// files (see the provider/hook examples in the docs); server-side data loading
// lives in the socket-free `@lunora/react/server` entry.
//
// Everything here is renderer-agnostic — it runs unchanged under React Native,
// which is why `@lunora/react-native` re-exports this barrel wholesale. The
// payment kit (`CheckoutButton`, `CustomerPortalButton`, `useCheckout`) is the
// one part that is not: it renders a DOM `<button>` and navigates via
// `globalThis.location`, so it lives behind the `@lunora/react/payment` subpath
// rather than in this barrel. Keep DOM-only surfaces out of here.
//
// The framework-neutral
// error discriminators re-exported from `@lunora/client` at the bottom are pure
// helpers (no hooks) surfaced here so a React-only user gets them in one import.
export { Authenticated, AuthLoading, Unauthenticated } from "./auth-gates";
export type { AuthState } from "./auth-state";
export { useAuthState } from "./auth-state";
export type { LunoraProviderProps } from "./lunora-provider";
export { LunoraProvider, useLunora } from "./lunora-provider";
export type {
    ArgsOf,
    AuthImpersonation,
    AuthPage,
    AuthSession,
    AuthUser,
    FunctionReference,
    HttpStreamArgsOf,
    HttpStreamChunkOf,
    HttpStreamRef,
    LocalRow,
    LocalRowsOf,
    LocalValue,
    LunoraClient,
    OptimisticLocalStore,
    OptimisticUpdate,
    PaginationResult,
    PaginationStatus,
    Preloaded,
    QueryProvenance,
    QuerySource,
    QueryValue,
    ReturnOf,
    SubscriptionAnswer,
    SubscriptionAnswerCallback,
    SubscriptionError,
    SubscriptionErrorCallback,
    UseAuthResult,
    UseInfiniteQueryOptions,
    UseInfiniteQueryResult,
    UseMutationCallOptions,
    UsePaginatedQueryOptions,
    UsePaginatedQueryResult,
    UseQueryOptions,
    UseQueryProvenanceOptions,
    UseQuerySourceOptions,
    User,
    UseSubscriptionResult,
} from "./types";
export type {
    UploadMethod,
    UploadRestrictions,
    UploadResult,
    UseChunkedRestUploadOptions,
    UseChunkedRestUploadReturn,
    UseFileInputOptions,
    UseFileInputReturn,
    UseMultipartUploadOptions,
    UseMultipartUploadReturn,
    UsePasteUploadOptions,
    UsePasteUploadReturn,
    UseTusUploadOptions,
    UseTusUploadReturn,
    UseUploadOptions,
    UseUploadReturn,
} from "./upload";
export {
    RestrictionError,
    UploadControl,
    UploadError,
    useChunkedRestUpload,
    useFileInput,
    useMultipartUpload,
    usePasteUpload,
    useTusUpload,
    useUpload,
} from "./upload";
export type { ActionHook } from "./use-action";
export { useAction } from "./use-action";
export type {
    AdminAuthListResult,
    UseAuthSessionsOptions,
    UseAuthUsersOptions,
    UseImpersonateResult,
    UseOrganizationsOptions,
    UseSignUpInvitationsOptions,
} from "./use-admin-auth";
export { useAuthSessions, useAuthUsers, useImpersonate, useOrganizations, useSignUpInvitations } from "./use-admin-auth";
export type { AgentThreadRecord, AgentThreadStatus, UseAgentApi, UseAgentOptions, UseAgentResult } from "./use-agent";
export { useAgent } from "./use-agent";
export type { PendingApproval, UseAgentApprovalsApi, UseAgentApprovalsOptions, UseAgentApprovalsResult } from "./use-agent-approvals";
export { useAgentApprovals } from "./use-agent-approvals";
export type {
    AgentApprovalGrant,
    AgentApprovalTarget,
    AgentChatMessage,
    AgentLiveEvent,
    AgentProgressEvent,
    AgentTokenDelta,
    UseAgentChatApi,
    UseAgentChatOptions,
    UseAgentChatResult,
} from "./use-agent-chat";
export { useAgentChat } from "./use-agent-chat";
export type { UseAgentStateApi, UseAgentStateOptions, UseAgentStateResult } from "./use-agent-state";
export { useAgentState } from "./use-agent-state";
export type { AgentToolEvent, UseAgentToolEventsApi, UseAgentToolEventsOptions, UseAgentToolEventsResult } from "./use-agent-tool-events";
export { useAgentToolEvents } from "./use-agent-tool-events";
export { default as useAuth } from "./use-auth";
export { default as useClientQuery } from "./use-client-query";
export { default as useConnectionStatus } from "./use-connection-status";
export type { FlagReadOptions, FlagSchema, FlagValue } from "./use-flag";
export { useFlag, useFlags } from "./use-flag";
export type { UseHttpStreamOptions, UseHttpStreamResult } from "./use-http-stream";
export { useHttpStream } from "./use-http-stream";
export { default as useInfiniteQuery } from "./use-infinite-query";
export type { UseLiveTopicOptions, UseLiveTopicResult } from "./use-live-topic";
export { useLiveTopic } from "./use-live-topic";
export type { MutationHook } from "./use-mutation";
export { useMutation } from "./use-mutation";
export type { MutatorHandle, MutatorHook, MutatorTransaction } from "./use-mutator";
export { useMutator } from "./use-mutator";
export type { PageItemOf, PaginatedArgs } from "./use-paginated-query";
export { usePaginatedQuery } from "./use-paginated-query";
export { hydratePreloaded, usePreloadedQuery } from "./use-preloaded-query";
export type { HeartbeatReference, LeaveReference, ListPresentReference, UsePresenceOptions, UsePresenceResult } from "./use-presence";
export { usePresence } from "./use-presence";
export { default as useQuery } from "./use-query";
export { default as useQueryProvenance } from "./use-query-provenance";
export type { UseRateLimitOptions, UseRateLimitResult } from "./use-rate-limit";
export { useRateLimit } from "./use-rate-limit";
export type { UseStreamOptions, UseStreamResult, UseStreamStatus } from "./use-stream";
export { useStream } from "./use-stream";
export { default as useSubscription } from "./use-subscription";
export { default as useSuspenseQuery } from "./use-suspense-query";
export type { UseVoiceAgentOptions, UseVoiceAgentResult, VoiceAudioFormat, VoiceReference, VoiceStatus } from "./use-voice-agent";
export { useVoiceAgent } from "./use-voice-agent";
// Framework-neutral error discriminators re-exported from `@lunora/client` so a
// React-only user gets them without a second import (see the header note).
export type { LunoraErrorCode } from "@lunora/client";
export { getErrorCode, getRetryAfterMs, isConflictError, isForbiddenError, isRateLimitedError, isUnauthorizedError } from "@lunora/client";
// Local client-query refs — the createClientQuery factory + the ref type are
// re-exported so a React-only user imports everything from one package.
export type { ClientQueryRef } from "@lunora/client";
export { createClientQuery } from "@lunora/client";
export type { InitialAuth } from "@lunora/client/auth";

// The TanStack options factory, for driving a Lunora query through TanStack's
// own hooks (`useSuspenseQuery`, `useQueries`, `ensureQueryData`).
export type { LunoraQueryOptions } from "@lunora/client/query";
export { lunoraQueryOptions } from "@lunora/client/query";
