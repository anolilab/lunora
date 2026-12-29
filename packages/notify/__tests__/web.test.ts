import { afterEach, describe, expect, it, vi } from "vitest";

import { isPushSupported, READY_WAIT_TIMEOUT_MS, subscribeToPush, unsubscribeFromPush } from "../src/web";

/**
 * Encode bytes as base64url — the inverse of `shared/base64.ts`'s `fromBase64Url`,
 * so a VAPID key we build here round-trips to the exact bytes the helper compares
 * against an existing subscription's `applicationServerKey`.
 */
const toBase64Url = (bytes: Uint8Array): string => {
    let binary = "";

    for (const byte of bytes) {
        binary += String.fromCodePoint(byte);
    }

    // base64 pads with at most two `=`; `{1,2}` avoids the unbounded `+` (sonarjs/slow-regex).
    return btoa(binary)
        .replaceAll("+", "-")
        .replaceAll("/", "_")
        .replace(/={1,2}$/u, "");
};

const CURRENT_KEY_BYTES = new Uint8Array([4, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120, 130, 140, 150]);
const OLD_KEY_BYTES = new Uint8Array([4, 99, 98, 97, 96, 95, 94, 93, 92, 91, 90, 89, 88, 87, 86, 85]);
const VAPID_PUBLIC_KEY = toBase64Url(CURRENT_KEY_BYTES);

interface FakeSubscription {
    endpoint: string;
    options: { applicationServerKey: ArrayBuffer | null };
    toJSON: () => unknown;
    unsubscribe: () => Promise<boolean>;
}

const fakeSubscription = (applicationServerKey: ArrayBuffer | null, label: string): FakeSubscription & { unsubscribed: () => boolean } => {
    let unsubscribed = false;

    return {
        endpoint: `https://push.example/${label}`,
        options: { applicationServerKey },
        toJSON: () => {
            return { endpoint: `https://push.example/${label}`, expirationTime: null, keys: { auth: "a", p256dh: "p" } };
        },
        unsubscribe: async () => {
            unsubscribed = true;

            return true;
        },
        unsubscribed: () => unsubscribed,
    };
};

/** Wire the structural browser globals (serviceWorker + PushManager + Notification) `subscribeToPush` reads. */
const installBrowser = (existing: FakeSubscription | null): { subscribeCalls: { applicationServerKey: unknown }[] } => {
    const subscribeCalls: { applicationServerKey: unknown }[] = [];

    const pushManager = {
        getSubscription: async () => existing,
        subscribe: async (subscribeOptions: { applicationServerKey: unknown }) => {
            subscribeCalls.push(subscribeOptions);

            return fakeSubscription(null, "fresh");
        },
    };

    const registration = { pushManager };

    vi.stubGlobal("navigator", { serviceWorker: { getRegistration: async () => registration, ready: Promise.resolve(registration) } });
    vi.stubGlobal("PushManager", () => {});
    vi.stubGlobal("Notification", { requestPermission: async () => "granted" });

    return { subscribeCalls };
};

describe("subscribeToPush — VAPID key rotation", () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it("reuses an existing subscription minted with the current VAPID key", async () => {
        expect.hasAssertions();

        // A fresh copy of the current-key bytes as the stored applicationServerKey.
        const existing = fakeSubscription(new Uint8Array(CURRENT_KEY_BYTES).buffer, "existing");
        const { subscribeCalls } = installBrowser(existing);

        const result = await subscribeToPush({ vapidPublicKey: VAPID_PUBLIC_KEY });

        expect(subscribeCalls).toHaveLength(0);
        expect(existing.unsubscribed()).toBe(false);
        expect(result.subscription).toMatchObject({ endpoint: "https://push.example/existing" });
    });

    it("unsubscribes and re-subscribes when the existing key does not match (post-rotation)", async () => {
        expect.hasAssertions();

        const existing = fakeSubscription(new Uint8Array(OLD_KEY_BYTES).buffer, "existing");
        const { subscribeCalls } = installBrowser(existing);

        const result = await subscribeToPush({ vapidPublicKey: VAPID_PUBLIC_KEY });

        expect(existing.unsubscribed()).toBe(true);
        expect(subscribeCalls).toHaveLength(1);
        expect(result.subscription).toMatchObject({ endpoint: "https://push.example/fresh" });
    });

    it("subscribes fresh when there is no existing subscription", async () => {
        expect.hasAssertions();

        const { subscribeCalls } = installBrowser(null);

        const result = await subscribeToPush({ vapidPublicKey: VAPID_PUBLIC_KEY });

        expect(subscribeCalls).toHaveLength(1);
        expect(result.subscription).toMatchObject({ endpoint: "https://push.example/fresh" });
        expect(result.replacedEndpoint).toBeUndefined();
    });

    it("reports the replaced endpoint so the orphaned server row can be unregistered", async () => {
        expect.hasAssertions();

        // The rotation drops the old browser subscription but mints a NEW
        // endpoint, hence a new `webPushId`, so the old row is never upserted
        // over. `403 VapidPkHashMismatch` is correctly not a "gone" signal, so
        // it is never pruned either — every later broadcast pays a POST and a
        // write for that orphan forever. Handing the old endpoint back is what
        // lets the caller unregister it (`ctx.push.unregister(webPushId(e))`).
        const existing = fakeSubscription(new Uint8Array(OLD_KEY_BYTES).buffer, "existing");

        installBrowser(existing);

        const result = await subscribeToPush({ vapidPublicKey: VAPID_PUBLIC_KEY });

        expect(result.replacedEndpoint).toBe("https://push.example/existing");
        expect(result.subscription).toMatchObject({ endpoint: "https://push.example/fresh" });
    });

    it("reports Web Push as unsupported when `Notification` is missing", async () => {
        expect.hasAssertions();

        // Support detection covered service workers + PushManager but not
        // `Notification`, which `subscribeToPush` then calls unguarded — so a
        // browser without it got a bare `ReferenceError` instead of the
        // documented "not supported" error.
        installBrowser(null);
        vi.stubGlobal("Notification", undefined);

        expect(isPushSupported()).toBe(false);
        await expect(subscribeToPush({ vapidPublicKey: VAPID_PUBLIC_KEY })).rejects.toThrow(/not supported in this browser/u);
    });
});

describe("subscribeToPush — no service worker registered", () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    /** A page with service-worker support but nothing registered: `ready` never settles. */
    const installUnregistered = (): void => {
        vi.stubGlobal("navigator", { serviceWorker: { getRegistration: async () => undefined, ready: new Promise(() => {}) } });
        vi.stubGlobal("PushManager", () => {});
        vi.stubGlobal("Notification", { requestPermission: async () => "granted" });
    };

    it("rejects instead of hanging on `navigator.serviceWorker.ready`", async () => {
        expect.hasAssertions();

        installUnregistered();

        await expect(subscribeToPush({ vapidPublicKey: VAPID_PUBLIC_KEY })).rejects.toThrow(/no service worker is registered/u);
    });

    it("unsubscribeFromPush resolves false instead of hanging", async () => {
        expect.hasAssertions();

        installUnregistered();

        await expect(unsubscribeFromPush()).resolves.toBe(false);
    });
});

describe("subscribeToPush — existing registration", () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    /** `getRegistration()` hands back a push manager only once its worker is active; `ready` always does. */
    const install = (active: object | null, ready: Promise<unknown>): void => {
        const pushManager = { getSubscription: async () => null, subscribe: async () => fakeSubscription(null, "fresh") };
        const registration = { active, pushManager: active === null ? undefined : pushManager };

        vi.stubGlobal("navigator", {
            serviceWorker: {
                getRegistration: async () => registration,
                ready: ready.then(() => {
                    return { pushManager };
                }),
            },
        });
        vi.stubGlobal("PushManager", () => {});
        vi.stubGlobal("Notification", { requestPermission: async () => "granted" });
    };

    it("uses an active registration directly, without waiting on `ready`", async () => {
        expect.hasAssertions();

        install({}, new Promise(() => {}));

        await expect(subscribeToPush({ vapidPublicKey: VAPID_PUBLIC_KEY })).resolves.toMatchObject({
            subscription: { endpoint: "https://push.example/fresh" },
        });
        await expect(unsubscribeFromPush()).resolves.toBe(false);
    });

    it("waits on `ready` while the registration has no active worker yet", async () => {
        expect.hasAssertions();

        let activate = (): void => {};

        install(
            null,
            new Promise<void>((resolve) => {
                activate = resolve;
            }),
        );

        const pending = subscribeToPush({ vapidPublicKey: VAPID_PUBLIC_KEY });

        activate();

        await expect(pending).resolves.toMatchObject({ subscription: { endpoint: "https://push.example/fresh" } });
    });
});

describe("subscribeToPush / unsubscribeFromPush — registered worker never becomes active", () => {
    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    /**
     * A page where a registration EXISTS but its worker is stuck installing
     * forever: `navigator.serviceWorker.ready` never settles (it also never
     * rejects, per the spec), so without a bound both callers would hang.
     */
    const installStalled = (): void => {
        const registration = { active: null, pushManager: undefined };

        vi.stubGlobal("navigator", {
            serviceWorker: {
                getRegistration: async () => registration,
                ready: new Promise(() => {}),
            },
        });
        vi.stubGlobal("PushManager", () => {});
        vi.stubGlobal("Notification", { requestPermission: async () => "granted" });
    };

    it("subscribeToPush rejects after the bound instead of hanging", async () => {
        expect.hasAssertions();

        vi.useFakeTimers();
        installStalled();

        const pending = subscribeToPush({ vapidPublicKey: VAPID_PUBLIC_KEY });

        // Subscribe to the rejection BEFORE the timers advance, so the bound's
        // rejection is observed rather than flagged as unhandled — same shape as
        // the queue capture suite's abort test.
        await Promise.all([expect(pending).rejects.toThrow(/never became active/u), vi.advanceTimersByTimeAsync(READY_WAIT_TIMEOUT_MS)]);
    });

    it("unsubscribeFromPush resolves false after the bound instead of hanging", async () => {
        expect.hasAssertions();

        vi.useFakeTimers();
        installStalled();

        const pending = unsubscribeFromPush();

        await Promise.all([expect(pending).resolves.toBe(false), vi.advanceTimersByTimeAsync(READY_WAIT_TIMEOUT_MS)]);
    });
});

describe("subscribeToPush — serviceWorkerUrl registration still installing", () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it("subscribes only after the freshly registered worker is activated", async () => {
        expect.hasAssertions();

        const listeners = new Set<() => void>();
        const worker = {
            addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
            removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
            state: "installing",
        };
        let activeAtSubscribe: unknown = "unset";
        const registration: { active: unknown; installing: unknown; pushManager: unknown; waiting: null } = {
            active: null,
            installing: worker,
            pushManager: {
                getSubscription: async () => null,
                subscribe: async () => {
                    activeAtSubscribe = registration.active;

                    return fakeSubscription(null, "fresh");
                },
            },
            waiting: null,
        };

        const requestPermission = vi.fn<() => Promise<string>>(async () => "granted");

        vi.stubGlobal("navigator", { serviceWorker: { register: async () => registration } });
        vi.stubGlobal("PushManager", () => {});
        vi.stubGlobal("Notification", { requestPermission });

        const pending = subscribeToPush({ serviceWorkerUrl: "/sw.js", vapidPublicKey: VAPID_PUBLIC_KEY });

        // Macrotask hop: lets every already-resolved await in subscribeToPush run.
        await new Promise((resolve) => {
            setTimeout(resolve, 0);
        });

        expect(activeAtSubscribe).toBe("unset");
        // Asked while the worker still installs: the click that allows the prompt expires.
        expect(requestPermission).toHaveBeenCalledTimes(1);

        worker.state = "activated";
        registration.active = worker;
        registration.installing = null;

        for (const listener of listeners) {
            listener();
        }

        await pending;

        expect(activeAtSubscribe).toBe(worker);
    });
});

/**
 * The base64url decode helper is private, exercised here through
 * `subscribeToPush`'s key-match reuse path: a subscription minted with key bytes
 * `K` is reused only when `decode(encode(K))` byte-equals `K`, so reuse (no
 * re-subscribe) proves the base64url decode round-tripped for that key. We span
 * every achievable padding length and force the `-`/`_` → `+`/`/` substitution.
 */
describe("subscribeToPush — base64url key decoding (padding lengths + substitution)", () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    /**
     * Build `byteLength` bytes that begin with `0xFB, 0xF0` — the pair whose
     * base64 encoding is `+/…`, i.e. `-_…` in base64url — so every crafted key
     * contains BOTH base64url-only characters and the substitution branch runs.
     */
    const keyBytes = (byteLength: number): Uint8Array => {
        const bytes = new Uint8Array(byteLength);

        bytes[0] = 0xfb;
        bytes[1] = 0xf0;

        for (let index = 2; index < byteLength; index += 1) {
            bytes[index] = (index * 37) % 256;
        }

        return bytes;
    };

    /**
     * Assert that a subscription minted with `bytes` is reused (the decode of its
     * base64url encoding byte-equals the original) — after asserting the encoding
     * has the expected `length % 4` residue and carries the `-`/`_` substitution.
     */
    const expectReuseForKey = async (bytes: Uint8Array, lengthMod4: number): Promise<void> => {
        const encoded = toBase64Url(bytes);

        expect(encoded.length % 4).toBe(lengthMod4);
        expect(encoded).toMatch(/[-_]/u);

        const existing = fakeSubscription(new Uint8Array(bytes).buffer, "existing");
        const { subscribeCalls } = installBrowser(existing);

        const result = await subscribeToPush({ vapidPublicKey: encoded });

        // Reused: the round-trip decode matched, so no new subscription was minted.
        expect(subscribeCalls).toHaveLength(0);
        expect(existing.unsubscribed()).toBe(false);
        expect(result.subscription).toMatchObject({ endpoint: "https://push.example/existing" });
    };

    // base64url strips `=` padding, so the stripped length is only ever
    // `len % 4 ∈ {0, 2, 3}` (padding of 0, 2, 1 chars respectively); `len % 4 === 1`
    // is unreachable for valid base64. One key per achievable residue:

    it("decodes a key with no stripped padding (byteLength % 3 === 0 → len % 4 === 0)", async () => {
        expect.hasAssertions();

        // 15 bytes → base64url length 20 (len % 4 === 0, zero padding added on decode).
        await expectReuseForKey(keyBytes(15), 0);
    });

    it("decodes a key needing two padding chars (byteLength % 3 === 1 → len % 4 === 2)", async () => {
        expect.hasAssertions();

        // 16 bytes → base64url length 22 (len % 4 === 2, two `=` added on decode).
        await expectReuseForKey(keyBytes(16), 2);
    });

    it("decodes a key needing one padding char (byteLength % 3 === 2 → len % 4 === 3)", async () => {
        expect.hasAssertions();

        // 17 bytes → base64url length 23 (len % 4 === 3, one `=` added on decode).
        await expectReuseForKey(keyBytes(17), 3);
    });
});
