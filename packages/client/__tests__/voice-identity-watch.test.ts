import { describe, expect, it } from "vitest";

import { watchVoiceIdentity } from "../../../shared/voice-socket";
import { LunoraClient } from "../src/lunora-client";

/**
 * `watchVoiceIdentity` against the real client, which every adapter's voice
 * primitive hands it. A voice socket keeps the identity it upgraded with, so the
 * watch is the only thing that ends a call when the signed-in user moves.
 *
 * A cookie session holds no token: its sign-out and user switch reach the client
 * through `/get-session` and fire `onIdentityChange` alone, never a token change.
 */

const sessionUser = (state: { user: string | null }): Response => Response.json(state.user === null ? {} : { user: { id: state.user } });

/** A client whose `/get-session` answers with whichever user `state` names. No sockets. */
const cookieClient = (state: { user: string | null }): LunoraClient =>
    new LunoraClient({
        fetch: async (input: unknown) => (String(input).includes("get-session") ? sessionUser(state) : Response.json({ result: null })),
        heartbeatIntervalMs: 0,
        url: "http://app.test",
    });

const bearerClient = (): LunoraClient => new LunoraClient({ fetch: async () => Response.json({}), heartbeatIntervalMs: 0, url: "http://app.test" });

describe(watchVoiceIdentity, () => {
    describe("bearer session", () => {
        it("ends the call once when the user switches", () => {
            expect.assertions(2);

            const client = bearerClient();
            const ended: Error[] = [];

            client.setAuthToken("token-a", "user-a");
            watchVoiceIdentity(client, "useVoiceAgent", (error) => ended.push(error));

            // Fires both `onIdentityChange` and `onAuthTokenChange`; the call is ended once.
            client.setAuthToken("token-b", "user-b");

            expect(ended).toHaveLength(1);
            expect(ended[0]?.message).toMatch(/identity changed during the call/);

            client.close();
        });

        it("keeps the call through a same-subject token refresh", () => {
            expect.assertions(1);

            const client = bearerClient();
            const ended: Error[] = [];

            client.setAuthToken("token-a", "user-a");
            watchVoiceIdentity(client, "useVoiceAgent", (error) => ended.push(error));
            client.setAuthToken("token-a2", "user-a");

            expect(ended).toHaveLength(0);

            client.close();
        });
    });

    describe("cookie session", () => {
        it("ends the call when another user signs in", async () => {
            expect.assertions(3);

            const state = { user: "user-a" as string | null };
            const client = cookieClient(state);
            const ended: Error[] = [];

            await client.getCurrentUser();
            watchVoiceIdentity(client, "useVoiceAgent", (error) => ended.push(error));

            state.user = "user-b";
            await client.getCurrentUser();

            expect(client.getAuthToken()).toBeNull();
            expect(client.currentIdentity()).toBe("subj:user-b");
            expect(ended).toHaveLength(1);

            client.close();
        });

        it("ends the call on sign-out", async () => {
            expect.assertions(2);

            const state = { user: "user-a" as string | null };
            const client = cookieClient(state);
            const ended: Error[] = [];

            await client.getCurrentUser();
            watchVoiceIdentity(client, "useVoiceAgent", (error) => ended.push(error));

            state.user = null;
            await client.getCurrentUser();

            expect(client.currentIdentity()).toBeNull();
            expect(ended).toHaveLength(1);

            client.close();
        });

        it("keeps the call while the same user is re-resolved", async () => {
            expect.assertions(1);

            const state = { user: "user-a" as string | null };
            const client = cookieClient(state);
            const ended: Error[] = [];

            await client.getCurrentUser();
            watchVoiceIdentity(client, "useVoiceAgent", (error) => ended.push(error));
            await client.getCurrentUser();

            expect(ended).toHaveLength(0);

            client.close();
        });

        it("stops watching once unsubscribed", async () => {
            expect.assertions(1);

            const state = { user: "user-a" as string | null };
            const client = cookieClient(state);
            const ended: Error[] = [];

            await client.getCurrentUser();
            const unwatch = watchVoiceIdentity(client, "useVoiceAgent", (error) => ended.push(error));

            unwatch();
            state.user = "user-b";
            await client.getCurrentUser();

            expect(ended).toHaveLength(0);

            client.close();
        });
    });
});
