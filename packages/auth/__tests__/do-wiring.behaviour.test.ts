import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { recordRuntimeEnvironment, resetJurisdictionPinState } from "../../../shared/jurisdiction-pin";
import { INTERNAL_SECRET_HEADER } from "../src/auth-do";
import type { AuthNamespaceLike } from "../src/do-wiring";
import { createDoAuthWiring } from "../src/do-wiring";

/**
 * The worker-side wiring for DO-backed auth.
 *
 * This logic used to live in a codegen template string, where it could only ever be
 * typechecked — a wrong header name or a mis-built URL would have compiled and failed
 * in production. These are the assertions that were impossible to write before.
 */

const SECRET = "wiring-internal-secret"; // secret-scanner:allow

/** A namespace double recording the requests its stub receives. */
const createNamespace = (respond: (request: Request) => Response): { names: string[]; namespace: AuthNamespaceLike; requests: Request[] } => {
    const requests: Request[] = [];
    const names: string[] = [];

    return {
        names,
        namespace: {
            get: () => {
                return {
                    fetch: async (request: Request) => {
                        requests.push(request);

                        return respond(request);
                    },
                };
            },
            idFromName: (name: string) => {
                names.push(name);

                return name;
            },
        },
        requests,
    };
};

const ok = (body: unknown): Response => Response.json(body);

describe("createDoAuthWiring", () => {
    describe("authHandler", () => {
        it("forwards an auth route to the object", async () => {
            expect.assertions(2);

            const { namespace, requests } = createNamespace(() => new Response("served"));
            const { authHandler } = createDoAuthWiring({ internalSecret: SECRET, namespace });

            const response = await authHandler(new Request("https://example.test/api/auth/sign-in/email", { method: "POST" }));

            await expect(response?.text()).resolves.toBe("served");
            expect(requests).toHaveLength(1);
        });

        it("matches the base path at a segment boundary, so /api/authorize is not an auth route", async () => {
            expect.assertions(4);

            const { namespace, requests } = createNamespace(() => new Response("served"));
            const { authHandler } = createDoAuthWiring({ internalSecret: SECRET, namespace });

            // A mere string prefix of /api/auth is an app route, not an auth route.
            await expect(authHandler(new Request("https://example.test/api/authorize"))).resolves.toBeUndefined();
            expect(requests).toHaveLength(0);

            // The exact base path and nested routes still forward.
            await expect(authHandler(new Request("https://example.test/api/auth"))).resolves.toBeDefined();
            await expect(authHandler(new Request("https://example.test/api/auth/get-session"))).resolves.toBeDefined();
        });

        it("leaves a non-auth route alone, so the Lunora worker still handles it", async () => {
            expect.assertions(2);

            const { namespace, requests } = createNamespace(() => new Response("served"));
            const { authHandler } = createDoAuthWiring({ internalSecret: SECRET, namespace });

            // Returning a Response here would swallow every request in the app.
            await expect(authHandler(new Request("https://example.test/documents/list"))).resolves.toBeUndefined();
            expect(requests).toHaveLength(0);
        });

        it("forwards only the fixed base path, so a lookalike prefix stays with the app", async () => {
            expect.assertions(2);

            const { namespace } = createNamespace(() => new Response("served"));
            const { authHandler } = createDoAuthWiring({ internalSecret: SECRET, namespace });

            await expect(authHandler(new Request("https://example.test/api/auth/sign-in/email"))).resolves.toBeDefined();
            await expect(authHandler(new Request("https://example.test/api/authorize"))).resolves.toBeUndefined();
        });

        it("reports no response when the namespace binding is absent", async () => {
            expect.assertions(1);

            const { authHandler } = createDoAuthWiring({ internalSecret: SECRET, namespace: undefined });

            // A missing binding must read as "auth not configured", not a TypeError
            // thrown mid-request.
            await expect(authHandler(new Request("https://example.test/api/auth/get-session"))).resolves.toBeUndefined();
        });
    });

    describe("resolveIdentity", () => {
        it("returns the user id the object reports", async () => {
            expect.assertions(1);

            const { namespace } = createNamespace(() => ok({ userId: "user_123" }));
            const { resolveIdentity } = createDoAuthWiring({ internalSecret: SECRET, namespace });

            await expect(resolveIdentity(new Request("https://example.test/documents/list"))).resolves.toStrictEqual({ userId: "user_123" });
        });

        it("sends the secret and forwards the caller's cookie", async () => {
            expect.assertions(3);

            const { namespace, requests } = createNamespace(() => ok({ userId: "user_123" }));
            const { resolveIdentity } = createDoAuthWiring({ internalSecret: SECRET, namespace });

            await resolveIdentity(new Request("https://example.test/documents/list", { headers: { cookie: "better-auth.session_token=abc" } }));

            const [forwarded] = requests;

            // The cookie is what the object needs to identify the session; the secret is
            // what authorises asking. Both, or the route is useless.
            expect(forwarded?.headers.get(INTERNAL_SECRET_HEADER)).toBe(SECRET);
            expect(forwarded?.headers.get("cookie")).toBe("better-auth.session_token=abc");
            expect(new URL(forwarded?.url ?? "").pathname).toBe("/__lunora/auth/session");
        });

        it("treats an anonymous reply as anonymous", async () => {
            expect.assertions(1);

            const { namespace } = createNamespace(() => ok({}));
            const { resolveIdentity } = createDoAuthWiring({ internalSecret: SECRET, namespace });

            await expect(resolveIdentity(new Request("https://example.test/documents/list"))).resolves.toBeNull();
        });

        it("fails closed without a secret, and does not call the object", async () => {
            expect.assertions(2);

            const { namespace, requests } = createNamespace(() => ok({ userId: "user_123" }));
            const { resolveIdentity } = createDoAuthWiring({ internalSecret: undefined, namespace });

            await expect(resolveIdentity(new Request("https://example.test/documents/list"))).resolves.toBeNull();

            // No point spending a round-trip the object is certain to refuse.
            expect(requests).toHaveLength(0);
        });

        it("treats a refusal from the object as anonymous rather than throwing", async () => {
            expect.assertions(1);

            const { namespace } = createNamespace(() => Response.json({ error: "unauthorized" }, { status: 401 }));
            const { resolveIdentity } = createDoAuthWiring({ internalSecret: SECRET, namespace });

            // This runs for every request touching `ctx.auth`; a throw here would 500
            // traffic that has nothing to do with auth.
            await expect(resolveIdentity(new Request("https://example.test/documents/list"))).resolves.toBeNull();
        });

        it("asks only for the declared claims that are each one well-formed name", async () => {
            expect.assertions(1);

            const { namespace, requests } = createNamespace(() => ok({ userId: "u1" }));
            const { resolveIdentity } = createDoAuthWiring({ claims: ["plan", "tier,privateNote", "bad-name"], internalSecret: SECRET, namespace });

            await resolveIdentity(new Request("https://example.test/documents/list"));

            // `"tier,privateNote"` is one malformed entry, not two declared names.
            expect(new URL(requests[0]?.url ?? "").searchParams.get("claims")).toBe("plan");
        });

        it("copies an empty-string claim, as the D1 wiring does", async () => {
            expect.assertions(1);

            const { namespace } = createNamespace(() => ok({ nickname: "", userId: "u1" }));
            const { resolveIdentity } = createDoAuthWiring({ claims: ["nickname"], internalSecret: SECRET, namespace });

            await expect(resolveIdentity(new Request("https://example.test/documents/list"))).resolves.toStrictEqual({ nickname: "", userId: "u1" });
        });

        it("copies a claim named like an inherited Object property", async () => {
            expect.assertions(1);

            const { namespace } = createNamespace(() => ok({ constructor: "acme", toString: "x", userId: "u1" }));
            const { resolveIdentity } = createDoAuthWiring({ claims: ["constructor", "toString"], internalSecret: SECRET, namespace });

            const identity = await resolveIdentity(new Request("https://example.test/documents/list"));

            expect({ ...identity }).toStrictEqual({ constructor: "acme", toString: "x", userId: "u1" });
        });

        it("never overwrites a claim the session already set", async () => {
            expect.assertions(1);

            const { namespace } = createNamespace(() => ok({ role: "user", userId: "u1" }));
            const { resolveIdentity } = createDoAuthWiring({ claims: ["role", "userId"], internalSecret: SECRET, namespace });

            await expect(resolveIdentity(new Request("https://example.test/documents/list"))).resolves.toStrictEqual({ role: "user", userId: "u1" });
        });
    });

    describe("auditReader", () => {
        it("reads entries out of the object", async () => {
            expect.assertions(2);

            const { namespace, requests } = createNamespace(() => ok({ entries: [{ event: "sign-in", outcome: "success", seq: 1, ts: 1 }] }));
            const { auditReader } = createDoAuthWiring({ internalSecret: SECRET, namespace });

            await expect(auditReader.read({ limit: 10 })).resolves.toStrictEqual([{ event: "sign-in", outcome: "success", seq: 1, ts: 1 }]);

            // The options ride in the body, so the object does the filtering rather than
            // the worker over-fetching and trimming.
            await expect(requests[0]?.json()).resolves.toStrictEqual({ limit: 10 });
        });

        it("reads as empty rather than throwing when the object refuses", async () => {
            expect.assertions(1);

            const { namespace } = createNamespace(() => Response.json({ error: "unauthorized" }, { status: 401 }));
            const { auditReader } = createDoAuthWiring({ internalSecret: SECRET, namespace });

            // The studio renders this feed; an unavailable log should be an empty panel,
            // not a 500.
            await expect(auditReader.read({})).resolves.toStrictEqual([]);
        });

        it("reads as empty when no secret is configured", async () => {
            expect.assertions(2);

            const { namespace, requests } = createNamespace(() => ok({ entries: [] }));
            const { auditReader } = createDoAuthWiring({ internalSecret: undefined, namespace });

            await expect(auditReader.read({})).resolves.toStrictEqual([]);
            expect(requests).toHaveLength(0);
        });
    });

    it("addresses the object by name, defaulting to `auth`", async () => {
        expect.assertions(2);

        const first = createNamespace(() => ok({}));
        const second = createNamespace(() => ok({}));

        await createDoAuthWiring({ internalSecret: SECRET, namespace: first.namespace }).resolveIdentity(new Request("https://example.test/x"));
        await createDoAuthWiring({ internalSecret: SECRET, namespace: second.namespace, objectName: "auth-eu" }).resolveIdentity(
            new Request("https://example.test/x"),
        );

        expect(first.names).toStrictEqual(["auth"]);
        expect(second.names).toStrictEqual(["auth-eu"]);
    });

    it("builds the session URL from the request's own origin", async () => {
        expect.assertions(1);

        const { namespace, requests } = createNamespace(() => ok({}));
        const { resolveIdentity } = createDoAuthWiring({ internalSecret: SECRET, namespace });

        await resolveIdentity(new Request("https://tenant.example.test/deep/path?q=1"));

        // A relative URL would throw; a hardcoded origin would break custom domains.
        expect(requests[0]?.url).toBe("https://tenant.example.test/__lunora/auth/session");
    });

    describe("jurisdiction", () => {
        /** A namespace whose unrestricted and pinned views log which one served the call. */
        const createRecording = (): { log: string[]; namespace: AuthNamespaceLike; pinnedTo: string[] } => {
            const log: string[] = [];
            const pinnedTo: string[] = [];
            const view = (label: string): AuthNamespaceLike => {
                return {
                    get: () => {
                        return {
                            fetch: async () => {
                                log.push(label);

                                return ok({ userId: "user_123" });
                            },
                        };
                    },
                    idFromName: (name: string) => name,
                };
            };

            return {
                log,
                namespace: {
                    ...view("UNPINNED"),
                    jurisdiction: (jurisdiction) => {
                        pinnedTo.push(jurisdiction);

                        return view("PINNED");
                    },
                },
                pinnedTo,
            };
        };

        it("routes /api/auth/*, identity resolution, and the audit feed through the pinned namespace", async () => {
            expect.assertions(2);

            const { log, namespace, pinnedTo } = createRecording();
            const wiring = createDoAuthWiring({ internalSecret: SECRET, jurisdiction: "eu", namespace });

            await wiring.authHandler(new Request("https://example.test/api/auth/get-session"));
            await wiring.resolveIdentity(new Request("https://example.test/x"));
            await wiring.auditReader.read({ limit: 1 });

            expect(pinnedTo).toStrictEqual(["eu"]);
            expect(log).toStrictEqual(["PINNED", "PINNED", "PINNED"]);
        });

        it("uses the unrestricted namespace when no jurisdiction is set", async () => {
            expect.assertions(1);

            const { log, namespace } = createRecording();

            await createDoAuthWiring({ internalSecret: SECRET, namespace }).resolveIdentity(new Request("https://example.test/x"));

            expect(log).toStrictEqual(["UNPINNED"]);
        });

        it("accepts a real Durable Object namespace binding without a cast", () => {
            expect.assertions(1);

            // Type-level: codegen's `.auth({ namespace })` selector returns `env.AUTH`,
            // so a projection a real binding cannot satisfy forces every app to cast.
            const accepts = (binding: DurableObjectNamespace): AuthNamespaceLike => binding;

            expect(accepts).toBeTypeOf("function");
        });

        it("fails closed when the namespace cannot express the jurisdiction", () => {
            expect.assertions(1);

            const { namespace } = createNamespace(() => ok({}));

            expect(() => createDoAuthWiring({ internalSecret: SECRET, jurisdiction: "eu", namespace })).toThrow('does not support jurisdiction("eu")');
        });

        describe("when the local runtime cannot pin", () => {
            const WORKERD_ERROR = "Jurisdiction restrictions are not implemented in workerd.";
            let warn: ReturnType<typeof vi.spyOn>;

            beforeEach(() => {
                resetJurisdictionPinState();
                warn = vi.spyOn(console, "warn").mockImplementation(() => {});
            });

            afterEach(() => {
                warn.mockRestore();
                resetJurisdictionPinState();
            });

            const localRuntime = (): AuthNamespaceLike => {
                return {
                    ...createNamespace(() => ok({})).namespace,
                    jurisdiction: () => {
                        throw new Error(WORKERD_ERROR);
                    },
                };
            };

            it("uses the un-pinned object in development, and offers no copy-and-purge onto itself", () => {
                expect.assertions(3);

                recordRuntimeEnvironment({ WORKER_ENV: "development" });

                const wiring = createDoAuthWiring({ internalSecret: SECRET, jurisdiction: "eu", namespace: localRuntime() });

                expect(wiring.jurisdictionMove).toBeUndefined();
                expect(wiring.dataPort).toBeDefined();
                expect(warn).toHaveBeenCalledTimes(1);
            });

            it("still offers the move when the pin is real, in development as anywhere", () => {
                expect.assertions(1);

                recordRuntimeEnvironment({ WORKER_ENV: "development" });

                const pinned = createNamespace(() => ok({})).namespace;
                const { namespace } = createNamespace(() => ok({}));
                const wiring = createDoAuthWiring({ internalSecret: SECRET, jurisdiction: "eu", namespace: { ...namespace, jurisdiction: () => pinned } });

                expect(wiring.jurisdictionMove).toBeDefined();
            });

            it("propagates the error when the worker is deployed", () => {
                expect.assertions(1);

                recordRuntimeEnvironment({ WORKER_ENV: "production" });

                expect(() => createDoAuthWiring({ internalSecret: SECRET, jurisdiction: "eu", namespace: localRuntime() })).toThrow(WORKERD_ERROR);
            });
        });
    });
});
