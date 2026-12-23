import { deferNotification } from "./optimistic-layers";
import type { SubscriptionAnswerCallback, SubscriptionState } from "./subscription";

/**
 * The server's latest answer to a live query, for `onAnswered`. `SubscriptionState.lastAnswer` is written here only:
 * {@link beginAnswer} records an answer, and {@link awaitAnswer} takes it back once the next one is due.
 */

/** Tell one callback, swallowing a throw so a bad listener cannot starve the rest. */
const tell = (callback: SubscriptionAnswerCallback, ok: boolean): void => {
    try {
        callback({ ok });
    } catch {
        /* user callback threw — ignore */
    }
};

/** The next answer to `state` is still to come: what the server said before no longer stands, and a joiner is told nothing. */
export const awaitAnswer = (state: SubscriptionState): void => {
    // eslint-disable-next-line no-param-reassign -- the shared subscription state is advanced in place
    state.lastAnswer = undefined;
};

/**
 * Record that the server answered `state`, and return the function that reports it. Call this as the answer is
 * committed and the result last, so each callback hears the answer after the value it is about; inside a refresh batch
 * the report is held with the batch's values.
 *
 * Recorded first, so that a callback run in between can void it: one that signs its user out, or asks for a new
 * snapshot, leaves nothing to report. The callbacks are taken now for the same reason a held value takes its own: one
 * that subscribes in between is told on joining.
 */
export const beginAnswer = (state: SubscriptionState, ok: boolean): (() => void) => {
    const callbacks = [...state.answerCallbacks];

    // eslint-disable-next-line no-param-reassign -- the shared subscription state is advanced in place
    state.lastAnswer = ok;

    return () => {
        deferNotification(() => {
            for (const callback of callbacks) {
                if (state.lastAnswer === undefined) {
                    return;
                }

                if (state.answerCallbacks.has(callback)) {
                    tell(callback, ok);
                }
            }
        });
    };
};

/**
 * Register a subscriber's `onAnswered`, and hand it the answer the query already has, or one that joins a warm query
 * would never hear of it. Only while the query's connection is `live`: without one, that answer is the one waiting to
 * be renewed.
 */
export const attachAnswer = (state: SubscriptionState, callback: SubscriptionAnswerCallback | undefined, live: boolean): void => {
    if (callback === undefined) {
        return;
    }

    state.answerCallbacks.add(callback);

    if (live && state.lastAnswer !== undefined) {
        tell(callback, state.lastAnswer);
    }
};
