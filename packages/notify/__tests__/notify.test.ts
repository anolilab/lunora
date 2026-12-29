import type { Notification, Provider, PushPayload, Receipt } from "@visulima/notification";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createNotify } from "../src/notify";
import { routingPushProvider } from "../src/providers";
import { d1SubscriptionStore } from "../src/subscriptions/d1-store";
import { memorySubscriptionStore } from "../src/subscriptions/memory-store";
import { legacyWebPushId } from "../src/subscriptions/normalize";
import type { NotifyDefinition, PushContent, SubscriptionStore } from "../src/types";
import { fakeD1, FCM_DEAD_TOKEN_ERROR, mockChatProvider, mockEngine, mockFlakyPushProvider, mockPushProvider, mockThrowingPushProvider } from "./helpers";

const baseDefinition = (store: SubscriptionStore, chat = false): NotifyDefinition => {
    return {
        isLunoraNotify: true,
        store: () => store,
        webPush: { vapidPrivateKey: "d", vapidPublicKey: "p", vapidSubject: "mailto:a@b.c" },
        // The engine is injected, so this only has to be a valid chat config.
        ...(chat ? { chat: { slack: {} } } : {}),
    };
};

const setup = (options?: { chat?: boolean; concurrency?: number }) => {
    const store = memorySubscriptionStore();
    const push = mockPushProvider();
    const engine = mockEngine({ chat: options?.chat === true ? mockChatProvider() : undefined, push: push.provider });
    const facade = createNotify(baseDefinition(store, options?.chat), {}, { concurrency: options?.concurrency, engine, silent: true });

    return { ...facade, engine, sends: push.sends, store };
};

const okSub = { endpoint: "https://push.example/ok", keys: { auth: "a", p256dh: "p" } };
const goneSub = { endpoint: "https://push.example/gone", keys: { auth: "a", p256dh: "p" } };
const failSub = { endpoint: "https://push.example/fail", keys: { auth: "a", p256dh: "p" } };

describe("ctx.push lifecycle", () => {
    it("registers and lists subscriptions", async () => {
        expect.hasAssertions();

        const { push } = setup();
        const stored = await push.register({ subscription: okSub, userId: "u1" });

        expect(stored.kind).toBe("web-push");
        await expect(push.list()).resolves.toHaveLength(1);
        await expect(push.list({ userId: "u1" })).resolves.toHaveLength(1);
    });

    it("list strips the delivery secrets (keys / token)", async () => {
        expect.hasAssertions();

        const { push, store } = setup();

        await push.register({ subscription: okSub, userId: "u1" });
        await push.register({ kind: "fcm", token: "device-token-xyz", userId: "u2" });

        for (const surface of [await push.list()]) {
            expect(surface).toHaveLength(2);

            for (const device of surface) {
                // The register() call stored keys/token; the facade must never surface them.
                expect(device).not.toHaveProperty("keys");
                expect(device).not.toHaveProperty("token");
            }

            // The non-secret fields the admin page renders survive the projection.
            expect(surface.find((device) => device.kind === "web-push")).toMatchObject({ endpoint: okSub.endpoint, userId: "u1" });
            expect(surface.find((device) => device.kind === "fcm")).toMatchObject({ kind: "fcm", userId: "u2" });
        }

        // The projection is a facade concern: the raw store row still carries the
        // secrets (only the internal SubscriptionStore, which handlers don't hold,
        // can read them — the broadcast path uses it directly).
        const raw = await store.list();

        expect(raw.find((row) => row.kind === "web-push")?.keys).toStrictEqual({ auth: "a", p256dh: "p" });
        expect(raw.find((row) => row.kind === "fcm")?.token).toBe("device-token-xyz");
    });

    it("send to a registered subscription marks it ok", async () => {
        expect.hasAssertions();

        const { push, sends, store } = setup();
        const stored = await push.register({ subscription: okSub });
        const receipt = await push.send(stored.id, { body: "hi", title: "t" });

        expect(receipt.successful).toBe(true);
        expect(sends).toHaveLength(1);
        expect(sends[0]).toMatchObject({ body: "hi", title: "t" });
        await expect(store.get(stored.id)).resolves.toMatchObject({ lastStatus: "ok" });
    });

    it("prunes a subscription the push service reports as gone", async () => {
        expect.hasAssertions();

        const { push, store } = setup();
        const stored = await push.register({ subscription: goneSub });
        const receipt = await push.send(stored.id, { body: "hi" });

        expect(receipt.successful).toBe(false);
        await expect(store.get(stored.id)).resolves.toBeUndefined();
    });

    it("prunes an FCM device on the UNREGISTERED code FCM reports for it", async () => {
        expect.hasAssertions();

        // `fcm-transport` reads the code from `error.details[].errorCode`; the
        // message it produces (see `FCM_DEAD_TOKEN_ERROR`) carries that code. This is
        // the pruning the README, the docs and `LunoraPush.broadcast`'s JSDoc promise.
        const { push, store } = setup();
        const stored = await push.register({ kind: "fcm", token: "gone-device-token" });
        const receipt = await push.send(stored.id, { body: "hi" });

        expect(receipt.successful).toBe(false);
        expect(receipt.successful ? [] : receipt.errorMessages).toContain(FCM_DEAD_TOKEN_ERROR);
        await expect(store.get(stored.id)).resolves.toBeUndefined();
    });

    it("counts a dead FCM token as pruned, not failed, in a broadcast", async () => {
        expect.hasAssertions();

        const { push } = setup();

        await push.register({ kind: "fcm", token: "gone-device-token" });

        const result = await push.broadcast({ body: "hi" });

        expect(result).toMatchObject({ failed: 0, pruned: 1, sent: 0, total: 1 });
    });

    it("throws sending to an unknown subscription id", async () => {
        expect.hasAssertions();

        const { push } = setup();

        await expect(push.send("nope", { body: "x" })).rejects.toThrow(/no registered subscription/u);
    });

    it("rejects a non-integer or negative ttl with BAD_REQUEST before sending", async () => {
        expect.hasAssertions();

        const { push, sends } = setup();
        const stored = await push.register({ subscription: okSub });

        await expect(push.send(stored.id, { body: "x", ttl: -1 })).rejects.toMatchObject({ code: "BAD_REQUEST" });
        await expect(push.broadcast({ body: "x", ttl: 1.5 })).rejects.toMatchObject({ code: "BAD_REQUEST" });
        expect(sends).toHaveLength(0);
    });

    it("rejects an unknown urgency with BAD_REQUEST before sending", async () => {
        expect.hasAssertions();

        const { push, sends } = setup();
        const stored = await push.register({ subscription: okSub });

        await expect(push.send(stored.id, { body: "x", urgency: "asap" } as unknown as PushContent)).rejects.toMatchObject({ code: "BAD_REQUEST" });
        await expect(push.broadcast({ body: "x", urgency: "asap" } as unknown as PushContent)).rejects.toMatchObject({ code: "BAD_REQUEST" });
        expect(sends).toHaveLength(0);
    });

    it("rejects an oversize payload with PAYLOAD_TOO_LARGE before any provider is contacted", async () => {
        expect.hasAssertions();

        const { push, sends } = setup();
        const stored = await push.register({ subscription: okSub });
        const body = "x".repeat(5000);

        await expect(push.send(stored.id, { body })).rejects.toMatchObject({ code: "PAYLOAD_TOO_LARGE" });
        await expect(push.broadcast({ body })).rejects.toMatchObject({ code: "PAYLOAD_TOO_LARGE" });
        expect(sends).toHaveLength(0);
    });

    it("unregisters the caller's own subscription", async () => {
        expect.hasAssertions();

        const { push, store } = setup();
        const stored = await push.register({ subscription: okSub, userId: "u1" });

        await push.unregister(stored.id, { userId: "u1" });

        await expect(store.get(stored.id)).resolves.toBeUndefined();
    });

    it("refuses to re-own another user's subscription through register (IDOR, the register half)", async () => {
        expect.hasAssertions();

        // The mirror image of the `unregister` guard below: the id is derived from
        // the endpoint, so a caller who can guess or observe a victim's endpoint
        // could re-register it under their own userId with garbage keys — taking the
        // device dark (every later send fails encryption, which is not a gone signal,
        // so it is never pruned either) and handing the attacker `unregister` over it.
        const { push, store } = setup();
        const victim = await push.register({ subscription: okSub, userId: "victim" });

        await expect(push.register({ subscription: { endpoint: okSub.endpoint, keys: { auth: "AAAA", p256dh: "AAAA" } }, userId: "attacker" })).rejects.toThrow(
            /registered to a different user/u,
        );

        await expect(store.get(victim.id)).resolves.toMatchObject({ keys: okSub.keys, userId: "victim" });
    });

    it.each([
        ["memory", () => memorySubscriptionStore()],
        ["d1", () => d1SubscriptionStore(fakeD1())],
    ] as const)("refuses another spelling of an owned endpoint instead of storing a second row (%s)", async (_name, makeStore) => {
        expect.hasAssertions();

        const store = makeStore();
        const { push } = createNotify(baseDefinition(store), {}, { engine: mockEngine({ push: mockPushProvider().provider }), silent: true });
        const victim = await push.register({ subscription: okSub, userId: "victim" });
        const variant = "https://PUSH.EXAMPLE:443/ok";

        expect(new URL(variant).href).toBe(okSub.endpoint);

        await expect(push.register({ subscription: { endpoint: variant, keys: { auth: "AAAA", p256dh: "AAAA" } }, userId: "attacker" })).rejects.toThrow(
            /must be a canonical URL/u,
        );

        const rows = await store.list();

        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ id: victim.id, keys: okSub.keys, userId: "victim" });
    });

    it("lets the same owner re-register (a routine service-worker key refresh)", async () => {
        expect.hasAssertions();

        const { push, store } = setup();
        const first = await push.register({ subscription: okSub, userId: "u1" });

        await push.register({ subscription: { endpoint: okSub.endpoint, keys: { auth: "a2", p256dh: "p2" } }, userId: "u1" });

        await expect(store.get(first.id)).resolves.toMatchObject({ keys: { auth: "a2", p256dh: "p2" }, userId: "u1" });
    });

    it("lets an anonymous row be claimed, but not an owned one un-owned", async () => {
        expect.hasAssertions();

        const { push, store } = setup();
        const anonymous = await push.register({ subscription: okSub });

        // Unowned → claimable: the device signed in.
        await push.register({ subscription: okSub, userId: "u1" });

        await expect(store.get(anonymous.id)).resolves.toMatchObject({ userId: "u1" });

        // Owned → an anonymous register must not strip the owner off it.
        await expect(push.register({ subscription: okSub })).rejects.toThrow(/registered to a different user/u);
        await expect(store.get(anonymous.id)).resolves.toMatchObject({ userId: "u1" });
    });

    it("does not let a register delete another user's legacy-id row", async () => {
        expect.hasAssertions();

        // The legacy (`wp_`) row for the SAME device has a different primary key, so
        // the guarded upsert never touches it — the migration eviction is a separate
        // DELETE, and an unscoped one silenced the victim's device just as well.
        const { push, store } = setup();
        const legacyId = legacyWebPushId(okSub.endpoint);

        await store.put({
            createdAt: 1,
            endpoint: okSub.endpoint,
            id: legacyId,
            keys: okSub.keys,
            kind: "web-push",
            lastSeenAt: 1,
            revision: 0,
            userId: "victim",
        });

        await push.register({ subscription: okSub, userId: "attacker" });

        await expect(store.get(legacyId)).resolves.toMatchObject({ userId: "victim" });
    });

    it("leaves another user's subscription in place (IDOR: the id is a caller-controlled key)", async () => {
        expect.hasAssertions();

        // A subscription id is `webPushId(endpoint)` — derived from a value the
        // client supplies as `replacedEndpoint` after a VAPID rotation. Deleting
        // by id alone let any caller who could guess or observe another user's
        // endpoint silence that device (CWE-639).
        const { push, store } = setup();
        const victim = await push.register({ subscription: okSub, userId: "victim" });

        await push.unregister(victim.id, { userId: "attacker" });

        await expect(store.get(victim.id)).resolves.toMatchObject({ userId: "victim" });
    });

    it("keeps an owned row and an anonymous row apart", async () => {
        expect.hasAssertions();

        // `undefined` and `null` are the same anonymous bucket (that is how the
        // store's own `userId` filter reads them), and an anonymous caller must
        // not reach a row someone signed in registered.
        const { push, store } = setup();
        const owned = await push.register({ subscription: okSub, userId: "u1" });
        const anonymous = await push.register({ subscription: goneSub });

        await push.unregister(owned.id, { userId: undefined });

        await expect(store.get(owned.id)).resolves.toMatchObject({ userId: "u1" });

        await push.unregister(anonymous.id, { userId: null });

        await expect(store.get(anonymous.id)).resolves.toBeUndefined();
    });

    // A read-then-write `unregister` (a `get` that checks the owner, then a
    // `delete` that acts on it) can have the row replaced in between: the check
    // passes for the caller and the removal lands on whoever re-registered.
    //
    // There is no way to stage that interleave against the fixed code, and that
    // IS the fix — the window has no interior to schedule into. So this pins the
    // two halves that make it true: the call reads nothing before writing, and
    // the removal is conditional on the owner the row carries at deletion time.
    // The store below would expose a read if one happened, by re-registering the
    // id to someone else the moment anything calls `get`.
    it("removes nothing by reading first — the owner check IS the delete", async () => {
        expect.hasAssertions();

        const backing = memorySubscriptionStore();
        const gets: string[] = [];
        const owned: [string, string | null][] = [];
        const racing = {
            ...backing,
            deleteOwned: async (id: string, userId: string | null) => {
                owned.push([id, userId]);

                return backing.deleteOwned(id, userId);
            },
            get: async (id: string) => {
                gets.push(id);

                const current = await backing.get(id);

                if (current !== undefined) {
                    await backing.put({ ...current, userId: "second-owner" });
                }

                return current;
            },
        };

        const providerMock = mockPushProvider();
        const { push } = createNotify(baseDefinition(racing), {}, { engine: mockEngine({ push: providerMock.provider }), silent: true });
        const stored = await push.register({ subscription: okSub, userId: "first-owner" });

        gets.length = 0;

        await push.unregister(stored.id, { userId: "first-owner" });

        // Nothing was read, so nothing could go stale between the check and the
        // removal — the store was asked one owner-scoped question.
        expect(gets).toStrictEqual([]);
        expect(owned).toStrictEqual([[stored.id, "first-owner"]]);
        await expect(backing.get(stored.id)).resolves.toBeUndefined();
    });

    it("is a silent no-op for an id that was never registered", async () => {
        expect.hasAssertions();

        // Same answer, and the same absence of a write, as a row owned by
        // someone else — so the call cannot be used to probe which endpoints
        // exist.
        const { push } = setup();

        await expect(push.unregister("nope", { userId: "u1" })).resolves.toBeUndefined();
    });
});

describe("ctx.push.broadcast", () => {
    it("fans out, counts outcomes and prunes gone subscriptions", async () => {
        expect.hasAssertions();

        const { push, store } = setup();
        await push.register({ subscription: okSub });
        await push.register({ subscription: goneSub });
        await push.register({ subscription: failSub });

        const result = await push.broadcast({ body: "broadcast", title: "News" });

        expect(result.total).toBe(3);
        expect(result.sent).toBe(1);
        expect(result.pruned).toBe(1);
        expect(result.failed).toBe(1);

        // gone pruned, ok + failed remain
        await expect(store.list()).resolves.toHaveLength(2);
    });

    it("spends exactly one POST on a permanently gone subscription", async () => {
        expect.hasAssertions();

        // A 410 is the facade's cue to DELETE the row. Retrying it three more times
        // POSTs to an endpoint that is definitionally dead — four requests and the
        // full backoff per device, on every broadcast, for as long as the device
        // stays registered (which, before FCM pruning worked, was forever).
        const { push, sends } = setup();

        await push.register({ subscription: goneSub });
        await push.broadcast({ body: "hi" });

        expect(sends).toHaveLength(1);
    });

    it("keeps delivering — and keeps other channels alive — when several devices are dead", async () => {
        expect.hasAssertions();

        // Two dead devices used to be enough: the engine-wide breaker counted their
        // retry attempts, opened after five consecutive failures, and then answered
        // `Circuit open` for EVERY channel in the isolate for 30 s. The second dead
        // device's own result became `Circuit open` too — not a gone signal, so it
        // survived the prune and did it all again next time.
        const { notify, push } = setup({ chat: true, concurrency: 1 });

        for (const index of [1, 2, 3]) {
            // eslint-disable-next-line no-await-in-loop -- registration order fixes the broadcast order this assertion depends on
            await push.register({ subscription: { endpoint: `https://push.example/gone-${index.toString()}`, keys: { auth: "a", p256dh: "p" } } });
        }

        await push.register({ subscription: okSub });

        const result = await push.broadcast({ body: "hi" });

        expect(result).toMatchObject({ failed: 0, pruned: 3, sent: 1, total: 4 });
        await expect(notify.chat({ text: "still up" })).resolves.toMatchObject({ successful: true });
    });

    it("still opens a circuit for a provider that is genuinely failing, and only that provider", async () => {
        expect.hasAssertions();

        // The breaker must keep doing its job for real outages — five consecutive
        // TRANSIENT failures still shed load — while a sibling channel is untouched.
        const { notify, push, sends } = setup({ chat: true, concurrency: 1 });

        for (const index of [1, 2, 3, 4, 5, 6]) {
            // eslint-disable-next-line no-await-in-loop -- registration order fixes the broadcast order this assertion depends on
            await push.register({ subscription: { endpoint: `https://push.example/fail-${index.toString()}`, keys: { auth: "a", p256dh: "p" } } });
        }

        const result = await push.broadcast({ body: "hi" }, { limit: 6 });

        expect(result.failed).toBe(6);
        // 5 devices × 4 attempts trips the breaker; the 6th never reaches the provider.
        expect(sends.length).toBeLessThan(24);
        await expect(notify.chat({ text: "still up" })).resolves.toMatchObject({ successful: true });
    });

    it("respects a userId filter", async () => {
        expect.hasAssertions();

        const { push, sends } = setup();
        await push.register({ subscription: okSub, userId: "u1" });
        await push.register({ subscription: { endpoint: "https://push.example/ok2", keys: { auth: "a", p256dh: "p" } }, userId: "u2" });

        const result = await push.broadcast({ body: "hi" }, { userId: "u1" });

        expect(result.total).toBe(1);
        expect(sends).toHaveLength(1);
    });
});

describe("ctx.push.broadcast pagination (plan 222 / NOTIFY-01)", () => {
    const pageSize = 5;

    const setupPaged = () => {
        const store = memorySubscriptionStore();
        const push = mockPushProvider();
        const engine = mockEngine({ push: push.provider });
        const facade = createNotify(baseDefinition(store), {}, { broadcastPageSize: pageSize, engine, silent: true });

        return { ...facade, engine, sends: push.sends, store };
    };

    // Regression: `broadcastPageSize` lived ONLY on `createNotify`'s third
    // argument, and the sole production call is codegen's fixed `{ log, metrics }`
    // — so `ctx.push.broadcast` was pinned at 250 per round trip forever, while
    // `SubscriptionFilter.limit`'s own docs pointed at this knob as the way to
    // size pages. It is settable on `defineNotify` now, which apps can reach.
    it("takes broadcastPageSize from the defineNotify definition", async () => {
        expect.hasAssertions();

        const store = memorySubscriptionStore();
        const provider = mockPushProvider();
        const { push } = createNotify(
            { ...baseDefinition(store), broadcastPageSize: 2 },
            {},
            { engine: mockEngine({ push: provider.provider }), silent: true },
        );

        for (let index = 0; index < 5; index += 1) {
            // eslint-disable-next-line no-await-in-loop -- sequential registration in a test
            await push.register({ subscription: { endpoint: `https://push.example/def/${index.toString()}`, keys: { auth: "a", p256dh: "p" } } });
        }

        const page = await push.broadcastPage({ body: "bulk", title: "t" });

        // One page is the definition's 2, not the 250 default.
        expect(page.result.total).toBe(2);
        expect(page.nextCursor).toBeDefined();
    });

    it("a broadcast over pageSize + 10 fakes visits every one across >= 2 pages", async () => {
        expect.hasAssertions();

        const { push, store } = setupPaged();
        const total = pageSize + 10;

        for (let index = 0; index < total; index += 1) {
            // eslint-disable-next-line no-await-in-loop -- sequential registration in a test
            await push.register({ subscription: { endpoint: `https://push.example/bulk/${index.toString()}`, keys: { auth: "a", p256dh: "p" } } });
        }

        const listSpy = vi.spyOn(store, "list");
        const result = await push.broadcast({ body: "bulk", title: "t" });

        expect(result.total).toBe(total);
        expect(result.sent).toBe(total);
        // A single page (pageSize=5) could never cover `total`=15 fakes — proves
        // the walk spanned multiple pages, not one big unbounded list().
        expect(listSpy.mock.calls.length).toBeGreaterThanOrEqual(3);
    });

    it("broadcast({ limit }) caps the CUMULATIVE audience across pages, not per page", async () => {
        expect.hasAssertions();

        const { push, store } = setupPaged();
        const total = pageSize + 10; // audience bigger than the cap, spanning multiple pages
        const limit = pageSize + 2; // bigger than one page, so the walk must still span >= 2 pages

        for (let index = 0; index < total; index += 1) {
            // eslint-disable-next-line no-await-in-loop -- sequential registration in a test
            await push.register({ subscription: { endpoint: `https://push.example/cap/${index.toString()}`, keys: { auth: "a", p256dh: "p" } } });
        }

        const result = await push.broadcast({ body: "capped", title: "t" }, { limit });

        // Reaches EXACTLY `limit` subscriptions overall — not `limit` PER PAGE
        // (which would deliver to the whole `total` audience across pages).
        expect(result.total).toBe(limit);
        expect(result.sent).toBe(limit);

        const ids = result.outcomes.map((outcome) => outcome.id);

        expect(new Set(ids).size).toBe(limit);

        // The rest of the audience was registered but never delivered to.
        await expect(store.list()).resolves.toHaveLength(total);
    });

    it("broadcastPage returns one bounded page plus a resumable nextCursor", async () => {
        expect.hasAssertions();

        const { push } = setupPaged();

        for (let index = 0; index < pageSize + 2; index += 1) {
            // eslint-disable-next-line no-await-in-loop -- sequential registration in a test
            await push.register({ subscription: { endpoint: `https://push.example/page/${index.toString()}`, keys: { auth: "a", p256dh: "p" } } });
        }

        const first = await push.broadcastPage({ body: "p1" });

        expect(first.result.total).toBe(pageSize);
        expect(first.nextCursor).toBeDefined();

        const second = await push.broadcastPage({ body: "p2" }, { after: first.nextCursor });

        expect(second.result.total).toBe(2);
        expect(second.nextCursor).toBeUndefined();

        // No overlap between the two pages' delivered subscription ids.
        const firstIds = new Set(first.result.outcomes.map((outcome) => outcome.id));

        for (const outcome of second.result.outcomes) {
            expect(firstIds.has(outcome.id)).toBe(false);
        }
    });

    it("a job carrying a cursor (job.filter.after) resumes exactly where the previous page left off", async () => {
        expect.hasAssertions();

        const { push } = setupPaged();

        for (let index = 0; index < pageSize + 3; index += 1) {
            // eslint-disable-next-line no-await-in-loop -- sequential registration in a test
            await push.register({ subscription: { endpoint: `https://push.example/resume/${index.toString()}`, keys: { auth: "a", p256dh: "p" } } });
        }

        const firstPage = await push.broadcastPage({ body: "hi" });

        expect(firstPage.nextCursor).toBeDefined();

        // Simulate a queue job carrying the cursor forward (see `runPushBroadcastPage`).
        const resumed = await push.broadcastPage({ body: "hi" }, { after: firstPage.nextCursor });

        expect(resumed.result.total).toBe(3);
        expect(resumed.nextCursor).toBeUndefined();
    });

    it("a store that ignores `after` (unpaged fallback) terminates and never double-delivers", async () => {
        expect.hasAssertions();

        const backing = memorySubscriptionStore();
        // A non-cursoring store: `list` always returns the same (from-the-top)
        // window regardless of `filter.after` — the documented fallback case.
        // `broadcastPage`'s defensive re-filter is what has to keep this correct.
        const nonCursoringStore = {
            ...backing,
            list: (filter?: Parameters<typeof backing.list>[0]) => backing.list({ kind: filter?.kind, limit: filter?.limit, userId: filter?.userId }),
        };

        const providerMock = mockPushProvider();
        const { push } = createNotify(
            baseDefinition(nonCursoringStore),
            {},
            { broadcastPageSize: pageSize, engine: mockEngine({ push: providerMock.provider }), silent: true },
        );

        const total = pageSize + 10;

        for (let index = 0; index < total; index += 1) {
            // eslint-disable-next-line no-await-in-loop -- sequential registration in a test
            await push.register({ subscription: { endpoint: `https://push.example/nocursor/${index.toString()}`, keys: { auth: "a", p256dh: "p" } } });
        }

        // Must resolve (not hang/loop forever) — the real assertion is that the
        // promise settles at all within the test's timeout.
        const result = await push.broadcast({ body: "hi" });

        // A non-cursoring store can't be trusted to deliver the FULL matched
        // audience (see `SubscriptionFilter.after`'s documented fallback limit),
        // but it must never double-deliver: every delivered id is distinct, and
        // it can't exceed the registered total.
        const ids = result.outcomes.map((outcome) => outcome.id);

        expect(new Set(ids).size).toBe(ids.length);
        expect(result.total).toBeGreaterThan(0);
        expect(result.total).toBeLessThanOrEqual(total);
    });
});

describe("ctx.push.broadcast zero/negative limit (plan 279)", () => {
    it("broadcast({ limit: 0 }) delivers to nobody and returns the all-zero aggregate", async () => {
        expect.hasAssertions();

        const { push, sends } = setup();

        await push.register({ subscription: okSub });
        await push.register({ subscription: { endpoint: "https://push.example/ok2", keys: { auth: "a", p256dh: "p" } } });

        const result = await push.broadcast({ body: "zero", title: "t" }, { limit: 0 });

        expect(sends).toHaveLength(0);
        expect(result).toStrictEqual({ failed: 0, outcomes: [], pruned: 0, sent: 0, total: 0 });
    });

    it("broadcast({ limit: -5 }) behaves the same as limit: 0 (negative limits deliver to nobody)", async () => {
        expect.hasAssertions();

        const { push, sends } = setup();

        await push.register({ subscription: okSub });

        const result = await push.broadcast({ body: "negative", title: "t" }, { limit: -5 });

        expect(sends).toHaveLength(0);
        expect(result).toStrictEqual({ failed: 0, outcomes: [], pruned: 0, sent: 0, total: 0 });
    });

    it("broadcastPage({ limit: 0 }) delivers nothing and returns no nextCursor", async () => {
        expect.hasAssertions();

        const { push, sends } = setup();

        await push.register({ subscription: okSub });

        const page = await push.broadcastPage({ body: "zero-page", title: "t" }, { limit: 0 });

        expect(sends).toHaveLength(0);
        expect(page.nextCursor).toBeUndefined();
        expect(page.result).toStrictEqual({ failed: 0, outcomes: [], pruned: 0, sent: 0, total: 0 });
    });

    it("a zero-limit broadcast does NOT emit the no-subscriptions-matched skip metric", async () => {
        expect.hasAssertions();

        const store = memorySubscriptionStore();
        const pushProvider = mockPushProvider();
        const engine = mockEngine({ push: pushProvider.provider });
        const metrics = { count: vi.fn() };
        const { push } = createNotify(baseDefinition(store), {}, { engine, metrics, silent: true });

        // A matching subscription exists — the walk is skipped because the
        // caller asked for nobody, NOT because nothing matched the filter.
        await push.register({ subscription: okSub });

        const result = await push.broadcast({ body: "zero", title: "t" }, { limit: 0 });

        expect(result.total).toBe(0);
        expect(metrics.count).not.toHaveBeenCalledWith("notify.skipped", 1, { channel: "push", reason: "no-subscriptions-matched" });
    });

    it("broadcast({ limit: 1 }) still delivers exactly one recipient (the boundary above zero)", async () => {
        expect.hasAssertions();

        const { push, sends } = setup();

        await push.register({ subscription: okSub });
        await push.register({ subscription: { endpoint: "https://push.example/ok2", keys: { auth: "a", p256dh: "p" } } });

        const result = await push.broadcast({ body: "one", title: "t" }, { limit: 1 });

        expect(result.total).toBe(1);
        expect(result.sent).toBe(1);
        expect(sends).toHaveLength(1);
    });
});

describe("ctx.push.broadcast fault-tolerance", () => {
    const webPushSub = (suffix: string) => {
        return { endpoint: `https://push.example/${suffix}`, keys: { auth: "a", p256dh: "p" } };
    };

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it("a throwing recipient does not abort the fan-out — others still deliver", async () => {
        expect.hasAssertions();

        const store = memorySubscriptionStore();
        const throwing = mockThrowingPushProvider();
        const { push } = createNotify(baseDefinition(store), {}, { engine: mockEngine({ push: throwing.provider }), silent: true });

        await push.register({ subscription: webPushSub("ok") });
        await push.register({ subscription: webPushSub("throw") });
        await push.register({ subscription: webPushSub("ok2") });

        const result = await push.broadcast({ body: "b", title: "t" });

        // The one throwing send is a single `failed` outcome; the fan-out completes.
        expect(result.total).toBe(3);
        expect(result.sent).toBe(2);
        expect(result.failed).toBe(1);
        expect(result.pruned).toBe(0);
        expect(result.outcomes.filter((outcome) => outcome.status === "failed")).toHaveLength(1);
    });

    it("degrades a recipient whose channel is not configured to failed — others succeed", async () => {
        expect.hasAssertions();

        // The router re-checks the web-push host over DoH; answer it with a public
        // address so the send does not depend on the network.
        vi.stubGlobal("fetch", async (input: string) => {
            const type = Number(new URL(input).searchParams.get("type"));

            return {
                json: async () => {
                    // eslint-disable-next-line sonarjs/no-hardcoded-ip -- a public IP fixture so the guard passes; no connection is made
                    return { Answer: type === 1 ? [{ data: "93.184.216.34", type: 1 }] : [] };
                },
                ok: true,
            } as unknown as Response;
        });

        const store = memorySubscriptionStore();
        // Only the web-push channel is wired; an FCM target hits the router's throw.
        const engine = mockEngine({ push: routingPushProvider({ webPush: mockPushProvider().provider }) });
        const { push } = createNotify(baseDefinition(store), {}, { engine, silent: true });

        await push.register({ subscription: webPushSub("ok") });
        await push.register({ kind: "fcm", token: "device-token-xyz" });

        const result = await push.broadcast({ body: "b" });

        expect(result.total).toBe(2);
        expect(result.sent).toBe(1);
        expect(result.failed).toBe(1);

        const failed = result.outcomes.find((outcome) => outcome.status === "failed");

        expect(failed?.error).toContain("`fcm` channel is configured");
    });

    it("a failing store write during broadcast does not abort the fan-out", async () => {
        expect.hasAssertions();

        // The delivery succeeds but the follow-up `markStatus` UPDATE throws — a
        // transient store error must not reject the fan-out or the accepted send.
        const store = d1SubscriptionStore(fakeD1({ failOn: "UPDATE" }));
        const provider = mockPushProvider();
        const { push } = createNotify(baseDefinition(store), {}, { engine: mockEngine({ push: provider.provider }), silent: true });

        await push.register({ subscription: webPushSub("ok") });

        const result = await push.broadcast({ body: "b" });

        expect(result.total).toBe(1);
        expect(result.sent).toBe(1);
        expect(result.failed).toBe(0);
    });
});

describe("broadcast batches status writes per page", () => {
    const sub = (suffix: string) => {
        return { endpoint: `https://push.example/${suffix}`, keys: { auth: "a", p256dh: "p" } };
    };

    const setupD1 = (overrides: { batch?: () => Promise<unknown> } = {}) => {
        const inner = fakeD1();
        const prepared: string[] = [];
        const batches: unknown[][] = [];
        const sqlOf = new WeakMap<object, string>();
        const database = {
            batch: async (statements: Parameters<typeof inner.batch>[0]) => {
                // The schema DDL travels as one batch of its own; `batches` is the outcome writes under test.
                if (statements.every((statement) => sqlOf.get(statement)?.startsWith("CREATE"))) {
                    return inner.batch(statements);
                }

                batches.push(statements);

                return overrides.batch === undefined ? inner.batch(statements) : overrides.batch();
            },
            prepare: (sql: string) => {
                prepared.push(sql);

                const statement = inner.prepare(sql);

                sqlOf.set(statement, sql);

                return statement;
            },
        };
        const store = d1SubscriptionStore(database);
        const { push } = createNotify(baseDefinition(store), {}, { engine: mockEngine({ push: mockPushProvider().provider }), silent: true });

        return { batches, prepared, push, store };
    };

    it("groups every failure sharing an error text into one update", async () => {
        expect.hasAssertions();

        const { batches, push, store } = setupD1();

        await Promise.all(["a", "b", "c"].map(async (suffix) => push.register({ subscription: sub(suffix) })));

        const registered = await store.list();
        const [first, second, third] = registered.map((row) => row.id);

        await store.applyOutcomes?.({
            failed: [
                { error: "503", id: first as string },
                { error: "410", id: second as string },
                { error: "503", id: third as string },
            ],
            gone: [],
            ok: [],
        });

        const rows = await store.list();

        expect(batches.at(-1)).toHaveLength(2);
        expect(rows.map((row) => [row.id, row.lastStatus, row.lastError])).toStrictEqual([
            [first, "failed", "503"],
            [second, "failed", "410"],
            [third, "failed", "503"],
        ]);
    });

    it("writes a 250-subscription page in at most 3 batched statements, never per row", async () => {
        expect.hasAssertions();

        const { batches, prepared, push, store } = setupD1();

        await Promise.all(Array.from({ length: 250 }, async (_, index) => push.register({ subscription: sub(`ok-${index.toString().padStart(3, "0")}`) })));

        const result = await push.broadcast({ body: "b" });

        expect(result.sent).toBe(250);
        expect(batches).toHaveLength(1);
        expect(batches[0]?.length).toBeLessThanOrEqual(3);
        expect(prepared.filter((sql) => sql.startsWith("UPDATE") && sql.includes("WHERE id = ?1"))).toHaveLength(0);

        const rows = await store.list();

        expect(rows.every((row) => row.lastStatus === "ok")).toBe(true);
    });

    it("deletes gone ids and stores failed errors", async () => {
        expect.hasAssertions();

        const { push, store } = setupD1();

        await push.register({ subscription: sub("ok-1") });
        await push.register({ subscription: sub("gone-1") });
        await push.register({ subscription: sub("fail-1") });

        const result = await push.broadcast({ body: "b" });

        expect(result.pruned).toBe(1);

        const rows = await store.list();

        expect(rows).toHaveLength(2);
        expect(rows.find((row) => row.endpoint?.includes("fail-1"))).toMatchObject({ lastError: expect.stringContaining("503"), lastStatus: "failed" });
        expect(rows.find((row) => row.endpoint?.includes("ok-1"))?.lastStatus).toBe("ok");
    });

    it("reports a gone delivery whose row was refreshed as preserved rather than pruned", async () => {
        expect.assertions(4);

        const inner = memorySubscriptionStore();
        const store: SubscriptionStore = { ...inner, applyOutcomes: undefined, deleteIfUnchanged: async () => false };
        const pushProvider = mockPushProvider();
        const { push } = createNotify(baseDefinition(store), {}, { engine: mockEngine({ push: pushProvider.provider }), silent: true });

        await push.register({ subscription: goneSub });

        const result = await push.broadcast({ body: "hi" });

        expect(result.pruned).toBe(0);
        expect(result.outcomes).toHaveLength(1);
        expect(result.outcomes[0]).toMatchObject({ status: "gone" });
        await expect(store.list()).resolves.toHaveLength(1);
    });

    it("falls back to per-id calls when the store has no applyOutcomes", async () => {
        expect.hasAssertions();

        const inner = memorySubscriptionStore();
        const markStatus = vi.fn(inner.markStatus);
        const remove = vi.fn(inner.delete);
        const removeUnchanged = vi.fn(inner.deleteIfUnchanged);
        const store: SubscriptionStore = { ...inner, applyOutcomes: undefined, delete: remove, deleteIfUnchanged: removeUnchanged, markStatus };
        const { push } = createNotify(baseDefinition(store), {}, { engine: mockEngine({ push: mockPushProvider().provider }), silent: true });

        await push.register({ subscription: sub("ok-1") });
        await push.register({ subscription: sub("gone-1") });
        await push.register({ subscription: sub("fail-1") });
        await push.broadcast({ body: "b" });

        expect(markStatus).toHaveBeenCalledTimes(2);
        expect(removeUnchanged).toHaveBeenCalledTimes(1);
        expect(remove).not.toHaveBeenCalled();
    });

    it("a rejecting batch does not fail the broadcast", async () => {
        expect.hasAssertions();

        const { push } = setupD1({ batch: () => Promise.reject(new Error("d1 down")) });

        await push.register({ subscription: sub("ok-1") });

        const result = await push.broadcast({ body: "b" });

        expect(result.sent).toBe(1);
        expect(result.failed).toBe(0);
    });
});

describe("ctx.notify multi-channel", () => {
    it("delivers a multi-channel message through the engine", async () => {
        expect.hasAssertions();

        const { notify } = setup({ chat: true });
        const receipts = await notify.send({ chat: { text: "hello" }, push: { body: "b", to: "https://push.example/ok-target" } });

        expect(receipts.every((receipt) => receipt.successful)).toBe(true);
    });

    it("throws when using an unconfigured channel", async () => {
        expect.hasAssertions();

        const { notify } = setup();

        await expect(notify.chat({ text: "x" })).rejects.toThrow(/"chat" channel is not configured/u);
    });

    it("exposes the same push object on ctx.notify.push and ctx.push", () => {
        expect.hasAssertions();

        const { notify, push } = setup();

        expect(notify.push).toBe(push);
    });
});

describe("createNotify per-isolate memoization", () => {
    it("builds the engine once per isolate across repeated createNotify calls", () => {
        expect.hasAssertions();

        // No `options.engine` override, so the real engine is built from the config.
        // A counting `webPush` thunk proves `buildEngine`/provider resolution runs
        // exactly once even though `createNotify` is invoked per (simulated) request.
        let builds = 0;
        const env = {};
        const store = memorySubscriptionStore();
        const definition: NotifyDefinition = {
            isLunoraNotify: true,
            store: () => store,
            webPush: () => {
                builds += 1;

                return { vapidPrivateKey: "d", vapidPublicKey: "p", vapidSubject: "mailto:a@b.c" };
            },
        };

        createNotify(definition, env, { silent: true });
        createNotify(definition, env, { silent: true });
        createNotify(definition, env, { silent: true });

        expect(builds).toBe(1);
    });

    it("reuses one in-memory fallback store so a registration survives across calls", async () => {
        expect.hasAssertions();

        const env = { WORKER_ENV: "development" };
        const definition: NotifyDefinition = { isLunoraNotify: true, webPush: { vapidPrivateKey: "d", vapidPublicKey: "p", vapidSubject: "s" } };

        const first = createNotify(definition, env, { engine: mockEngine({ push: mockPushProvider().provider }), silent: true });

        await first.push.register({ subscription: okSub, userId: "u1" });

        // A second call in the SAME isolate (same definition + env) sees the earlier
        // registration — the fallback store is memoized, not re-created per request.
        const second = createNotify(definition, env, { engine: mockEngine({ push: mockPushProvider().provider }), silent: true });

        await expect(second.push.list()).resolves.toHaveLength(1);
        await expect(second.push.list({ userId: "u1" })).resolves.toHaveLength(1);
    });

    it("warns at most once per isolate when no store is configured", () => {
        expect.hasAssertions();

        const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
        const env = { WORKER_ENV: "development" };
        const push = mockPushProvider();
        const definition: NotifyDefinition = { isLunoraNotify: true, webPush: { vapidPrivateKey: "d", vapidPublicKey: "p", vapidSubject: "s" } };

        createNotify(definition, env, { engine: mockEngine({ push: push.provider }) });
        createNotify(definition, env, { engine: mockEngine({ push: push.provider }) });

        expect(warn).toHaveBeenCalledTimes(1);
        expect(warn).toHaveBeenCalledWith(expect.stringContaining("non-durable in-memory subscription store"));

        warn.mockRestore();
    });

    it("builds without a store outside development, and refuses the first store-backed call", async () => {
        expect.hasAssertions();

        const push = mockPushProvider();
        const definition: NotifyDefinition = { isLunoraNotify: true, webPush: { vapidPrivateKey: "d", vapidPublicKey: "p", vapidSubject: "s" } };
        const build = (env: Record<string, unknown>) => createNotify(definition, env, { engine: mockEngine({ push: push.provider }), silent: true });

        // A handler that never pushes still gets its ctx.
        expect(() => build({})).not.toThrow();

        await expect(build({}).push.list()).rejects.toThrow(/no `store` configured.*d1SubscriptionStore/u);
        await expect(build({ WORKER_ENV: "production" }).push.register({ subscription: okSub, userId: "u1" })).rejects.toThrow(/no `store` configured/u);
        // A leftover dev flag does not outvote a production one.
        await expect(build({ NODE_ENV: "development", WORKER_ENV: "production" }).push.list()).rejects.toThrow(/no `store` configured/u);
        await expect(build({ WORKER_ENV: "development" }).push.list()).resolves.toStrictEqual([]);
    });
});

describe("delivery observability (ctx.log + ctx.metrics)", () => {
    const setupObs = (options?: { chat?: boolean }) => {
        const store = memorySubscriptionStore();
        const push = mockPushProvider();
        const engine = mockEngine({ chat: options?.chat === true ? mockChatProvider() : undefined, push: push.provider });
        const log = { warn: vi.fn() };
        const metrics = { count: vi.fn() };
        const facade = createNotify(baseDefinition(store, options?.chat), {}, { engine, log, metrics, silent: true });

        return { ...facade, log, metrics, sends: push.sends, store };
    };

    it("counts an accepted push send and never logs a warning", async () => {
        expect.hasAssertions();

        const { log, metrics, push } = setupObs();
        const stored = await push.register({ subscription: okSub, userId: "u1" });

        await push.send(stored.id, { body: "hi", title: "t" });

        expect(metrics.count).toHaveBeenCalledWith("notify.send", 1, { channel: "push", provider: "web-push", status: "accepted" });
        expect(log.warn).not.toHaveBeenCalled();
    });

    it("counts a failed push send with status=failed and logs a warning carrying the ids + error", async () => {
        expect.hasAssertions();

        const { log, metrics, push } = setupObs();
        const stored = await push.register({ subscription: failSub, userId: "u2" });

        await push.send(stored.id, { body: "hi" });

        expect(metrics.count).toHaveBeenCalledWith("notify.send", 1, { channel: "push", provider: "web-push", status: "failed" });
        expect(log.warn).toHaveBeenCalledWith(
            "notify push delivery failed",
            expect.objectContaining({ channel: "push", status: "failed", subscriptionId: stored.id, userId: "u2" }),
        );
    });

    it("counts a gone push send with status=gone and does not log (expected churn)", async () => {
        expect.hasAssertions();

        const { log, metrics, push } = setupObs();
        const stored = await push.register({ subscription: goneSub });

        await push.send(stored.id, { body: "hi" });

        expect(metrics.count).toHaveBeenCalledWith("notify.send", 1, { channel: "push", provider: "web-push", status: "gone" });
        expect(log.warn).not.toHaveBeenCalled();
    });

    it("emits notify.skipped(no-subscriptions-matched) for a broadcast that reaches nobody", async () => {
        expect.hasAssertions();

        const { metrics, push } = setupObs();
        const result = await push.broadcast({ body: "nobody home", title: "t" });

        expect(result.total).toBe(0);
        expect(metrics.count).toHaveBeenCalledWith("notify.skipped", 1, { channel: "push", reason: "no-subscriptions-matched" });
        expect(metrics.count).not.toHaveBeenCalledWith("notify.send", 1, expect.anything());
    });

    it("aggregates broadcast notify.send into one count per status bucket, not per recipient", async () => {
        expect.hasAssertions();

        const { log, metrics, push } = setupObs();
        // 3 accepted, 2 failed, 1 gone — 6 recipients, one kind (web-push).
        for (const suffix of ["ok-1", "ok-2", "ok-3", "fail-1", "fail-2", "gone-1"]) {
            // eslint-disable-next-line no-await-in-loop -- sequential registration in a test
            await push.register({ subscription: { endpoint: `https://push.example/${suffix}`, keys: { auth: "a", p256dh: "p" } } });
        }

        await push.broadcast({ body: "drop", title: "News" });

        // ≤ kinds×3 aggregated counts — here exactly 3 (accepted/failed/gone),
        // NOT one per recipient — with the bucket total as the metric value.
        const sendCalls = metrics.count.mock.calls.filter((call) => call[0] === "notify.send");

        expect(sendCalls).toHaveLength(3);
        expect(metrics.count).toHaveBeenCalledWith("notify.send", 3, { channel: "push", provider: "web-push", status: "accepted" });
        expect(metrics.count).toHaveBeenCalledWith("notify.send", 2, { channel: "push", provider: "web-push", status: "failed" });
        expect(metrics.count).toHaveBeenCalledWith("notify.send", 1, { channel: "push", provider: "web-push", status: "gone" });
        // Failure LOGS stay per-recipient (the 2 failed; gone/accepted don't warn).
        expect(log.warn).toHaveBeenCalledTimes(2);
    });

    it("counts a configured channel send on notify.send with the receipt's provider", async () => {
        expect.hasAssertions();

        const { metrics, notify } = setupObs({ chat: true });

        await notify.chat({ text: "shipped" });

        // Pin the full dimension set — the channel path is where `provider` comes
        // off the receipt (mock-chat's id), exercising observeSend's provider path.
        expect(metrics.count).toHaveBeenCalledWith("notify.send", 1, { channel: "chat", provider: "mock-chat", status: "accepted" });
    });

    it("counts one notify.send per receipt for a multi-channel send, with the unknown fallback", async () => {
        expect.hasAssertions();

        // A fake engine returns receipts directly, including an UNLABELED failure
        // receipt — the only way to reach the `?? "unknown"` fallback, since a real
        // engine receipt always carries channel + provider.
        const receipts: Receipt[] = [
            { channel: "chat", messageId: "m1", provider: "slack", successful: true, timestamp: new Date() },
            { errorMessages: ["boom"], successful: false },
        ];
        const engine = { send: async () => receipts } as unknown as Notification;
        const log = { warn: vi.fn() };
        const metrics = { count: vi.fn() };
        const { notify } = createNotify(baseDefinition(memorySubscriptionStore()), {}, { engine, log, metrics, silent: true });

        const returned = await notify.send({ chat: { text: "hi" } });

        expect(returned).toStrictEqual(receipts);
        expect(metrics.count).toHaveBeenCalledWith("notify.send", 1, { channel: "chat", provider: "slack", status: "accepted" });
        expect(metrics.count).toHaveBeenCalledWith("notify.send", 1, { channel: "unknown", provider: "unknown", status: "failed" });
        expect(log.warn).toHaveBeenCalledWith(
            "notify unknown delivery failed",
            expect.objectContaining({ channel: "unknown", error: "boom", status: "failed" }),
        );
    });

    it("emits notify.skipped(channel-not-configured) and throws when the channel is unwired", async () => {
        expect.hasAssertions();

        const { metrics, notify } = setupObs();

        await expect(notify.inApp({ body: "x" } as never)).rejects.toThrow("not configured");
        expect(metrics.count).toHaveBeenCalledWith("notify.skipped", 1, { channel: "inapp", reason: "channel-not-configured" });
    });

    it("is a no-op when no log/metrics handles are threaded", async () => {
        expect.hasAssertions();

        const store = memorySubscriptionStore();
        const push = mockPushProvider();
        const engine = mockEngine({ push: push.provider });
        const { push: facade } = createNotify(baseDefinition(store), {}, { engine, silent: true });
        const stored = await facade.register({ subscription: okSub });

        // No observability handles → sends still succeed, nothing throws.
        await expect(facade.send(stored.id, { body: "hi" })).resolves.toMatchObject({ successful: true });
    });
});

describe("web Push SSRF-posture warning (unset allowedPushOrigins)", () => {
    const registerFacade = (definitionOverrides: Partial<NotifyDefinition> = {}) => {
        const store = memorySubscriptionStore();
        const push = mockPushProvider();
        const engine = mockEngine({ push: push.provider });
        // Fresh definition/env identity so the per-isolate one-shot guard starts clean;
        // NOT `silent`, so the warning is allowed to fire.
        const { push: facade } = createNotify({ ...baseDefinition(store), ...definitionOverrides }, {}, { engine });

        return facade;
    };

    it("warns exactly once per isolate when a web-push subscription registers without allowedPushOrigins", async () => {
        expect.hasAssertions();

        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

        try {
            const facade = registerFacade();

            await facade.register({ subscription: okSub, userId: "u1" });
            await facade.register({ subscription: goneSub, userId: "u2" });

            const originWarnings = warn.mock.calls.filter(([message]) => typeof message === "string" && message.includes("allowedPushOrigins"));

            expect(originWarnings).toHaveLength(1);
        } finally {
            warn.mockRestore();
        }
    });

    it("does not warn for an FCM registration (no client-controlled endpoint) or when allowedPushOrigins is set", async () => {
        expect.hasAssertions();

        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

        try {
            // FCM tokens carry no endpoint — the origin allowlist doesn't apply.
            await registerFacade().register({ kind: "fcm", token: "device-token-1", userId: "u1" });
            // A configured allowlist is the closed posture — no nudge.
            await registerFacade({ allowedPushOrigins: ["https://push.example"] }).register({ subscription: okSub, userId: "u2" });

            const originWarnings = warn.mock.calls.filter(([message]) => typeof message === "string" && message.includes("allowedPushOrigins"));

            expect(originWarnings).toHaveLength(0);
        } finally {
            warn.mockRestore();
        }
    });
});

describe("web-push send-time DNS-rebinding guard", () => {
    /** Stub Cloudflare DoH so `resolvePrivateAddress` sees `answers` for the A query. */
    const stubDoh = (answers: { data: string; type: number }[]) =>
        vi.stubGlobal("fetch", async (input: string) => {
            const type = Number(new URL(input).searchParams.get("type"));

            return {
                json: async () => {
                    return { Answer: type === 1 ? answers : [] };
                },
                ok: true,
            } as unknown as Response;
        });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    // A public hostname resolving to an internal address passes the register-time
    // STRING classifier; only the resolved-address re-check at send time stops the
    // worker POSTing the payload into the private network.
    it("refuses to POST a payload to an endpoint whose host resolves private", async () => {
        expect.hasAssertions();

        // eslint-disable-next-line sonarjs/no-hardcoded-ip -- link-local fixture asserting the guard classifies it; no connection is made
        stubDoh([{ data: "169.254.169.254", type: 1 }]);

        const inner = mockPushProvider();
        const router = routingPushProvider({ webPush: inner.provider });

        await expect(
            router.send({
                body: "b",
                to: JSON.stringify({ endpoint: "https://169-254-169-254.sslip.io/p/1", keys: { auth: "a", p256dh: "p" } }),
            }),
        ).rejects.toThrow(/resolves to a private\/internal address/);

        // The payload never reached the transport.
        expect(inner.sends).toHaveLength(0);
    });

    it("refuses a host whose lookup answers with no address (SERVFAIL / NXDOMAIN)", async () => {
        expect.hasAssertions();

        // An attacker's nameserver can SERVFAIL the check and answer the sender's
        // resolver a moment later, so "no address" fails closed rather than passing.
        vi.stubGlobal(
            "fetch",
            async () =>
                ({
                    json: async () => {
                        return { Status: 2 };
                    },
                    ok: true,
                }) as unknown as Response,
        );

        const inner = mockPushProvider();
        const router = routingPushProvider({ webPush: inner.provider });

        await expect(
            router.send({ body: "b", to: JSON.stringify({ endpoint: "https://servfail.push.test/p/1", keys: { auth: "a", p256dh: "p" } }) }),
        ).rejects.toThrow(/did not resolve to any address/);
        expect(inner.sends).toHaveLength(0);
    });

    it("refuses a host whose lookup cannot be completed, instead of falling back to the string guard", async () => {
        expect.hasAssertions();

        // The endpoint's own nameserver can stall the check; a failed lookup must
        // not wave the send through.
        vi.stubGlobal("fetch", async () => {
            throw new TypeError("network connection lost");
        });

        const inner = mockPushProvider();
        const router = routingPushProvider({ webPush: inner.provider });

        await expect(
            router.send({ body: "b", to: JSON.stringify({ endpoint: "https://stalled.push.test/p/1", keys: { auth: "a", p256dh: "p" } }) }),
        ).rejects.toThrow(/could not verify where web-push endpoint host "stalled.push.test" resolves/);
        expect(inner.sends).toHaveLength(0);
    });

    it("checks EVERY target of a multi-recipient `to`, not just the first", async () => {
        expect.hasAssertions();

        // `notify.send()` hands a caller-shaped message straight to the engine, so a
        // multi-recipient push `to` reaches this router and the provider POSTs all of
        // them. Guarding only `to[0]` lets every later entry past the one place the
        // rebinding check is enforced.
        vi.stubGlobal("fetch", async (input: string) => {
            const { searchParams } = new URL(input);
            const isRebind = searchParams.get("name") === "169-254-169-254.sslip.io";
            const type = Number(searchParams.get("type"));

            return {
                json: async () => {
                    // eslint-disable-next-line sonarjs/no-hardcoded-ip -- fixtures asserting the guard classifies them; no connection is made
                    return { Answer: type === 1 ? [{ data: isRebind ? "169.254.169.254" : "93.184.216.34", type: 1 }] : [] };
                },
                ok: true,
            } as unknown as Response;
        });

        const inner = mockPushProvider();
        const router = routingPushProvider({ webPush: inner.provider });
        const sub = (host: string) => JSON.stringify({ endpoint: `https://${host}/p`, keys: { auth: "a", p256dh: "p" } });

        await expect(
            // A public first target hides a rebinding second one.
            router.send({ body: "b", to: [sub("push.example"), sub("169-254-169-254.sslip.io")] }),
        ).rejects.toThrow(/resolves to a private\/internal address/);

        expect(inner.sends).toHaveLength(0);
    });

    it("refuses an empty `to` by name instead of blaming an unconfigured channel", async () => {
        expect.hasAssertions();

        // With no targets both routing branches fall through to the FCM one, so a
        // webPush-only app was told it "received an FCM token target but no `fcm`
        // channel is configured" — for a send that named no recipient at all.
        const inner = mockPushProvider();
        const router = routingPushProvider({ webPush: inner.provider });

        await expect(router.send({ body: "b", to: [] })).rejects.toThrow(/no recipients/u);
        expect(inner.sends).toHaveLength(0);
    });

    it("delivers when the host resolves public, and skips the check entirely under allowedPushOrigins", async () => {
        expect.hasAssertions();

        // eslint-disable-next-line sonarjs/no-hardcoded-ip -- public IP fixture so the guard passes
        stubDoh([{ data: "93.184.216.34", type: 1 }]);

        const inner = mockPushProvider();
        const target = JSON.stringify({ endpoint: "https://push.example/ok", keys: { auth: "a", p256dh: "p" } });

        await routingPushProvider({ webPush: inner.provider }).send({ body: "b", to: target });

        expect(inner.sends).toHaveLength(1);

        // With an exact-origin allowlist configured, no DoH round-trip happens at
        // all — the allowlist is the stronger guard and may name an internal host.
        const fetchSpy = vi.spyOn(globalThis, "fetch");

        await routingPushProvider({ allowedPushOrigins: ["https://internal.push"], webPush: inner.provider }).send({
            body: "b",
            to: JSON.stringify({ endpoint: "https://internal.push/x", keys: { auth: "a", p256dh: "p" } }),
        });

        expect(fetchSpy).not.toHaveBeenCalled();
        expect(inner.sends).toHaveLength(2);
    });
});

describe("mixed-kind push routing", () => {
    // `allowedPushOrigins` names the fixture origin so no DoH round-trip happens
    // and routing is the only behavior under test.
    // `retryBaseDelay: 0` keeps the router's in-router group retry instant: these
    // doubles fail on purpose, and the production backoff would spend ~1 s per
    // partial proving something the delay has no bearing on.
    const routerOptions = { allowedPushOrigins: ["https://push.example"], retryBaseDelay: 0 };
    const sub = (path: string) => JSON.stringify({ endpoint: `https://push.example/${path}`, keys: { auth: "a", p256dh: "p" } });

    /** `1 + GROUP_RETRIES` in `providers.ts` — total attempts a partial's failed group gets. */
    const GROUP_ATTEMPTS = 4;

    it("routes each target of a mixed `to` to its own provider", async () => {
        expect.hasAssertions();

        const webPush = mockPushProvider();
        const fcm = mockPushProvider();
        const router = routingPushProvider({ ...routerOptions, fcm: fcm.provider, webPush: webPush.provider });

        const receipt = await router.send({ body: "b", to: [sub("ok"), "device-token-1"] });

        // Each provider sees ONLY its own kind — an FCM token must never reach
        // the Web Push transport (or the reverse).
        expect(webPush.sends).toHaveLength(1);
        expect(webPush.sends[0]?.to).toBe(sub("ok"));
        expect(fcm.sends).toHaveLength(1);
        expect(fcm.sends[0]?.to).toBe("device-token-1");
        expect(receipt.success).toBe(true);
    });

    it("passes a single-kind array through to one provider unchanged", async () => {
        expect.hasAssertions();

        const webPush = mockPushProvider();
        const fcm = mockPushProvider();
        const router = routingPushProvider({ ...routerOptions, fcm: fcm.provider, webPush: webPush.provider });

        await router.send({ body: "b", to: [sub("one"), sub("two")] });
        await router.send({ body: "b", to: ["device-token-1", "device-token-2"] });

        expect(webPush.sends).toHaveLength(1);
        expect(webPush.sends[0]?.to).toStrictEqual([sub("one"), sub("two")]);
        expect(fcm.sends).toHaveLength(1);
        expect(fcm.sends[0]?.to).toStrictEqual(["device-token-1", "device-token-2"]);
    });

    it("carries both groups' message ids when both succeed", async () => {
        expect.hasAssertions();

        const webPush = mockPushProvider();
        const fcm = mockPushProvider();
        const router = routingPushProvider({ ...routerOptions, fcm: fcm.provider, webPush: webPush.provider });

        const receipt = await router.send({ body: "b", to: [sub("ok"), "device-token-1"] });

        // One receipt describes two provider calls: dropping either half's id
        // leaves the caller holding a message id that names half the send.
        expect(receipt.success).toBe(true);
        expect((receipt.data as { messageId: string }).messageId).toBe("mock-1,mock-1");
    });

    it("refuses a mixed send with an unconfigured channel before delivering either half", async () => {
        expect.hasAssertions();

        const webPush = mockPushProvider();
        // No `fcm` channel: the FCM half is undeliverable from the start.
        const router = routingPushProvider({ ...routerOptions, webPush: webPush.provider });

        await expect(router.send({ body: "b", to: [sub("ok"), "device-token-1"] })).rejects.toThrow(/no `fcm` channel is configured/);

        // Both channels are resolved before either send, so the throw leaves
        // nothing delivered — a partial delivery reported as a total failure is
        // the outcome the caller cannot recover from.
        expect(webPush.sends).toHaveLength(0);
    });

    it("still attempts the other group when one transport throws", async () => {
        expect.hasAssertions();

        const webPush = mockThrowingPushProvider();
        const fcm = mockPushProvider();
        const router = routingPushProvider({ ...routerOptions, fcm: fcm.provider, webPush: webPush.provider });

        const receipt = await router.send({ body: "b", to: [sub("throw"), "device-token-1"] });

        // A throwing transport must not cancel the sibling group's send.
        expect(fcm.sends).toHaveLength(1);
        expect(fcm.sends[0]?.to).toBe("device-token-1");
        expect(receipt.success).toBe(false);
    });

    it("keeps both causes when both groups fail", async () => {
        expect.hasAssertions();

        const webPush = mockPushProvider();
        const fcm = mockPushProvider();
        const router = routingPushProvider({ ...routerOptions, fcm: fcm.provider, webPush: webPush.provider });

        const receipt = await router.send({ body: "b", to: [sub("fail"), "fail-token"] });

        expect(receipt.success).toBe(false);
        expect((receipt.error as AggregateError).errors).toHaveLength(2);
    });

    it("does not let a succeeding group mask the other group's failure", async () => {
        expect.hasAssertions();

        const webPush = mockPushProvider();
        const fcm = mockPushProvider();
        const router = routingPushProvider({ ...routerOptions, fcm: fcm.provider, webPush: webPush.provider });

        // The web-push target succeeds; the FCM token fails (mock 503) on every
        // attempt the router gives it.
        const receipt = await router.send({ body: "b", to: [sub("ok"), "fail-token"] });

        expect(webPush.sends).toHaveLength(1);
        expect(fcm.sends).toHaveLength(GROUP_ATTEMPTS);
        expect(receipt.success).toBe(false);
    });

    it("retries only the failed group and reports success when it recovers", async () => {
        expect.hasAssertions();

        const webPush = mockPushProvider();
        // The FCM group 503s once, then delivers.
        const fcm = mockFlakyPushProvider(1);
        const router = routingPushProvider({ ...routerOptions, fcm: fcm.provider, webPush: webPush.provider });

        const receipt = await router.send({ body: "b", to: [sub("ok"), "device-token-1"] });

        // The whole point of retrying INSIDE the router: the narrowed payload for
        // the failed group still exists here, so the group that already delivered
        // is never POSTed a second time.
        expect(webPush.sends).toHaveLength(1);
        expect(webPush.sends[0]?.to).toBe(sub("ok"));
        expect(fcm.sends).toHaveLength(2);
        expect(fcm.sends.map((send) => send.to)).toStrictEqual(["device-token-1", "device-token-1"]);

        // And the receipt describes what ACTUALLY happened: a success naming the
        // delivery the SECOND FCM attempt produced, not the first one's failure.
        expect(receipt.success).toBe(true);
        expect((receipt.data as { messageId: string }).messageId).toBe("mock-1,flaky-2");
    });

    it("stops re-attempting the moment the failed group turns permanently gone", async () => {
        expect.hasAssertions();

        const sends: PushPayload[] = [];
        // Transient first, then the device is unregistered between attempts —
        // which is what makes `shouldRetry` load-bearing and not just a copy of
        // the check made before the first re-attempt.
        const fcm: Provider<unknown, PushPayload> = {
            channel: "push",
            id: "mock-turns-gone",
            initialize: () => undefined,
            isAvailable: () => true,
            send: (group) => {
                sends.push(group);

                return { error: new Error(sends.length === 1 ? "503 transient upstream error" : FCM_DEAD_TOKEN_ERROR), success: false };
            },
        };
        const router = routingPushProvider({ ...routerOptions, fcm, webPush: mockPushProvider().provider });

        const receipt = await router.send({ body: "b", to: [sub("ok"), "device-token-1"] });

        // Two attempts, not the full four: the second answered "gone", and the
        // remaining budget would have been spent on a device already deleted.
        expect(sends).toHaveLength(2);
        expect(receipt.success).toBe(false);
    });

    it("does not retry a failed group whose recipients are permanently gone", async () => {
        expect.hasAssertions();

        const webPush = mockPushProvider();
        const fcm = mockPushProvider();
        const router = routingPushProvider({ ...routerOptions, fcm: fcm.provider, webPush: webPush.provider });

        // `gone-token` answers FCM's real dead-token phrasing. Re-POSTing a device
        // the facade is about to delete buys nothing but subrequests.
        const receipt = await router.send({ body: "b", to: [sub("ok"), "gone-token"] });

        expect(fcm.sends).toHaveLength(1);
        expect(receipt.success).toBe(false);
    });
});

describe("mixed-kind push routing under the resilience middleware", () => {
    // The router is ONE provider to the engine, so the retry middleware re-runs
    // `send` with the WHOLE payload. These drive the real facade, the real router
    // and the real `attachResilience` (through `mockEngine`) because the
    // interaction between the three is the behaviour under test.
    // `retryBaseDelay: 0` keeps the router's in-router group retry instant: these
    // doubles fail on purpose, and the production backoff would spend ~1 s per
    // partial proving something the delay has no bearing on.
    const routerOptions = { allowedPushOrigins: ["https://push.example"], retryBaseDelay: 0 };
    const sub = (path: string) => JSON.stringify({ endpoint: `https://push.example/${path}`, keys: { auth: "a", p256dh: "p" } });

    const mixedSend = (to: ReadonlyArray<string>) => {
        const webPush = mockPushProvider();
        const fcm = mockPushProvider();
        const engine = mockEngine({ push: routingPushProvider({ ...routerOptions, fcm: fcm.provider, webPush: webPush.provider }) });
        const { notify } = createNotify(baseDefinition(memorySubscriptionStore()), {}, { engine, silent: true });

        return { fcm, send: async () => notify.send({ push: { body: "b", to: [...to] } }), webPush };
    };

    it("does not re-send to the group that already delivered when the other fails", async () => {
        expect.hasAssertions();

        // The web-push target is accepted; the FCM token answers a transient 503
        // on every attempt.
        const { fcm, send, webPush } = mixedSend([sub("ok"), "fail-token"]);
        const [receipt] = await send();

        // The failed group is re-attempted; the delivered one is not. Retrying at
        // the ENGINE instead re-POSTs the accepted web-push target, delivering
        // that notification to the device four times over.
        expect(webPush.sends).toHaveLength(1);
        expect(fcm.sends).toHaveLength(4);
        expect(receipt?.successful).toBe(false);

        // Retries exhausted, so this is still a partial, and the caller is told
        // which group still needs it — the same "re-send the narrower set"
        // contract `runRetryIds` offers.
        const errors = receipt?.successful === false ? receipt.errorMessages.join(" ") : "";

        expect(errors).toContain("partially delivered");
        expect(errors).toContain("the fcm group failed");
    });

    it("still retries when BOTH groups fail — there is no delivery to duplicate", async () => {
        expect.hasAssertions();

        const { fcm, send, webPush } = mixedSend([sub("fail"), "fail-token"]);

        await send();

        // The engine's budget: the initial attempt plus three retries.
        expect(webPush.sends).toHaveLength(4);
        expect(fcm.sends).toHaveLength(4);
    });
});

describe("push circuit-breaker scope", () => {
    // The router is ONE provider to the engine, so every push send — web-push,
    // FCM, or mixed — arrives at the breaker under the same provider id. These
    // drive the real facade, router and `attachResilience` because the breaker's
    // key is only observable through all three.
    // `retryBaseDelay: 0` keeps the router's in-router group retry instant: these
    // doubles fail on purpose, and the production backoff would spend ~1 s per
    // partial proving something the delay has no bearing on.
    const routerOptions = { allowedPushOrigins: ["https://push.example"], retryBaseDelay: 0 };
    const sub = (path: string) => JSON.stringify({ endpoint: `https://push.example/${path}`, keys: { auth: "a", p256dh: "p" } });

    /** `CIRCUIT_THRESHOLD` in `providers.ts` — consecutive failures that open a circuit. */
    const THRESHOLD = 5;

    const harness = () => {
        const webPush = mockPushProvider();
        const fcm = mockPushProvider();
        const engine = mockEngine({ push: routingPushProvider({ ...routerOptions, fcm: fcm.provider, webPush: webPush.provider }) });
        const { notify } = createNotify(baseDefinition(memorySubscriptionStore()), {}, { engine, silent: true });

        return { fcm, notify, webPush };
    };

    it("keeps sending to web-push after enough partials have opened FCM's circuit", async () => {
        expect.hasAssertions();

        const { notify, webPush } = harness();

        // Each mixed send delivers to web-push and 503s on FCM — a partial, which
        // the sibling fix refuses to retry, so this is exactly THRESHOLD
        // consecutive failures and no more.
        for (let attempt = 0; attempt < THRESHOLD; attempt += 1) {
            // eslint-disable-next-line no-await-in-loop -- the breaker counts CONSECUTIVE failures; concurrent sends would not be
            await notify.send({ push: { body: "b", to: [sub("ok"), "fail-token"] } });
        }

        const delivered = webPush.sends.length;
        const [receipt] = await notify.send({ push: { body: "b", to: sub("ok") } });

        // FCM is down; web-push has accepted every single send. Shedding it here
        // stops healthy browsers receiving anything at all.
        expect(receipt?.successful).toBe(true);
        expect(webPush.sends).toHaveLength(delivered + 1);
    });

    it("charges a partial to FCM exactly once — the circuit opens on the THRESHOLD'th partial, not before", async () => {
        expect.hasAssertions();

        /** Drive `partials` mixed sends, then report whether an FCM-only send still reaches the provider. */
        const fcmStillReachedAfter = async (partials: number): Promise<boolean> => {
            const { fcm, notify } = harness();

            for (let attempt = 0; attempt < partials; attempt += 1) {
                // eslint-disable-next-line no-await-in-loop -- the breaker counts CONSECUTIVE failures; concurrent sends would not be
                await notify.send({ push: { body: "b", to: [sub("ok"), "fail-token"] } });
            }

            const attempted = fcm.sends.length;

            await notify.send({ push: { body: "b", to: "fail-token" } });

            return fcm.sends.length > attempted;
        };

        // The boundary pins the count from both sides: charging a partial to no
        // transport would never open FCM's circuit, and charging it twice would
        // have opened it on the third partial.
        await expect(fcmStillReachedAfter(THRESHOLD - 1)).resolves.toBe(true);
        await expect(fcmStillReachedAfter(THRESHOLD)).resolves.toBe(false);
    });

    /** Two FCM-only sends: each is retried, so the breaker sees four failures per send. */
    const openFcmCircuit = async (notify: { send: (message: { push: { body: string; to: string } }) => Promise<unknown> }) => {
        for (const attempt of [1, 2]) {
            // eslint-disable-next-line no-await-in-loop -- the breaker counts CONSECUTIVE failures; concurrent sends would not be
            await notify.send({ push: { body: `b${attempt.toString()}`, to: "fail-token" } });
        }
    };

    it("still sheds FCM once FCM is the transport that is down", async () => {
        expect.hasAssertions();

        const { fcm, notify, webPush } = harness();

        await openFcmCircuit(notify);

        const attempted = fcm.sends.length;
        const [shed] = await notify.send({ push: { body: "b", to: "fail-token" } });
        const [browser] = await notify.send({ push: { body: "b", to: sub("ok") } });

        // Shedding is the breaker's job and it still does it: the FCM leg never
        // reaches the provider again. The browser leg was never measured against
        // FCM's circuit and still delivers.
        expect(shed?.successful).toBe(false);
        expect(fcm.sends).toHaveLength(attempted);
        expect(browser?.successful).toBe(true);
        expect(webPush.sends).toHaveLength(1);
    });

    it("delivers a mixed send's web-push leg while FCM's circuit is open", async () => {
        expect.hasAssertions();

        const { notify, webPush } = harness();

        await openFcmCircuit(notify);

        const [receipt] = await notify.send({ push: { body: "b", to: [sub("ok"), "fail-token"] } });

        // A send with one healthy transport is never shed — it has a delivery to
        // make. The open transport's leg is still attempted and still fails, so
        // the fold reports a partial rather than a total failure.
        expect(webPush.sends).toHaveLength(1);
        expect(receipt?.successful).toBe(false);

        const errors = receipt?.successful === false ? receipt.errorMessages.join(" ") : "";

        expect(errors).toContain("partially delivered");
    });
});

describe("push router payload size", () => {
    it("rejects a mixed-kind send before either transport is contacted", async () => {
        expect.hasAssertions();

        const webPush = mockPushProvider();
        const fcm = mockPushProvider();
        const router = routingPushProvider({
            allowedPushOrigins: ["https://push.example.test"],
            fcm: fcm.provider,
            webPush: webPush.provider,
        });
        const webPushTarget = JSON.stringify({ endpoint: "https://push.example.test/p/1", keys: { auth: "a", p256dh: "p" } });

        await expect(router.send({ body: "x".repeat(5000), to: [webPushTarget, "device-token-xyz"] })).rejects.toMatchObject({
            code: "PAYLOAD_TOO_LARGE",
        });
        expect(webPush.sends).toHaveLength(0);
        expect(fcm.sends).toHaveLength(0);
    });
});

describe("ctx.push topics and conditions", () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    const fcmDefinition = (store: SubscriptionStore): NotifyDefinition => {
        return {
            ...baseDefinition(store),
            fcm: { accessToken: "access-token", projectId: "demo-project" },
        };
    };

    it("sends to a topic and returns a success receipt with the FCM message id", async () => {
        expect.hasAssertions();

        const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ name: "projects/demo-project/messages/9" }, { status: 200 }));
        const store = memorySubscriptionStore();
        const { push } = createNotify(fcmDefinition(store), {}, { engine: mockEngine({ push: mockPushProvider().provider }), silent: true });

        await expect(push.sendToTopic("news", { body: "Breaking", title: "News" })).resolves.toMatchObject({
            messageId: "projects/demo-project/messages/9",
            successful: true,
        });

        const requestBody = fetchSpy.mock.calls[0]?.[1]?.body;

        const sent = JSON.parse(typeof requestBody === "string" ? requestBody : "{}") as { message: Record<string, unknown> };

        expect(sent.message).toMatchObject({ notification: { body: "Breaking", title: "News" }, topic: "news" });
    });

    it("sends to a topic with no store configured in production, since a topic send needs none", async () => {
        expect.hasAssertions();

        vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ name: "projects/demo-project/messages/9" }, { status: 200 }));

        const definition: NotifyDefinition = { isLunoraNotify: true, fcm: { accessToken: "access-token", projectId: "demo-project" } };
        const { push } = createNotify(definition, { WORKER_ENV: "production" }, { engine: mockEngine({ push: mockPushProvider().provider }), silent: true });

        await expect(push.sendToTopic("news", { body: "x" })).resolves.toMatchObject({ successful: true });
    });

    it("sends to a condition", async () => {
        expect.hasAssertions();

        const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ name: "projects/demo-project/messages/10" }, { status: 200 }));
        const store = memorySubscriptionStore();
        const { push } = createNotify(fcmDefinition(store), {}, { engine: mockEngine({ push: mockPushProvider().provider }), silent: true });

        await expect(push.sendToCondition("'sports' in topics", { body: "Score" })).resolves.toMatchObject({
            messageId: "projects/demo-project/messages/10",
            successful: true,
        });

        const requestBody = fetchSpy.mock.calls[0]?.[1]?.body;

        const sent = JSON.parse(typeof requestBody === "string" ? requestBody : "{}") as { message: Record<string, unknown> };

        expect(sent.message).toMatchObject({ condition: "'sports' in topics" });
    });

    it("forwards per-platform overrides through the real engine on a token send", async () => {
        expect.hasAssertions();

        const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ name: "projects/demo-project/messages/11" }));
        const store = memorySubscriptionStore();
        // No `engine` override: this runs the production engine, router and FCM transport.
        const { push } = createNotify(fcmDefinition(store), {}, { silent: true });
        const stored = await push.register({ kind: "fcm", token: "live-device-token" });

        await expect(
            push.send(stored.id, {
                body: "Match starts now",
                clickAction: "OPEN_MATCH",
                fcmOverrides: { android: { notification: { channel_id: "live-scores" } } },
                title: "Kickoff",
            }),
        ).resolves.toMatchObject({ successful: true });

        const requestBody = fetchSpy.mock.calls[0]?.[1]?.body;
        const sent = JSON.parse(typeof requestBody === "string" ? requestBody : "{}") as { message: Record<string, unknown> };

        expect(sent.message).toMatchObject({
            android: { notification: { channel_id: "live-scores", click_action: "OPEN_MATCH" } },
            notification: { body: "Match starts now", title: "Kickoff" },
            token: "live-device-token",
        });
    });

    it("refuses a topic send when no fcm channel is configured", async () => {
        expect.hasAssertions();

        const store = memorySubscriptionStore();
        const { push } = createNotify(baseDefinition(store), {}, { engine: mockEngine({ push: mockPushProvider().provider }), silent: true });

        await expect(push.sendToTopic("news", { body: "x" })).rejects.toMatchObject({
            code: "INTERNAL",
            message: expect.stringMatching(/need the `fcm` channel/u),
        });
    });

    it("resolves the fcm channel once for both the engine and the topic path", async () => {
        expect.hasAssertions();

        const fcmFactory = vi.fn(() => {
            return { accessToken: "access-token", projectId: "demo-project" };
        });
        const store = memorySubscriptionStore();
        const definition: NotifyDefinition = { ...baseDefinition(store), fcm: fcmFactory };
        const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({ name: "projects/demo-project/messages/12" }));
        // No `engine` override: the production engine and the topic path are both built from this definition.
        const { push } = createNotify(definition, {}, { silent: true });

        await push.sendToTopic("news", { body: "x" });
        await push.sendToTopic("sports", { body: "y" });

        expect(fcmFactory).toHaveBeenCalledTimes(1);
        expect(fetchSpy).toHaveBeenCalledTimes(2);
    });

    it("refuses a blank condition as BAD_REQUEST, before any send is counted", async () => {
        expect.hasAssertions();

        const store = memorySubscriptionStore();
        const { push } = createNotify(fcmDefinition(store), {}, { engine: mockEngine({ push: mockPushProvider().provider }), silent: true });

        await expect(push.sendToCondition("   ", { body: "x" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    });

    it("refuses a malformed topic as BAD_REQUEST, before any request", async () => {
        expect.hasAssertions();

        const fetchSpy = vi.spyOn(globalThis, "fetch");
        const store = memorySubscriptionStore();
        const { push } = createNotify(fcmDefinition(store), {}, { engine: mockEngine({ push: mockPushProvider().provider }), silent: true });

        await expect(push.sendToTopic("/topics/news", { body: "x" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
        expect(fetchSpy).not.toHaveBeenCalled();
    });

    it("does not resolve the FCM factory for an injected engine that never sends to a topic", () => {
        expect.hasAssertions();

        const store = memorySubscriptionStore();
        const definition: NotifyDefinition = {
            ...baseDefinition(store),
            fcm: () => {
                throw new Error("fcm factory failed");
            },
        };

        expect(() => createNotify(definition, {}, { engine: mockEngine({ push: mockPushProvider().provider }), silent: true })).not.toThrow();
    });

    it("does not reject a Web Push send for FCM-only overrides it cannot carry", async () => {
        expect.hasAssertions();

        const store = memorySubscriptionStore();
        const { push } = createNotify(baseDefinition(store), {}, { engine: mockEngine({ push: mockPushProvider().provider }), silent: true });
        const stored = await push.register({ subscription: okSub });

        await expect(push.send(stored.id, { body: "x", fcmOverrides: { android: { data: { blob: "x".repeat(5000) } } } })).resolves.toMatchObject({
            successful: true,
        });
    });

    it("sends a final FCM refusal once through the production engine, not once per retry layer", async () => {
        expect.hasAssertions();

        const fetchSpy = vi
            .spyOn(globalThis, "fetch")
            .mockImplementation(async () =>
                Response.json({ error: { message: "The registration token is malformed.", status: "INVALID_ARGUMENT" } }, { status: 400 }),
            );
        const store = memorySubscriptionStore();
        const { push } = createNotify(fcmDefinition(store), {}, { silent: true });
        const stored = await push.register({ kind: "fcm", token: "malformed-token" });

        const receipt = await push.send(stored.id, { body: "x" });

        expect(receipt.successful).toBe(false);
        expect(fetchSpy).toHaveBeenCalledTimes(1);
    });

    it("does not read the FCM factory for a broadcast through an injected engine", async () => {
        expect.hasAssertions();

        const store = memorySubscriptionStore();
        const definition: NotifyDefinition = {
            ...baseDefinition(store),
            fcm: () => {
                throw new Error("fcm factory failed");
            },
        };
        const { push } = createNotify(definition, {}, { engine: mockEngine({ push: mockPushProvider().provider }), silent: true });

        await expect(push.broadcast({ body: "x" })).resolves.toBeDefined();
    });

    it("accepts a stored subscription object as the send target", async () => {
        expect.hasAssertions();

        const store = memorySubscriptionStore();
        const { push } = createNotify(baseDefinition(store), {}, { engine: mockEngine({ push: mockPushProvider().provider }), silent: true });
        const stored = await push.register({ subscription: okSub });

        await expect(push.send(stored, { body: "x" })).resolves.toMatchObject({ successful: true });
    });

    it("reports a push provider that throws as a failed receipt, not a success", async () => {
        expect.hasAssertions();

        const store = memorySubscriptionStore();
        const { push } = createNotify(baseDefinition(store), {}, { engine: mockEngine({ push: mockThrowingPushProvider().provider }), silent: true });
        const stored = await push.register({ kind: "fcm", token: "throw-device" });

        await expect(push.send(stored.id, { body: "x" })).resolves.toMatchObject({ successful: false });
    });

    it("logs a status that cannot be recorded on a single send", async () => {
        expect.hasAssertions();

        const warn = vi.fn();
        const store = memorySubscriptionStore();
        const failingStore: SubscriptionStore = {
            ...store,
            markStatus: async () => {
                throw new Error("disk full");
            },
        };
        const { push } = createNotify(
            baseDefinition(failingStore),
            {},
            { engine: mockEngine({ push: mockPushProvider().provider }), log: { warn }, silent: true },
        );
        const stored = await push.register({ subscription: okSub });

        await push.send(stored.id, { body: "x" });

        expect(warn).toHaveBeenCalledWith("@lunora/notify: delivery status could not be recorded", expect.objectContaining({ error: "disk full" }));
    });

    it("logs a page of statuses that cannot be recorded on a broadcast", async () => {
        expect.hasAssertions();

        const warn = vi.fn();
        const store = memorySubscriptionStore();
        const failingStore: SubscriptionStore = {
            ...store,
            applyOutcomes: async () => {
                throw new Error("disk full");
            },
        };
        const { push } = createNotify(
            baseDefinition(failingStore),
            {},
            { engine: mockEngine({ push: mockPushProvider().provider }), log: { warn }, silent: true },
        );
        await push.register({ subscription: okSub });

        await push.broadcast({ body: "x" });

        expect(warn).toHaveBeenCalledWith("@lunora/notify: page delivery statuses could not be recorded", expect.objectContaining({ error: "disk full" }));
    });

    it("logs a failed channel receipt from a multi-channel send", async () => {
        expect.hasAssertions();

        const warn = vi.fn();
        const alwaysFails: Provider<unknown, PushPayload> = {
            channel: "push",
            id: "always-fails",
            initialize: () => undefined,
            isAvailable: () => true,
            send: () => {
                return { error: new Error("upstream refused"), success: false };
            },
        };
        const store = memorySubscriptionStore();
        const { notify } = createNotify(baseDefinition(store), {}, { engine: mockEngine({ push: alwaysFails }), log: { warn }, silent: true });

        const receipts = await notify.send({ push: { body: "x", to: "device-1" } });

        expect(receipts.length).toBeGreaterThan(0);
        expect(receipts.every((receipt) => !receipt.successful)).toBe(true);
        expect(warn).toHaveBeenCalledWith("notify push delivery failed", expect.objectContaining({ channel: "push" }));
    });

    it("maps a topic transport rejection to INTERNAL and keeps the FCM detail out of the classification", async () => {
        expect.hasAssertions();

        vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
            Response.json({ error: { message: "bad topic", status: "INVALID_ARGUMENT" } }, { status: 400 }),
        );
        const store = memorySubscriptionStore();
        const { push } = createNotify(fcmDefinition(store), {}, { silent: true });

        await expect(push.sendToTopic("news", { body: "x" })).rejects.toMatchObject({ code: "INTERNAL" });
    });

    it("sends a broadcast through the FCM channel when no engine is injected", async () => {
        expect.hasAssertions();

        const store = memorySubscriptionStore();
        const { push } = createNotify(fcmDefinition(store), {}, { silent: true });

        await expect(push.broadcast({ body: "x" })).resolves.toBeDefined();
    });

    it("opens the FCM circuit on repeated 401s, so later sends stop reaching FCM", async () => {
        expect.hasAssertions();

        const fetchSpy = vi
            .spyOn(globalThis, "fetch")
            .mockImplementation(async () => Response.json({ error: { message: "credentials revoked", status: "UNAUTHENTICATED" } }, { status: 401 }));
        const store = memorySubscriptionStore();
        const { push } = createNotify(fcmDefinition(store), {}, { silent: true });

        for (let index = 0; index < 6; index += 1) {
            // eslint-disable-next-line no-await-in-loop -- sends are sequential so the circuit sees each failure in order
            const stored = await push.register({ kind: "fcm", token: `device-${String(index)}` });

            // eslint-disable-next-line no-await-in-loop -- see above
            await push.send(stored.id, { body: "x" });
        }

        expect(fetchSpy).toHaveBeenCalledTimes(5);
    });

    it("does not open the FCM circuit on per-request 400s", async () => {
        expect.hasAssertions();

        const fetchSpy = vi
            .spyOn(globalThis, "fetch")
            .mockImplementation(async () => Response.json({ error: { message: "bad request", status: "INVALID_ARGUMENT" } }, { status: 400 }));
        const store = memorySubscriptionStore();
        const { push } = createNotify(fcmDefinition(store), {}, { silent: true });

        for (let index = 0; index < 6; index += 1) {
            // eslint-disable-next-line no-await-in-loop -- sends are sequential so each failure is seen in order
            const stored = await push.register({ kind: "fcm", token: `bad-${String(index)}` });

            // eslint-disable-next-line no-await-in-loop -- see above
            await push.send(stored.id, { body: "x" });
        }

        expect(fetchSpy).toHaveBeenCalledTimes(6);
    });

    it("refuses an invalid TTL before reading the subscription store", async () => {
        expect.hasAssertions();

        const store = memorySubscriptionStore();
        const get = vi.spyOn(store, "get");
        const { push } = createNotify(baseDefinition(store), {}, { engine: mockEngine({ push: mockPushProvider().provider }), silent: true });

        await expect(push.send("missing-id", { body: "x", ttl: -1 })).rejects.toMatchObject({ code: "BAD_REQUEST" });
        expect(get).not.toHaveBeenCalled();
    });

    it("does not re-send an FCM send whose 2xx reply carries no message name", async () => {
        expect.hasAssertions();

        const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({}, { status: 200 }));
        const store = memorySubscriptionStore();
        const { push } = createNotify(fcmDefinition(store), {}, { silent: true });
        const stored = await push.register({ kind: "fcm", token: "accepted-device" });

        await push.send(stored.id, { body: "x" });

        expect(fetchSpy).toHaveBeenCalledTimes(1);
    });

    it("does not re-send an FCM refusal whose oversized body could not be read", async () => {
        expect.hasAssertions();

        const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("x".repeat(70 * 1024), { status: 400 }));
        const store = memorySubscriptionStore();
        const { push } = createNotify(fcmDefinition(store), {}, { silent: true });
        const stored = await push.register({ kind: "fcm", token: "oversized-device" });

        await push.send(stored.id, { body: "x" });

        expect(fetchSpy).toHaveBeenCalledTimes(1);
    });

    it("does not open the FCM circuit on a token's SENDER_ID_MISMATCH", async () => {
        expect.hasAssertions();

        const fetchSpy = vi
            .spyOn(globalThis, "fetch")
            .mockImplementation(async () =>
                Response.json(
                    { error: { details: [{ errorCode: "SENDER_ID_MISMATCH" }], message: "token belongs to another sender", status: "PERMISSION_DENIED" } },
                    { status: 403 },
                ),
            );
        const store = memorySubscriptionStore();
        const { push } = createNotify(fcmDefinition(store), {}, { silent: true });

        for (let index = 0; index < 6; index += 1) {
            // eslint-disable-next-line no-await-in-loop -- sends are sequential so the circuit sees each failure in order
            const stored = await push.register({ kind: "fcm", token: `other-sender-${String(index)}` });

            // eslint-disable-next-line no-await-in-loop -- see above
            await push.send(stored.id, { body: "x" });
        }

        expect(fetchSpy).toHaveBeenCalledTimes(6);
    });

    it("prunes a device the production engine reports as UNREGISTERED", async () => {
        expect.hasAssertions();

        vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
            Response.json(
                { error: { details: [{ errorCode: "UNREGISTERED" }], message: "Requested entity was not found.", status: "NOT_FOUND" } },
                { status: 404 },
            ),
        );
        const store = memorySubscriptionStore();
        const { push } = createNotify(fcmDefinition(store), {}, { silent: true });
        const stored = await push.register({ kind: "fcm", token: "uninstalled-device" });

        await push.send(stored.id, { body: "x" });

        await expect(store.get(stored.id)).resolves.toBeUndefined();
    });

    it("does not fail a send because its logger throws", async () => {
        expect.hasAssertions();

        const alwaysFails: Provider<unknown, PushPayload> = {
            channel: "push",
            id: "always-fails-logged",
            initialize: () => undefined,
            isAvailable: () => true,
            send: () => {
                return { error: new Error("upstream refused"), success: false };
            },
        };
        const store = memorySubscriptionStore();
        const log = {
            warn: () => {
                throw new Error("logger is down");
            },
        };
        const { notify } = createNotify(baseDefinition(store), {}, { engine: mockEngine({ push: alwaysFails }), log, silent: true });

        await expect(notify.send({ push: { body: "x", to: "device-1" } })).resolves.toHaveLength(1);
    });

    it("opens the FCM circuit on a bare 404 NOT_FOUND, which a wrong project id also produces", async () => {
        expect.hasAssertions();

        const fetchSpy = vi
            .spyOn(globalThis, "fetch")
            .mockImplementation(async () => Response.json({ error: { message: "Requested entity was not found.", status: "NOT_FOUND" } }, { status: 404 }));
        const store = memorySubscriptionStore();
        const { push } = createNotify(fcmDefinition(store), {}, { silent: true });

        for (let index = 0; index < 6; index += 1) {
            // eslint-disable-next-line no-await-in-loop -- sends are sequential so the circuit sees each failure in order
            const stored = await push.register({ kind: "fcm", token: `unknown-project-${String(index)}` });

            // eslint-disable-next-line no-await-in-loop -- see above
            await push.send(stored.id, { body: "x" });
        }

        expect(fetchSpy).toHaveBeenCalledTimes(5);
    });

    it("does not count FCM-only overrides for a broadcast filtered to Web Push", async () => {
        expect.hasAssertions();

        const store = memorySubscriptionStore();
        const { push } = createNotify(fcmDefinition(store), {}, { silent: true });

        await expect(
            push.broadcast({ body: "x", fcmOverrides: { android: { data: { blob: "x".repeat(5000) } } } }, { kind: "web-push" }),
        ).resolves.toBeDefined();
    });

    it("sends a topic even when another channel's factory throws, with an injected engine", async () => {
        expect.hasAssertions();

        const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({ name: "projects/demo-project/messages/70" }));
        const store = memorySubscriptionStore();
        const definition: NotifyDefinition = {
            ...fcmDefinition(store),
            chat: () => {
                throw new Error("chat secrets missing");
            },
        };
        const { push } = createNotify(definition, {}, { engine: mockEngine({ push: mockPushProvider().provider }), silent: true });

        await expect(push.sendToTopic("news", { body: "x" })).resolves.toMatchObject({ successful: true });
        expect(fetchSpy).toHaveBeenCalledTimes(1);
    });
});
