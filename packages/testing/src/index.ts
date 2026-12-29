export type { AgentHarness, AgentHarnessOptions, AgentRunOverrides, HarnessDispatch, HarnessMessage, HarnessThread } from "./agent-harness";
export { agentHarness, finalTurn, toolCallTurn } from "./agent-harness";
export type { EvaluationAttributeValue, EvaluationMetrics, EvaluationSpanHandle, RecordEvaluationInput } from "./evaluation-telemetry";
export { evaluationAttributes, recordEvaluation } from "./evaluation-telemetry";
export type { ArtifactsFake } from "./fake-artifacts";
export { createArtifactsFake } from "./fake-artifacts";
export type { FakeSecretValues } from "./fake-secret-values";
export { createFakeSecretValues } from "./fake-secret-values";
export type {
    FakeNotifyControls,
    FakeQueueControls,
    FakeScheduledJob,
    FakeSchedulerControls,
    FakeTopicControls,
    FunctionRegistry,
    LunoraTestOptions,
    NotifyChannel,
    PublishedTopicMessage,
    ScheduledJobFailure,
    SentNotification,
    SentQueueMessage,
    SweepOptions,
    TestHarness,
    TestHttpRouter,
    TestIdentity,
    TestSubscription,
} from "./harness";
export { lunoraTest } from "./harness";
export type { RecordedStreamPart, RecordedTurn, StreamGate } from "./recorded-model";
export { createStreamGate, recordedModel } from "./recorded-model";
export type { RetrievalScorerOptions } from "./retrieval-scorer";
export { groundednessScorer, mrrScorer, ndcgAtK, precisionAtK, recallAtK } from "./retrieval-scorer";
export type { EvalCase, EvalItemResult, EvalResult, ProducedOutput, Scorer, ScoreResult, ScorerSample } from "./scorer";
export { absentScorer, containsScorer, evaluate, exactMatchScorer, keywordScorer, llmScorer, regexScorer, scoreSample } from "./scorer";

/**
 * Dev mail-catcher helpers from `@lunora/mail/testing`: an E2E test reads the mail `lunora dev`
 * captured (sign-up verification, password reset, magic links) over the admin RPC.
 */
export type { InboxOptions, WaitForMailOptions } from "@lunora/mail/testing";
export { extractLink, listCapturedMail, waitForMail } from "@lunora/mail/testing";
