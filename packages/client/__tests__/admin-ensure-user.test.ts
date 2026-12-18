import { describe, expect, it, vi } from "vitest";

import { LunoraAdminClient } from "../src/admin/admin-client";

describe("lunoraAdminClient.ensureAuthUser", () => {
    it("pOSTs the input to the ensure route with the bearer and returns the plane's answer", async () => {
        expect.assertions(5);

        const answer = { created: true, user: { email: "ada@example.com", id: "u1" } };
        const fetchMock = vi.fn<typeof fetch>(async () => Response.json(answer));
        const client = new LunoraAdminClient({ fetch: fetchMock, url: "https://app.example", WebSocket: vi.fn<() => void>() as unknown as typeof WebSocket });

        client.setAuthToken("tkn", "tkn");

        const input = { data: { plan: "pro" }, email: "ada@example.com", emailVerified: true, name: "Ada", password: "x".repeat(16), role: "admin" };

        await expect(client.ensureAuthUser(input)).resolves.toStrictEqual(answer);

        const [requestUrl, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];

        expect(requestUrl).toBe("https://app.example/_lunora/admin/auth/users/ensure");
        expect(init.method).toBe("POST");
        expect((init.headers as Record<string, string>)["authorization"]).toBe("Bearer tkn");
        expect(JSON.parse(init.body as string)).toStrictEqual(input);
    });
});
