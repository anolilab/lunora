import { useState } from "react";

import type {
    AiAvailableResult,
    AiOptInLevel,
    AssistantChartConfig,
    ChatApproval,
    ChatResult,
    ChatStreamEvent,
    ChatTurn,
    FilterClause,
    GenerateChartResult,
    GenerateCronResult,
    GenerateFilterResult,
    GenerateQueryNameResult,
    GenerateSqlDegradedReason,
    GenerateSqlResult,
    SchemaFact,
} from "../lib/admin";
import { ADMIN_FUNCTIONS } from "../lib/admin";
import loadKnowledgeExcerpts from "../lib/assistant-knowledge";
import { adminRef, callOptions } from "../lib/internal";
import { useAdminQuery } from "./use-admin-query";
import useStudioClient from "./use-studio-client";

/** Stable empty args, so the availability query is not re-keyed every render. */
const NO_ARGS: Record<string, unknown> = {};

const AI_GENERATE_SQL = adminRef(ADMIN_FUNCTIONS.aiGenerateSql);
const AI_TABLE_FILTER = adminRef(ADMIN_FUNCTIONS.aiTableFilter);
const AI_CHART_CONFIG = adminRef(ADMIN_FUNCTIONS.aiChartConfig);
const AI_CHAT = adminRef(ADMIN_FUNCTIONS.aiChat);
const AI_NAME_QUERY = adminRef(ADMIN_FUNCTIONS.aiNameQuery);
const AI_CRON_EXPRESSION = adminRef(ADMIN_FUNCTIONS.aiCronExpression);

/** The independent operations. Status is keyed by these so it never bleeds across them. */
type AssistantTaskKey = "chart" | "chat" | "cron" | "filter" | "name" | "sql";

/** What a surface needs to render one assistant affordance. */
interface AssistantRpc {
    /**
     * One conversational turn. `transcript` is the prior turns, client-held and
     * re-sent; the server caps and fences it, so a long conversation degrades by
     * losing its oldest turns rather than by failing.
     *
     * The op streams, and `onEvent` sees the turn narrate itself — text as the
     * model produces it, and a marker each time a round asked for a tool instead
     * of answering. **Only the resolved value is the turn.** Narration is for
     * showing an answer arriving; a caller that passes no `onEvent` gets exactly
     * the behaviour this had before it streamed, and a caller that renders the
     * narration must still commit nothing until this promise resolves — which is
     * what keeps an interrupted turn out of the transcript.
     *
     * `signal` cancels the request: the caller aborts it when the panel goes away,
     * so a turn nobody is watching cannot land in a transcript that has moved on.
     */
    readonly chat: (
        prompt: string,
        transcript: ReadonlyArray<ChatTurn>,
        schema: ReadonlyArray<SchemaFact>,
        approval?: ChatApproval,
        onEvent?: (event: ChatStreamEvent) => void,
        signal?: AbortSignal,
    ) => Promise<Exclude<ChatResult, { degraded: true }> | undefined>;

    /** Ask for a draft, or a repair when `failed` is supplied. */
    readonly generate: (prompt: string, failed?: { error: string; sql: string }) => Promise<string | undefined>;

    /**
     * Infer a chart from a result set's SHAPE. Column names, types and the row
     * count only — row values are never sent (plan 202 Phase 0).
     */
    readonly inferChart: (result: { columns: string[]; rowCount: number; types?: Record<string, string> }) => Promise<AssistantChartConfig | undefined>;

    /**
     * The data-sharing level this deployment enforces, once the probe has answered.
     *
     * Read-only, and read from the WORKER that gates the tools — the studio has no
     * way to send one. Surfaced so a refusal can name where the deployment
     * actually sits rather than only the tier the tool wanted.
     */
    readonly level: AiOptInLevel | undefined;

    /**
     * Draft a title and one-line description for a saved query, from the
     * statement alone. A DEFAULT for the operator to edit — the caller applies
     * nothing on its own.
     */
    readonly nameQuery: (sql: string) => Promise<undefined | { description: string; title: string }>;

    /** True while THAT task is in flight. */
    readonly pending: (task: AssistantTaskKey) => boolean;
    /** Why THAT task last produced nothing, cleared when it is retried. */
    readonly reason: (task: AssistantTaskKey) => GenerateSqlDegradedReason | undefined;

    /**
     * Rewrite an existing statement under an instruction ("add a limit and order
     * by created_at"), returning the model's proposal for the operator to accept
     * or reject.
     *
     * The same op as `generate` and the same read-only gate — a rewrite is
     * a draft with a starting point, not a new trust boundary. Shares the `"sql"`
     * task key, so the prompt bar and the inline editor cannot both be in flight
     * with one spinner between them.
     */
    readonly rewrite: (instruction: string, sql: string) => Promise<string | undefined>;

    /**
     * Translate a described schedule into a Cloudflare Cron Trigger expression.
     * Already validated against the deployable 5-field grammar server-side, so an
     * expression `wrangler deploy` would reject degrades instead of arriving.
     */
    readonly suggestCron: (prompt: string) => Promise<string | undefined>;
    /** Translate a request into structured filter clauses for `table`. */
    readonly suggestFilter: (prompt: string, table: string) => Promise<FilterClause[] | undefined>;
    /** True once the app has reported the assistant cannot run here — hide every affordance. */
    readonly unavailable: boolean;
}

/**
 * The Studio's natural-language assistant RPCs, shared by the SQL editor, the
 * data browser, the reports builder and the shell-wide assistant panel.
 *
 * The model runs server-side on the app's OWN Workers AI binding (plan 202's
 * Phase 0) — the browser never sees a model or a key, and generated SQL is
 * validated against the read-only gate before it ever gets here.
 *
 * **Status is per task**, so one operation's spinner or failure never shows on
 * another's surface.
 *
 * **`ai-disabled` and `no-ai-binding` are sticky.** An app without an `AI`
 * binding, or one whose operator set the assistant’s data-sharing level to
 * `disabled`, answers the same way every time — so the first such reply latches
 * `unavailable` and every affordance disappears. Two reasons rather than one
 * because they are different facts about the deployment, even though the studio
 * does the same thing with both.
 */
const useAssistantRpc = (shardKey: string): AssistantRpc => {
    const client = useStudioClient();

    const [pendingByTask, setPendingByTask] = useState<Partial<Record<AssistantTaskKey, boolean>>>({});
    const [reasonByTask, setReasonByTask] = useState<Partial<Record<AssistantTaskKey, GenerateSqlDegradedReason>>>({});
    // Asked ONCE, on mount, so an app with no `AI` binding never paints a button
    // that can only fail.
    const availability = useAdminQuery<AiAvailableResult>(ADMIN_FUNCTIONS.aiAvailable, NO_ARGS, { shardKey });
    const [latched, setLatched] = useState(false);
    const unavailable = latched || availability.data?.available === false;

    const begin = (task: AssistantTaskKey): void => {
        setPendingByTask((current) => {
            return { ...current, [task]: true };
        });
        setReasonByTask((current) => {
            return { ...current, [task]: undefined };
        });
    };

    const finish = (task: AssistantTaskKey, failure?: GenerateSqlDegradedReason): void => {
        setPendingByTask((current) => {
            return { ...current, [task]: false };
        });

        if (failure !== undefined) {
            setReasonByTask((current) => {
                return { ...current, [task]: failure };
            });
        }

        // Both terminal reasons latch: neither can change without the operator
        // redeploying, so retrying either one can only ever fail again.
        if (failure === "ai-disabled" || failure === "no-ai-binding") {
            setLatched(true);
        }
    };

    /**
     * One task's round-trip: mark it pending, send, and record why it produced
     * nothing. `client.query` has already unwrapped the `{ result }` envelope.
     */
    const run = async <R extends { degraded: boolean; reason?: GenerateSqlDegradedReason }, V>(
        task: AssistantTaskKey,
        send: () => Promise<unknown>,
        pick: (result: Extract<R, { degraded: false }>) => V,
    ): Promise<V | undefined> => {
        begin(task);

        try {
            const result = (await send()) as R;

            finish(task, result.degraded ? result.reason : undefined);

            return result.degraded ? undefined : pick(result as Extract<R, { degraded: false }>);
        } catch {
            finish(task, "ai-error");

            return undefined;
        }
    };

    /** The one `aiGenerateSql` round-trip — draft, repair and rewrite differ only in what they send. */
    const askForSql = async (args: { editSql?: string; failedError?: string; failedSql?: string; prompt: string }): Promise<string | undefined> =>
        run<GenerateSqlResult, string>(
            "sql",
            () => client.query(AI_GENERATE_SQL, args, callOptions(shardKey)),
            (result) => result.sql,
        );

    const generate = async (prompt: string, failed?: { error: string; sql: string }): Promise<string | undefined> =>
        askForSql({ failedError: failed?.error, failedSql: failed?.sql, prompt });

    const rewrite = async (instruction: string, sql: string): Promise<string | undefined> => askForSql({ editSql: sql, prompt: instruction });

    const chat: AssistantRpc["chat"] = async (prompt, transcript, schema, approval, onEvent, signal) => {
        begin("chat");

        try {
            // `shardKey` and `schema` travel in the ARGS: the op is worker-served, but its
            // read-only tools must hit the open shard and use only listed tables. `approval`
            // is verified server-side against its signed ticket. `streamRpc` (the op answers
            // `text/event-stream`) rejects a body without a terminal frame, so an
            // interrupted turn is never committed.
            const result = (await client.streamRpc(
                AI_CHAT,
                { approval, knowledge: await loadKnowledgeExcerpts(prompt), prompt, schema, shardKey, transcript },
                {
                    onFrame: (frame: unknown) => {
                        onEvent?.(frame as ChatStreamEvent);
                    },
                    ...(signal === undefined ? {} : { signal }),
                },
            )) as ChatResult;

            finish("chat", result.degraded ? result.reason : undefined);

            return result.degraded ? undefined : result;
        } catch {
            finish("chat", "ai-error");

            return undefined;
        }
    };

    const suggestFilter = async (prompt: string, table: string): Promise<FilterClause[] | undefined> =>
        run<GenerateFilterResult, FilterClause[]>(
            "filter",
            () => client.query(AI_TABLE_FILTER, { prompt, table }, callOptions(shardKey)),
            (result) => result.clauses,
        );

    // `result` is deliberately only the shape — see the hook docblock.
    const inferChart = async (result: { columns: string[]; rowCount: number; types?: Record<string, string> }): Promise<AssistantChartConfig | undefined> =>
        run<GenerateChartResult, AssistantChartConfig>(
            "chart",
            () => client.query(AI_CHART_CONFIG, result, callOptions(shardKey)),
            (inferred) => inferred.chart,
        );

    const nameQuery: AssistantRpc["nameQuery"] = async (sql) =>
        run<GenerateQueryNameResult, { description: string; title: string }>(
            "name",
            () => client.query(AI_NAME_QUERY, { sql }, callOptions(shardKey)),
            (result) => {
                return { description: result.description, title: result.title };
            },
        );

    const suggestCron = async (prompt: string): Promise<string | undefined> =>
        run<GenerateCronResult, string>(
            "cron",
            () => client.query(AI_CRON_EXPRESSION, { prompt }, callOptions(shardKey)),
            (result) => result.cron,
        );

    const pending = (task: AssistantTaskKey): boolean => pendingByTask[task] === true;
    const reason = (task: AssistantTaskKey): GenerateSqlDegradedReason | undefined => reasonByTask[task];

    return { chat, generate, inferChart, level: availability.data?.level, nameQuery, pending, reason, rewrite, suggestCron, suggestFilter, unavailable };
};

export { useAssistantRpc };
export type { AssistantRpc, AssistantTaskKey };
