import { LunoraError } from "@lunora/errors";
import { decodeWire } from "@lunora/wire";

import type { KeyRange } from "./read-write-set";
import type { RelayQueryReply, RelayQueryRequest, RelayQueryResult, RelayQueryRun } from "./relay";

/** The most runs one `relay_query_run` carries, and so how many sockets a relay is worth refreshing at once. */
const RELAY_QUERY_BATCH = 256;

/** A live query result the owner computed, decoded once and shared by every socket whose run it answers. `json` is its encoded form. */
interface RelayedOutcome {
    json: string;
    ranges?: Map<string, KeyRange[]>;
    result: unknown;
    tables: Set<string>;
}

/** The owner's answer to one socket's live query run. */
interface RelayedRun extends Omit<RelayQueryResult, "deferred" | "outcome"> {
    cursor?: number;
    epoch?: string;
    outcome?: RelayedOutcome;
}

/** Runs of one query waiting to leave in one request. */
interface QueuedRuns {
    bookmark?: string;
    functionPath: string;
    runs: { reject: (error: unknown) => void; request: RelayQueryRequest; resolve: (run: Promise<RelayedRun> | RelayedRun) => void }[];
    timer?: ReturnType<typeof setTimeout>;
}

/** Decode a reply's shared results once each, and pair every run with the one it names. */
const relayedRuns = (reply: RelayQueryReply): RelayedRun[] => {
    const outcomes = reply.outcomes.map(({ json, ranges, tables }): RelayedOutcome => {
        return {
            json,
            ...(ranges === undefined ? {} : { ranges: new Map(ranges) }),
            result: decodeWire(JSON.parse(json)),
            tables: new Set(tables),
        };
    });

    return reply.runs.map(({ outcome, ...run }) => {
        return { ...run, cursor: reply.cursor, epoch: reply.epoch, outcome: outcome === undefined ? undefined : outcomes[outcome] };
    });
};

/**
 * Batches a relay's live query runs. Runs of the same query asked for in the same turn leave in one request, so a write that re-runs
 * it for thousands of sockets costs a few cross-DO posts, and the owner can share one run among the sockets that may share it.
 * Batched per query, so a slow query delays only its own subscribers.
 */
class RelayQueryBatcher {
    private readonly queued = new Map<string, QueuedRuns>();

    /** `ask` posts one batch to the owner, and resolves `undefined` when the owner did not answer it. */
    public constructor(private readonly ask: (batch: Pick<RelayQueryRun, "bookmark" | "functionPath" | "runs">) => Promise<RelayQueryReply | undefined>) {}

    /**
     * Run a live query on the owner for one socket.
     * @throws LunoraError `SHARD_UNAVAILABLE` when the owner did not answer
     */
    public run(functionPath: string, request: RelayQueryRequest, bookmark?: string): Promise<RelayedRun> {
        const key = `${functionPath}\u0000${bookmark ?? ""}`;

        return new Promise<RelayedRun>((resolve, reject) => {
            const batch: QueuedRuns = this.queued.get(key) ?? { bookmark, functionPath, runs: [] };

            batch.runs.push({ reject, request, resolve });
            this.queued.set(key, batch);

            const send = (): void => {
                clearTimeout(batch.timer);
                this.queued.delete(key);
                this.send(batch).catch((error: unknown) => {
                    for (const run of batch.runs) {
                        run.reject(error);
                    }
                });
            };

            if (batch.runs.length >= RELAY_QUERY_BATCH) {
                send();
            } else {
                batch.timer ??= setTimeout(send, 0);
            }
        });
    }

    private async send({ bookmark, functionPath, runs }: QueuedRuns): Promise<void> {
        const reply = await this.ask({ ...(bookmark === undefined ? {} : { bookmark }), functionPath, runs: runs.map((run) => run.request) });

        if (reply?.runs.length !== runs.length) {
            // Transient, unlike an error the query itself threw: the subscription retries it.
            throw new LunoraError("SHARD_UNAVAILABLE", "the shard owner did not answer the live query");
        }

        for (const [index, answered] of relayedRuns(reply).entries()) {
            const run = runs[index];

            // Ends: the owner always runs the first of a batch, so every round answers at least one.
            run?.resolve(reply.runs[index]?.deferred === true ? this.run(functionPath, run.request, bookmark) : answered);
        }
    }
}

export type { RelayedOutcome, RelayedRun };
export { RELAY_QUERY_BATCH, RelayQueryBatcher };
