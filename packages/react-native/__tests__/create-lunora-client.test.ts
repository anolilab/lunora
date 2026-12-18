import { LunoraClient } from "@lunora/client";
import { describe, expect, it, vi } from "vitest";

import { encodeBearerProtocol, LUNORA_WS_PROTOCOL } from "../../../shared/ws-bearer-protocol";
import { createLunoraClient, withAuthHeaders, withAuthWebSocket, withoutAmbientCookies } from "../src/create-lunora-client";

const makeFetchSpy = () =>
    vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>((_input, _init) => Promise.resolve(new Response(null, { status: 204 })));

// React Native's `fetch` is backed by the platform HTTP stack, which owns a
// shared persistent cookie jar — the package used to document the opposite. A
// better-auth sign-in leaves `better-auth.session_token` in that jar, the jar
// re-attaches it to later requests, and the runtime's CSRF guard then 403s every
// state-changing RPC because a native request carries no `Origin`.
describe("withoutAmbientCookies", () => {
    it("omits the ambient cookie credential on every request", async () => {
        expect.assertions(1);

        const spy = makeFetchSpy();

        await withoutAmbientCookies(spy)("https://api.example.com/_lunora/rpc", { method: "POST" });

        expect(spy.mock.calls[0]![1]!.credentials).toBe("omit");
    });

    it("overrides an inherited `credentials: include` rather than losing to it", async () => {
        // `@lunora/client` sends `credentials: "include"` on its `get-session`
        // probe, so the wrapper has to win on the key, not merely supply a default.
        expect.assertions(2);

        const spy = makeFetchSpy();

        await withoutAmbientCookies(spy)("https://api.example.com/api/auth/get-session", { credentials: "include", method: "GET" });

        expect(spy.mock.calls[0]![1]!.credentials).toBe("omit");
        expect(spy.mock.calls[0]![1]!.method).toBe("GET");
    });

    // Under `react-native-web` the jar is the browser's, `Origin` IS sent, and the
    // CSRF guard never fires — so a cookie session is a legitimate setup that
    // omitting credentials would silently sign out (`getCurrentUser` deliberately
    // sends `credentials: "include"`).
    // An explicit `fetch` is the documented opt-out from everything derived here.
    // A cookie-forwarding SSR transport passed in deliberately must keep its
    // credentials — and on Node `document` is absent, so the native gate alone
    // would not have spared it.
    it("never wraps a caller-supplied `fetch`, even on a native-looking runtime", async () => {
        expect.assertions(1);

        const spy = makeFetchSpy();
        const client = createLunoraClient({ fetch: spy, url: "https://api.example.com" });

        await client.getCurrentUser().catch(() => undefined);

        // `getCurrentUser`'s own `credentials: "include"` reaches the caller's fetch.
        expect(spy.mock.calls[0]![1]!.credentials).toBe("include");
    });

    it("leaves credentials alone in a browser runtime (react-native-web)", async () => {
        expect.assertions(1);

        const spy = makeFetchSpy();
        const originalFetch = globalThis.fetch;

        globalThis.fetch = spy;
        // A `document` is what tells this bundle it is not on native.
        Object.defineProperty(globalThis, "document", { configurable: true, value: {}, writable: true });

        try {
            const client = createLunoraClient({ url: "https://api.example.com" });

            await client.getCurrentUser().catch(() => undefined);
        } finally {
            globalThis.fetch = originalFetch;
            delete (globalThis as { document?: unknown }).document;
        }

        // `getCurrentUser`'s own `credentials: "include"` survives untouched.
        expect(spy.mock.calls[0]![1]!.credentials).toBe("include");
    });

    it("is wired onto the global `fetch` by `createLunoraClient` with no auth-headers factory", async () => {
        // The bundled Expo apps pass no `getAuthHeaders` — the bearer rides through
        // `setAuthToken` instead — so gating the wrapper on that factory would leave
        // the common setup carrying the jar's cookie into every RPC. Exercises the
        // real default path: no `fetch` option, so the client wraps the global.
        expect.assertions(1);

        const spy = makeFetchSpy();
        const original = globalThis.fetch;

        globalThis.fetch = spy;

        try {
            const client = createLunoraClient({ url: "https://api.example.com" });

            await client.getCurrentUser().catch(() => undefined);
        } finally {
            globalThis.fetch = original;
        }

        expect(spy.mock.calls[0]![1]!.credentials).toBe("omit");
    });
});

describe("withAuthHeaders", () => {
    it("merges the auth headers under the caller's own headers", async () => {
        expect.assertions(3);

        const spy = makeFetchSpy();
        const wrapped = withAuthHeaders(spy, () => {
            return { Cookie: "session=abc", "X-App": "demo" };
        });

        await wrapped("https://api.example.com/rpc", { headers: { "Content-Type": "application/json" } });

        const headers = new Headers(spy.mock.calls[0]![1]!.headers);

        expect(headers.get("cookie")).toBe("session=abc");
        expect(headers.get("x-app")).toBe("demo");
        // The caller's own headers survive alongside the injected auth headers.
        expect(headers.get("content-type")).toBe("application/json");
    });

    it("lets the caller's headers win on a key clash (an explicit bearer beats the factory)", async () => {
        expect.assertions(1);

        const spy = makeFetchSpy();
        const wrapped = withAuthHeaders(spy, () => {
            return { authorization: "Bearer from-factory" }; // secret-scanner:allow -- test fixture, not a real credential
        });

        await wrapped("https://api.example.com/rpc", { headers: { authorization: "Bearer from-caller" } }); // secret-scanner:allow -- test fixture, not a real credential

        expect(new Headers(spy.mock.calls[0]![1]!.headers).get("authorization")).toBe("Bearer from-caller");
    });

    it("passes the request straight through when the factory returns undefined (signed out)", async () => {
        expect.assertions(1);

        const spy = makeFetchSpy();
        const init: RequestInit = { headers: { "Content-Type": "application/json" } };
        const wrapped = withAuthHeaders(spy, () => undefined);

        await wrapped("https://api.example.com/rpc", init);

        // Untouched init object — no wrapping allocation when there's nothing to add.
        expect(spy.mock.calls[0]![1]).toBe(init);
    });

    it("re-reads the factory on every call so a refreshed credential takes effect", async () => {
        expect.assertions(2);

        const spy = makeFetchSpy();
        let cookie = "session=first";
        const wrapped = withAuthHeaders(spy, () => {
            return { Cookie: cookie };
        });

        await wrapped("https://api.example.com/rpc");
        cookie = "session=second";
        await wrapped("https://api.example.com/rpc");

        expect(new Headers(spy.mock.calls[0]![1]!.headers).get("cookie")).toBe("session=first");
        expect(new Headers(spy.mock.calls[1]![1]!.headers).get("cookie")).toBe("session=second");
    });
});

describe("withAuthWebSocket", () => {
    // A fake React Native WebSocket that records its constructor arguments — the
    // real one accepts a third `{ headers }` options argument the browser lacks.
    const makeFakeWebSocket = () => {
        const calls: { options?: unknown; protocols?: string | string[]; url: string | URL }[] = [];

        // eslint-disable-next-line @typescript-eslint/no-extraneous-class -- a recording stub: the constructor's side effect is the whole point
        class FakeWebSocket {
            public constructor(url: string | URL, protocols?: string | string[], options?: unknown) {
                calls.push({ options, protocols, url });
            }
        }

        return { calls, FakeWebSocket: FakeWebSocket as unknown as typeof WebSocket };
    };

    it("injects the current headers onto the upgrade request", () => {
        expect.assertions(3);

        const { calls, FakeWebSocket } = makeFakeWebSocket();
        const Wrapped = withAuthWebSocket(FakeWebSocket, () => {
            return { Cookie: "session=abc" };
        });

        const socket = new Wrapped("wss://api.example.com/_lunora/ws");

        expect(socket).toBeInstanceOf(Wrapped);
        expect(calls[0]!.url).toBe("wss://api.example.com/_lunora/ws");
        expect(calls[0]!.options).toStrictEqual({ headers: { Cookie: "session=abc" } });
    });

    it("passes no options object when signed out", () => {
        expect.assertions(2);

        const { calls, FakeWebSocket } = makeFakeWebSocket();
        const Wrapped = withAuthWebSocket(FakeWebSocket, () => undefined);

        const socket = new Wrapped("wss://api.example.com/_lunora/ws");

        expect(socket).toBeInstanceOf(Wrapped);
        expect(calls[0]!.options).toBeUndefined();
    });

    it("drops the browser bearer subprotocol when the bearer rides Authorization", () => {
        expect.assertions(3);

        const { calls, FakeWebSocket } = makeFakeWebSocket();
        let headers: Record<string, string> | undefined = { Authorization: "Bearer tok" };
        const Wrapped = withAuthWebSocket(FakeWebSocket, () => headers);

        // The handshake stays exactly what it was before the subprotocol existed.
        const native = new Wrapped("wss://api.example.com/_lunora/ws", [LUNORA_WS_PROTOCOL, encodeBearerProtocol("tok")]);

        headers = undefined;

        const headerless = new Wrapped("wss://api.example.com/_lunora/ws", [LUNORA_WS_PROTOCOL, encodeBearerProtocol("tok")]);

        expect([native, headerless].every((socket) => socket instanceof Wrapped)).toBe(true);
        expect(calls[0]!.protocols).toBeUndefined();
        // Without an Authorization header the offer is the socket's only credential, so it stays.
        expect(calls[1]!.protocols).toStrictEqual([LUNORA_WS_PROTOCOL, encodeBearerProtocol("tok")]);
    });

    it("re-reads the factory per socket so a reconnect picks up a new token", () => {
        expect.assertions(4);

        const { calls, FakeWebSocket } = makeFakeWebSocket();
        let cookie = "session=first";
        const Wrapped = withAuthWebSocket(FakeWebSocket, () => {
            return { Cookie: cookie };
        });

        const first = new Wrapped("wss://api.example.com/_lunora/ws");

        cookie = "session=second";

        const second = new Wrapped("wss://api.example.com/_lunora/ws");

        expect(first).toBeInstanceOf(Wrapped);
        expect(second).toBeInstanceOf(Wrapped);
        expect(calls[0]!.options).toStrictEqual({ headers: { Cookie: "session=first" } });
        expect(calls[1]!.options).toStrictEqual({ headers: { Cookie: "session=second" } });
    });
});

describe("createLunoraClient", () => {
    it("constructs a LunoraClient with the given url", () => {
        expect.assertions(2);

        const client = createLunoraClient({ url: "https://api.example.com" });

        expect(client).toBeInstanceOf(LunoraClient);
        expect(client.url).toBe("https://api.example.com");
    });

    it("derives an AsyncStorage persistence adapter from `storage`", () => {
        expect.assertions(1);

        const store = new Map<string, string>();
        const storage = {
            getItem: async (key: string) => store.get(key) ?? null,
            removeItem: async (key: string) => {
                store.delete(key);
            },
            setItem: async (key: string, value: string) => {
                store.set(key, value);
            },
        };

        // A smoke assertion: constructing with `storage` wires persistence without
        // throwing. The adapter itself is covered by @lunora/client's own suite.
        expect(() => createLunoraClient({ storage, url: "https://api.example.com" })).not.toThrow();
    });

    it("honours an explicit `persistence: false` over `storage`, and still wires the query cache", async () => {
        expect.assertions(1);

        const reads: string[] = [];
        const storage = {
            getItem: async (key: string) => {
                reads.push(key);

                return null;
            },
            removeItem: async () => {},
            setItem: async () => {},
        };

        // `storage` backs two independent caches and each has its own opt-out, so
        // turning off the mutation queue leaves query results still written to
        // AsyncStorage. Asserted rather than smoke-tested because the option's
        // docs used to read as though `persistence: false` disabled both.
        const client = createLunoraClient({ persistence: false, storage, url: "https://api.example.com" });

        await new Promise((resolve) => {
            setTimeout(resolve, 0);
        });
        client.close();

        expect(reads).toContain("lunora:query-cache");
    });

    it("derives an AsyncStorage query cache from `storage`", async () => {
        expect.assertions(1);

        const reads: string[] = [];
        const storage = {
            getItem: async (key: string) => {
                reads.push(key);

                return null;
            },
            removeItem: async () => {},
            setItem: async () => {},
        };

        const client = createLunoraClient({ storage, url: "https://api.example.com" });

        // Cache hydration runs on a construction-time microtask; a wired query
        // cache shows up as a read of its storage key.
        await new Promise((resolve) => {
            setTimeout(resolve, 0);
        });
        client.close();

        expect(reads).toContain("lunora:query-cache");
    });

    it("honours an explicit `queryCache: false` over `storage`", async () => {
        expect.assertions(1);

        const reads: string[] = [];
        const storage = {
            getItem: async (key: string) => {
                reads.push(key);

                return null;
            },
            removeItem: async () => {},
            setItem: async () => {},
        };

        const client = createLunoraClient({ queryCache: false, storage, url: "https://api.example.com" });

        await new Promise((resolve) => {
            setTimeout(resolve, 0);
        });
        client.close();

        expect(reads).not.toContain("lunora:query-cache");
    });
});

// The session bearer reaches the live socket as the upgrade's `Authorization`
// header on native, never as `?token=` in the URL (where it lands in logs).
describe("createLunoraClient — socket credential", () => {
    const upgrades: { closed: boolean; options?: unknown; protocols?: string | string[]; url: string }[] = [];

    class RecordingWebSocket {
        public readyState = 0;

        private readonly listeners: unknown[] = [];

        private readonly record: { closed: boolean; options?: unknown; protocols?: string | string[]; url: string };

        public constructor(url: string, protocols?: string | string[], options?: unknown) {
            this.record = { closed: false, options, protocols, url };
            upgrades.push(this.record);
        }

        public addEventListener(_type: string, listener: unknown): void {
            this.listeners.push(listener);
        }

        public close(): void {
            this.readyState = 3;
            this.record.closed = true;
        }
    }

    const withGlobalWebSocket = (run: () => void): void => {
        const original = globalThis.WebSocket;

        upgrades.length = 0;
        globalThis.WebSocket = RecordingWebSocket as unknown as typeof WebSocket;

        try {
            run();
        } finally {
            globalThis.WebSocket = original;
        }
    };

    const ref = { __lunoraRef: "todos:list" };

    it("sends the setAuthToken bearer on the native upgrade header, not in the URL", () => {
        expect.assertions(2);

        withGlobalWebSocket(() => {
            const client = createLunoraClient({ url: "https://api.example.com" });

            client.setAuthToken("tok-a", "tok-a"); // secret-scanner:allow -- test fixture, not a real credential
            client.subscribe(ref, {}, () => undefined);
            client.close();
        });

        expect(upgrades[0]!.options).toStrictEqual({ headers: { Authorization: "Bearer tok-a" } }); // secret-scanner:allow -- test fixture, not a real credential
        expect(upgrades[0]!.url).not.toContain("token=");
    });

    it("closes the anonymous native socket on sign-in, so the next upgrade presents the bearer", () => {
        expect.assertions(1);

        withGlobalWebSocket(() => {
            const client = createLunoraClient({ url: "https://api.example.com" });

            client.subscribe(ref, {}, () => undefined);
            client.setAuthToken("tok-a", "tok-a"); // secret-scanner:allow -- test fixture, not a real credential

            expect(upgrades[0]!.closed).toBe(true);

            client.close();
        });
    });

    it("lets the client's bearer win over a same-named getAuthHeaders key", () => {
        expect.assertions(1);

        withGlobalWebSocket(() => {
            const client = createLunoraClient({
                getAuthHeaders: () => {
                    return { authorization: "Bearer from-factory", "X-App": "demo" }; // secret-scanner:allow -- test fixture, not a real credential
                },
                url: "https://api.example.com",
            });

            client.setAuthToken("tok-a", "tok-a"); // secret-scanner:allow -- test fixture, not a real credential
            client.subscribe(ref, {}, () => undefined);
            client.close();
        });

        expect(upgrades[0]!.options).toStrictEqual({ headers: { Authorization: "Bearer tok-a", "X-App": "demo" } }); // secret-scanner:allow -- test fixture, not a real credential
    });

    it("leaves the browser socket unwrapped under react-native-web", () => {
        expect.assertions(1);

        Object.defineProperty(globalThis, "document", { configurable: true, value: {}, writable: true });

        try {
            withGlobalWebSocket(() => {
                const client = createLunoraClient({ url: "https://api.example.com" });

                client.setAuthToken("tok-a", "tok-a"); // secret-scanner:allow -- test fixture, not a real credential
                client.subscribe(ref, {}, () => undefined);
                client.close();
            });
        } finally {
            delete (globalThis as { document?: unknown }).document;
        }

        // The browser socket takes no headers; the cookie session authenticates it.
        expect(upgrades[0]!.options).toBeUndefined();
    });

    it("keeps the bearer subprotocol under react-native-web even when getAuthHeaders sends Authorization", () => {
        expect.assertions(1);

        Object.defineProperty(globalThis, "document", { configurable: true, value: {}, writable: true });

        try {
            withGlobalWebSocket(() => {
                const client = createLunoraClient({
                    authTokenOnUpgrade: true,
                    getAuthHeaders: () => {
                        return { Authorization: "Bearer tok-a" }; // secret-scanner:allow -- test fixture, not a real credential
                    },
                    url: "https://api.example.com",
                });

                client.setAuthToken("tok-a", "tok-a"); // secret-scanner:allow -- test fixture, not a real credential
                client.subscribe(ref, {}, () => undefined);
                client.close();
            });
        } finally {
            delete (globalThis as { document?: unknown }).document;
        }

        // The browser drops the third constructor argument, so the subprotocol is the socket's only credential.
        expect(upgrades[0]!.protocols).toStrictEqual([LUNORA_WS_PROTOCOL, encodeBearerProtocol("tok-a")]);
    });

    it("keeps the browser socket open on sign-in under react-native-web", () => {
        expect.assertions(1);

        Object.defineProperty(globalThis, "document", { configurable: true, value: {}, writable: true });

        try {
            withGlobalWebSocket(() => {
                const client = createLunoraClient({ url: "https://api.example.com" });

                client.subscribe(ref, {}, () => undefined);
                client.setAuthToken("tok-a", "tok-a"); // secret-scanner:allow -- test fixture, not a real credential

                // The upgrade cannot carry the bearer, so a reconnect would only blank the views.
                expect(upgrades[0]!.closed).toBe(false);

                client.close();
            });
        } finally {
            delete (globalThis as { document?: unknown }).document;
        }
    });
});
