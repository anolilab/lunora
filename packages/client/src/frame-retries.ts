import { MAX_RATE_LIMIT_RETRIES } from "./client-tuning";

/** Whether a server retry hint is a delay a timer can use. */
const isUsableHint = (hint: unknown): hint is number => typeof hint === "number" && Number.isFinite(hint) && hint >= 0;

/**
 * The frames the client re-sends because the server asked it to, by id: the timer that sends each, and how many times in a
 * row a frame refused with `TOO_MANY_REQUESTS` has been re-sent.
 *
 * The two are kept together because they end together: an answer, an unsubscribe or a reconnect drops the timer and the
 * count ({@link FrameRetries.cancel}). Only a timer that fires, or one replaced by the next retry, keeps the count, since
 * the refusal it re-sends has not been answered yet ({@link FrameRetries.clearTimer}).
 */
class FrameRetries {
    private readonly isClosed: () => boolean;

    private readonly refusals = new Map<string, number>();

    private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();

    public constructor(isClosed: () => boolean) {
        this.isClosed = isClosed;
    }

    /** Run `send` once after `delay`, replacing a pending retry of `id`, unless the client closes or the retry is cancelled first. */
    public after(id: string, delay: number, send: () => void): void {
        this.clearTimer(id);
        this.timers.set(
            id,
            setTimeout(() => {
                this.timers.delete(id);

                if (!this.isClosed()) {
                    send();
                }
            }, delay),
        );
    }

    /** Stop waiting to re-send `id`, and forget how often it was refused: it was answered, dropped or is being sent anew. */
    public cancel(id: string): void {
        this.refusals.delete(id);
        this.clearTimer(id);
    }

    /** Drop every timer and count: the client is closed. */
    public clear(): void {
        for (const timer of this.timers.values()) {
            clearTimeout(timer);
        }

        this.timers.clear();
        this.refusals.clear();
    }

    /** Stop waiting to re-send `id` but keep its count: the refusal being retried has not been answered. */
    public clearTimer(id: string): void {
        const timer = this.timers.get(id);

        if (timer === undefined) {
            return;
        }

        clearTimeout(timer);
        this.timers.delete(id);
    }

    /** The server accepted `id`, so an earlier refusal's retries are owed afresh. */
    public resetCount(id: string): void {
        this.refusals.delete(id);
    }

    /**
     * Whether a frame the server refused with `TOO_MANY_REQUESTS` is to be sent again, and after how long: the server's hint,
     * for the first {@link MAX_RATE_LIMIT_RETRIES} refusals in a row. Counts this refusal. `undefined` once the retries are
     * used up, or when the server named no hint a timer can use: the refusal then stands, as it always did.
     */
    public take(id: string, hint: unknown): number | undefined {
        const used = this.refusals.get(id) ?? 0;

        if (this.isClosed() || !isUsableHint(hint) || used >= MAX_RATE_LIMIT_RETRIES) {
            return undefined;
        }

        this.refusals.set(id, used + 1);

        return hint;
    }
}

export { FrameRetries, isUsableHint };
