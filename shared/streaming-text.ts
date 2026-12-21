/**
 * The in-flight turn's streamed text for the agent-chat surfaces, shared by the framework adapters.
 * Deliberately **not** a package: consumers import it by relative path and the bundler inlines it.
 * Keep it zero-dependency.
 */

/** The fields of a live stream event the in-flight text is read from; a progress event carries no text. */
interface StreamingTextEvent {
    kind?: string;
    text?: string;
    threadKey?: string;
    turn?: number;
}

/**
 * The in-flight turn's text: the token deltas of `threadKey` whose turn has not yet persisted
 * (`turn >= assistantCount`), joined. The stream's events only ever grow by appending, so each
 * call folds in the events added since the last one instead of re-joining the whole stream per
 * token, which made a long reply cost quadratic in its length. Anything that is not a plain
 * extension of what was folded (a reset, another thread, a persisted turn) starts over.
 */
const createStreamingText = (): ((events: ReadonlyArray<StreamingTextEvent>, threadKey: string, assistantCount: number) => string) => {
    let seen = 0;
    let first: StreamingTextEvent | undefined;
    let last: StreamingTextEvent | undefined;
    let text = "";
    let foldedKey: string | undefined;
    let foldedCount = -1;

    return (events, threadKey, assistantCount) => {
        const extension =
            seen > 0 && foldedKey === threadKey && foldedCount === assistantCount && events.length >= seen && events[0] === first && events[seen - 1] === last;

        if (!extension) {
            seen = 0;
            text = "";
        }

        for (let index = seen; index < events.length; index += 1) {
            const event = events[index]!;

            if (event.kind !== "progress" && event.threadKey === threadKey && event.turn !== undefined && event.turn >= assistantCount) {
                text += event.text ?? "";
            }
        }

        seen = events.length;
        first = events[0];
        last = events[seen - 1];
        foldedKey = threadKey;
        foldedCount = assistantCount;

        return text;
    };
};

export type { StreamingTextEvent };
export { createStreamingText };
