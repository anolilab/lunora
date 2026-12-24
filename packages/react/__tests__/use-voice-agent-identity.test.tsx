import { act } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { useVoiceAgent } from "../src/use-voice-agent";
import { IDENTITY_CHANGED, renderVoice } from "./voice-agent-harness";

describe(useVoiceAgent, () => {
    // A voice socket's credential is fixed at the upgrade — the browser sends its
    // cookie once, and on React Native the client's wrapped `WebSocket` injects
    // the auth header once, at construction. `LunoraClient` bounces its OWN
    // sockets when the credential changes; nothing bounced this one, so a
    // sign-out or user switch left the call running (and writing its `agents:*`
    // thread) under the previous user.
    describe("identity change during a call", () => {
        it("ends the call when the signed-in identity changes", async () => {
            expect.hasAssertions();

            const { client, mic, result, socket, unmount } = renderVoice();

            client.setAuthToken("token-a", "user-a");

            await act(async () => {
                await result.current.startCall();
            });

            const micStop = mic().stop;
            const socketClose = socket().close;

            await act(async () => {
                client.setAuthToken("token-b", "user-b");
            });

            expect(result.current.status).toBe("idle");
            expect(result.current.error?.message).toMatch(IDENTITY_CHANGED);
            expect(micStop).toHaveBeenCalledTimes(1);
            expect(socketClose).toHaveBeenCalledTimes(1);

            unmount();
        });

        // A cookie session holds no token, so its sign-out or user switch moves
        // none: the client reports it through `onIdentityChange` alone.
        it("ends the call when a cookie session switches users", async () => {
            expect.hasAssertions();

            const { mic, result, setCookieIdentity, socket, unmount } = renderVoice();

            setCookieIdentity("user-a");

            await act(async () => {
                await result.current.startCall();
            });

            const micStop = mic().stop;
            const socketClose = socket().close;

            await act(async () => {
                setCookieIdentity("user-b");
            });

            expect(result.current.status).toBe("idle");
            expect(result.current.error?.message).toMatch(IDENTITY_CHANGED);
            expect(micStop).toHaveBeenCalledTimes(1);
            expect(socketClose).toHaveBeenCalledTimes(1);

            unmount();
        });

        it("ends the call on a cookie-session sign-out", async () => {
            expect.hasAssertions();

            const { mic, result, setCookieIdentity, socket, unmount } = renderVoice();

            setCookieIdentity("user-a");

            await act(async () => {
                await result.current.startCall();
            });

            const micStop = mic().stop;
            const socketClose = socket().close;

            await act(async () => {
                setCookieIdentity(null);
            });

            expect(result.current.status).toBe("idle");
            expect(result.current.error?.message).toMatch(IDENTITY_CHANGED);
            expect(micStop).toHaveBeenCalledTimes(1);
            expect(socketClose).toHaveBeenCalledTimes(1);

            unmount();
        });

        it("keeps the call alive through a same-subject token refresh", async () => {
            expect.hasAssertions();

            const { client, mic, result, socket, unmount } = renderVoice();

            client.setAuthToken("token-a", "user-a");

            await act(async () => {
                await result.current.startCall();
            });

            const micStop = mic().stop;
            const socketClose = socket().close;

            // A routine JWT refresh: new token, same subject. The identity did
            // not move, so dropping the call here would be the regression.
            await act(async () => {
                client.setAuthToken("token-a2", "user-a");
            });

            expect(result.current.status).not.toBe("idle");
            expect(result.current.error).toBeUndefined();
            expect(micStop).not.toHaveBeenCalled();
            expect(socketClose).not.toHaveBeenCalled();

            unmount();
        });

        it("releases the identity watch when the call ends", async () => {
            expect.hasAssertions();

            const { client, result, unmount } = renderVoice();

            client.setAuthToken("token-a", "user-a");

            await act(async () => {
                await result.current.startCall();
            });

            act(() => {
                result.current.endCall();
            });

            // A watch left registered past teardown would set an error on a call
            // that no longer exists.
            await act(async () => {
                client.setAuthToken("token-b", "user-b");
            });

            expect(result.current.error).toBeUndefined();

            unmount();
        });
    });
});
