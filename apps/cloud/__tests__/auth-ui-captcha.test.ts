import { afterEach, describe, expect, it, vi } from "vitest";

import { setCaptchaToken } from "../lunora/auth-ui/core/captcha";

describe("the auth client's CAPTCHA hook", () => {
    afterEach(() => {
        vi.unstubAllEnvs();
        vi.unstubAllGlobals();
    });

    it("keeps the single-use token for the sign-in when a session read goes out first", async () => {
        const sent: { captcha: null | string; path: string }[] = [];

        vi.stubEnv("NEXT_PUBLIC_AUTH_URL", "https://app.test");
        vi.stubGlobal("fetch", async (input: Request | string | URL, init?: RequestInit) => {
            const request = new Request(input, init);

            sent.push({ captcha: request.headers.get("x-captcha-response"), path: new URL(request.url).pathname });

            return Response.json({});
        });

        // Imported here: the client reads its base URL once, when the module loads.
        const { authClient } = await import("../lunora/auth-ui/client");

        setCaptchaToken("solved");
        await authClient.getSession();
        await authClient.signIn.email({ email: "ada@example.com", password: "correct horse" });

        expect(sent.slice(0, 2)).toStrictEqual([
            { captcha: null, path: "/api/auth/get-session" },
            { captcha: "solved", path: "/api/auth/sign-in/email" },
        ]);
    });
});
