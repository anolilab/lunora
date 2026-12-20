import REVIEW_WINDOW_MS from "./review-window";
import { isStateless } from "./stateless-server";
import type { HumanApproval } from "./write-confirmation";

/**
 * The part of an MCP `Server` this module uses, declared structurally so the
 * Worker entry's module graph does not reach the SDK for a type.
 */
interface ElicitingServer {
    elicitInput: (
        params: { message: string; mode: "form"; requestedSchema: { properties: Record<string, never>; type: "object" } },
        options?: { relatedRequestId?: number | string; signal?: AbortSignal; timeout?: number },
    ) => Promise<{ action: "accept" | "cancel" | "decline" }>;
    getClientCapabilities: () => { elicitation?: { form?: unknown } } | undefined;
}

/** What a request handler knows about the call it is serving. */
interface CallExtra {
    requestId?: number | string;
    signal?: AbortSignal;
}

/**
 * The prompt for one tool call, or `undefined` when the write must keep the digest
 * handshake: `enabled` is false (a stateless transport, or an operator who turned it
 * off) or the client did not declare form elicitation at `initialize`.
 *
 * `enabled` is the transport's claim and the capability is the client's; both must
 * hold, and a server driven through `serveStateless` never asks, whatever it was built with.
 * The SDK normalises a bare `elicitation: {}` to form mode when it parses
 * `initialize`, and refuses `elicitInput` without it, so this checks exactly what the
 * SDK checks. Elicitation adds a way to confirm a write the server already allowed;
 * it never opens one.
 *
 * The form asks for nothing: the accept button is the explicit act. The wait is the
 * digest's review window rather than the SDK's 60 seconds, because the answerer is a
 * person. The request is tied to the tool call, so cancelling the call cancels the
 * prompt, and an accept that lands after the call was cancelled counts as a cancel.
 */
const humanApprovalFor = (server: ElicitingServer, extra: CallExtra, enabled: boolean): HumanApproval | undefined => {
    if (!enabled || isStateless(server) || server.getClientCapabilities()?.elicitation?.form === undefined) {
        return undefined;
    }

    return async (message) => {
        const { action } = await server.elicitInput(
            { message, mode: "form", requestedSchema: { properties: {}, type: "object" } },
            {
                ...(extra.requestId === undefined ? {} : { relatedRequestId: extra.requestId }),
                ...(extra.signal === undefined ? {} : { signal: extra.signal }),
                timeout: REVIEW_WINDOW_MS,
            },
        );

        return extra.signal?.aborted === true ? "cancel" : action;
    };
};

export type { CallExtra, ElicitingServer };
export { humanApprovalFor };
