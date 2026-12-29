import { describe, test } from "vitest";

import { batched, batchedAsync } from "../../../tools/bench-batch";
import type { BoxKey } from "../__tests__/support/box-session-fakes";
import { boxRow, fakeSocket, fakeState, TestBoxSession } from "../__tests__/support/box-session-fakes";
import { memoryStore } from "../__tests__/support/memory-store";
import { JobRegistry, MAX_JOBS_IN_FLIGHT } from "../src/boxes/jobs";
import type { SessionAttachment, SessionPorts } from "../src/boxes/session";
import { FRAME_BUCKET, livenessOf, openSession, receiveFrame } from "../src/boxes/session";
import type { HostdFrame } from "../src/hostd/protocol";
import { decodeBoxMessage } from "../src/hostd/protocol";

/**
 * `BoxSessionDO`'s hot paths (plan 458 §8 perf watch), in plain node, no workerd.
 * One session never holds more than four sockets, so the 1,000-socket cases are the
 * bound, not the norm. `__tests__/box-session.test.ts` holds the attachments' memory budget.
 */

const NOW = 1_700_000_000_000;
const JOB_ID = "6b1f9d2e-0c4a-4f7e-9b0d-3c2a1e5f7a90";

const progressFrame: HostdFrame = JSON.stringify({ jobId: JOB_ID, line: `celld: fleet web converged in 412 ms ${"·".repeat(64)}`, type: "progress" });
const reportFrame: HostdFrame = JSON.stringify({
    perAlias: Array.from({ length: 500 }, (_, index) => {
        return { alias: `app-${String(index)}`, errors: index % 7, p50Ms: 12, requests: 1000 + index };
    }),
    type: "report",
    windowEnd: NOW + 60_000,
    windowStart: NOW,
});

const ports: SessionPorts = { loadBox: () => Promise.resolve(null) };

/** A ready socket's attachment with a full bucket. */
const ready = (boxId: string, now = NOW): SessionAttachment => {
    return { ...openSession(boxId, now), phase: "ready" };
};

/** A ready socket whose bucket is empty: the next frame is a flood. */
const drained: SessionAttachment = { ...ready("box_1"), bucket: { refilledAt: NOW, tokens: 0 } };

describe("box frame decode", () => {
    test("decodeBoxMessage — progress line ×10000", async ({ bench }) => {
        await bench(
            "decodeBoxMessage — progress line ×10000",
            batched(10_000, () => {
                decodeBoxMessage(progressFrame);
            }),
        ).run();
    });

    test("decodeBoxMessage — report, 500 aliases", async ({ bench }) => {
        await bench("decodeBoxMessage — report, 500 aliases", () => {
            decodeBoxMessage(reportFrame);
        }).run();
    });
});

/** The ready socket the `progress` bench feeds, and its clock. */
const progressSocket = { attachment: ready("box_1"), clock: NOW };

describe("box receiveFrame (decode + rate limit + effect)", () => {
    test("ready socket — progress frame ×10000", async ({ bench }) => {
        await bench(
            "ready socket — progress frame ×10000",
            batchedAsync(10_000, async () => {
                // A frame per 250 ms keeps the bucket at its refill rate, so every frame is admitted.
                progressSocket.clock += 1000 / FRAME_BUCKET.refillPerSecond;
                const outcome = await receiveFrame(progressSocket.attachment, progressFrame, progressSocket.clock, ports);

                progressSocket.attachment = outcome.attachment;
            }),
        ).run();
    });

    test("flooding socket — refused at an empty bucket ×10000", async ({ bench }) => {
        await bench(
            "flooding socket — refused at an empty bucket ×10000",
            batchedAsync(10_000, async () => {
                await receiveFrame(drained, progressFrame, NOW, ports);
            }),
        ).run();
    });
});

describe("box job correlation", () => {
    test(`${String(MAX_JOBS_IN_FLIGHT)} jobs — start, 8 progress lines each, result ×1000`, async ({ bench }) => {
        await bench(
            `${String(MAX_JOBS_IN_FLIGHT)} jobs — start, 8 progress lines each, result ×1000`,
            batchedAsync(1000, async () => {
                const registry = new JobRegistry();
                const outcomes: Promise<unknown>[] = [];

                for (let job = 0; job < MAX_JOBS_IN_FLIGHT; job += 1) {
                    outcomes.push(registry.start(`job-${String(job)}`, { onProgress: () => undefined, timeoutMs: 60_000 }));
                }

                for (let line = 0; line < 8; line += 1) {
                    for (let job = 0; job < MAX_JOBS_IN_FLIGHT; job += 1) {
                        registry.progress({ jobId: `job-${String(job)}`, line: "converging", type: "progress" });
                    }
                }

                for (let job = 0; job < MAX_JOBS_IN_FLIGHT; job += 1) {
                    registry.result({ jobId: `job-${String(job)}`, ok: true, type: "result" });
                }

                await Promise.all(outcomes);
            }),
        ).run();
    });
});

describe("1,000 hibernated box sockets", () => {
    const SOCKETS = 1000;
    const serialized = Array.from({ length: SOCKETS }, (_, index) => structuredClone(ready(`box_${String(index)}`, NOW - (index % 120) * 1000)));

    test("deserialize every attachment and decide its liveness", async ({ bench }) => {
        await bench("deserialize every attachment and decide its liveness", () => {
            for (const attachment of serialized) {
                livenessOf(structuredClone(attachment), NOW);
            }
        }).run();
    });

    const state = fakeState();
    const session = new TestBoxSession(state, memoryStore({ boxes: [boxRow({ publicKey: "k" } as BoxKey, { status: "online" })] }));

    for (let index = 0; index < SOCKETS; index += 1) {
        // Seen "in the future", so however long the bench runs no socket goes silent and every tick pings all of them.
        state.acceptWebSocket(fakeSocket(ready("box_1", Date.now() + 86_400_000)));
    }

    test("the session's liveness tick over 1,000 sockets", async ({ bench }) => {
        await bench("the session's liveness tick over 1,000 sockets", async () => {
            await state.storage.put("boxId", "box_1");
            await session.alarm();

            for (const socket of state.sockets) {
                socket.sent.length = 0;
            }
        }).run();
    });
});
