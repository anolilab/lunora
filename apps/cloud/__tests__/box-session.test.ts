import { describe, expect, it, vi } from "vitest";

import { randomBase64Url } from "../src/boxes/encoding";
import { JobRegistry, MAX_JOBS_IN_FLIGHT } from "../src/boxes/jobs";
import type { SessionAttachment, SessionEffect, SessionPorts } from "../src/boxes/session";
import { FRAME_BUCKET, HANDSHAKE_TIMEOUT_MS, livenessOf, openSession, receiveFrame, SILENCE_LIMIT_MS } from "../src/boxes/session";
import { boxSession } from "../src/boxes/session-client";
import { CONFIG_REFRESH_MS, MAX_HANDSHAKE_FRAMES, TICK_MS } from "../src/boxes/session-do";
import { hashDeployKey } from "../src/deploy/keys";
import type { CloudMessage, DeployJob } from "../src/hostd/protocol";
import { decryptSecret, encryptSecret } from "../src/secrets/crypto";
import type { BoxKey, FakeSocket, FakeState } from "./support/box-session-fakes";
import { authFrame, boxKey, boxRow, fakeSocket, fakeState, handshake, helloFrame, namespaceOver, TestBoxSession } from "./support/box-session-fakes";
import { memoryStore } from "./support/memory-store";

const NOW = 1_700_000_000_000;
const NONCE = randomBase64Url();

const portsFor = (key: BoxKey, box: Partial<{ revoked: boolean }> = {}): SessionPorts => {
    return {
        loadBox: (boxId) => Promise.resolve(boxId === "box_1" ? { publicKey: key.publicKey, revoked: box.revoked ?? false } : null),
        nonce: () => NONCE,
    };
};

/** The effects of one frame on `attachment`. */
const effectsOf = async (attachment: SessionAttachment, frame: string, ports: SessionPorts, now = NOW): Promise<SessionEffect[]> => {
    const outcome = await receiveFrame(attachment, frame, now, ports);

    return outcome.effects;
};

/** A socket for box_1 that has sent `hello` and holds the challenge NONCE. */
const challenged = async (key: BoxKey): Promise<SessionAttachment> => {
    const outcome = await receiveFrame(openSession("box_1", NOW), helloFrame("box_1"), NOW, portsFor(key));

    return outcome.attachment;
};

describe("the box handshake", () => {
    it("challenges a hello for this socket's box and authenticates a signature over the nonce", async () => {
        const key = await boxKey();
        const hello = await receiveFrame(openSession("box_1", NOW), helloFrame("box_1"), NOW, portsFor(key));

        expect(hello.effects).toStrictEqual([
            { fleets: [], kind: "hello", nonce: NONCE },
            { kind: "send", message: { nonce: NONCE, type: "challenge" } },
        ]);
        expect(hello.attachment.phase).toBe("awaiting-auth");

        const auth = await receiveFrame(hello.attachment, await authFrame(key, "box_1", NONCE), NOW + 1, portsFor(key));

        expect(auth.effects).toStrictEqual([
            {
                hello: { resources: { diskFreeMb: 40_960, memMb: 3891 }, versions: { caddy: "v2.11.6", celld: "v0.6.0", hostd: "1.0.0" } },
                kind: "authenticated",
                nonce: NONCE,
            },
        ]);
        expect(auth.attachment).toMatchObject({ phase: "ready", seenAt: NOW + 1 });
        expect(auth.attachment).not.toHaveProperty("nonce");
        expect(auth.attachment).not.toHaveProperty("hello");
    });

    it("holds a hello's fleets outside the attachment between hello and auth", async () => {
        const key = await boxKey();
        const fleets = Array.from({ length: 500 }, (_, index) => {
            return { alias: `web-${String(index)}`, deploymentId: "d".repeat(128), state: "running" as const };
        });
        const hello = await receiveFrame(openSession("box_1", NOW), helloFrame("box_1", { fleets }), NOW, portsFor(key));

        expect(hello.effects[0]).toStrictEqual({ fleets, kind: "hello", nonce: NONCE });
        expect(new TextEncoder().encode(JSON.stringify(hello.attachment)).length).toBeLessThan(1024);
    });

    it("refuses a signature by another key", async () => {
        const key = await boxKey();
        const intruder = await boxKey();

        await expect(effectsOf(await challenged(key), await authFrame(intruder, "box_1", NONCE), portsFor(key))).resolves.toStrictEqual([
            { close: true, code: "AUTH_FAILED", message: expect.stringContaining("does not verify") as string },
        ]);
    });

    it("never accepts a signature for an earlier nonce — each socket gets its own", async () => {
        const key = await boxKey();
        const replayed = await authFrame(key, "box_1", NONCE);
        const second = await receiveFrame(openSession("box_1", NOW), helloFrame("box_1"), NOW, { ...portsFor(key), nonce: () => randomBase64Url() });

        await expect(effectsOf(second.attachment, replayed, portsFor(key))).resolves.toMatchObject([{ close: true, code: "AUTH_FAILED" }]);
    });

    it("answers a hello for another box like an unknown one", async () => {
        const key = await boxKey();

        await expect(effectsOf(openSession("box_1", NOW), helloFrame("box_2"), portsFor(key))).resolves.toMatchObject([
            { close: true, code: "AUTH_FAILED", message: "unknown box" },
        ]);
    });

    it("refuses a revoked box at hello, and one revoked between hello and auth", async () => {
        const key = await boxKey();

        await expect(effectsOf(openSession("box_1", NOW), helloFrame("box_1"), portsFor(key, { revoked: true }))).resolves.toMatchObject([
            { close: true, code: "BOX_REVOKED" },
        ]);
        await expect(effectsOf(await challenged(key), await authFrame(key, "box_1", NONCE), portsFor(key, { revoked: true }))).resolves.toMatchObject([
            { close: true, code: "BOX_REVOKED" },
        ]);
    });

    it("tells a box on a newer protocol to wait — before strictly validating its hello", async () => {
        const key = await boxKey();

        await expect(
            effectsOf(openSession("box_1", NOW), helloFrame("box_1", { capabilities: ["future"], protocol: 2 }), portsFor(key)),
        ).resolves.toMatchObject([{ close: true, code: "PROTOCOL_UNSUPPORTED", message: expect.stringContaining("newer") as string }]);
    });

    it.each([
        ["a frame before hello", JSON.stringify({ type: "pong" })],
        ["invalid JSON", "{not json"],
        ["an unknown field", helloFrame("box_1", { extra: true })],
        ["an oversized frame", "x".repeat(300_000)],
    ])("refuses %s", async (_name, frame) => {
        const key = await boxKey();

        await expect(effectsOf(openSession("box_1", NOW), frame, portsFor(key))).resolves.toMatchObject([{ close: true, code: "BAD_MESSAGE" }]);
    });

    it("refuses a second hello or auth once authenticated", async () => {
        const key = await boxKey();
        const { attachment } = await receiveFrame(await challenged(key), await authFrame(key, "box_1", NONCE), NOW, portsFor(key));

        await expect(effectsOf(attachment, helloFrame("box_1"), portsFor(key))).resolves.toMatchObject([{ close: true, code: "BAD_MESSAGE" }]);
        await expect(effectsOf(attachment, await authFrame(key, "box_1", NONCE), portsFor(key))).resolves.toMatchObject([{ close: true, code: "BAD_MESSAGE" }]);
    });

    it("rate-limits a flood, and the bucket refills", async () => {
        const key = await boxKey();
        const pong = JSON.stringify({ type: "pong" });
        let attachment: SessionAttachment = { ...openSession("box_1", NOW), phase: "ready" };

        for (let index = 0; index < FRAME_BUCKET.capacity; index += 1) {
            // eslint-disable-next-line no-await-in-loop -- one frame at a time, as a socket delivers them
            const outcome = await receiveFrame(attachment, pong, NOW, portsFor(key));

            expect(outcome.effects).toStrictEqual([{ kind: "pong" }]);

            attachment = outcome.attachment;
        }

        await expect(effectsOf(attachment, pong, portsFor(key))).resolves.toMatchObject([{ close: true, code: "RATE_LIMITED" }]);
        await expect(effectsOf(attachment, pong, portsFor(key), NOW + 1000)).resolves.toStrictEqual([{ kind: "pong" }]);
    });

    it("decides liveness: stalled handshakes and silent boxes close, live ones are pinged", () => {
        const handshaking = openSession("box_1", NOW);
        const ready = { ...openSession("box_1", NOW), phase: "ready" as const };

        expect(livenessOf(handshaking, NOW + HANDSHAKE_TIMEOUT_MS)).toBe("wait");
        expect(livenessOf(handshaking, NOW + HANDSHAKE_TIMEOUT_MS + 1)).toBe("close-handshake");
        expect(livenessOf(ready, NOW + SILENCE_LIMIT_MS)).toBe("ping");
        expect(livenessOf(ready, NOW + SILENCE_LIMIT_MS + 1)).toBe("close-silent");
    });
});

describe("job correlation", () => {
    it("routes progress and the result by jobId, and drops frames for jobs that are not pending", async () => {
        const jobs = new JobRegistry();
        const lines: string[] = [];
        const outcome = jobs.start("job_a", { onProgress: (line) => lines.push(line), timeoutMs: 60_000 });

        jobs.progress({ jobId: "job_b", line: "not mine", type: "progress" });
        jobs.progress({ jobId: "job_a", line: "fetching release", type: "progress" });
        jobs.result({ jobId: "job_b", ok: true, type: "result" });
        jobs.result({ jobId: "job_a", ok: true, type: "result", url: "https://app.bslug.boxes.lunora.app" });
        jobs.result({ error: { code: "LATE", message: "a second result" }, jobId: "job_a", ok: false, type: "result" });

        await expect(outcome).resolves.toStrictEqual({ ok: true, url: "https://app.bslug.boxes.lunora.app" });
        expect(lines).toStrictEqual(["fetching release"]);
        expect(jobs.size).toBe(0);
    });

    it("times a job out, and fails every pending job when the box goes", async () => {
        vi.useFakeTimers();

        try {
            const jobs = new JobRegistry();
            const slow = jobs.start("job_slow", { onProgress: () => undefined, timeoutMs: 1000 });
            const orphan = jobs.start("job_orphan", { onProgress: () => undefined, timeoutMs: 60_000 });

            vi.advanceTimersByTime(1001);
            jobs.failAll("BOX_OFFLINE", "gone");

            await expect(slow).resolves.toMatchObject({ error: { code: "JOB_TIMEOUT" }, ok: false });
            await expect(orphan).resolves.toStrictEqual({ error: { code: "BOX_OFFLINE", message: "gone" }, ok: false });
        } finally {
            vi.useRealTimers();
        }
    });
});

describe("job ownership", () => {
    it("fails only the jobs sent on a socket that went away", async () => {
        const jobs = new JobRegistry();
        const old = {};
        const current = {};
        const stranded = jobs.start("job_old", { onProgress: () => undefined, owner: old, timeoutMs: 60_000 });
        const live = jobs.start("job_new", { onProgress: () => undefined, owner: current, timeoutMs: 60_000 });

        jobs.failOwner(old, "SUPERSEDED", "reconnected");

        await expect(stranded).resolves.toStrictEqual({ error: { code: "SUPERSEDED", message: "reconnected" }, ok: false });
        expect(jobs.size).toBe(1);

        jobs.result({ jobId: "job_new", ok: true, type: "result" });

        await expect(live).resolves.toStrictEqual({ ok: true });
    });

    it("keeps fire-and-forget jobs out of the in-flight count", () => {
        const jobs = new JobRegistry();

        for (let index = 0; index < MAX_JOBS_IN_FLIGHT; index += 1) {
            jobs.start(`upgrade_${String(index)}`, { counted: false, onProgress: () => undefined, timeoutMs: 60_000 }).catch(() => undefined);
        }

        jobs.start("deploy", { onProgress: () => undefined, timeoutMs: 60_000 }).catch(() => undefined);

        expect(jobs.size).toBe(1);

        jobs.failAll("BOX_OFFLINE", "test cleanup");
    });
});

describe("boxSessionDO", () => {
    const setup = async (row: Record<string, unknown> = {}) => {
        const key = await boxKey();
        const store = memoryStore({ boxes: [boxRow(key, row)], deployments: [], domains: [], organizations: [{ _id: "org_1", plan: "free" }], projects: [] });
        const state = fakeState();
        const session = new TestBoxSession(state, store, { LUNORA_BOX_DOMAIN: "boxes.test" });

        await state.storage.put("boxId", "box_1");

        return { key, session, state, store };
    };

    it("records an authenticated box online with what it reported, and pushes its routing table", async () => {
        const { key, session, state, store } = await setup();

        store.tables["projects"] = [{ _id: "proj_1", activeScriptName: "web", organizationId: "org_1", placementRef: "box_1" }];
        store.tables["deployments"] = [
            { _id: "dep_1", alias: "web", projectId: "proj_1", status: "live" },
            { _id: "dep_2", alias: "web-pr-7", projectId: "proj_1", status: "verifying" },
            { _id: "dep_3", alias: "web-pr-6", projectId: "proj_1", status: "destroyed" },
        ];
        store.tables["domains"] = [{ _id: "dom_1", hostname: "www.example.com", projectId: "proj_1", verifiedAt: 1 }];

        const socket = await handshake(session, state, key, "box_1");

        expect(store.tables["boxes"]?.[0]).toMatchObject({ resources: { diskFreeMb: 40_960, memMb: 3891 }, status: "online", versions: { celld: "v0.6.0" } });
        expect(socket.received().find((frame) => frame.type === "routes")).toStrictEqual({
            table: [
                { alias: "web-pr-7", hostname: "web-pr-7.bslug000001.boxes.test" },
                { alias: "web", hostname: "web.bslug000001.boxes.test" },
                { alias: "web", hostname: "www.example.com" },
            ],
            type: "routes",
        });
    });

    it("authenticates once when two signed auth frames for one challenge arrive together", async () => {
        const { key, session, state } = await setup();
        const socket = fakeSocket(openSession("box_1", Date.now()));

        state.acceptWebSocket(socket);
        await session.webSocketMessage(socket, helloFrame("box_1"));

        const challenge = socket.received().find((frame) => frame.type === "challenge");

        if (challenge?.type !== "challenge") {
            throw new Error("no challenge");
        }

        const auth = await authFrame(key, "box_1", challenge.nonce);

        // Both frames land before either finishes awaiting the box row.
        await Promise.all([session.webSocketMessage(socket, auth), session.webSocketMessage(socket, auth)]);

        expect(socket.received().filter((frame) => frame.type === "routes")).toHaveLength(1);
    });

    it("refuses a socket that floods frames before its handshake completes", async () => {
        const { session, state } = await setup();
        const socket = fakeSocket(openSession("box_1", Date.now()));

        state.acceptWebSocket(socket);
        await Promise.all(Array.from({ length: MAX_HANDSHAKE_FRAMES + 1 }, async () => session.webSocketMessage(socket, helloFrame("box_1"))));

        expect(socket.closedWith).toMatchObject({ reason: "RATE_LIMITED" });
    });

    /**
     * Suspension on a box (plan 365): a suspended or over-cap org's aliases are
     * left out of the routing table, so the box stops those fleets (it stops a
     * fleet its table no longer names, never deletes it), and a later push
     * restores them. Read from the org rows at push time, on every push.
     */
    describe("suspension", () => {
        const routed = (socket: FakeSocket): unknown[] =>
            (socket.received().findLast((frame) => frame.type === "routes") as { table: { alias: string }[] } | undefined)?.table.map((entry) => entry.alias) ??
            [];
        const twoOrgs = async (org1: Record<string, unknown>) => {
            const world = await setup();

            world.store.tables["organizations"] = [
                { _id: "org_1", plan: "free", ...org1 },
                { _id: "org_2", plan: "free" },
            ];
            world.store.tables["projects"] = [
                { _id: "proj_1", organizationId: "org_1", placementRef: "box_1" },
                { _id: "proj_2", organizationId: "org_2", placementRef: "box_1" },
            ];
            world.store.tables["deployments"] = [
                { _id: "dep_1", alias: "web", projectId: "proj_1", status: "live" },
                { _id: "dep_2", alias: "shop", projectId: "proj_2", status: "live" },
            ];

            return world;
        };
        const period = Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1);

        it.each([
            ["suspended", { suspendedAt: 1 }],
            ["over its cap at admission", { spendNanoCents: 600e9, spendPeriod: period }],
        ])("withholds a %s org's aliases on connect, records it, and leaves other orgs on the box alone", async (_label, org1) => {
            const { key, session, state, store } = await twoOrgs(org1);
            const socket = await handshake(session, state, key, "box_1");

            expect(routed(socket)).toStrictEqual(["shop"]);
            expect(store.tables["boxes"]?.[0]).toMatchObject({ routesWithheld: ["org_1"] });
        });

        it("restores the aliases on the next push once the org recovers", async () => {
            const { key, session, state, store } = await twoOrgs({ suspendedAt: 1 });
            const socket = await handshake(session, state, key, "box_1");

            store.tables["organizations"] = [
                { _id: "org_1", plan: "free", suspendedAt: null },
                { _id: "org_2", plan: "free" },
            ];

            await expect(session.pushRoutes()).resolves.toBe(true);
            expect(routed(socket)).toStrictEqual(["shop", "web"]);
            expect(store.tables["boxes"]?.[0]).toMatchObject({ routesWithheld: [] });
        });

        it("withholds them again on a reconnect while still suspended", async () => {
            const { key, session, state } = await twoOrgs({ suspendedAt: 1 });

            await handshake(session, state, key, "box_1");

            const reconnected = await handshake(session, state, key, "box_1");

            expect(routed(reconnected)).toStrictEqual(["shop"]);
        });

        it("withholds an org whose row cannot be read, and records it as withheld", async () => {
            const { key, session, state, store } = await twoOrgs({});
            const { get } = store;

            store.get = async (table, id) => (id === "org_1" ? Promise.reject(new Error("D1 timeout")) : get(table, id));

            expect(routed(await handshake(session, state, key, "box_1"))).toStrictEqual(["shop"]);
            expect(store.tables["boxes"]?.[0]).toMatchObject({ routesWithheld: ["org_1"] });
        });

        /**
         * Pushes race: a routine push, the suspension sweep's, a reconnect's. The
         * routes frame carries no version, so the session serialises them — the
         * later push always reads and sends later. Each test holds the first
         * push's org read (taken from the OLD state) until the state has changed.
         */
        describe("racing pushes", () => {
            /**
             * Delay the next `org_1` read, returning the row as it was when read.
             * `reached` settles once that read has taken its snapshot; `release` lets it finish.
             */
            const holdNextOrgRead = (store: ReturnType<typeof memoryStore>): { reached: Promise<void>; release: () => void } => {
                const { get } = store;
                let release = (): void => undefined;
                let reach = (): void => undefined;
                const reached = new Promise<void>((resolve) => {
                    reach = resolve;
                });
                const gate = new Promise<void>((resolve) => {
                    release = resolve;
                });
                let armed = true;

                Object.assign(store, {
                    get: async (table: string, id: string): Promise<unknown> => {
                        if (armed && id === "org_1") {
                            armed = false;

                            const snapshot = structuredClone(await get(table, id));

                            reach();
                            await gate;

                            return snapshot;
                        }

                        return get(table, id);
                    },
                });

                return {
                    reached,
                    release: () => {
                        release();
                    },
                };
            };
            /** Let every pending microtask and the I/O turn after them run, so an unserialised push would finish here. */
            const settle = async (): Promise<void> => {
                await new Promise<void>((resolve) => {
                    setImmediate(resolve);
                });
            };
            const setOrg1 = (store: ReturnType<typeof memoryStore>, over: Record<string, unknown>): void => {
                Object.assign(store.tables, {
                    organizations: [
                        { _id: "org_1", plan: "free", ...over },
                        { _id: "org_2", plan: "free" },
                    ],
                });
            };

            it("a routine push read before a suspension never lands after the suspension's push", async () => {
                const { key, session, state, store } = await twoOrgs({});
                const socket = await handshake(session, state, key, "box_1");
                const held = holdNextOrgRead(store);
                const routine = session.pushRoutes();

                await held.reached;

                setOrg1(store, { suspendedAt: 1 });

                const suspension = session.pushRoutes();

                // Give the later push every chance to finish first; only ordering stops the stale one landing last.
                await settle();
                held.release();
                await Promise.all([routine, suspension]);

                expect(routed(socket)).toStrictEqual(["shop"]);
                expect(store.tables["boxes"]?.[0]).toMatchObject({ routesWithheld: ["org_1"] });
            });

            it("a suspend then an unsuspend racing end on the current state", async () => {
                const { key, session, state, store } = await twoOrgs({});
                const socket = await handshake(session, state, key, "box_1");
                const held = holdNextOrgRead(store);

                setOrg1(store, { suspendedAt: 1 });

                const suspendPush = session.pushRoutes();

                await held.reached;

                setOrg1(store, { suspendedAt: null });

                const recoverPush = session.pushRoutes();

                await settle();
                held.release();
                await Promise.all([suspendPush, recoverPush]);

                expect(routed(socket)).toStrictEqual(["shop", "web"]);
                expect(store.tables["boxes"]?.[0]).toMatchObject({ routesWithheld: [] });
            });

            it("a reconnect during a suspension change gets the current table", async () => {
                const { key, session, state, store } = await twoOrgs({});

                await handshake(session, state, key, "box_1");

                const held = holdNextOrgRead(store);
                const inFlight = session.pushRoutes();

                await held.reached;

                setOrg1(store, { suspendedAt: 1 });

                const pushRoutes = session.pushRoutes.bind(session);
                // The handshake's signature checks finish on the thread pool, so no fixed turn count reaches its push.
                const reconnectPushRequested = new Promise<void>((resolve) => {
                    session.pushRoutes = async (): Promise<boolean> => {
                        const push = pushRoutes();

                        resolve();

                        return push;
                    };
                });
                const reconnecting = handshake(session, state, key, "box_1");

                await reconnectPushRequested;
                // An unserialised reconnect push would now read the current table and send it before the held one lands.
                await settle();
                held.release();

                const reconnected = await reconnecting;

                await inFlight;

                expect(routed(reconnected)).toStrictEqual(["shop"]);
                expect(store.tables["boxes"]?.[0]).toMatchObject({ routesWithheld: ["org_1"] });
            });
        });

        /** A push that does not finish is never recorded as done: it rejects and marks the box for the sweep. */
        it("rejects a push whose record could not be written, marks it stale, and the retry clears it", async () => {
            const { key, session, state, store } = await twoOrgs({ suspendedAt: 1 });

            await handshake(session, state, key, "box_1");

            const { patch } = store;
            let failOnce = true;

            store.patch = async (table, id, document) => {
                if (failOnce && "routesWithheld" in document) {
                    failOnce = false;

                    throw new Error("D1 write failed");
                }

                return patch(table, id, document);
            };

            await expect(session.pushRoutes()).rejects.toThrow("D1 write failed");
            expect(store.tables["boxes"]?.[0]).toMatchObject({ routesStale: true });

            await expect(session.pushRoutes()).resolves.toBe(true);
            expect(store.tables["boxes"]?.[0]).toMatchObject({ routesStale: null, routesWithheld: ["org_1"] });
        });

        it("withholds an org whose row is missing — unknown state fails closed", async () => {
            const { key, session, state, store } = await twoOrgs({});

            store.tables["organizations"] = [{ _id: "org_2", plan: "free" }];

            expect(routed(await handshake(session, state, key, "box_1"))).toStrictEqual(["shop"]);
        });
    });

    it("records the fleets a box reports in hello, one per alias, sorted", async () => {
        const { key, session, state, store } = await setup();

        await handshake(session, state, key, "box_1", {
            hello: {
                fleets: [
                    { alias: "web", deploymentId: "dep_2", state: "running" },
                    { alias: "api", state: "stopped" },
                ],
            },
        });

        expect(store.tables["boxes"]?.[0]?.["fleets"]).toStrictEqual([
            { alias: "api", state: "stopped" },
            { alias: "web", deploymentId: "dep_2", state: "running" },
        ]);
    });

    it("never lets a superseded session's hello land over the session that replaced it", async () => {
        const { key, session, state, store } = await setup();
        const { get } = store;
        let release = (): void => undefined;
        let reach = (): void => undefined;
        const reached = new Promise<void>((resolve) => {
            reach = resolve;
        });
        const gate = new Promise<void>((resolve) => {
            release = resolve;
        });
        // The older socket's auth reads the box twice: the handshake's key check, then `recordHello`'s read. Hold the second.
        let boxReads = -1;

        Object.assign(store, {
            get: async (table: string, id: string): Promise<unknown> => {
                const row = await get(table, id);

                if (table === "boxes" && boxReads >= 0) {
                    boxReads += 1;

                    if (boxReads === 2) {
                        reach();
                        await gate;
                    }
                }

                return row;
            },
        });

        const older = fakeSocket(openSession("box_1", Date.now()));

        state.acceptWebSocket(older);
        await session.webSocketMessage(older, helloFrame("box_1"));

        const challenge = older.received().find((frame) => frame.type === "challenge") as Extract<CloudMessage, { type: "challenge" }>;

        boxReads = 0;

        const olderAuth = session.webSocketMessage(older, await authFrame(key, "box_1", challenge.nonce));

        await reached;
        boxReads = -1;

        const newer = await handshake(session, state, key, "box_1", { hello: { resources: { diskFreeMb: 1, memMb: 2 } } });

        release();
        await olderAuth;

        expect(older.closedWith).toMatchObject({ reason: "SUPERSEDED" });
        expect(newer.closedWith).toBeUndefined();
        expect(store.tables["boxes"]?.[0]).toMatchObject({ resources: { diskFreeMb: 1, memMb: 2 }, status: "online" });
    });

    it("keeps a full fleet list out of the socket attachment, which workerd caps at 16 KiB, and still records it", async () => {
        const { key, session, state, store } = await setup();
        // The protocol's maximum: 500 fleets, each with a 63-character alias and a 128-character deployment id.
        const fleets = Array.from({ length: 500 }, (_, index) => {
            return { alias: `${"a".repeat(59)}${String(index).padStart(4, "0")}`, deploymentId: "d".repeat(128), state: "running" };
        });
        const socket = await handshake(session, state, key, "box_1", { hello: { fleets } });

        expect(new TextEncoder().encode(JSON.stringify(socket.attachment)).length).toBeLessThan(1024);
        expect(store.tables["boxes"]?.[0]?.["fleets"]).toHaveLength(500);
    });

    it("keeps 1,000 hibernated sockets' attachments small: the memory a fleet of sessions holds (§8 perf watch)", () => {
        const attachments = Array.from({ length: 1000 }, (_, index) => {
            return { ...openSession(`box_${String(index).padStart(26, "0")}`, NOW), phase: "ready" as const };
        });
        const sizes = attachments.map((attachment) => new TextEncoder().encode(JSON.stringify(attachment)).length);

        expect(Math.max(...sizes)).toBeLessThan(256);
        expect(sizes.reduce((total, size) => total + size, 0)).toBeLessThan(256 * 1024);
    });

    it("moves the stored fleets on as deploy and destroy jobs succeed, and leaves them on a failure", async () => {
        const { key, session, state, store } = await setup();
        const socket = await handshake(session, state, key, "box_1", { hello: { fleets: [{ alias: "old", deploymentId: "dep_0", state: "running" }] } });
        const client = boxSession(namespaceOver(session), "box_1");
        let answered = 0;
        const answer = async (ok: boolean): Promise<void> => {
            await vi.waitFor(() => {
                expect(socket.received().filter((frame) => frame.type === "job").length).toBeGreaterThan(answered);
            });

            const job = socket.received().filter((frame) => frame.type === "job")[answered];

            answered += 1;
            await session.webSocketMessage(
                socket,
                JSON.stringify(
                    ok
                        ? { jobId: job?.type === "job" ? job.jobId : "", ok: true, type: "result" }
                        : { error: { code: "DEPLOY_FAILED", message: "no" }, jobId: job?.type === "job" ? job.jobId : "", ok: false, type: "result" },
                ),
            );
        };
        const deploy = (deploymentId: string): DeployJob => {
            return { alias: "web", crons: [], deploymentId, kind: "deploy", releaseUrl: "https://cloud.test/v1/boxes/releases/x", vars: {} };
        };

        const first = client.dispatch(deploy("dep_1"));

        await answer(true);

        await expect(first).resolves.toStrictEqual({ ok: true });

        expect(store.tables["boxes"]?.[0]?.["fleets"]).toStrictEqual([
            { alias: "old", deploymentId: "dep_0", state: "running" },
            { alias: "web", deploymentId: "dep_1", state: "running" },
        ]);

        const failed = client.dispatch(deploy("dep_2"));

        await answer(false);

        await expect(failed).resolves.toMatchObject({ ok: false });

        expect(store.tables["boxes"]?.[0]?.["fleets"]).toContainEqual({ alias: "web", deploymentId: "dep_1", state: "running" });

        const destroyed = client.dispatch({ alias: "old", deleteData: false, kind: "destroy" });

        await answer(true);

        await expect(destroyed).resolves.toStrictEqual({ ok: true });

        expect(store.tables["boxes"]?.[0]?.["fleets"]).toStrictEqual([{ alias: "web", deploymentId: "dep_1", state: "running" }]);
    });

    it("refuses a wrong signature with one error frame and a close, and leaves the box as it was", async () => {
        const { session, state, store } = await setup();
        const intruder = await boxKey();
        const socket = fakeSocket(openSession("box_1", Date.now()));

        state.acceptWebSocket(socket);
        await session.webSocketMessage(socket, helloFrame("box_1"));

        const challenge = socket.received()[0];

        await session.webSocketMessage(socket, await authFrame(intruder, "box_1", challenge?.type === "challenge" ? challenge.nonce : ""));

        expect(socket.received().at(-1)).toMatchObject({ code: "AUTH_FAILED", type: "error" });
        expect(socket.closedWith).toStrictEqual({ code: 1008, reason: "AUTH_FAILED" });
        expect(store.tables["boxes"]?.[0]).toMatchObject({ status: "pending" });
    });

    it("keeps a socket refused while its auth frame read the box row refused", async () => {
        const { key, session, state, store } = await setup();
        const socket = fakeSocket(openSession("box_1", Date.now()));

        // workerd keeps a socket the server closed listed until the close handshake ends.
        state.getWebSockets = () => state.sockets;
        state.acceptWebSocket(socket);
        await session.webSocketMessage(socket, helloFrame("box_1"));

        const challenge = socket.received()[0];
        const { get } = store;
        let reach = (): void => undefined;
        let release = (): void => undefined;
        const reached = new Promise<void>((resolve) => {
            reach = resolve;
        });
        const gate = new Promise<void>((resolve) => {
            release = resolve;
        });

        store.get = async (table, id) => {
            reach();
            await gate;

            return get(table, id);
        };

        const auth = session.webSocketMessage(socket, await authFrame(key, "box_1", challenge?.type === "challenge" ? challenge.nonce : ""));

        await reached;
        store.get = get;
        await session.close("BOX_REVOKED", "revoked");
        release();
        await auth;

        expect(socket.attachment.closed).toBe(true);
        expect(socket.received().some((frame) => frame.type === "routes")).toBe(false);
        expect(store.tables["boxes"]?.[0]).toMatchObject({ status: "pending" });
    });

    it("fails a dispatch fast when the box is not connected (BOX_OFFLINE)", async () => {
        const { session } = await setup();

        await expect(boxSession(namespaceOver(session), "box_1").dispatch({ kind: "diagnose" })).resolves.toStrictEqual({
            error: { code: "BOX_OFFLINE", message: "the box is not connected" },
            ok: false,
        });
    });

    it("dispatches a job, streams its progress, and resolves with the box's result", async () => {
        const { key, session, state } = await setup();
        const socket = await handshake(session, state, key, "box_1");
        const lines: string[] = [];
        const running = boxSession(namespaceOver(session), "box_1").dispatch(
            { alias: "web", deleteData: true, kind: "destroy" },
            {
                onProgress: (line) => {
                    lines.push(line);
                },
            },
        );

        await vi.waitFor(() => {
            expect(socket.received().some((frame) => frame.type === "job")).toBe(true);
        });

        const job = socket.received().find((frame) => frame.type === "job");
        const jobId = job?.type === "job" ? job.jobId : "";

        expect(job).toMatchObject({ job: { alias: "web", deleteData: true, kind: "destroy" }, type: "job" });

        await session.webSocketMessage(socket, JSON.stringify({ jobId, line: "stopping fleet", type: "progress" }));
        await session.webSocketMessage(socket, JSON.stringify({ jobId: "someone-elses", line: "ignored", type: "progress" }));
        await session.webSocketMessage(socket, JSON.stringify({ jobId, ok: true, type: "result" }));

        await expect(running).resolves.toStrictEqual({ ok: true });
        expect(lines).toStrictEqual(["stopping fleet"]);
    });

    it("answers BOX_OFFLINE for a job whose socket the runtime already closed, and frees its slot", async () => {
        const { key, session, state } = await setup();
        const socket = await handshake(session, state, key, "box_1");
        const client = boxSession(namespaceOver(session), "box_1");

        // As in workerd before `webSocketClose` runs: the socket is still listed, and `send` throws.
        socket.send = () => {
            throw new TypeError("Can't call WebSocket send() after close().");
        };

        for (let index = 0; index <= MAX_JOBS_IN_FLIGHT; index += 1) {
            // eslint-disable-next-line no-await-in-loop -- one job after another: each must have given its slot back
            await expect(client.dispatch({ kind: "diagnose" })).resolves.toMatchObject({ error: { code: "BOX_OFFLINE" }, ok: false });
        }
    });

    it("refuses a job the protocol would reject before sending anything", async () => {
        const { key, session, state } = await setup();
        const socket = await handshake(session, state, key, "box_1");
        const sentBefore = socket.sent.length;

        await expect(boxSession(namespaceOver(session), "box_1").dispatch({ alias: "Not An Alias", kind: "reload" })).resolves.toMatchObject({
            error: { code: "BAD_JOB" },
            ok: false,
        });
        expect(socket.sent).toHaveLength(sentBefore);
    });

    it("fails the jobs of a superseded socket at once, instead of at their timeout", async () => {
        const { key, session, state } = await setup();
        const first = await handshake(session, state, key, "box_1");
        const running = boxSession(namespaceOver(session), "box_1").dispatch({ kind: "diagnose" });

        await vi.waitFor(() => {
            expect(first.received().some((frame) => frame.type === "job")).toBe(true);
        });

        // The box reconnects: its new socket authenticates and supersedes the first.
        const second = await handshake(session, state, key, "box_1");

        await expect(running).resolves.toMatchObject({ error: { code: "SUPERSEDED" }, ok: false });
        expect(first.closedWith).toMatchObject({ reason: "SUPERSEDED" });
        expect(second.closedWith).toBeUndefined();
    });

    it("closes every socket on revoke and fails the jobs in flight", async () => {
        const { key, session, state } = await setup();
        const socket = await handshake(session, state, key, "box_1");
        const client = boxSession(namespaceOver(session), "box_1");
        const running = client.dispatch({ kind: "diagnose" });

        await vi.waitFor(() => {
            expect(socket.received().some((frame) => frame.type === "job")).toBe(true);
        });
        await client.close("BOX_REVOKED", "revoked");

        await expect(running).resolves.toMatchObject({ error: { code: "BOX_REVOKED" }, ok: false });
        expect(socket.received().at(-1)).toStrictEqual({ code: "BOX_REVOKED", message: "revoked", type: "error" });
        expect(socket.closedWith?.reason).toBe("BOX_REVOKED");
    });

    it("pings a live box, and marks a silent one offline on the liveness tick", async () => {
        const { key, session, state, store } = await setup();
        const socket = await handshake(session, state, key, "box_1");

        await session.alarm();

        expect(socket.received().at(-1)).toStrictEqual({ type: "ping" });
        expect(state.alarmAt).toBeGreaterThan(Date.now() + TICK_MS - 1000);

        socket.attachment = { ...socket.attachment, seenAt: Date.now() - SILENCE_LIMIT_MS - 1 };
        await session.alarm();

        expect(socket.received().at(-1)).toMatchObject({ code: "TIMEOUT", type: "error" });
        expect(store.tables["boxes"]?.[0]).toMatchObject({ status: "offline" });
    });

    it("cuts a box off on the next tick once its row is revoked, wherever the revoke came from", async () => {
        const { key, session, state, store } = await setup();
        const socket = await handshake(session, state, key, "box_1");

        await store.patch("boxes", "box_1", { revokedAt: 1, status: "revoked" });
        await session.alarm();

        expect(socket.received().at(-1)).toMatchObject({ code: "BOX_REVOKED", type: "error" });
        expect(store.tables["boxes"]?.[0]).toMatchObject({ status: "revoked" });
    });

    describe("a revoke a status write overtook: status online, revokedAt set", () => {
        const overtaken = { revokedAt: 1, status: "online" };

        it("cuts the box off on the next tick", async () => {
            const { key, session, state, store } = await setup();
            const socket = await handshake(session, state, key, "box_1");

            await store.patch("boxes", "box_1", overtaken);
            await session.alarm();

            expect(socket.received().at(-1)).toMatchObject({ code: "BOX_REVOKED", type: "error" });
        });

        it("pushes it no routes", async () => {
            const { key, session, state, store } = await setup();
            const socket = await handshake(session, state, key, "box_1");
            const sentBefore = socket.sent.length;

            await store.patch("boxes", "box_1", overtaken);

            await expect(session.pushRoutes()).resolves.toBe(false);
            expect(socket.sent).toHaveLength(sentBefore);
        });

        it("sends it no config", async () => {
            const { key, session, state, store } = await setup();
            const { patch } = store;

            // The revoke lands after the routes went out, before the config's own read of the row.
            store.patch = async (table, id, fields) => {
                await patch(table, id, "routesWithheld" in fields ? { ...fields, ...overtaken } : fields);
            };

            const socket = await handshake(session, state, key, "box_1");

            expect(socket.received().map((frame) => frame.type)).toStrictEqual(["challenge", "routes"]);
        });

        it("records none of its reports", async () => {
            const { key, session, state, store } = await setup();

            store.tables["projects"] = [{ _id: "proj_1", organizationId: "org_1", placementRef: "box_1" }];
            store.tables["deployments"] = [{ _id: "dep_1", alias: "web", projectId: "proj_1", status: "live" }];

            const socket = await handshake(session, state, key, "box_1");
            const windowStart = Math.floor(Date.now() / 60_000) * 60_000 - 60_000;

            await store.patch("boxes", "box_1", overtaken);
            await session.webSocketMessage(
                socket,
                JSON.stringify({ perAlias: [{ alias: "web", errors: 0, requests: 4 }], type: "report", windowEnd: windowStart + 60_000, windowStart }),
            );

            expect(store.tables["platformUsage"]).toBeUndefined();
            expect([...state.values.keys()].filter((name) => name.startsWith("report:"))).toStrictEqual([]);
        });
    });

    it("cuts a box off on the next tick once its row is gone — its organization was purged", async () => {
        const { key, session, state, store } = await setup();
        const socket = await handshake(session, state, key, "box_1");

        await store.delete("boxes", "box_1");
        await session.alarm();

        expect(socket.received().at(-1)).toMatchObject({ code: "BOX_REVOKED", type: "error" });
        expect(socket.closedWith?.reason).toBe("BOX_REVOKED");
    });

    it("claims a request nonce once and refuses its replay", async () => {
        const { session } = await setup();
        const client = boxSession(namespaceOver(session), "box_1");
        const expiresAt = Date.now() + 60_000;

        const nonce = randomBase64Url();

        await expect(client.claimNonce(nonce, expiresAt)).resolves.toBe(true);
        await expect(client.claimNonce(nonce, expiresAt)).resolves.toBe(false);
        await expect(client.claimNonce(randomBase64Url(), expiresAt)).resolves.toBe(true);
        // A nonce of the wrong shape is never claimed: the signed request it came with is refused.
        await expect(client.claimNonce("short", expiresAt)).resolves.toBe(false);
    });

    describe("the config frame", () => {
        const ENCRYPTION_KEY = "0f".repeat(32);
        const ENDPOINT = "https://cloud.test";
        const TOKEN = "production:org_1|existing-ingest-secret";

        const configured = async (options: { encryptionKey?: string; ingestToken?: string; withoutEndpoint?: boolean } = {}) => {
            const key = await boxKey();
            const encryptionKey = options.encryptionKey ?? ENCRYPTION_KEY;
            const deployKeys =
                options.ingestToken === undefined
                    ? []
                    : [
                          { _id: "key_deploy", capability: "deploy", hashedKey: "h0", organizationId: "org_1" },
                          {
                              _id: "key_ingest",
                              capability: "ingest",
                              encryptedSecret: await encryptSecret(ENCRYPTION_KEY, options.ingestToken),
                              hashedKey: await hashDeployKey(options.ingestToken),
                              organizationId: "org_1",
                          },
                      ];
            const store = memoryStore({ boxes: [boxRow(key)], deployKeys, deployments: [], domains: [], projects: [] });
            const state = fakeState();
            const session = new TestBoxSession(state, store, {
                LUNORA_BOX_DOMAIN: "boxes.test",
                ...(options.withoutEndpoint === true ? {} : { LUNORA_OTLP_ENDPOINT: ENDPOINT }),
                SECRET_ENCRYPTION_KEY: encryptionKey,
            });

            await state.storage.put("boxId", "box_1");

            return { key, session, state, store };
        };

        /** Everything the session persisted: the socket's attachment and its storage. */
        const persisted = (state: FakeState, socket: FakeSocket): string => JSON.stringify([socket.attachment, [...state.values]]);

        it("follows the routes with the box organization's ingest key and the cell's OTLP endpoint", async () => {
            const { key, session, state } = await configured({ ingestToken: TOKEN });
            const socket = await handshake(session, state, key, "box_1");
            const types = socket.received().map((frame) => frame.type);

            expect(types.indexOf("config")).toBe(types.indexOf("routes") + 1);
            expect(socket.received().find((frame) => frame.type === "config")).toStrictEqual({
                telemetry: { endpoint: ENDPOINT, token: TOKEN },
                type: "config",
            });
            // The key is a secret: nothing the session persists carries it.
            expect(persisted(state, socket)).not.toContain("existing-ingest-secret");
        });

        it("mints the organization an ingest key when it has none, and sends that one", async () => {
            const { key, session, state, store } = await configured();
            const socket = await handshake(session, state, key, "box_1");
            const config = socket.received().find((frame) => frame.type === "config");
            const token = config?.type === "config" ? config.telemetry?.token : undefined;
            const rows = store.tables["deployKeys"] ?? [];

            expect(token).toMatch(/^production:/u);
            expect(rows).toHaveLength(1);
            expect(rows[0]).toMatchObject({ capability: "ingest", hashedKey: await hashDeployKey(token ?? ""), organizationId: "org_1", type: "production" });
            await expect(decryptSecret(ENCRYPTION_KEY, rows[0]?.["encryptedSecret"] as { ciphertext: string; iv: string })).resolves.toBe(token);
            expect(persisted(state, socket)).not.toContain(token);

            // A reconnect reuses the key it minted.
            const again = await handshake(session, state, key, "box_1");

            expect(again.received().find((frame) => frame.type === "config")).toStrictEqual(config);
            expect(store.tables["deployKeys"]).toHaveLength(1);
        });

        it("sends an empty config when the cell has no telemetry configured", async () => {
            const { key, session, state, store } = await configured({ withoutEndpoint: true });
            const socket = await handshake(session, state, key, "box_1");

            expect(socket.received().find((frame) => frame.type === "config")).toStrictEqual({ type: "config" });
            expect(store.tables["deployKeys"]).toStrictEqual([]);
        });

        it("sends it again on the refresh only once it changed — a revoked ingest key is replaced", async () => {
            vi.useFakeTimers({ now: NOW, toFake: ["Date"] });

            try {
                const { key, session, state, store } = await configured({ ingestToken: TOKEN });
                const socket = await handshake(session, state, key, "box_1");
                const configs = (): CloudMessage[] => socket.received().filter((frame) => frame.type === "config");

                // Not due yet, then due but unchanged: nothing more is sent.
                vi.setSystemTime(NOW + TICK_MS);
                await session.alarm();
                vi.setSystemTime(NOW + CONFIG_REFRESH_MS);
                socket.attachment = { ...socket.attachment, seenAt: Date.now() };
                await session.alarm();

                expect(configs()).toHaveLength(1);

                await store.patch("deployKeys", "key_ingest", { revokedAt: NOW });
                vi.setSystemTime(NOW + 2 * CONFIG_REFRESH_MS);
                socket.attachment = { ...socket.attachment, seenAt: Date.now() };
                await session.alarm();

                const latest = configs().at(-1);

                expect(configs()).toHaveLength(2);
                expect(latest).toMatchObject({ telemetry: { endpoint: ENDPOINT }, type: "config" });
                expect(latest?.type === "config" ? latest.telemetry?.token : undefined).not.toBe(TOKEN);
            } finally {
                vi.useRealTimers();
            }
        });

        it("reads a later config push only after the earlier one sent, so the newer config lands last", async () => {
            const { key, session, state, store } = await configured({ ingestToken: TOKEN });
            const socket = await handshake(session, state, key, "box_1");
            const read = store.findMany.bind(store);
            let keyReads = 0;
            let held: (() => void) | undefined;
            let reached: () => void = () => undefined;
            const holding = new Promise<void>((resolve) => {
                reached = resolve;
            });

            // The first push's key read answers with the key as it was, then waits. Copies, as D1
            // answers: the fake's rows are live objects a later patch would change under the read.
            store.findMany = async (table: string, args: unknown) => {
                const fresh = await read(table, args as never);
                const answer = { ...fresh, page: fresh.page.map((row) => structuredClone(row as Record<string, unknown>)) };

                if (table === "deployKeys") {
                    keyReads += 1;

                    if (held === undefined) {
                        await new Promise<void>((resolve) => {
                            held = resolve;
                            reached();
                        });
                    }
                }

                return answer;
            };

            const push = (
                session as unknown as { pushConfig: (database: unknown, boxId: string, now: number, force: boolean) => Promise<void> }
            ).pushConfig.bind(session);
            const earlier = push(store, "box_1", Date.now(), true);

            await holding;
            await store.patch("deployKeys", "key_ingest", { revokedAt: Date.now() });

            const later = push(store, "box_1", Date.now(), true);

            // Drain the microtask queue (the fake store answers on microtasks): an unordered later push
            // would have read its keys by now, while the earlier one still holds its stale answer.
            await new Promise((resolve) => {
                setImmediate(resolve);
            });

            expect(keyReads).toBe(1);

            held?.();
            await Promise.all([earlier, later]);

            const last = socket.received().findLast((frame) => frame.type === "config");

            expect(last?.type === "config" ? last.telemetry?.token : undefined).not.toBe(TOKEN);
        });

        it("leaves the session up, and logs nothing of the key, when the config cannot be resolved", async () => {
            const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);

            try {
                // The stored key was sealed under another master key: decryption fails.
                const { key, session, state } = await configured({ encryptionKey: "1e".repeat(32), ingestToken: TOKEN });
                const socket = await handshake(session, state, key, "box_1");

                expect(socket.received().some((frame) => frame.type === "config")).toBe(false);
                expect(socket.attachment.phase).toBe("ready");
                expect(socket.closedWith).toBeUndefined();
                expect(warn).toHaveBeenCalledWith(expect.stringContaining("could not resolve its config"));
                expect(JSON.stringify(warn.mock.calls)).not.toContain("existing-ingest-secret");
            } finally {
                warn.mockRestore();
            }
        });
    });

    it("accepts only a WebSocket upgrade of a box id over fetch — the rest is RPC", async () => {
        const { session } = await setup();

        await expect(session.fetch(new Request("https://box-session.internal/connect?box=../x", { headers: { upgrade: "websocket" } }))).resolves.toMatchObject(
            {
                status: 400,
            },
        );
        await expect(session.fetch(new Request("https://box-session.internal/dispatch?box=box_1", { method: "POST" }))).resolves.toMatchObject({ status: 426 });
    });
});
