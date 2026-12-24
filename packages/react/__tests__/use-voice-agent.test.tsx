import { act, render, screen, waitFor } from "@testing-library/react";
import type { ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";

import { LunoraProvider } from "../src/lunora-provider";
import type { UseVoiceAgentOptions, UseVoiceAgentResult } from "../src/use-voice-agent";
import { useVoiceAgent } from "../src/use-voice-agent";
import type { FakeSocket } from "./voice-agent-harness";
import { buildClient, makeVoiceRef, renderVoice } from "./voice-agent-harness";

describe(useVoiceAgent, () => {
    it("opens the voice socket to the derived agent endpoint and reports ready", async () => {
        expect.hasAssertions();

        const { openedUrls, result, socket } = renderVoice();

        await act(async () => {
            await result.current.startCall();
        });

        expect(result.current.status).toBe("listening");
        expect(result.current.connected).toBe(false);

        act(() => {
            socket().emitServer({ audioFormat: "mp3", type: "ready" });
        });

        expect(result.current.connected).toBe(true);
        expect(result.current.status).toBe("listening");
        // The endpoint the primitive derived, in full.
        expect(openedUrls).toStrictEqual(["ws://localhost:8787/_lunora/voice/support?threadKey=t1"]);
        // The hook flips the socket to binary framing for PCM/audio.
        expect(socket().binaryType).toBe("arraybuffer");
    });

    it("runs a full spoken turn: commit → transcript → deltas → audio → done", async () => {
        expect.hasAssertions();

        const { mic, result, socket, speaker } = renderVoice();

        await act(async () => {
            await result.current.startCall();
        });

        act(() => {
            socket().emitServer({ audioFormat: "mp3", type: "ready" });
        });

        // Silence-timer fires after the user speaks → commit frame + thinking.
        act(() => {
            mic().config.onSilence();
        });

        expect(socket().sent).toContainEqual(JSON.stringify({ type: "commit" }));
        expect(result.current.status).toBe("thinking");

        // The committed turn is active from here until it completes, so the mic's
        // silence timer stays parked. Without this the turn detector keeps
        // running through the whole STT+LLM window: ambient noise at the 0.01 RMS
        // silence threshold plus another quiet gap fires a SECOND `commit`, which
        // the DO refuses with "a turn is already in progress" — and that refusal
        // returns before `drainAudio`, so the buffered PCM leaks into the next
        // utterance's transcript.
        expect(mic().config.isTurnActive()).toBe(true);

        act(() => {
            socket().emitServer({ text: "what is the weather", type: "user_transcript" });
        });

        // Still active — `user_transcript` is mid-turn, not the end of one.
        expect(mic().config.isTurnActive()).toBe(true);

        expect(result.current.transcript).toBe("what is the weather");
        expect(result.current.status).toBe("thinking");

        act(() => {
            socket().emitServer({ text: "It is ", type: "assistant_delta" });
            socket().emitServer({ text: "sunny.", type: "assistant_delta" });
        });

        expect(result.current.status).toBe("speaking");
        expect(result.current.interimTranscript).toBe("It is sunny.");

        act(() => {
            socket().emitBinary(new Uint8Array([1, 2, 3]));
        });

        expect(speaker().enqueue).toHaveBeenCalledTimes(1);

        act(() => {
            socket().emitServer({ text: "It is sunny.", type: "assistant_done" });
        });

        expect(result.current.status).toBe("listening");
        expect(result.current.interimTranscript).toBe("It is sunny.");
        // Turn over — the silence timer resumes for the next utterance.
        expect(mic().config.isTurnActive()).toBe(false);
    });

    it("un-parks the silence timer when a turn ends without speech (an error frame)", async () => {
        expect.hasAssertions();

        const { mic, result, socket } = renderVoice();

        await act(async () => {
            await result.current.startCall();
        });

        act(() => {
            socket().emitServer({ audioFormat: "mp3", type: "ready" });
            mic().config.onSilence();
        });

        expect(mic().config.isTurnActive()).toBe(true);

        // A turn that fails never emits `assistant_done`. If the flag only
        // cleared there, the mic would stay parked for the rest of the call and
        // the user could never take another turn by speaking.
        act(() => {
            socket().emitServer({ message: "model unavailable", type: "error" });
        });

        expect(mic().config.isTurnActive()).toBe(false);
    });

    it("streams captured PCM as binary frames and toggles mute", async () => {
        expect.hasAssertions();

        const { mic, result, socket } = renderVoice();

        await act(async () => {
            await result.current.startCall();
        });

        const pcm = new Uint8Array([9, 8, 7, 6]);

        act(() => {
            mic().config.onAudio(pcm);
        });

        expect(socket().sent).toContainEqual(pcm);

        act(() => {
            result.current.toggleMute();
        });

        expect(result.current.isMuted).toBe(true);
        expect(mic().setMuted).toHaveBeenCalledWith(true);
    });

    it("barges in: interrupt frame + speaker interrupt while the agent speaks", async () => {
        expect.hasAssertions();

        const { mic, result, socket, speaker } = renderVoice();

        await act(async () => {
            await result.current.startCall();
        });

        act(() => {
            socket().emitServer({ audioFormat: "mp3", type: "ready" });
        });
        act(() => {
            socket().emitServer({ text: "A very long answer", type: "assistant_delta" });
        });
        // The agent's spoken audio creates the speaker the barge-in will cancel.
        act(() => {
            socket().emitBinary(new Uint8Array([4, 5, 6]));
        });

        expect(result.current.status).toBe("speaking");

        act(() => {
            mic().config.onInterrupt();
        });

        expect(socket().sent).toContainEqual(JSON.stringify({ type: "interrupt" }));
        expect(speaker().interrupt).toHaveBeenCalledTimes(1);
        expect(result.current.status).toBe("listening");
    });

    it("drops audio still in flight after a local barge-in, until the server acks", async () => {
        expect.hasAssertions();

        const { mic, result, socket, speaker } = renderVoice();

        await act(async () => {
            await result.current.startCall();
        });

        act(() => {
            socket().emitServer({ audioFormat: "mp3", type: "ready" });
            socket().emitServer({ text: "It is sunny.", type: "assistant_delta" });
            socket().emitBinary(new Uint8Array([1, 2, 3]));
        });

        expect(speaker().enqueue).toHaveBeenCalledTimes(1);

        // Local barge-in. The DO has not seen the `interrupt` yet, so audio it
        // already sent is still arriving; playing it would resurrect the speaker
        // the user just silenced.
        act(() => {
            mic().config.onInterrupt();
        });

        act(() => {
            socket().emitBinary(new Uint8Array([4, 5, 6]));
            socket().emitBinary(new Uint8Array([7, 8, 9]));
        });

        expect(speaker().enqueue).toHaveBeenCalledTimes(1);

        // The server acks — suppression lifts and the next turn's audio plays.
        act(() => {
            socket().emitServer({ type: "interrupted" });
            socket().emitBinary(new Uint8Array([10, 11, 12]));
        });

        expect(speaker().enqueue).toHaveBeenCalledTimes(2);
    });

    it("lifts barge-in suppression on a user_transcript frame too", async () => {
        expect.hasAssertions();

        const { mic, result, socket, speaker } = renderVoice();

        await act(async () => {
            await result.current.startCall();
        });

        act(() => {
            socket().emitServer({ audioFormat: "mp3", type: "ready" });
            socket().emitServer({ text: "It is sunny.", type: "assistant_delta" });
            socket().emitBinary(new Uint8Array([1, 2, 3]));
        });

        expect(speaker().enqueue).toHaveBeenCalledTimes(1);

        act(() => {
            mic().config.onInterrupt();
            socket().emitBinary(new Uint8Array([4, 5, 6]));
        });

        expect(speaker().enqueue).toHaveBeenCalledTimes(1);

        // A barge-in that the DO answers by transcribing the new utterance never
        // emits `interrupted`. If suppression only lifted there, every later
        // frame of the call would be dropped and the agent would go permanently
        // silent.
        act(() => {
            socket().emitServer({ text: "actually, tomorrow", type: "user_transcript" });
            socket().emitBinary(new Uint8Array([7, 8, 9]));
        });

        expect(speaker().enqueue).toHaveBeenCalledTimes(2);
    });

    it("sends a typed turn and ends the call cleanly", async () => {
        expect.hasAssertions();

        const { mic, result, socket } = renderVoice();

        await act(async () => {
            await result.current.startCall();
        });

        act(() => {
            result.current.sendText("hello there");
        });

        expect(socket().sent).toContainEqual(JSON.stringify({ text: "hello there", type: "text" }));
        expect(result.current.status).toBe("thinking");

        const micStop = mic().stop;
        const socketClose = socket().close;

        act(() => {
            result.current.endCall();
        });

        await waitFor(() => {
            expect(screen.getByTestId("status").textContent).toBe("idle");
        });

        expect(micStop).toHaveBeenCalledTimes(1);
        expect(socketClose).toHaveBeenCalledTimes(1);
    });

    it("defaults the socket to the client's configured WebSocket implementation, not a raw global (RN-01 regression)", async () => {
        expect.hasAssertions();

        const client = buildClient().asClient;

        // A `WebSocket`-shaped constructor standing in for the client's configured
        // impl (on React Native this would be the auth-headers-injecting subclass).
        const openedUrls: string[] = [];
        const FakeWebSocketImpl = vi.fn<(this: FakeSocket, url: string) => void>(function FakeWebSocketImpl(this: FakeSocket, url: string) {
            openedUrls.push(url);
            Object.assign(this, {
                binaryType: "blob",
                close: vi.fn<() => void>(),
                onclose: null,
                onerror: null,
                onmessage: null,
                onopen: null,
                readyState: 1,
                send: vi.fn<(data: unknown) => void>(),
            });
        }) as unknown as new (url: string) => FakeSocket;

        (client as unknown as { getWebSocketImpl: () => unknown }).getWebSocketImpl = () => FakeWebSocketImpl;

        const createMicrophone: NonNullable<UseVoiceAgentOptions["createMicrophone"]> = async () => {
            return { setMuted: vi.fn<(muted: boolean) => void>(), stop: vi.fn<() => void>() };
        };
        const createSpeaker: NonNullable<UseVoiceAgentOptions["createSpeaker"]> = () => {
            return { enqueue: vi.fn<(audio: Uint8Array) => void>(), interrupt: vi.fn<() => void>(), stop: vi.fn<() => void>() };
        };

        const result = { current: undefined as unknown as UseVoiceAgentResult };

        const Probe = (): ReactElement => {
            // No `createSocket` — the hook must fall back to `client.getWebSocketImpl()`.
            result.current = useVoiceAgent({ createMicrophone, createSpeaker, threadKey: "t1", voice: makeVoiceRef("agents:supportVoice") });

            return <div />;
        };

        render(
            <LunoraProvider client={client}>
                <Probe />
            </LunoraProvider>,
        );

        await act(async () => {
            await result.current.startCall();
        });

        expect(FakeWebSocketImpl).toHaveBeenCalledTimes(1);
        expect(openedUrls).toStrictEqual(["ws://localhost:8787/_lunora/voice/support?threadKey=t1"]);
    });

    it("derives the agent name from a non-prefixed reference", async () => {
        expect.hasAssertions();

        // A ref that lost its namespace still resolves the agent name (strip Voice suffix).
        const { openedUrls, result, socket } = renderVoice({ reference: "supportVoice" });

        await act(async () => {
            await result.current.startCall();
        });

        act(() => {
            socket().emitServer({ audioFormat: "wav", type: "ready" });
        });

        expect(result.current.connected).toBe(true);
        // The `Voice` suffix strip is only observable in the URL: without it the
        // endpoint would read `/_lunora/voice/supportVoice`.
        expect(openedUrls).toStrictEqual(["ws://localhost:8787/_lunora/voice/support?threadKey=t1"]);
    });

    it("builds the voice endpoint from the agent name, the threadKey, and the client's socket origin", async () => {
        expect.hasAssertions();

        const { openedUrls, result, unmount } = renderVoice();

        await act(async () => {
            await result.current.startCall();
        });

        // The whole derivation — `agents:` strip, `Voice` strip, ws(s) scheme,
        // path, encoded threadKey — is only ever observable here.
        expect(openedUrls).toStrictEqual(["ws://localhost:8787/_lunora/voice/support?threadKey=t1"]);

        unmount();
    });

    it("opens voice on the client's configured wsUrl host, not its HTTP host", async () => {
        expect.hasAssertions();

        const { openedUrls, result, unmount } = renderVoice({ wsUrl: "wss://sockets.example.com/_lunora/ws" });

        await act(async () => {
            await result.current.startCall();
        });

        expect(openedUrls).toStrictEqual(["wss://sockets.example.com/_lunora/voice/support?threadKey=t1"]);

        unmount();
    });

    it("surfaces a server error frame and returns the call to a usable state", async () => {
        expect.hasAssertions();

        const { result, socket, unmount } = renderVoice();

        await act(async () => {
            await result.current.startCall();
        });

        act(() => {
            socket().emitServer({ audioFormat: "mp3", type: "ready" });
            socket().emitServer({ text: "what is the weather", type: "user_transcript" });
        });

        expect(result.current.status).toBe("thinking");

        act(() => {
            socket().emitServer({ message: "the model is unavailable", type: "error" });
        });

        expect(result.current.error?.message).toBe("the model is unavailable");
        expect(result.current.status).toBe("listening");

        unmount();
    });

    it("drops the streamed prefix of a failed turn", async () => {
        expect.hasAssertions();

        const { result, socket, unmount } = renderVoice();

        await act(async () => {
            await result.current.startCall();
        });

        act(() => {
            socket().emitServer({ audioFormat: "mp3", type: "ready" });
            socket().emitServer({ text: "what is the weather", type: "user_transcript" });
            socket().emitServer({ text: "It is ", type: "assistant_delta" });
        });

        expect(result.current.interimTranscript).toBe("It is ");

        act(() => {
            socket().emitServer({ type: "assistant_discarded" });
            socket().emitServer({ message: "stream truncated", type: "error" });
        });

        expect(result.current.interimTranscript).toBe("");
        expect(result.current.error?.message).toBe("stream truncated");
        expect(result.current.status).toBe("listening");

        unmount();
    });

    it("starts a retried turn's text from empty, not from the failed attempt's prefix", async () => {
        expect.hasAssertions();

        const { result, socket, unmount } = renderVoice();

        await act(async () => {
            await result.current.startCall();
        });

        act(() => {
            socket().emitServer({ audioFormat: "mp3", type: "ready" });
            socket().emitServer({ text: "what is the weather", type: "user_transcript" });
            socket().emitServer({ text: "It is ", type: "assistant_delta" });
            socket().emitServer({ message: "stream truncated", type: "error" });
            socket().emitServer({ text: "what is the weather", type: "user_transcript" });
            socket().emitServer({ text: "It is sunny.", type: "assistant_delta" });
        });

        expect(result.current.interimTranscript).toBe("It is sunny.");

        unmount();
    });

    it("names an expired credential instead of going quietly idle (TOKEN_EXPIRED + close 4001)", async () => {
        expect.hasAssertions();

        const { result, socket } = renderVoice();

        await act(async () => {
            await result.current.startCall();
        });

        // Byte-for-byte the frame `dropExpiredCredentialSocket` sends.
        act(() => {
            socket().emitServer({
                code: "TOKEN_EXPIRED",
                error: { code: "TOKEN_EXPIRED", message: "authentication token expired" },
                message: "authentication token expired",
                type: "error",
            });
        });

        expect(result.current.error?.message).toBe("authentication token expired");

        act(() => {
            socket().onclose?.({ code: 4001, reason: "token_expired" });
        });

        // The close code is what separates a lapsed credential from a dropped network.
        expect(result.current.error?.message).toBe("useVoiceAgent: authentication token expired — refresh the credential and start a new call");
        expect(result.current.status).toBe("idle");
    });

    it("reports a transport error and tears the call down when the socket closes", async () => {
        expect.hasAssertions();

        const { mic, result, socket } = renderVoice();

        await act(async () => {
            await result.current.startCall();
        });

        act(() => {
            socket().onerror?.({});
        });

        expect(result.current.error?.message).toBe("useVoiceAgent: voice socket error");

        const micStop = mic().stop;

        act(() => {
            socket().onclose?.({ code: 1006 });
        });

        expect(result.current.status).toBe("idle");
        expect(micStop).toHaveBeenCalledTimes(1);
    });

    it("acks a server interrupted frame: silences the speaker and returns to listening", async () => {
        expect.hasAssertions();

        const { result, socket, speaker, unmount } = renderVoice();

        await act(async () => {
            await result.current.startCall();
        });

        act(() => {
            socket().emitServer({ audioFormat: "mp3", type: "ready" });
            socket().emitServer({ text: "A very long answer", type: "assistant_delta" });
            socket().emitBinary(new Uint8Array([4, 5, 6]));
        });

        expect(result.current.status).toBe("speaking");

        act(() => {
            socket().emitServer({ type: "interrupted" });
        });

        expect(speaker().interrupt).toHaveBeenCalledTimes(1);
        expect(result.current.status).toBe("listening");

        unmount();
    });

    it("writes no state from frames that arrive after the call ended", async () => {
        expect.hasAssertions();

        const { result, socket } = renderVoice();

        await act(async () => {
            await result.current.startCall();
        });

        act(() => {
            socket().emitServer({ audioFormat: "mp3", type: "ready" });
        });

        const stale = socket();

        act(() => {
            result.current.endCall();
        });

        act(() => {
            stale.emitServer({ text: "a transcript nobody is listening for", type: "user_transcript" });
            stale.emitBinary(new Uint8Array([1, 2, 3]));
            stale.onerror?.({});
        });

        expect(result.current.status).toBe("idle");
        expect(result.current.transcript).toBe("");
        expect(result.current.error).toBeUndefined();
    });

    it("lets a stale start's microphone failure alone: the call that replaced it keeps running", async () => {
        expect.hasAssertions();

        const { micGates, result, sockets } = renderVoice({ gateMic: true });

        // Start #1 parks on `getUserMedia`; the user hangs up and starts again.
        let abandoned!: Promise<void>;

        act(() => {
            abandoned = result.current.startCall();
        });

        act(() => {
            result.current.endCall();
        });

        let live!: Promise<void>;

        act(() => {
            live = result.current.startCall();
        });

        await act(async () => {
            await (async () => {
                micGates[0]?.reject(new Error("microphone permission denied"));
                await abandoned;
                micGates[1]?.resolve();
                await live;
            })();
        });

        expect(sockets).toHaveLength(2);
        // The abandoned start's `catch` must not reach the newer call.
        expect(sockets[1]?.close).not.toHaveBeenCalled();
        expect(result.current.status).toBe("listening");
        expect(result.current.error).toBeUndefined();
    });

    it("keeps reporting speaking when the greeting starts before the microphone resolves", async () => {
        expect.hasAssertions();

        const { micGates, result, socket, speaker, unmount } = renderVoice({ gateMic: true });

        let pending!: Promise<void>;

        act(() => {
            pending = result.current.startCall();
        });

        // The DO sends `ready` and streams its greeting straight away — routinely
        // before `getUserMedia` has resolved.
        act(() => {
            socket().emitServer({ audioFormat: "mp3", type: "ready" });
            socket().emitBinary(new Uint8Array([1, 2, 3]));
        });

        expect(result.current.status).toBe("speaking");

        await act(async () => {
            await (async () => {
                micGates[0]?.resolve();
                await pending;
            })();
        });

        expect(result.current.status).toBe("speaking");
        expect(speaker().enqueue).toHaveBeenCalledTimes(1);

        unmount();
    });

    it("is idempotent at the edges: duplicate startCall, sendText with no open socket, toggleMute before a call", async () => {
        expect.hasAssertions();

        const { result, sockets, unmount } = renderVoice();

        act(() => {
            expect(result.current.toggleMute()).toBe(true);
        });

        expect(result.current.isMuted).toBe(true);

        // No socket yet: the frame is dropped and the UI must not claim "thinking".
        act(() => {
            result.current.sendText("hello");
        });

        expect(result.current.status).toBe("idle");

        await act(async () => {
            await result.current.startCall();
        });
        await act(async () => {
            await result.current.startCall();
        });

        expect(sockets).toHaveLength(1);

        // A socket that has since closed refuses the frame the same way.
        act(() => {
            sockets[0]!.readyState = 3;
            result.current.sendText("hello again");
        });

        expect(result.current.status).toBe("listening");
        expect(sockets[0]?.sent).toStrictEqual([]);

        unmount();
    });

    it("tears the call down when its owner is disposed", async () => {
        expect.hasAssertions();

        const { mic, result, unmount, socket } = renderVoice();

        await act(async () => {
            await result.current.startCall();
        });

        const micStop = mic().stop;
        const socketClose = socket().close;

        // The `useEffect` cleanup is the only thing wired to unmount.
        unmount();

        expect(micStop).toHaveBeenCalledTimes(1);
        expect(socketClose).toHaveBeenCalledTimes(1);
    });
});
