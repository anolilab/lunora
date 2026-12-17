import { encodeWire } from "@lunora/wire";
import { vi } from "vitest";

/**
 * A fetch whose answers the test gives, one request at a time, so the order requests go out in is observable.
 * `answers[i]` settles `requests[i]`; `failFirst` rejects the first request as a dropped connection would.
 * `requested(n)` resolves once the n-th request has gone out, the milestone a test awaits instead of polling for it.
 */
export const controlledFetch = (
    options: { failFirst?: boolean } = {},
): {
    answers: ((response: Response) => void)[];
    bodies: string[];
    fetchImpl: ReturnType<typeof vi.fn<typeof fetch>>;
    requested: (count: number) => Promise<void>;
    requests: Headers[];
} => {
    const requests: Headers[] = [];
    const bodies: string[] = [];
    const answers: ((response: Response) => void)[] = [];
    let arrivals: { count: number; resolve: () => void }[] = [];
    let failNext = options.failFirst === true;

    const fetchImpl = vi.fn<typeof fetch>((_url, init) => {
        requests.push(new Headers(init?.headers));
        bodies.push(typeof init?.body === "string" ? init.body : "");

        const due = arrivals.filter((arrival) => requests.length >= arrival.count);

        arrivals = arrivals.filter((arrival) => requests.length < arrival.count);

        for (const arrival of due) {
            arrival.resolve();
        }

        if (failNext) {
            failNext = false;
            answers.push(() => undefined);

            return Promise.reject(new TypeError("network down"));
        }

        return new Promise<Response>((resolve) => {
            answers.push(resolve);
        });
    });

    const requested = (count: number): Promise<void> =>
        new Promise<void>((resolve) => {
            if (requests.length >= count) {
                resolve();

                return;
            }

            arrivals.push({ count, resolve });
        });

    return { answers, bodies, fetchImpl, requested, requests };
};

/** A mutation's answer, naming `defaultShard` as the worker's default the way the worker percent-encodes it. */
export const answerWith = (defaultShard: string): Response =>
    Response.json(
        { commitCursor: 0, lastMutationId: 0, result: encodeWire(null) },
        { headers: { "x-lunora-default-shard": encodeURIComponent(defaultShard) } },
    );

/** A coded failure that still names the default. */
export const failWith = (defaultShard: string): Response =>
    Response.json(
        { error: { code: "INTERNAL", message: "refused" } },
        { headers: { "x-lunora-default-shard": encodeURIComponent(defaultShard) }, status: 400 },
    );

/**
 * Lets the continuations queued so far run. Used only to show that a request is NOT sent, where no later milestone exists.
 */
export const drain = (): Promise<void> =>
    new Promise<void>((resolve) => {
        setImmediate(resolve);
    });
