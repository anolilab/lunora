import { describe, expect, it } from "vitest";

import {
    CLOUDFLARE_PLATFORM_ERRORS,
    ERROR_CATALOG,
    ERROR_HINTS,
    findCloudflarePlatformSolution,
    findIssueSolution,
    findSolutionByMessage,
    flattenHint,
    invariant,
    isInternalCode,
    isLunoraError,
    LunoraError,
    raise,
    resolveHint,
    toErrorBody,
    unreachable,
} from "../src";

describe("lunoraError", () => {
    it("fills status/title/hint from the catalog by code", () => {
        expect.assertions(6);

        const error = new LunoraError("NOT_FOUND");

        expect(error).toBeInstanceOf(Error);
        expect(error.code).toBe("NOT_FOUND");
        expect(error.status).toBe(404);
        expect(error.name).toBe("LunoraError");
        // No message given → the code is the message; the title stays separate metadata.
        expect(error.message).toBe("NOT_FOUND");
        expect(error.title).toBe(ERROR_CATALOG.NOT_FOUND.title);
    });

    it("leaves the catalog hint to resolveHint rather than copying it on", () => {
        expect.assertions(3);

        const error = new LunoraError("CONFLICT", "boom");

        expect(error.message).toBe("boom");
        expect(error.hint).toBeUndefined();
        expect(resolveHint(error)).toBe(ERROR_HINTS.CONFLICT);
    });

    it("lets options override status, name, hint, data, docsUrl", () => {
        expect.assertions(5);

        const error = new LunoraError("BAD_REQUEST", "bad", {
            data: { field: "email" },
            docsUrl: "https://lunora.sh/docs/errors",
            hint: "fix it",
            name: "ConflictError",
            status: 418,
        });

        expect(error.status).toBe(418);
        expect(error.name).toBe("ConflictError");
        expect(error.hint).toBe("fix it");
        expect(error.data).toStrictEqual({ field: "email" });
        expect(error.docsUrl).toBe("https://lunora.sh/docs/errors");
    });

    it("accepts a code outside the catalog (status defaults to 500)", () => {
        expect.assertions(2);

        const error = new LunoraError("SOME_PACKAGE_CODE", "custom", { status: 502 });

        expect(error.code).toBe("SOME_PACKAGE_CODE");
        expect(error.status).toBe(502);
    });

    it("rEGRESSION: does not install an own `cause` property when no cause is given", () => {
        expect.assertions(3);

        const error = new LunoraError("NOT_FOUND");

        // ES2022 InstallErrorCause keys off `HasProperty(options, "cause")`, so a
        // bare `{ cause: options.cause }` would install `cause: undefined` on
        // every error and make presence checks spuriously true.
        expect(Object.hasOwn(error, "cause")).toBe(false);
        expect("cause" in error).toBe(false);
        expect(error.cause).toBeUndefined();
    });

    it("rEGRESSION: installs an own `cause` when a cause is provided", () => {
        expect.assertions(2);

        const underlying = new Error("root");
        const error = new LunoraError("INTERNAL", "boom", { cause: underlying });

        expect(Object.hasOwn(error, "cause")).toBe(true);
        expect(error.cause).toBe(underlying);
    });

    it("exposes code/status/hint/data as own enumerable props (so they ride the wire codec)", () => {
        expect.assertions(4);

        const error = new LunoraError("CONFLICT", "boom", { data: { retryAfterMs: 10 } });
        const keys = Object.keys(error);

        expect(keys).toContain("code");
        expect(keys).toContain("status");
        expect(keys).toContain("hint");
        expect(keys).toContain("data");
    });
});

describe("instanceof LunoraError across copies", () => {
    it("matches an error from a second copy of the package", () => {
        expect.assertions(2);

        // Stands in for a duplicate install: a separate class that sets the same global brand.
        class SecondCopyLunoraError extends Error {
            public constructor() {
                super("from another copy");
                Object.defineProperty(this, Symbol.for("@lunora/errors/LunoraError"), { value: true });
            }
        }

        expect(new SecondCopyLunoraError()).toBeInstanceOf(LunoraError);
        expect(new Error("plain")).not.toBeInstanceOf(LunoraError);
    });

    it("keeps subclass instanceof as prototype membership", () => {
        expect.assertions(4);

        class ConflictError extends LunoraError {}
        class OtherError extends LunoraError {}

        const conflict = new ConflictError("CONFLICT");

        expect(conflict).toBeInstanceOf(LunoraError);
        expect(conflict).toBeInstanceOf(ConflictError);
        expect(conflict).not.toBeInstanceOf(OtherError);
        expect(new LunoraError("CONFLICT")).not.toBeInstanceOf(ConflictError);
    });
});

describe("isLunoraError", () => {
    it("matches a real LunoraError", () => {
        expect.assertions(1);

        expect(isLunoraError(new LunoraError("FORBIDDEN"))).toBe(true);
    });

    it("matches a wire-decoded twin (plain Error with brand + code + status)", () => {
        expect.assertions(1);

        // The wire codec copies all own enumerable props, including `type`,
        // so a decoded twin carries the brand.
        const twin = Object.assign(new Error("nope"), { code: "NOT_FOUND", status: 404, type: "VisulimaError" });

        expect(isLunoraError(twin)).toBe(true);
    });

    it("rejects a plain Error and non-errors", () => {
        expect.assertions(3);

        expect(isLunoraError(new Error("x"))).toBe(false);
        expect(isLunoraError({ code: "X", status: 1 })).toBe(false);
        expect(isLunoraError(undefined)).toBe(false);
    });
});

describe("isInternalCode", () => {
    it("flags the internal/redacted codes", () => {
        expect.assertions(5);

        expect(isInternalCode("INTERNAL")).toBe(true);
        expect(isInternalCode("INTERNAL_SERVER_ERROR")).toBe(true);
        expect(isInternalCode("RPC_FAILED")).toBe(true);
        expect(isInternalCode("ENV_INVALID")).toBe(true);
        expect(isInternalCode("AUTH_HEADERS_MISSING")).toBe(true);
    });

    it("does not flag client-safe codes", () => {
        expect.assertions(3);

        expect(isInternalCode("BAD_REQUEST")).toBe(false);
        expect(isInternalCode("CONFLICT")).toBe(false);
        expect(isInternalCode("NOT_FOUND")).toBe(false);
    });

    it("rEGRESSION: inherited Object.prototype keys are not treated as catalog codes", () => {
        expect.assertions(5);

        // The catalog is a plain object literal; a guarded lookup must return
        // `undefined` for inherited members instead of resolving to
        // `Object.prototype`'s value (e.g. the `constructor` function).
        expect(isInternalCode("constructor")).toBe(false);
        expect(isInternalCode("toString")).toBe(false);
        expect(isInternalCode("hasOwnProperty")).toBe(false);
        expect(resolveHint({ code: "constructor" })).toBeUndefined();
        expect(resolveHint({ code: "toString" })).toBeUndefined();
    });
});

describe("toErrorBody — REGRESSION: foreign errors must not ride the echo path", () => {
    it("does not echo a foreign error that merely has code+status (brand guard)", () => {
        expect.assertions(2);

        const foreign = Object.assign(new Error("internal driver detail: host=db-primary-1"), { code: "PROTOCOL_ERROR", status: 502 });
        const { body, redacted } = toErrorBody(foreign);

        expect(redacted).toBe(true);
        expect(body.message).not.toContain("db-primary-1");
    });
});

describe("toErrorBody", () => {
    it("echoes a non-internal LunoraError with message, hint, and docsUrl", () => {
        expect.assertions(6);

        const error = new LunoraError("CONFLICT", "stale", { docsUrl: "https://lunora.sh/docs/errors" });
        const { body, redacted, status } = toErrorBody(error);

        expect(redacted).toBe(false);
        expect(status).toBe(409);
        expect(body.code).toBe("CONFLICT");
        expect(body.message).toBe("stale");
        expect(body.hint).toBe(ERROR_HINTS.CONFLICT);
        expect(body.docsUrl).toBe("https://lunora.sh/docs/errors");
    });

    it("redacts an INTERNAL-coded LunoraError's message but keeps its status", () => {
        expect.assertions(5);

        const { body, redacted, status } = toErrorBody(new LunoraError("INTERNAL", "unknown table: users"), { redactedMessage: "internal error" });

        expect(redacted).toBe(true);
        expect(status).toBe(500);
        expect(body.code).toBe("INTERNAL");
        expect(body.message).toBe("internal error");
        expect(body.hint).toBeUndefined();
    });

    it("maps an unrecognized throw to the fallback code + redacted message", () => {
        expect.assertions(4);

        const { body, redacted, status } = toErrorBody(new Error("boom"), { fallbackCode: "RPC_FAILED", redactedMessage: "internal error" });

        expect(redacted).toBe(true);
        expect(status).toBe(500);
        expect(body.code).toBe("RPC_FAILED");
        expect(body.message).toBe("internal error");
    });

    it("wire-encodes `data` only when an encoder is passed", () => {
        expect.assertions(2);

        const error = new LunoraError("BAD_REQUEST", "bad", { data: { retryAfterMs: 10 } });

        expect(toErrorBody(error).body.data).toBeUndefined();
        expect(
            toErrorBody(error, {
                encodeData: (d) => {
                    return { encoded: d };
                },
            }).body.data,
        ).toStrictEqual({ encoded: { retryAfterMs: 10 } });
    });
});

describe("flattenHint", () => {
    it("drops code fences and strips bold/code emphasis", () => {
        expect.assertions(1);

        expect(flattenHint(["Use `ctx.db`", "```ts", "code", "```", "and **retry**"])).toBe("Use ctx.db\ncode\nand retry");
    });
});

describe("catalog message solutions", () => {
    it("finds the codegen missing-schema solution by message", () => {
        expect.assertions(1);

        const solution = findSolutionByMessage("defineSchema() not found in schema.ts");

        expect(solution?.id).toBe("lunora-schema-missing");
    });

    it("returns undefined for an unrecognized message", () => {
        expect.assertions(1);

        expect(findSolutionByMessage("totally unrelated")).toBeUndefined();
    });

    it("resolveHint prefers an explicit hint, then code, then message", () => {
        expect.assertions(3);

        expect(resolveHint({ hint: "explicit" })).toBe("explicit");
        expect(resolveHint({ code: "CONFLICT" })).toBe(ERROR_HINTS.CONFLICT);
        expect(resolveHint("optimistic concurrency conflict on row")).toBe((ERROR_HINTS.CONFLICT as ReadonlyArray<string>).join("\n"));
    });
});

describe("cloudflare platform errors", () => {
    it("recognizes a Worker exception via Cloudflare's `Error <code>` phrasing", () => {
        expect.assertions(5);

        const solution = findCloudflarePlatformSolution("Error 1101: Worker threw exception");

        expect(solution?.id).toBe("cloudflare-error-1101");
        expect(solution?.header).toBe("Cloudflare Error 1101: Worker threw a JavaScript exception");
        // The grounded body must carry cause, fix, and the family docs link.
        expect(solution?.body).toContain("**Likely cause:**");
        expect(solution?.body).toContain("**Fix:**");
        expect(solution?.body).toContain("cloudflare-1xxx-errors");
    });

    it("recognizes the `Error: <code>` colon phrasing", () => {
        expect.assertions(1);

        expect(findCloudflarePlatformSolution("Error: 522 connecting to origin")?.id).toBe("cloudflare-error-522");
    });

    it("recognizes a standalone code only when `cloudflare` is also mentioned", () => {
        expect.assertions(2);

        expect(findCloudflarePlatformSolution("Cloudflare returned 520 from the origin")?.id).toBe("cloudflare-error-520");
        // A 5xx docs link for the 52x family.
        expect(findCloudflarePlatformSolution("Cloudflare returned 520 from the origin")?.body).toContain("cloudflare-5xx-errors");
    });

    it("does not false-match a bare number without Cloudflare context", () => {
        expect.assertions(2);

        // No `error <code>` phrasing and no `cloudflare` mention → not a platform error.
        expect(findCloudflarePlatformSolution("expected 520 items in the array")).toBeUndefined();
        expect(findCloudflarePlatformSolution("retry after 522 ms")).toBeUndefined();
    });

    it("does not match a code embedded in a longer number", () => {
        expect.assertions(2);

        // `5200` and `15201` contain `520`/`521` as substrings but not as standalone tokens.
        expect(findCloudflarePlatformSolution("cloudflare processed 5200 requests")).toBeUndefined();
        expect(findCloudflarePlatformSolution("cloudflare job 15221 finished")).toBeUndefined();
    });

    it("prefers an explicit `Error <code>` over a weaker cloudflare-plus-number match", () => {
        expect.assertions(2);

        // `524` sits earlier in the table than `1102`, so a single-pass scan would
        // let the incidental "524 ms" win — and ground the explainer in the wrong fix.
        expect(findCloudflarePlatformSolution("Cloudflare Error 1102: exceeded after 524 ms")?.id).toBe("cloudflare-error-1102");
        // Without the explicit phrasing, the weak heuristic still applies.
        expect(findCloudflarePlatformSolution("cloudflare gave up after 524 ms")?.id).toBe("cloudflare-error-524");
    });

    it("does not match a code that merely prefixes a longer number", () => {
        expect.assertions(5);

        // `10061`/`10060` are WSAECONNREFUSED / WSAETIMEDOUT — the most common socket
        // error text in the wild — and both begin with the real Cloudflare code 1006.
        // Matching them fed "your IP has been banned" into the explainer's grounding.
        expect(findCloudflarePlatformSolution("Error 10061: connect ECONNREFUSED 127.0.0.1:8787")).toBeUndefined();
        expect(findCloudflarePlatformSolution("Error 10060: connection timed out")).toBeUndefined();
        expect(findCloudflarePlatformSolution("Error 5200 while parsing")).toBeUndefined();
        expect(findCloudflarePlatformSolution("Error 11011: internal")).toBeUndefined();
        expect(findCloudflarePlatformSolution("Error: 5221 not found")).toBeUndefined();
    });

    it("keeps the platform table OFF the wire-facing hint path", () => {
        expect.assertions(3);

        // `resolveHint` feeds `toErrorBody`, i.e. the envelope of every failed request.
        // Most catalog codes carry no `hint`, so folding the platform table into the
        // Lunora-only message finder shipped operator-only zone guidance ("review the
        // zone's Firewall/WAF and IP Access Rules") to unauthenticated browsers.
        expect(resolveHint({ code: "BAD_REQUEST", message: "invalid arg for cloudflare tenant 1006" })).toBeUndefined();
        expect(resolveHint({ message: "Error 524: A timeout occurred" })).toBeUndefined();
        expect(resolveHint("Error 1102: Worker exceeded resource limits")).toBeUndefined();
    });

    it("findIssueSolution opts the operator-facing surfaces into the platform table", () => {
        expect.assertions(3);

        // A Lunora message-solution still takes precedence over the CF fallback.
        expect(findIssueSolution("defineSchema() not found in schema.ts")?.id).toBe("lunora-schema-missing");
        expect(findIssueSolution("Error 1102: Worker exceeded resource limits")?.body).toContain("CPU-time");
        expect(findIssueSolution("Error 524: A timeout occurred")?.body).toContain("did not respond in time");
    });

    it("every catalog code resolves via its `Error <code>` phrasing", () => {
        expect.hasAssertions();

        for (const entry of CLOUDFLARE_PLATFORM_ERRORS) {
            const solution = findCloudflarePlatformSolution(`Error ${entry.code}`);

            expect(solution?.id).toBe(`cloudflare-error-${entry.code}`);
        }
    });

    it("findSolutionByMessage stays Lunora-only", () => {
        expect.assertions(2);

        expect(findSolutionByMessage("defineSchema() not found in schema.ts")?.id).toBe("lunora-schema-missing");
        // The platform table is reachable only through `findIssueSolution`, so codegen's
        // re-exported finder, the Vite overlay, and `toErrorBody` never see it.
        expect(findSolutionByMessage("Error 1101: boom")).toBeUndefined();
    });
});

describe("invariant / unreachable", () => {
    it("invariant throws an INTERNAL LunoraError when falsy", () => {
        expect.assertions(5);

        expect(() => {
            invariant(false, "nope");
        }).toThrow(LunoraError);

        let caught: unknown;

        try {
            invariant(0, "nope");
        } catch (error) {
            caught = error;
        }

        expect(isLunoraError(caught)).toBe(true);
        expect((caught as LunoraError).code).toBe("INTERNAL");
        expect((caught as LunoraError).status).toBe(500);
        expect((caught as Error).name).toBe("InvariantError");
    });

    it("invariant passes through when truthy", () => {
        expect.assertions(1);

        expect(() => {
            invariant(1, "ok");
        }).not.toThrow();
    });

    it("unreachable always throws INTERNAL", () => {
        expect.assertions(1);

        expect(() => unreachable("branch")).toThrow(LunoraError);
    });
});

describe("raise", () => {
    it("throws the requested code with catalog defaults", () => {
        expect.assertions(4);

        let caught: unknown;

        try {
            raise("NOT_FOUND", "thread 7");
        } catch (error) {
            caught = error;
        }

        expect(isLunoraError(caught)).toBe(true);
        expect((caught as LunoraError).code).toBe("NOT_FOUND");
        expect((caught as LunoraError).status).toBe(404);
        expect((caught as Error).message).toBe("thread 7");
    });

    it("forwards options to the constructor", () => {
        expect.assertions(2);

        let caught: unknown;

        try {
            raise("BAD_REQUEST", "bad cursor", { data: { cursor: "x" }, status: 418 });
        } catch (error) {
            caught = error;
        }

        expect((caught as LunoraError).status).toBe(418);
        expect((caught as LunoraError).data).toStrictEqual({ cursor: "x" });
    });

    it("narrows the value it is called through", () => {
        expect.assertions(1);

        const rows: ({ id: string } | undefined)[] = [{ id: "a" }];
        // The point of the `never` annotation: `id` is `string`, not `string | undefined`,
        // without a non-null assertion. A compile error here IS the failure.
        const { id } = rows[0] ?? raise("NOT_FOUND", "row");

        expect(id).toBe("a");
    });
});

describe("lunoraError response headers", () => {
    // Distinctive sentinel: a response's cookie must never appear in anything a client receives.
    const COOKIE = "session=sentinel-cookie-value";

    it("is absent on an error that did not come from a response", () => {
        expect.assertions(2);

        const error = new LunoraError("CONFLICT", "stale");

        expect(error.headers).toBeUndefined();
        expect(Object.getOwnPropertyDescriptor(error, "headers")).toBeUndefined();
    });

    it("exposes the headers it was given, read-only and non-enumerable", () => {
        expect.assertions(4);

        const error = new LunoraError("TOO_MANY_REQUESTS", "slow down", { headers: { "retry-after": "3" } });

        expect(error.headers).toStrictEqual({ "retry-after": "3" });
        expect(Object.getOwnPropertyDescriptor(error, "headers")?.writable).toBe(false);
        expect(Object.keys(error)).not.toContain("headers");
        expect(JSON.stringify(error)).not.toContain("retry-after");
    });

    it("keeps headers out of the client envelope and the wire body", () => {
        expect.assertions(2);

        const error = new LunoraError("INTERNAL", "boom", { headers: { "set-cookie": COOKIE } });

        expect(JSON.stringify(error)).not.toContain(COOKIE);
        expect(toErrorBody(error).body).not.toHaveProperty("headers");
    });
});

describe("lunoraError internal and why", () => {
    // Distinctive sentinel: it must never appear in anything a client receives.
    const SENTINEL = "INTERNAL_CONTEXT_SENTINEL_7f3a";

    it("exposes why and internal as readonly fields, undefined when not given", () => {
        expect.assertions(4);

        const error = new LunoraError("CONFLICT", "stale");

        expect(error.why).toBeUndefined();
        expect(error.internal).toBeUndefined();
        expect(new LunoraError("CONFLICT", "stale", { internal: { shard: "a" }, why: "row moved" })).toMatchObject({
            internal: { shard: "a" },
            why: "row moved",
        });
        expect(Object.keys(new LunoraError("CONFLICT", "stale", { why: "row moved" }))).toContain("why");
    });

    it("keeps internal non-enumerable so JSON.stringify and Object.keys never see it", () => {
        expect.assertions(3);

        const error = new LunoraError("INTERNAL", "boom", { internal: { query: SENTINEL } });

        expect(error.internal).toStrictEqual({ query: SENTINEL });
        expect(Object.keys(error)).not.toContain("internal");
        expect(JSON.stringify(error)).not.toContain(SENTINEL);
    });

    it("keeps the client-visible fields in JSON, with why alongside hint", () => {
        expect.assertions(2);

        const serialized = JSON.stringify(new LunoraError("CONFLICT", "stale", { internal: { a: 1 }, why: "row moved" }));
        const json = JSON.parse(serialized) as Record<string, unknown>;

        expect(json.why).toBe("row moved");
        expect(json).not.toHaveProperty("internal");
    });

    it("leaves a non-string why out of the body, so the response still serializes", () => {
        expect.assertions(2);

        const cyclic: Record<string, unknown> = {};

        cyclic.self = cyclic;

        const error = Object.assign(new LunoraError("CONFLICT", "stale"), { why: cyclic });
        const { body } = toErrorBody(error);

        expect(body).not.toHaveProperty("why");
        expect(() => JSON.stringify(body)).not.toThrow();
    });

    it("ships why on a non-redacted body and never ships internal on any body", () => {
        expect.assertions(4);

        const visible = toErrorBody(new LunoraError("CONFLICT", "stale", { internal: { query: SENTINEL }, why: "row moved" }));
        const redacted = toErrorBody(new LunoraError("INTERNAL", "boom", { internal: { query: SENTINEL }, why: "row moved" }));

        expect(visible.body.why).toBe("row moved");
        expect(JSON.stringify(visible.body)).not.toContain(SENTINEL);
        expect(redacted.body).not.toHaveProperty("why");
        expect(JSON.stringify(redacted.body)).not.toContain(SENTINEL);
    });
});

describe("toErrorBody — status normalisation", () => {
    it.each([
        [418, 418],
        [400, 400],
        [599, 599],
        [700, 500],
        [204, 500],
        [304, 500],
        [200, 500],
        [399, 500],
        [600, 500],
        [404.5, 500],
        [Number.NaN, 500],
    ])("answers status %s as %s for a non-internal error", (given, expected) => {
        expect.assertions(1);
        expect(toErrorBody(new LunoraError("CUSTOM", "x", { status: given })).status).toBe(expected);
    });

    it("normalises the status of an internal-coded error too", () => {
        expect.assertions(1);
        expect(toErrorBody(new LunoraError("INTERNAL", "x", { status: 204 })).status).toBe(500);
    });
});
