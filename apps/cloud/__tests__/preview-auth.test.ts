import { afterEach, describe, expect, it, vi } from "vitest";

import {
    guardProtectedPreview,
    PREVIEW_COOKIE_NAME,
    PREVIEW_SESSION_MS,
    previewCookieHeader,
    readCookie,
    signPreviewToken,
    verifyPreviewToken,
} from "../src/dispatcher/preview-auth";

const TOKEN = "cp_secret_token"; // gitleaks:allow -- fabricated fixture, not a credential
const NOW = 1_700_000_000_000;
const SCOPE = "scope-a";

describe(signPreviewToken, () => {
    it("round-trips a token for the script it was minted for", async () => {
        const token = await signPreviewToken("acme-pr-42", SCOPE, TOKEN, NOW);

        await expect(verifyPreviewToken(token, "acme-pr-42", SCOPE, TOKEN, NOW + 1000)).resolves.toBe(true);
    });

    /**
     * The property that makes a shared parent domain safe. Preview hostnames sit
     * under one apex, so the browser offers a host-scoped cookie to every other
     * preview in the account — signing the script into the payload is what stops
     * one preview's cookie opening the next.
     */
    it("does not authorise a different script", async () => {
        const token = await signPreviewToken("acme-pr-42", SCOPE, TOKEN, NOW);

        await expect(verifyPreviewToken(token, "acme-pr-43", SCOPE, TOKEN, NOW + 1000)).resolves.toBe(false);
    });

    /**
     * A preview's script name comes from its slug and branch, so it outlives both the
     * password the cookie was issued under and the project it was issued for. The scope
     * the plan lookup sends changes with either, and a cookie is good only for its own.
     */
    it("does not authorise the same script under another protection scope", async () => {
        const token = await signPreviewToken("acme-pr-42", SCOPE, TOKEN, NOW);

        await expect(verifyPreviewToken(token, "acme-pr-42", "scope-b", TOKEN, NOW + 1000)).resolves.toBe(false);
    });

    it("does not authorise a cookie minted before scopes, which has none", async () => {
        const payload = btoa(JSON.stringify({ exp: NOW + PREVIEW_SESSION_MS, script: "acme-pr-42" }))
            .replaceAll("+", "-")
            .replaceAll("/", "_")
            .replaceAll("=", "");
        const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(TOKEN), { hash: "SHA-256", name: "HMAC" }, false, ["sign"]);
        const derived = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode("lunora-preview-auth-v1"));
        const signing = await crypto.subtle.importKey("raw", derived, { hash: "SHA-256", name: "HMAC" }, false, ["sign"]);
        const signature = btoa(String.fromCodePoint(...new Uint8Array(await crypto.subtle.sign("HMAC", signing, new TextEncoder().encode(payload)))))
            .replaceAll("+", "-")
            .replaceAll("/", "_")
            .replaceAll("=", "");

        await expect(verifyPreviewToken(`${payload}.${signature}`, "acme-pr-42", "", TOKEN, NOW + 1000)).resolves.toBe(false);
    });

    it("expires", async () => {
        const token = await signPreviewToken("acme-pr-42", SCOPE, TOKEN, NOW);

        await expect(verifyPreviewToken(token, "acme-pr-42", SCOPE, TOKEN, NOW + PREVIEW_SESSION_MS + 1)).resolves.toBe(false);
    });

    /** Rotating the control-plane token invalidates outstanding cookies — the intended blast radius. */
    it("does not verify under a different control-plane token", async () => {
        const token = await signPreviewToken("acme-pr-42", SCOPE, TOKEN, NOW);

        await expect(verifyPreviewToken(token, "acme-pr-42", SCOPE, "cp_rotated", NOW + 1000)).resolves.toBe(false); // gitleaks:allow -- fabricated fixture
    });

    /**
     * The forgery attempt this defends against: rewrite the claims, keep the
     * signature. Verification recomputes the MAC over the payload, so a tampered
     * payload fails before anything inside it is read.
     */
    it("rejects a tampered payload that keeps a valid-looking signature", async () => {
        const token = await signPreviewToken("acme-pr-42", SCOPE, TOKEN, NOW);
        const [, signature] = token.split(".");
        const forgedPayload = btoa(JSON.stringify({ exp: NOW + PREVIEW_SESSION_MS, scope: SCOPE, script: "acme-pr-43" }))
            .replaceAll("+", "-")
            .replaceAll("/", "_")
            .replaceAll("=", "");

        await expect(verifyPreviewToken(`${forgedPayload}.${signature ?? ""}`, "acme-pr-43", SCOPE, TOKEN, NOW + 1000)).resolves.toBe(false);
    });

    it("rejects structurally broken tokens rather than throwing", async () => {
        await expect(verifyPreviewToken("", "acme-pr-42", SCOPE, TOKEN, NOW)).resolves.toBe(false);
        await expect(verifyPreviewToken("nodot", "acme-pr-42", SCOPE, TOKEN, NOW)).resolves.toBe(false);
        await expect(verifyPreviewToken(".onlysig", "acme-pr-42", SCOPE, TOKEN, NOW)).resolves.toBe(false);
        await expect(verifyPreviewToken("onlypayload.", "acme-pr-42", SCOPE, TOKEN, NOW)).resolves.toBe(false);
        await expect(verifyPreviewToken("not-base64!.also-not", "acme-pr-42", SCOPE, TOKEN, NOW)).resolves.toBe(false);
    });
});

describe(readCookie, () => {
    it("reads the preview cookie out of a multi-cookie header", () => {
        expect(readCookie(`a=1; ${PREVIEW_COOKIE_NAME}=abc.def; b=2`)).toBe("abc.def");
    });

    /** A base64url token can contain no `=`, but the joined value does — a naive split would truncate it. */
    it("keeps a value containing an equals sign intact", () => {
        expect(readCookie(`${PREVIEW_COOKIE_NAME}=abc=def`)).toBe("abc=def");
    });

    it("does not match a cookie whose name merely ends with the target", () => {
        expect(readCookie(`not${PREVIEW_COOKIE_NAME}=abc`)).toBeUndefined();
    });

    it("answers undefined for an absent header or cookie", () => {
        expect(readCookie(null)).toBeUndefined();
        expect(readCookie("other=1")).toBeUndefined();
    });

    /** Browsers accept a `__Host-` cookie only host-only, so a sibling preview cannot set one for the shared parent domain. */
    it("reads the host-only cookie past an unprefixed one of the same base name sent ahead of it", () => {
        expect(readCookie(`__lunora_preview=other.sig; ${PREVIEW_COOKIE_NAME}=valid.sig`)).toBe("valid.sig");
    });
});

describe(previewCookieHeader, () => {
    /**
     * A preview is exactly where half-finished code runs, so the cookie is
     * HttpOnly; previews are HTTPS-only, so Secure; and no `Domain` attribute, so
     * the browser does not offer it to sibling previews under the same apex.
     */
    it("sets the flags that keep the cookie scoped and unreadable to script", () => {
        const header = previewCookieHeader("abc.def");

        expect(header).toContain("HttpOnly");
        expect(header).toContain("Secure");
        expect(header).toContain("SameSite=Lax");
        expect(header).toContain("Path=/");
        expect(header).not.toContain("Domain=");
    });

    /** The prefix is what stops a parent-domain cookie from shadowing this one; its attributes are what browsers require of it. */
    it("names the cookie with the __Host- prefix", () => {
        expect(previewCookieHeader("abc.def")).toMatch(/^__Host-[^=]+=abc\.def; Path=\/;/u);
    });
});

describe(guardProtectedPreview, () => {
    const PLANE = { token: TOKEN, url: "https://cp.example" };
    const LOGIN = new URL("https://acme-pr-42.example.app/__lunora/preview-auth");

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    const login = (body: BodyInit): Request => new Request(LOGIN, { body, headers: { "content-type": "application/x-www-form-urlencoded" }, method: "POST" });

    it("forwards a submitted password and mints the cookie once the control plane accepts it", async () => {
        const verify = vi.fn<typeof fetch>(async () => Response.json({ ok: true }));

        vi.stubGlobal("fetch", verify);

        const response = await guardProtectedPreview(login("password=hunter2"), LOGIN, "acme-pr-42", SCOPE, PLANE);

        expect(response?.status).toBe(303);
        expect(JSON.parse(verify.mock.calls[0]?.[1]?.body as string)).toMatchObject({ password: "hunter2" });
    });

    /** The login path is public, so a body big enough to strain the isolate is refused before it is parsed or forwarded. */
    it("refuses an oversized login body without parsing it or asking the control plane", async () => {
        const verify = vi.fn<typeof fetch>(async () => Response.json({ ok: true }));

        vi.stubGlobal("fetch", verify);

        const response = await guardProtectedPreview(login(`password=hunter2&pad=${"x".repeat(64 * 1024)}`), LOGIN, "acme-pr-42", SCOPE, PLANE);

        expect(response?.status).toBe(413);
        expect(verify).not.toHaveBeenCalled();
    });

    /** A stalled control plane must not hold a public login open: the check is bounded, and an unanswered one is no login. */
    it("answers 503 without a cookie once the control plane's check times out", async () => {
        const timeout = new AbortController();
        const timeoutSpy = vi.spyOn(AbortSignal, "timeout").mockReturnValue(timeout.signal);
        const { promise: asked, resolve: markAsked } = Promise.withResolvers<undefined>();
        // Never answers on its own: it settles only when its signal aborts, as a stalled plane would.
        const stalled = vi.fn<typeof fetch>(
            (_input, init) =>
                new Promise<Response>((_resolve, reject) => {
                    init?.signal?.addEventListener("abort", () => {
                        reject(new DOMException("timed out", "TimeoutError"));
                    });
                    markAsked(undefined);
                }),
        );

        vi.stubGlobal("fetch", stalled);

        const pending = guardProtectedPreview(login("password=hunter2"), LOGIN, "acme-pr-42", SCOPE, PLANE);

        await asked;
        timeout.abort();

        const response = await pending;

        expect(timeoutSpy).toHaveBeenCalledWith(5000);
        expect(response?.status).toBe(503);
        expect(response?.headers.get("retry-after")).toBe("30");
        expect(response?.headers.get("set-cookie")).toBeNull();
        await expect(response?.text()).resolves.toContain("could not be checked");

        timeoutSpy.mockRestore();
    });

    it("still re-challenges with 401 when the control plane answers that the password is wrong", async () => {
        vi.stubGlobal(
            "fetch",
            vi.fn<typeof fetch>(async () => Response.json({ ok: false })),
        );

        const response = await guardProtectedPreview(login("password=wrong"), LOGIN, "acme-pr-42", SCOPE, PLANE);

        expect(response?.status).toBe(401);
        await expect(response?.text()).resolves.toContain("did not match");
    });

    /** The control plane did not check the password, so the page must not claim it was wrong. */
    it("answers 429 without a cookie when the project's wrong-password budget is spent", async () => {
        vi.stubGlobal(
            "fetch",
            vi.fn<typeof fetch>(async () =>
                Response.json({ error: "too many wrong passwords for this preview" }, { headers: { "retry-after": "97" }, status: 429 }),
            ),
        );

        const response = await guardProtectedPreview(login("password=hunter2"), LOGIN, "acme-pr-42", SCOPE, PLANE);

        expect(response?.status).toBe(429);
        expect(response?.headers.get("retry-after")).toBe("97");
        expect(response?.headers.get("set-cookie")).toBeNull();
        await expect(response?.text()).resolves.toContain("Too many wrong passwords");
    });
});
