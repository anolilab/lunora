import { describe, expect, it } from "vitest";

import { createSocketHost } from "../src/cloudflare-host";

/**
 * The Cloudflare socket host's identity and ownership rules.
 *
 * **The runtime socket IS the `SocketHandle`.** A wrapper would still work, but it splits identity:
 * `webSocketMessage`/`webSocketClose` hand back the transport socket, so a per-socket `WeakMap` memo keyed
 * on the wrapper would diverge from one keyed on the socket.
 */

/** A `DurableObjectState` double whose live socket set the test controls. */
const stateWith = (live: object[]) => {
    const tags = new Map<object, string[]>();

    return {
        acceptWebSocket(socket: object, socketTags?: string[]) {
            tags.set(socket, socketTags ?? []);
            live.push(socket);
        },
        getTags: (socket: object) => tags.get(socket) ?? [],
        // A FRESH array each call, the way workerd behaves.
        getWebSockets: (tag?: string) => (tag === undefined ? [...live] : live.filter((s) => (tags.get(s) ?? []).includes(tag))),
    };
};

describe("createSocketHost socket identity", () => {
    it("hands back the transport socket itself, not a wrapper", () => {
        expect.assertions(3);

        const live: object[] = [];
        const host = createSocketHost(stateWith(live) as never);
        const socket = {};

        const handle = host.accept(socket);

        // All three routes to a socket must yield the SAME object. A wrapper
        // satisfies the `SocketHandle` type while failing every one of these, so
        // this is the assertion that keeps it out.
        expect(handle).toBe(socket);
        expect(host.getSockets()[0]).toBe(socket);
        expect(host.handleFor(socket)).toBe(socket);
    });

    it("keeps a socket's id stable across calls and across a wake", () => {
        expect.assertions(2);

        const live: object[] = [];
        const state = stateWith(live);
        const host = createSocketHost(state as never);
        const socket = {};

        const handle = host.accept(socket);
        const id = host.idFor(handle);

        expect(host.idFor(handle)).toBe(id);

        // A fresh host is the hibernation wake: new isolate, no in-memory state.
        // The id survives because it was minted into a durable accept-time tag,
        // which is what lets a rehydrated socket find its subscription again.
        expect(createSocketHost(state as never).idFor(handle)).toBe(id);
    });
});

describe("createSocketHost getSockets", () => {
    it("reads through to the runtime's live set", () => {
        expect.assertions(3);

        const live: object[] = [];
        const host = createSocketHost(stateWith(live) as never);

        host.accept({});
        host.accept({});

        expect(host.getSockets()).toHaveLength(2);

        // The runtime drops a closed socket from its own array. With no memo in
        // front of it there is no staleness to invalidate — including the swap
        // case (one closes, one opens) that a length-keyed memo got wrong.
        live.pop();

        expect(host.getSockets()).toHaveLength(1);

        host.accept({});

        expect(host.getSockets()).toHaveLength(2);
    });

    it("returns exactly the sockets carrying a tag", () => {
        expect.assertions(3);

        const live: object[] = [];
        const host = createSocketHost(stateWith(live) as never);

        const a = host.accept({}, undefined, ["room-a"]);
        const b = host.accept({}, undefined, ["room-b"]);

        // Asserted by IDENTITY, not by count: both tags hold exactly one socket,
        // so a host that crossed them returns the right LENGTH and the wrong
        // SOCKET — a fan-out delivering room-a's frame to room-b.
        expect(host.getSockets("room-a")).toStrictEqual([a]);
        expect(host.getSockets("room-b")).toStrictEqual([b]);
        expect(host.getSockets()).toHaveLength(2);
    });
});

describe("createSocketHost handleFor ownership", () => {
    it("resolves a socket accepted before this wake without scanning the socket set", () => {
        expect.assertions(3);

        const live: object[] = [];
        const base = stateWith(live);
        let scans = 0;
        const state = {
            ...base,
            getWebSockets: (tag?: string) => {
                scans += 1;

                return base.getWebSockets(tag);
            },
        };

        const accepted = {};

        // Accept through one host, then resolve through a FRESH one. That is the
        // hibernation wake: a new isolate and a socket the runtime hands straight
        // to `webSocketMessage`.
        createSocketHost(state as never).accept(accepted);

        const afterWake = createSocketHost(state as never);

        scans = 0;

        expect(afterWake.handleFor(accepted)).toBe(accepted);
        // Answering a question about ONE socket must not materialize and walk the
        // whole socket array — `webSocketMessage` asks it once per socket per wake.
        expect(scans).toBe(0);

        // A socket this host never accepted is still refused. Now that the handle
        // and the socket are one object, refusing is the only thing standing
        // between a foreign socket and being treated as a subscriber.
        expect(afterWake.handleFor({})).toBeUndefined();
    });

    it("scans at most once for a socket that is not ours", () => {
        expect.assertions(3);

        const live: object[] = [];
        const base = stateWith(live);
        let scans = 0;
        const state = {
            ...base,
            getWebSockets: (tag?: string) => {
                scans += 1;

                return base.getWebSockets(tag);
            },
        };
        const host = createSocketHost(state as never);

        host.accept({});

        const stranger = {};

        scans = 0;

        // The runtime can hand back a socket this host never accepted — a whisper
        // sender in another pool, a relay peer. Concluding "not mine" costs a full
        // scan, so repeating it per frame is the expensive direction to get wrong.
        expect(host.handleFor(stranger)).toBeUndefined();
        expect(host.handleFor(stranger)).toBeUndefined();
        expect(scans).toBe(1);
    });

    it("lets a later accept win over a cached negative", () => {
        expect.assertions(2);

        const live: object[] = [];
        const host = createSocketHost(stateWith(live) as never);
        const socket = {};

        expect(host.handleFor(socket)).toBeUndefined();

        // `accept` records a fallback id, which `handleFor` consults BEFORE the
        // negative set — so the stale "not ours" can never shadow it.
        host.accept(socket);

        expect(host.handleFor(socket)).toBe(socket);
    });

    it("does not let an id lookup launder a foreign socket into ownership", () => {
        expect.assertions(3);

        const live: object[] = [];
        const host = createSocketHost(stateWith(live) as never);
        const stranger = {};

        expect(host.handleFor(stranger)).toBeUndefined();

        // `idFor` mints a fallback id for any socket. If that mint were recorded in
        // the same map `handleFor` treats as ownership evidence, this read would
        // silently promote a socket we refused a moment ago — turning a lookup into
        // a grant, for every socket host in the isolate.
        expect(host.idFor(stranger as never)).toBeDefined();
        expect(host.handleFor(stranger)).toBeUndefined();
    });

    it("keeps idFor stable across repeated calls on a socket it never accepted (PLATCF-01)", () => {
        expect.assertions(2);

        // A socket the runtime hands back that this host never accepted — the
        // same "stranger" scenario as ownership, but for identity. `idFor`
        // used to mint a FRESH counter-based id on every call for exactly this
        // case (no id tag, no fallbackIds entry), so two callers holding the
        // same unowned socket disagreed about its identity — three behaviours
        // for one call, per the SocketHost.idFor contract this now honours.
        const live: object[] = [];
        const host = createSocketHost(stateWith(live) as never);
        const stranger = {};

        const first = host.idFor(stranger as never);
        const second = host.idFor(stranger as never);

        expect(second).toBe(first);
        // A DIFFERENT unowned socket must not collide with the first one's id.
        expect(host.idFor({} as never)).not.toBe(first);
    });

    it("answers ownership for a stream of unknown sockets without re-walking per call", () => {
        expect.assertions(23);

        const live: object[] = [];
        let iterations = 0;
        // The runtime's array, instrumented: building the membership set iterates
        // it, so a count of 1 across many lookups is the memo doing its job.
        const instrumented = new Proxy(live, {
            get(target, key, receiver) {
                if (key === Symbol.iterator) {
                    iterations += 1;
                }

                return Reflect.get(target, key, receiver) as unknown;
            },
        });
        const host = createSocketHost({ acceptWebSocket() {}, getWebSockets: () => instrumented } as never);

        // Seeded directly, never through `accept` — the case this fallback exists
        // for, and the only one that reaches it.
        const seeded = {};

        live.push(seeded);

        expect(host.handleFor(seeded)).toBe(seeded);

        // DISTINCT sockets, each seen once. That is the shape `webSocketMessage`
        // actually produces on a fan-out — the sender rotates through a pool, so
        // the negative cache never hits and every frame reaches this path. Walking
        // the socket array here turned a question about ONE socket into
        // O(live sockets) per message.
        for (let index = 0; index < 20; index += 1) {
            expect(host.handleFor({})).toBeUndefined();
        }

        expect(iterations).toBe(1);

        // A socket that joins later still resolves: the length change invalidates
        // the membership memo.
        const joined = {};

        live.push(joined);

        expect(host.handleFor(joined)).toBe(joined);
    });
});
