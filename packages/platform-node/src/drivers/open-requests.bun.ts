import type { Server } from "bun";

import type { DrainDeadline, DrainResult } from "../drain-deadline";
import { settlesBefore } from "../drain-deadline";
import { drainTimedOut } from "./http-shared";

/** How often a drain looks whether the responses it waits for have left. Bun can be asked, and announces nothing. */
const FLUSH_POLL_MS = 5;

/** Answered requests are swept once this many are kept, then at twice what survived. Low, because each holds its request's body. */
const SWEEP_FLOOR = 16;

/** A request whose handler is running, or whose response may still be on its way out. */
interface OpenRequest {
    /** Say that the handler has returned. */
    answered: () => void;
    /** Whether the client is still owed something. */
    isOpen: () => boolean;
    label: () => string;
}

const openRequest = (incoming: Request, listener: Pick<Server<unknown>, "requestIP">, label: () => string): OpenRequest => {
    let running = true;

    return {
        answered: () => {
            running = false;
        },
        // Bun forgets the address of a request once its response is written.
        isOpen: () => !incoming.signal.aborted && (running || listener.requestIP(incoming) !== null),
        label,
    };
};

/** The requests a drain waits for. Nothing reports that a response is written, so finished ones are dropped as others arrive. */
class OpenRequests {
    readonly #requests = new Set<OpenRequest>();

    #sweepAt = SWEEP_FLOOR;

    public add(request: OpenRequest): void {
        if (this.#requests.size >= this.#sweepAt) {
            for (const known of this.#requests) {
                if (!known.isOpen()) {
                    this.#requests.delete(known);
                }
            }

            this.#sweepAt = Math.max(SWEEP_FLOOR, this.#requests.size * 2);
        }

        this.#requests.add(request);
    }

    /** Stop tracking one that has no end to wait for: an event stream, or a WebSocket. */
    public forget(request: OpenRequest): void {
        this.#requests.delete(request);
    }

    /** Wait for what is open now: traffic that keeps arriving on open connections cannot extend it. */
    public async drain(deadline: DrainDeadline): Promise<DrainResult> {
        const known = [...this.#requests];
        const unfinished = (): OpenRequest[] => known.filter((request) => this.#requests.has(request) && request.isOpen());
        let expired = false;

        const flushed = async (): Promise<void> => {
            while (!expired && unfinished().length > 0) {
                // eslint-disable-next-line no-await-in-loop -- a poll
                await new Promise((resolve) => {
                    setTimeout(resolve, FLUSH_POLL_MS);
                });
            }
        };
        const settled = await settlesBefore(flushed(), deadline);

        expired = true;
        deadline.cancel();

        return settled ? { failed: [], pending: [], timedOut: false } : drainTimedOut(unfinished().map((request) => request.label()));
    }
}

export { openRequest, OpenRequests };
