import { LunoraError, resolveDocumentationUrl, resolveHint } from "@lunora/errors";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DurableStreamRun } from "../src/durable-stream";
import {
    appendStreamChunk,
    claimStreamRun,
    finishStreamRun,
    migrateDurableStreams,
    readStreamChunks,
    readStreamRun,
    trimStreamRuns,
} from "../src/durable-stream";
import type { DurableStreamSink } from "../src/durable-stream-runner";
import { decideDurableAttach, DurableStreamRunner } from "../src/durable-stream-runner";
import createSqliteExec from "./_helpers/node-sqlite";

/**
 * The pure attach decision the whole durable-stream feature turns on: whether
 * a caller may resume the stored transcript, replay a finished one, reclaim a
 * dead one, or must be told the run it holds a prefix of is gone. The run key
 * is shared across a caller's tabs, so `generation` (the run's `startedAt`
 * stamp) is what distinguishes "continuing this run" from "splicing a
 * different run's tail onto the prefix I hold".
 */

const GENERATION = 1_700_000_000_000;

/** A live producer under the key, stamped with the same generation as the stored row. */
const LIVE = { generation: GENERATION };

const run = (status: DurableStreamRun["status"], startedAt = GENERATION): DurableStreamRun => {
    return { lastSeq: 3, startedAt, status };
};

describe(decideDurableAttach, () => {
    describe("run missing", () => {
        it("attaches fresh when the caller holds nothing", () => {
            expect.assertions(1);

            expect(decideDurableAttach(undefined, { resuming: false })).toBe("attach");
        });

        it("interrupts a resume whose transcript no longer exists", () => {
            expect.assertions(1);

            expect(decideDurableAttach(undefined, { resuming: true })).toBe("interrupted");
        });

        it("still joins a live producer whose row a TTL sweep removed", () => {
            expect.assertions(2);

            // A `trimStreamRuns` not told which runs are live deletes on
            // `startedAt + ttlMs` alone, so a generator can keep producing
            // under a key with no row. The producer IS the run —
            // failing its consumers here would break a resume that used to work.
            expect(decideDurableAttach(undefined, { live: LIVE, resuming: true })).toBe("attach");
            expect(decideDurableAttach(undefined, { generation: GENERATION, live: LIVE, resuming: true })).toBe("attach");
        });

        it("interrupts a resume onto a rowless live producer of a different generation", () => {
            expect.assertions(1);

            // The row is gone, but the producer's own stamp still proves this is
            // not the run the caller holds a prefix of.
            expect(decideDurableAttach(undefined, { generation: GENERATION - 1, live: LIVE, resuming: true })).toBe("interrupted");
        });
    });

    describe("generation echo", () => {
        it("interrupts a resume whose generation does not match the stored run, even when it is live", () => {
            expect.assertions(2);

            const stored = run("running");

            expect(decideDurableAttach(stored, { generation: GENERATION - 1, live: LIVE, resuming: true })).toBe("interrupted");
            expect(decideDurableAttach(stored, { generation: GENERATION - 1, resuming: true })).toBe("interrupted");
        });

        it("interrupts a resume onto a terminal run of a different generation instead of replaying it", () => {
            expect.assertions(1);

            expect(decideDurableAttach(run("complete"), { generation: GENERATION - 1, resuming: true })).toBe("interrupted");
        });

        it("attaches a resume to the live producer when the generation matches", () => {
            expect.assertions(1);

            expect(decideDurableAttach(run("running"), { generation: GENERATION, live: LIVE, resuming: true })).toBe("attach");
        });

        it("replays a terminal run when the resume's generation matches", () => {
            expect.assertions(1);

            expect(decideDurableAttach(run("complete"), { generation: GENERATION, resuming: true })).toBe("replay-terminal");
        });

        it("ignores the generation on a fresh attach", () => {
            expect.assertions(1);

            // `sinceChunk: 0` means "asking fresh" — there is no held prefix a
            // mismatch could corrupt, so the stamp carries no meaning.
            expect(decideDurableAttach(run("complete"), { generation: GENERATION - 1, resuming: false })).toBe("reclaim");
        });

        it("preserves the pre-stamp behavior when the caller sends no generation (older client)", () => {
            expect.assertions(2);

            expect(decideDurableAttach(run("running"), { live: LIVE, resuming: true })).toBe("attach");
            expect(decideDurableAttach(run("complete"), { resuming: true })).toBe("replay-terminal");
        });
    });

    describe("terminal run", () => {
        it("replays the recorded outcome to a resuming caller", () => {
            expect.assertions(2);

            expect(decideDurableAttach(run("complete"), { resuming: true })).toBe("replay-terminal");
            expect(decideDurableAttach(run("error"), { resuming: true })).toBe("replay-terminal");
        });

        it("reclaims for a caller asking fresh", () => {
            expect.assertions(2);

            expect(decideDurableAttach(run("complete"), { resuming: false })).toBe("reclaim");
            expect(decideDurableAttach(run("error"), { resuming: false })).toBe("reclaim");
        });
    });

    describe("dead running run", () => {
        it("interrupts a resuming caller — the tail cannot be regenerated without duplicating it", () => {
            expect.assertions(1);

            expect(decideDurableAttach(run("running"), { resuming: true })).toBe("interrupted");
        });

        it("reclaims for a caller asking fresh so an eviction cannot wedge the key", () => {
            expect.assertions(1);

            expect(decideDurableAttach(run("running"), { resuming: false })).toBe("reclaim");
        });
    });

    describe("live run", () => {
        it("joins the live producer", () => {
            expect.assertions(2);

            expect(decideDurableAttach(run("running"), { live: LIVE, resuming: false })).toBe("attach");
            expect(decideDurableAttach(run("running"), { live: LIVE, resuming: true })).toBe("attach");
        });
    });
});

describe("durableStreamRunner.attach", () => {
    let harness: ReturnType<typeof createSqliteExec>;

    beforeEach(() => {
        harness = createSqliteExec();
        migrateDurableStreams(harness.sql);
    });

    afterEach(() => {
        harness.close();
    });

    interface SinkEvent {
        data?: unknown;
        failure?: { code: string; docsUrl?: string; hint?: string | ReadonlyArray<string>; message: string; why?: string };
        generation?: number;
        seq?: number;
        type: "chunk" | "complete" | "fail";
    }

    const recordingSink = (): { events: SinkEvent[]; sink: DurableStreamSink } => {
        const events: SinkEvent[] = [];

        return {
            events,
            sink: {
                chunk(chunk) {
                    events.push({ ...chunk, type: "chunk" });

                    return true;
                },
                complete() {
                    events.push({ type: "complete" });
                },
                fail(failure) {
                    events.push({ failure, type: "fail" });
                },
            },
        };
    };

    const chunksOf = (events: SinkEvent[]): SinkEvent[] => events.filter((event) => event.type === "chunk");

    /** Wait until the producer has fanned out its first chunk. Not an `expect` — a retried assertion would inflate `expect.assertions`. */
    const waitForFirstChunk = async (events: SinkEvent[]): Promise<void> =>
        vi.waitFor(() => {
            if (chunksOf(events).length === 0) {
                throw new Error("no chunk delivered yet");
            }
        });

    it("sweeps expired transcripts on a replay-terminal attach, not only when a NEW run starts", async () => {
        expect.assertions(3);

        // A run whose retention lapsed long ago...
        claimStreamRun(harness.sql, "expired", Date.now() - 100_000, 1);
        appendStreamChunk(harness.sql, "expired", 1, JSON.stringify("stale"));
        finishStreamRun(harness.sql, "expired", "complete", 1);

        // ...alongside a finished, still-in-retention run a caller replays.
        const kept = Date.now();

        claimStreamRun(harness.sql, "kept", kept, 86_400_000);
        appendStreamChunk(harness.sql, "kept", 1, JSON.stringify("hello"));
        appendStreamChunk(harness.sql, "kept", 2, JSON.stringify("again"));
        finishStreamRun(harness.sql, "kept", "complete", 2);

        const runner = new DurableStreamRunner({ sql: () => harness.sql });
        const { events, sink } = recordingSink();

        // The replay-terminal branch returns before the run-claim path — the only
        // place the sweep used to run. A shard whose streaming settled into
        // replays (or stopped starting runs at all) therefore kept every expired
        // transcript forever, however long its retention had been set to.
        await runner.attach({
            generation: kept,
            iterator: () => {
                throw new Error("a replay must never re-run the handler");
            },
            runKey: "kept",
            sinceChunk: 1,
            sink,
        });

        expect(chunksOf(events).map((event) => event.data)).toStrictEqual(["again"]);
        expect(readStreamRun(harness.sql, "expired")).toBeUndefined();
        expect(readStreamRun(harness.sql, "kept")).toBeDefined();
    });

    it("spares a run still producing past its ttlMs, so a resume replays every chunk after its position", async () => {
        expect.assertions(3);

        vi.useFakeTimers({ toFake: ["Date"] });

        try {
            vi.setSystemTime(GENERATION);

            // An abandoned `running` row past its retention: no producer on this
            // instance, so the sweep must still take it.
            claimStreamRun(harness.sql, "abandoned", GENERATION - 100_000, 1);
            appendStreamChunk(harness.sql, "abandoned", 1, JSON.stringify("orphan"));

            const runner = new DurableStreamRunner({ sql: () => harness.sql });
            const first = recordingSink();
            const pending: ((value: string | undefined) => void)[] = [];
            const answer = async function* (): AsyncGenerator<string> {
                while (true) {
                    // eslint-disable-next-line no-await-in-loop -- the test hands out one chunk at a time
                    const next = await new Promise<string | undefined>((resolve) => {
                        pending.push(resolve);
                    });

                    if (next === undefined) {
                        return;
                    }

                    yield next;
                }
            };
            const push = async (value: string | undefined): Promise<void> => {
                await vi.waitFor(() => {
                    if (pending.length === 0) {
                        throw new Error("producer not waiting yet");
                    }
                });
                pending.shift()?.(value);
            };

            const producing = runner.attach({ iterator: () => answer(), runKey: "run-a", sinceChunk: 0, sink: first.sink, ttlMs: 60_000 });

            await push("one");
            await push("two");
            await push("three");

            // The generation runs past its 60 s ttlMs and past the sweep's hourly
            // gate; the next attach (a tab rejoining at the head) runs the sweep.
            vi.setSystemTime(GENERATION + 2 * 3_600_000);
            await runner.attach({ generation: GENERATION, iterator: () => answer(), runKey: "run-a", sinceChunk: 3, sink: recordingSink().sink });

            // A second tab that dropped after chunk 1 resumes from there.
            const resumed = recordingSink();

            await runner.attach({ generation: GENERATION, iterator: () => answer(), runKey: "run-a", sinceChunk: 1, sink: resumed.sink });
            await push("four");
            await push(undefined);
            await producing;

            expect(chunksOf(resumed.events).map((event) => event.data)).toStrictEqual(["two", "three", "four"]);
            expect(readStreamRun(harness.sql, "run-a")?.status).toBe("complete");
            expect(readStreamRun(harness.sql, "abandoned")).toBeUndefined();
        } finally {
            vi.useRealTimers();
        }
    });

    it("starts a fresh run and stamps every chunk with the run's generation", async () => {
        expect.assertions(4);

        const runner = new DurableStreamRunner({ sql: () => harness.sql });
        const { events, sink } = recordingSink();

        const answer = async function* (): AsyncGenerator<string> {
            yield "the";
            yield " quick";
        };

        await runner.attach({ iterator: () => answer(), runKey: "run-a", sinceChunk: 0, sink });

        expect(
            chunksOf(events).map((event) => {
                return { data: event.data, seq: event.seq };
            }),
        ).toStrictEqual([
            { data: "the", seq: 1 },
            { data: " quick", seq: 2 },
        ]);
        expect(events.at(-1)?.type).toBe("complete");

        const generations = new Set(chunksOf(events).map((event) => event.generation));

        expect(generations.size).toBe(1);
        expect(readStreamRun(harness.sql, "run-a")?.startedAt).toBe([...generations][0]);
    });

    it("joins the live producer on a matching-generation resume, replaying the missed prefix first", async () => {
        expect.assertions(2);

        const runner = new DurableStreamRunner({ sql: () => harness.sql });
        const first = recordingSink();
        const second = recordingSink();

        let release = (): void => {};
        const gate = new Promise<void>((resolve) => {
            release = resolve;
        });

        const answer = async function* (): AsyncGenerator<string> {
            yield "one";
            await gate;
            yield "two";
        };

        const producing = runner.attach({ iterator: () => answer(), runKey: "run-a", sinceChunk: 0, sink: first.sink });

        await waitForFirstChunk(first.events);

        const generation = chunksOf(first.events)[0]?.generation;

        // The resume lands while the producer is still live: chunk 1 is replayed
        // from SQLite, then the sink rides the live fan-out for chunk 2.
        await runner.attach({
            generation,
            iterator: () => answer(),
            runKey: "run-a",
            sinceChunk: 0,
            sink: second.sink,
        });

        release();
        await producing;

        expect(chunksOf(second.events).map((event) => event.data)).toStrictEqual(["one", "two"]);
        expect(second.events.at(-1)?.type).toBe("complete");
    });

    it("rejoins a live producer whose row a TTL sweep deleted mid-run", async () => {
        expect.assertions(3);

        const runner = new DurableStreamRunner({ sql: () => harness.sql });
        const first = recordingSink();
        const second = recordingSink();

        let release = (): void => {};
        const gate = new Promise<void>((resolve) => {
            release = resolve;
        });

        const answer = async function* (): AsyncGenerator<string> {
            yield "live";
            await gate;
            yield "tail";
        };

        // A short retention with a generator that outlives it, and a sweep not
        // told the run is live: the row goes while the producer is still running.
        const producing = runner.attach({ iterator: () => answer(), runKey: "run-a", sinceChunk: 0, sink: first.sink, ttlMs: 50 });

        await waitForFirstChunk(first.events);

        const generation = chunksOf(first.events)[0]?.generation;

        trimStreamRuns(harness.sql, Date.now() + 60_000, new Set());

        expect(readStreamRun(harness.sql, "run-a")).toBeUndefined();

        // The consumer reconnects into that window. The producer IS the run —
        // it must rejoin and keep streaming, not be told the run is gone.
        await runner.attach({ generation, iterator: () => answer(), runKey: "run-a", sinceChunk: 1, sink: second.sink });

        release();
        await producing;

        expect(chunksOf(second.events).map((event) => event.data)).toStrictEqual(["tail"]);
        expect(second.events.at(-1)?.type).toBe("complete");
    });

    it("leaves no chunks behind when a TTL sweep took its run row mid-production", async () => {
        expect.assertions(3);

        const runner = new DurableStreamRunner({ sql: () => harness.sql });
        const first = recordingSink();

        let release = (): void => {};
        const gate = new Promise<void>((resolve) => {
            release = resolve;
        });

        // Long enough that the halves either side of the sweep both matter: the
        // first 20 chunks are persisted under a live row, the last 20 under a key
        // whose row the sweep already removed.
        const answer = async function* (): AsyncGenerator<string> {
            for (let index = 1; index <= 20; index += 1) {
                yield `dead-${String(index)}`;
            }

            await gate;

            for (let index = 21; index <= 40; index += 1) {
                yield `dead-${String(index)}`;
            }
        };

        const producing = runner.attach({ iterator: () => answer(), runKey: "run-a", sinceChunk: 0, sink: first.sink, ttlMs: 50 });

        await waitForFirstChunk(first.events);

        trimStreamRuns(harness.sql, Date.now() + 60_000, new Set());

        expect(readStreamRun(harness.sql, "run-a")).toBeUndefined();

        release();
        await producing;

        // The sweep's chunk delete is scoped by `run_key IN (SELECT ... FROM
        // __stream_runs ...)`, so anything appended after the row went is
        // unreachable by every future sweep — a permanent leak in the shard's
        // shared SQLite.
        expect(readStreamChunks(harness.sql, "run-a", 0)).toStrictEqual([]);

        // ...and because `appendStreamChunk` is `INSERT OR IGNORE`, the next run
        // under the same key silently inherits them: its own chunks at the
        // colliding seqs are dropped and the dead run's tail is what a reconnect
        // replays, under the new run's generation stamp.
        const fresh = recordingSink();

        const replacement = async function* (): AsyncGenerator<string> {
            for (let index = 1; index <= 40; index += 1) {
                yield `live-${String(index)}`;
            }
        };

        await runner.attach({ iterator: () => replacement(), runKey: "run-a", sinceChunk: 0, sink: fresh.sink });

        expect(readStreamChunks(harness.sql, "run-a", 0).map((chunk) => JSON.parse(chunk.dataJson) as string)).toStrictEqual(
            Array.from({ length: 40 }, (_, index) => `live-${String(index + 1)}`),
        );
    });

    /** A finished run of 200 chunks, and how many of its rows each read since returned. */
    const longRun = async (): Promise<{ iterator: () => AsyncIterable<unknown>; reads: number[]; runner: DurableStreamRunner }> => {
        const reads: number[] = [];
        const sql: typeof harness.sql = {
            exec: (query: string, ...bindings: unknown[]) => {
                const cursor = harness.sql.exec(query, ...bindings);

                if (!query.includes("data_json FROM")) {
                    return cursor;
                }

                const rows = cursor.toArray();

                reads.push(rows.length);

                return Object.assign(Object.create(cursor) as typeof cursor, { toArray: () => rows });
            },
        } as typeof harness.sql;
        const runner = new DurableStreamRunner({ sql: () => sql });
        const iterator = async function* (): AsyncGenerator<number> {
            for (let index = 1; index <= 200; index += 1) {
                yield index;
            }
        };

        await runner.attach({ iterator, runKey: "run-a", sinceChunk: 0, sink: recordingSink().sink });

        return { iterator, reads, runner };
    };

    it("replays a long transcript in pages, and reads one chunk for a consumer that has left", async () => {
        expect.assertions(4);

        const { iterator, reads, runner } = await longRun();

        const seqs: number[] = [];
        const complete = vi.fn<() => void>();

        await runner.attach({
            iterator,
            runKey: "run-a",
            sinceChunk: 10,
            sink: { chunk: ({ seq }) => seqs.push(seq) > 0, complete, fail: vi.fn<() => void>() },
        });

        expect(seqs).toStrictEqual(Array.from({ length: 190 }, (_, index) => index + 11));
        expect(complete).toHaveBeenCalledTimes(1);

        expect(Math.max(...reads)).toBe(64);

        reads.length = 0;
        await runner.attach({
            iterator,
            runKey: "run-a",
            sinceChunk: 10,
            sink: { chunk: () => false, complete, fail: vi.fn<() => void>() },
        });

        expect(reads).toStrictEqual([1]);
    });

    it("feeds a slow consumer the whole transcript once, without reading it over for every chunk", async () => {
        expect.assertions(3);

        const { iterator, reads, runner } = await longRun();
        const seqs: number[] = [];
        const outcome = Promise.withResolvers<string>();
        let queued = 0;

        await runner.attach({
            iterator,
            runKey: "run-a",
            sinceChunk: 1,
            sink: {
                chunk: ({ seq }) => {
                    queued += 1;

                    return seqs.push(seq) > 0;
                },
                complete: () => {
                    outcome.resolve("complete");
                },
                fail: ({ code }) => {
                    outcome.resolve(code);
                },
                // Room for eight chunks, read as soon as somebody waits for it.
                queue: {
                    get backlogged() {
                        return queued >= 8;
                    },
                    drained: async () => {
                        queued = 0;
                    },
                },
            },
        });

        await expect(outcome.promise).resolves.toBe("complete");
        expect(seqs).toStrictEqual(Array.from({ length: 199 }, (_, index) => index + 2));
        // Eight chunks take pages of 1, 2, 4 and 8, whose last is mostly dropped.
        expect(reads.reduce((sum, rows) => sum + rows, 0)).toBeLessThanOrEqual(2 * 199 + 8);
    });

    it("keeps a finished run for a consumer still draining, whoever asks afresh and whatever its retention", async () => {
        expect.assertions(4);

        const { iterator, runner } = await longRun();
        const room = Promise.withResolvers<undefined>();
        const outcome = Promise.withResolvers<string>();
        const seqs: number[] = [];
        let backlogged = true;

        await runner.attach({
            iterator,
            runKey: "run-a",
            sinceChunk: 10,
            sink: {
                chunk: ({ seq }) => seqs.push(seq) > 0,
                complete: () => {
                    outcome.resolve("complete");
                },
                fail: ({ code }) => {
                    outcome.resolve(code);
                },
                queue: {
                    get backlogged() {
                        return backlogged;
                    },
                    drained: () => room.promise,
                },
            },
        });

        const fresh = recordingSink();
        const restarted = vi.fn<() => AsyncIterable<unknown>>(iterator);

        // Past the run's retention, so the sweep this attach ends with would take it.
        vi.spyOn(Date, "now").mockReturnValue(Date.now() + 2 * 86_400_000);
        await runner.attach({ iterator: restarted, runKey: "run-a", sinceChunk: 0, sink: fresh.sink });
        vi.mocked(Date.now).mockRestore();
        backlogged = false;
        room.resolve(undefined);

        await expect(outcome.promise).resolves.toBe("complete");
        expect(seqs).toStrictEqual(Array.from({ length: 190 }, (_, index) => index + 11));
        // The second caller watches the same run, as it would have a moment earlier while it was producing.
        expect(restarted).not.toHaveBeenCalled();
        expect(fresh.events.at(-1)).toMatchObject({ type: "complete" });
    });

    it("does not bring back a slow consumer that detached while its queue drained", async () => {
        expect.assertions(1);

        const { iterator, runner } = await longRun();
        const room = Promise.withResolvers<undefined>();
        let backlogged = true;
        const chunk = vi.fn<DurableStreamSink["chunk"]>().mockReturnValue(true);
        const sink: DurableStreamSink = {
            chunk,
            complete: vi.fn<() => void>(),
            fail: vi.fn<() => void>(),
            queue: {
                get backlogged() {
                    return backlogged;
                },
                drained: () => room.promise,
            },
        };

        await runner.attach({ iterator, runKey: "run-a", sinceChunk: 10, sink });
        runner.detach("run-a", sink);
        backlogged = false;
        room.resolve(undefined);
        await new Promise<void>((resolve) => {
            setImmediate(resolve);
        });

        expect(chunk).not.toHaveBeenCalled();
    });

    it("replays a finished run's tail and outcome to a matching-generation resume without re-running the handler", async () => {
        expect.assertions(3);

        const runner = new DurableStreamRunner({ sql: () => harness.sql });
        const first = recordingSink();
        let starts = 0;

        const answer = async function* (): AsyncGenerator<string> {
            starts += 1;
            yield "the";
            yield " quick";
        };

        await runner.attach({ iterator: () => answer(), runKey: "run-a", sinceChunk: 0, sink: first.sink });

        const generation = chunksOf(first.events)[0]?.generation;
        const resumed = recordingSink();

        await runner.attach({ generation, iterator: () => answer(), runKey: "run-a", sinceChunk: 1, sink: resumed.sink });

        expect(
            chunksOf(resumed.events).map((event) => {
                return { data: event.data, seq: event.seq };
            }),
        ).toStrictEqual([{ data: " quick", seq: 2 }]);
        expect(resumed.events.at(-1)?.type).toBe("complete");
        expect(starts).toBe(1);
    });

    it("replays a failed run's custom docsUrl to a later attach, as the live failure carried it", async () => {
        expect.assertions(3);

        const runner = new DurableStreamRunner({ sql: () => harness.sql });
        const live = recordingSink();

        const failing = async function* (): AsyncGenerator<string> {
            yield "partial";
            throw new LunoraError("CONFLICT", "lost a race", { docsUrl: "https://example.test/conflict" });
        };

        await runner.attach({ iterator: () => failing(), runKey: "run-a", sinceChunk: 0, sink: live.sink });

        const generation = chunksOf(live.events)[0]?.generation;
        const replayed = recordingSink();
        const resumeIterator = vi.fn<() => AsyncGenerator<string>>(() => failing());

        await runner.attach({ generation, iterator: resumeIterator, runKey: "run-a", sinceChunk: 1, sink: replayed.sink });

        expect(resumeIterator).not.toHaveBeenCalled();
        expect(live.events.at(-1)?.failure?.docsUrl).toBe("https://example.test/conflict");
        expect(replayed.events.at(-1)?.failure).toStrictEqual({
            code: "CONFLICT",
            docsUrl: "https://example.test/conflict",
            hint: resolveHint({ code: "CONFLICT" }),
            message: "lost a race",
        });
    });

    it("replays a failed run's hint and why to a later attach, as the live failure carried them", async () => {
        expect.assertions(3);

        const runner = new DurableStreamRunner({ sql: () => harness.sql });
        const live = recordingSink();

        const failing = async function* (): AsyncGenerator<string> {
            yield "partial";
            throw new LunoraError("CONFLICT", "lost a race", { hint: "Re-read the row and retry.", why: "the row moved" });
        };

        await runner.attach({ iterator: () => failing(), runKey: "run-a", sinceChunk: 0, sink: live.sink });

        const generation = chunksOf(live.events)[0]?.generation;
        const replayed = recordingSink();
        const resumeIterator = vi.fn<() => AsyncGenerator<string>>(() => failing());

        await runner.attach({ generation, iterator: resumeIterator, runKey: "run-a", sinceChunk: 1, sink: replayed.sink });

        expect(resumeIterator).not.toHaveBeenCalled();
        expect(live.events.at(-1)?.failure).toMatchObject({ hint: "Re-read the row and retry.", why: "the row moved" });
        expect(replayed.events.at(-1)?.failure).toStrictEqual(live.events.at(-1)?.failure);
    });

    it("replays a failure recorded before docs_url existed with the code's default link", async () => {
        expect.assertions(2);

        const runner = new DurableStreamRunner({ sql: () => harness.sql });
        const live = recordingSink();

        const failing = async function* (): AsyncGenerator<string> {
            yield "partial";
            throw new LunoraError("CONFLICT", "lost a race");
        };

        await runner.attach({ iterator: () => failing(), runKey: "run-a", sinceChunk: 0, sink: live.sink });
        harness.sql.exec("UPDATE __stream_runs SET docs_url = NULL");

        const replayed = recordingSink();
        const resumeIterator = vi.fn<() => AsyncGenerator<string>>(() => failing());

        await runner.attach({
            generation: chunksOf(live.events)[0]?.generation,
            iterator: resumeIterator,
            runKey: "run-a",
            sinceChunk: 1,
            sink: replayed.sink,
        });

        expect(resumeIterator).not.toHaveBeenCalled();
        expect(replayed.events.at(-1)?.failure).toStrictEqual({
            code: "CONFLICT",
            docsUrl: resolveDocumentationUrl({ code: "CONFLICT" }),
            hint: resolveHint({ code: "CONFLICT" }),
            message: "lost a race",
        });
    });

    it("reclaims a finished run for a fresh attach and stamps the new run with a NEW generation", async () => {
        expect.assertions(3);

        const runner = new DurableStreamRunner({ sql: () => harness.sql });
        const first = recordingSink();

        const one = async function* (): AsyncGenerator<string> {
            yield "answer-1";
        };

        await runner.attach({ iterator: () => one(), runKey: "run-a", sinceChunk: 0, sink: first.sink });

        const fresh = recordingSink();

        const two = async function* (): AsyncGenerator<string> {
            yield "answer-2";
        };

        await runner.attach({ iterator: () => two(), runKey: "run-a", sinceChunk: 0, sink: fresh.sink });

        expect(
            chunksOf(fresh.events).map((event) => {
                return { data: event.data, seq: event.seq };
            }),
        ).toStrictEqual([{ data: "answer-2", seq: 1 }]);

        const oldGeneration = chunksOf(first.events)[0]?.generation ?? 0;
        const newGeneration = chunksOf(fresh.events)[0]?.generation ?? 0;

        // Strictly newer even inside the same millisecond — the stamp is what a
        // resume uses to tell the two runs apart.
        expect(newGeneration).toBeGreaterThan(oldGeneration);
        expect(readStreamRun(harness.sql, "run-a")?.startedAt).toBe(newGeneration);
    });

    it("replays the persisted tail then fails a resume onto a dead running run", async () => {
        expect.assertions(2);

        // A half-written transcript with no live producer: the instance died
        // mid-generation. Written through the store directly, exactly what a
        // later instance finds in SQLite.
        claimStreamRun(harness.sql, "run-a", 1_700_000_000_000, 86_400_000);
        appendStreamChunk(harness.sql, "run-a", 1, JSON.stringify("half"));
        appendStreamChunk(harness.sql, "run-a", 2, JSON.stringify("way"));

        const runner = new DurableStreamRunner({ sql: () => harness.sql });
        const { events, sink } = recordingSink();

        await runner.attach({
            iterator: () => {
                throw new Error("a resume must never re-run the handler");
            },
            runKey: "run-a",
            sinceChunk: 1,
            sink,
        });

        expect(
            chunksOf(events).map((event) => {
                return { data: event.data, seq: event.seq };
            }),
        ).toStrictEqual([{ data: "way", seq: 2 }]);
        expect(events.at(-1)).toStrictEqual({
            failure: { code: "STREAM_INTERRUPTED", docsUrl: "https://lunora.sh/docs/errors#stream_interrupted", message: expect.any(String) as string },
            type: "fail",
        });
    });

    it("fails a mismatched-generation resume WITHOUT replaying the foreign run's chunks", async () => {
        expect.assertions(1);

        claimStreamRun(harness.sql, "run-a", 1_700_000_000_000, 86_400_000);
        appendStreamChunk(harness.sql, "run-a", 1, JSON.stringify("foreign"));
        appendStreamChunk(harness.sql, "run-a", 2, JSON.stringify("chunks"));
        finishStreamRun(harness.sql, "run-a", "complete", 2);

        const runner = new DurableStreamRunner({ sql: () => harness.sql });
        const { events, sink } = recordingSink();

        await runner.attach({
            generation: 1_699_999_999_999,
            iterator: () => {
                throw new Error("a refused resume must never run the handler");
            },
            runKey: "run-a",
            sinceChunk: 1,
            sink,
        });

        // No chunks — delivering the stored run's tail under the caller's old
        // watermark is the splice the generation gate exists to prevent.
        expect(events).toStrictEqual([
            {
                failure: { code: "STREAM_INTERRUPTED", docsUrl: "https://lunora.sh/docs/errors#stream_interrupted", message: expect.any(String) as string },
                type: "fail",
            },
        ]);
    });

    it("fails a resume whose transcript no longer exists without starting a new run", async () => {
        expect.assertions(2);

        const runner = new DurableStreamRunner({ sql: () => harness.sql });
        const { events, sink } = recordingSink();

        await runner.attach({
            iterator: () => {
                throw new Error("a refused resume must never run the handler");
            },
            runKey: "run-a",
            sinceChunk: 3,
            sink,
        });

        expect(events).toStrictEqual([
            {
                failure: { code: "STREAM_INTERRUPTED", docsUrl: "https://lunora.sh/docs/errors#stream_interrupted", message: expect.any(String) as string },
                type: "fail",
            },
        ]);
        expect(readStreamRun(harness.sql, "run-a")).toBeUndefined();
    });
});
