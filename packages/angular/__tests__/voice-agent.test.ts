import { DestroyRef, Injector, NgZone, runInInjectionContext } from "@angular/core";
import type { Mock } from "vitest";
import { describe, expect, it, vi } from "vitest";

import type { VoiceAgentOptions, VoiceAgentResult, VoiceReference } from "../src/voice-agent";
import { voiceAgent } from "../src/voice-agent";
import type { FakeDestroyRef } from "./fake-client";
import { createFakeClient, createFakeDestroyRef } from "./fake-client";

/** A server frame as it arrives on the socket (JSON control frame). */
type ServerFrame = Record<string, unknown>;

/** A fake WebSocket the test drives — records outbound frames and injects inbound ones. */
interface FakeSocket {
    binaryType: string;
    close: () => void;
    emitBinary: (bytes: Uint8Array) => void;
    emitServer: (frame: ServerFrame) => void;
    onclose: ((event: unknown) => void) | null;
    onerror: ((event: unknown) => void) | null;
    onmessage: ((event: { data: unknown }) => void) | null;

    onopen: ((event: unknown) => void) | null;
    readyState: number;
    send: (data: unknown) => void;
    readonly sent: unknown[];
}

/** The error the primitive raises when the signed-in identity moves mid-call. */
const IDENTITY_CHANGED = /identity changed during the call/;

const makeVoiceRef = (reference: string): VoiceReference => {
    return { __lunoraRef: reference };
};

/** A promise the test settles by hand — the `getUserMedia`-still-pending window. */
interface MicGate {
    promise: Promise<void>;
    reject: (error: Error) => void;
    resolve: () => void;
}

const micGate = (): MicGate => {
    let settle!: { reject: (error: Error) => void; resolve: () => void };
    const promise = new Promise<void>((resolve, reject) => {
        settle = { reject, resolve };
    });

    return { promise, reject: settle.reject, resolve: settle.resolve };
};

/** How the harness is configured for one test. */
interface VoiceHarnessOptions {
    /** Hold every `createMicrophone` call open on a {@link MicGate} the test settles. */
    gateMic?: boolean;
    /** The `__lunoraRef` the voice reference carries. */
    reference?: string;
    /** The thread key, plain or as the reactive getter form the primitive also accepts. */
    threadKey?: (() => string) | string;
    /** `LunoraClientOptions.wsUrl` on the fake client — absent by default. */
    wsUrl?: string;
}

/** A microphone controller exposed to the test so it can invoke the pipeline callbacks. */
interface MicHandle {
    config: Parameters<NonNullable<VoiceAgentOptions["createMicrophone"]>>[0];
    setMuted: Mock<(muted: boolean) => void>;
    stop: Mock<() => void>;
}

/** A speaker controller exposed to the test so it can assert playback. */
interface SpeakerHandle {
    enqueue: Mock<(audio: Uint8Array) => void>;
    interrupt: Mock<() => void>;
    stop: Mock<() => void>;
}

interface VoiceHarness {
    destroy: FakeDestroyRef;
    mic: () => MicHandle;
    /** Every `MicGate` a gated harness created, in call order. */
    micGates: MicGate[];
    /** Every URL the primitive opened a socket on, in order. */
    openedUrls: string[];
    result: VoiceAgentResult;
    /** Set the auth token (and optionally the subject) on the fake client. */
    setAuthToken: (token: string | null, subject: string | null) => void;
    /** Move a cookie-session identity: no token change, only `onIdentityChange`. */
    setCookieIdentity: (subject: string | null) => void;
    socket: () => FakeSocket;
    sockets: FakeSocket[];
    speaker: () => SpeakerHandle;
}

const renderVoice = ({ gateMic, reference = "agents:supportVoice", threadKey = "t1", wsUrl }: VoiceHarnessOptions = {}): VoiceHarness => {
    const fake = createFakeClient();
    const destroy = createFakeDestroyRef();

    // `voiceAgent` derives the WS endpoint from `client.url`; the fake omits it.
    (fake.asClient as unknown as Record<string, unknown>).url = "http://localhost:8787";

    if (wsUrl !== undefined) {
        (fake.asClient as unknown as Record<string, unknown>)["wsUrl"] = wsUrl;
    }

    let socketHandle: FakeSocket | undefined;
    let micHandle: MicHandle | undefined;
    let speakerHandle: SpeakerHandle | undefined;
    // Every URL the primitive asked for, in order. The harness used to drop its
    // `url` argument, which left the whole endpoint derivation asserted by nothing.
    const openedUrls: string[] = [];
    const sockets: FakeSocket[] = [];
    const micGates: MicGate[] = [];

    const createSocket = (url: string): FakeSocket => {
        const sent: unknown[] = [];
        const socket: FakeSocket = {
            binaryType: "blob",
            close: vi.fn<() => void>(),
            emitBinary: (bytes) => socket.onmessage?.({ data: bytes.buffer }),
            emitServer: (frame) => socket.onmessage?.({ data: JSON.stringify(frame) }),
            onclose: null,
            onerror: null,
            onmessage: null,
            onopen: null,
            readyState: 1,
            send: (data: unknown) => sent.push(data),
            sent,
        };

        openedUrls.push(url);
        sockets.push(socket);
        socketHandle = socket;

        return socket;
    };

    const createMicrophone: NonNullable<VoiceAgentOptions["createMicrophone"]> = async (config) => {
        const handle: MicHandle = { config, setMuted: vi.fn<(muted: boolean) => void>(), stop: vi.fn<() => void>() };

        micHandle = handle;

        if (gateMic) {
            const gate = micGate();

            micGates.push(gate);

            await gate.promise;
        }

        return { setMuted: handle.setMuted, stop: handle.stop };
    };

    const createSpeaker: NonNullable<VoiceAgentOptions["createSpeaker"]> = () => {
        const handle: SpeakerHandle = { enqueue: vi.fn<(audio: Uint8Array) => void>(), interrupt: vi.fn<() => void>(), stop: vi.fn<() => void>() };

        speakerHandle = handle;

        return { enqueue: handle.enqueue, interrupt: handle.interrupt, stop: handle.stop };
    };

    const result = voiceAgent({
        client: fake.asClient,
        createMicrophone,
        createSocket,
        createSpeaker,
        destroyRef: destroy.asDestroyRef,
        threadKey,
        voice: makeVoiceRef(reference),
    });

    return {
        destroy,
        mic: () => {
            if (!micHandle) {
                throw new Error("microphone was never created");
            }

            return micHandle;
        },
        result,
        micGates,
        openedUrls,
        setAuthToken: fake.asClient.setAuthToken.bind(fake.asClient),
        setCookieIdentity: fake.setCookieIdentity,
        socket: () => {
            if (!socketHandle) {
                throw new Error("socket was never opened");
            }

            return socketHandle;
        },
        sockets,
        speaker: () => {
            if (!speakerHandle) {
                throw new Error("speaker was never created");
            }

            return speakerHandle;
        },
    };
};

describe(voiceAgent, () => {
    it("opens the voice socket to the derived agent endpoint and reports ready", async () => {
        const { destroy, openedUrls, result, socket } = renderVoice();

        await result.startCall();

        expect(result.status()).toBe("listening");
        expect(result.connected()).toBe(false);

        socket().emitServer({ audioFormat: "mp3", type: "ready" });

        expect(result.connected()).toBe(true);
        expect(result.status()).toBe("listening");
        // The endpoint the primitive derived, in full.
        expect(openedUrls).toStrictEqual(["ws://localhost:8787/_lunora/voice/support?threadKey=t1"]);
        // The primitive flips the socket to binary framing for PCM/audio.
        expect(socket().binaryType).toBe("arraybuffer");

        destroy.destroy();
    });

    it("runs a full spoken turn: commit → transcript → deltas → audio → done", async () => {
        const { destroy, mic, result, socket, speaker } = renderVoice();

        await result.startCall();

        socket().emitServer({ audioFormat: "mp3", type: "ready" });

        // Silence-timer fires after the user speaks → commit frame + thinking.
        mic().config.onSilence();

        expect(socket().sent).toContainEqual(JSON.stringify({ type: "commit" }));
        expect(result.status()).toBe("thinking");

        socket().emitServer({ text: "what is the weather", type: "user_transcript" });

        expect(result.transcript()).toBe("what is the weather");
        expect(result.status()).toBe("thinking");

        socket().emitServer({ text: "It is ", type: "assistant_delta" });
        socket().emitServer({ text: "sunny.", type: "assistant_delta" });

        expect(result.status()).toBe("speaking");
        expect(result.interimTranscript()).toBe("It is sunny.");

        socket().emitBinary(new Uint8Array([1, 2, 3]));

        expect(speaker().enqueue).toHaveBeenCalledTimes(1);

        socket().emitServer({ text: "It is sunny.", type: "assistant_done" });

        expect(result.status()).toBe("listening");
        expect(result.interimTranscript()).toBe("It is sunny.");

        destroy.destroy();
    });

    it("streams captured PCM as binary frames and toggles mute", async () => {
        const { destroy, mic, result, socket } = renderVoice();

        await result.startCall();

        const pcm = new Uint8Array([9, 8, 7, 6]);

        mic().config.onAudio(pcm);

        expect(socket().sent).toContainEqual(pcm);

        result.toggleMute();

        expect(result.isMuted()).toBe(true);
        expect(mic().setMuted).toHaveBeenCalledWith(true);

        destroy.destroy();
    });

    it("barges in: interrupt frame + speaker interrupt while the agent speaks", async () => {
        const { destroy, mic, result, socket, speaker } = renderVoice();

        await result.startCall();

        socket().emitServer({ audioFormat: "mp3", type: "ready" });
        socket().emitServer({ text: "A very long answer", type: "assistant_delta" });
        // The agent's spoken audio creates the speaker the barge-in will cancel.
        socket().emitBinary(new Uint8Array([4, 5, 6]));

        expect(result.status()).toBe("speaking");

        mic().config.onInterrupt();

        expect(socket().sent).toContainEqual(JSON.stringify({ type: "interrupt" }));
        expect(speaker().interrupt).toHaveBeenCalledTimes(1);
        expect(result.status()).toBe("listening");

        destroy.destroy();
    });

    it("sends a typed turn and ends the call cleanly", async () => {
        const { destroy, mic, result, socket } = renderVoice();

        await result.startCall();

        result.sendText("hello there");

        expect(socket().sent).toContainEqual(JSON.stringify({ text: "hello there", type: "text" }));
        expect(result.status()).toBe("thinking");

        const micStop = mic().stop;
        const socketClose = socket().close;

        result.endCall();

        expect(result.status()).toBe("idle");
        expect(micStop).toHaveBeenCalledTimes(1);
        expect(socketClose).toHaveBeenCalledTimes(1);

        destroy.destroy();
    });

    it("derives the agent name from a non-prefixed reference", async () => {
        // A ref that lost its namespace still resolves the agent name (strip Voice suffix).
        const { destroy, openedUrls, result, socket } = renderVoice({ reference: "supportVoice" });

        await result.startCall();

        socket().emitServer({ audioFormat: "wav", type: "ready" });

        expect(result.connected()).toBe(true);
        // The `Voice` suffix strip is only observable in the URL: without it the
        // endpoint would read `/_lunora/voice/supportVoice`.
        expect(openedUrls).toStrictEqual(["ws://localhost:8787/_lunora/voice/support?threadKey=t1"]);

        destroy.destroy();
    });

    it("builds the voice endpoint from the agent name, the threadKey, and the client's socket origin", async () => {
        const { destroy, openedUrls, result } = renderVoice();

        await result.startCall();

        // The whole derivation — `agents:` strip, `Voice` strip, ws(s) scheme,
        // path, encoded threadKey — is only ever observable here.
        expect(openedUrls).toStrictEqual(["ws://localhost:8787/_lunora/voice/support?threadKey=t1"]);

        destroy.destroy();
    });

    it("opens voice on the client's configured wsUrl host, not its HTTP host", async () => {
        const { destroy, openedUrls, result } = renderVoice({ wsUrl: "wss://sockets.example.com/_lunora/ws" });

        await result.startCall();

        expect(openedUrls).toStrictEqual(["wss://sockets.example.com/_lunora/voice/support?threadKey=t1"]);

        destroy.destroy();
    });

    it("surfaces a server error frame and returns the call to a usable state", async () => {
        const { destroy, result, socket } = renderVoice();

        await result.startCall();

        socket().emitServer({ audioFormat: "mp3", type: "ready" });
        socket().emitServer({ text: "what is the weather", type: "user_transcript" });

        expect(result.status()).toBe("thinking");

        socket().emitServer({ message: "the model is unavailable", type: "error" });

        expect(result.error()?.message).toBe("the model is unavailable");
        expect(result.status()).toBe("listening");

        destroy.destroy();
    });

    it("drops the streamed prefix of a failed turn", async () => {
        const { destroy, result, socket } = renderVoice();

        await result.startCall();

        socket().emitServer({ audioFormat: "mp3", type: "ready" });
        socket().emitServer({ text: "what is the weather", type: "user_transcript" });
        socket().emitServer({ text: "It is ", type: "assistant_delta" });

        expect(result.interimTranscript()).toBe("It is ");

        socket().emitServer({ type: "assistant_discarded" });
        socket().emitServer({ message: "stream truncated", type: "error" });

        expect(result.interimTranscript()).toBe("");
        expect(result.error()?.message).toBe("stream truncated");
        expect(result.status()).toBe("listening");

        destroy.destroy();
    });

    it("starts a retried turn's text from empty, not from the failed attempt's prefix", async () => {
        const { destroy, result, socket } = renderVoice();

        await result.startCall();

        socket().emitServer({ audioFormat: "mp3", type: "ready" });
        socket().emitServer({ text: "what is the weather", type: "user_transcript" });
        socket().emitServer({ text: "It is ", type: "assistant_delta" });
        socket().emitServer({ message: "stream truncated", type: "error" });
        socket().emitServer({ text: "what is the weather", type: "user_transcript" });
        socket().emitServer({ text: "It is sunny.", type: "assistant_delta" });

        expect(result.interimTranscript()).toBe("It is sunny.");

        destroy.destroy();
    });

    it("names an expired credential instead of going quietly idle (TOKEN_EXPIRED + close 4001)", async () => {
        const { result, socket } = renderVoice();

        await result.startCall();

        // Byte-for-byte the frame `dropExpiredCredentialSocket` sends.
        socket().emitServer({
            code: "TOKEN_EXPIRED",
            error: { code: "TOKEN_EXPIRED", message: "authentication token expired" },
            message: "authentication token expired",
            type: "error",
        });

        expect(result.error()?.message).toBe("authentication token expired");

        socket().onclose?.({ code: 4001, reason: "token_expired" });

        // The close code is what separates a lapsed credential from a dropped network.
        expect(result.error()?.message).toBe("voiceAgent: authentication token expired — refresh the credential and start a new call");
        expect(result.status()).toBe("idle");
    });

    it("reports a transport error and tears the call down when the socket closes", async () => {
        const { mic, result, socket } = renderVoice();

        await result.startCall();

        socket().onerror?.({});

        expect(result.error()?.message).toBe("voiceAgent: voice socket error");

        const micStop = mic().stop;

        socket().onclose?.({ code: 1006 });

        expect(result.status()).toBe("idle");
        expect(micStop).toHaveBeenCalledTimes(1);
    });

    it("acks a server interrupted frame: silences the speaker and returns to listening", async () => {
        const { destroy, result, socket, speaker } = renderVoice();

        await result.startCall();

        socket().emitServer({ audioFormat: "mp3", type: "ready" });
        socket().emitServer({ text: "A very long answer", type: "assistant_delta" });
        socket().emitBinary(new Uint8Array([4, 5, 6]));

        expect(result.status()).toBe("speaking");

        socket().emitServer({ type: "interrupted" });

        expect(speaker().interrupt).toHaveBeenCalledTimes(1);
        expect(result.status()).toBe("listening");

        destroy.destroy();
    });

    it("writes no state from frames that arrive after the call ended", async () => {
        const { result, socket } = renderVoice();

        await result.startCall();

        socket().emitServer({ audioFormat: "mp3", type: "ready" });

        const stale = socket();

        result.endCall();

        stale.emitServer({ text: "a transcript nobody is listening for", type: "user_transcript" });
        stale.emitBinary(new Uint8Array([1, 2, 3]));
        stale.onerror?.({});

        expect(result.status()).toBe("idle");
        expect(result.transcript()).toBe("");
        expect(result.error()).toBeUndefined();
    });

    it("lets a stale start's microphone failure alone: the call that replaced it keeps running", async () => {
        const { micGates, result, sockets } = renderVoice({ gateMic: true });

        // Start #1 parks on `getUserMedia`; the user hangs up and starts again.
        const abandoned = result.startCall();

        result.endCall();

        const live = result.startCall();

        await (async () => {
            micGates[0]?.reject(new Error("microphone permission denied"));
            await abandoned;
            micGates[1]?.resolve();
            await live;
        })();

        expect(sockets).toHaveLength(2);
        // The abandoned start's `catch` must not reach the newer call.
        expect(sockets[1]?.close).not.toHaveBeenCalled();
        expect(result.status()).toBe("listening");
        expect(result.error()).toBeUndefined();
    });

    it("keeps reporting speaking when the greeting starts before the microphone resolves", async () => {
        const { destroy, micGates, result, socket, speaker } = renderVoice({ gateMic: true });

        const pending = result.startCall();

        // The DO sends `ready` and streams its greeting straight away — routinely
        // before `getUserMedia` has resolved.
        socket().emitServer({ audioFormat: "mp3", type: "ready" });
        socket().emitBinary(new Uint8Array([1, 2, 3]));

        expect(result.status()).toBe("speaking");

        await (async () => {
            micGates[0]?.resolve();
            await pending;
        })();

        expect(result.status()).toBe("speaking");
        expect(speaker().enqueue).toHaveBeenCalledTimes(1);

        destroy.destroy();
    });

    it("is idempotent at the edges: duplicate startCall, sendText with no open socket, toggleMute before a call", async () => {
        const { destroy, result, sockets } = renderVoice();

        expect(result.toggleMute()).toBe(true);

        expect(result.isMuted()).toBe(true);

        // No socket yet: the frame is dropped and the UI must not claim "thinking".
        result.sendText("hello");

        expect(result.status()).toBe("idle");

        await result.startCall();
        await result.startCall();

        expect(sockets).toHaveLength(1);

        // A socket that has since closed refuses the frame the same way.
        sockets[0]!.readyState = 3;
        result.sendText("hello again");

        expect(result.status()).toBe("listening");
        expect(sockets[0]?.sent).toStrictEqual([]);

        destroy.destroy();
    });

    it("tears the call down when its owner is disposed", async () => {
        const { mic, destroy, result, socket } = renderVoice();

        await result.startCall();

        const micStop = mic().stop;
        const socketClose = socket().close;

        // `destroyRef.onDestroy(teardown)` is the only thing wired to destruction.
        destroy.destroy();

        expect(micStop).toHaveBeenCalledTimes(1);
        expect(socketClose).toHaveBeenCalledTimes(1);
    });

    it("defaults the socket to the client's configured WebSocket implementation, not a raw global (RN-01 regression)", async () => {
        const fake = createFakeClient();
        const destroy = createFakeDestroyRef();

        (fake.asClient as unknown as Record<string, unknown>).url = "http://localhost:8787";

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

        (fake.asClient as unknown as { getWebSocketImpl: () => unknown }).getWebSocketImpl = () => FakeWebSocketImpl;

        // No `createSocket` — the primitive must fall back to `client.getWebSocketImpl()`.
        const result = voiceAgent({
            client: fake.asClient,
            createMicrophone: async () => {
                return { setMuted: vi.fn<(muted: boolean) => void>(), stop: vi.fn<() => void>() };
            },
            createSpeaker: () => {
                return { enqueue: vi.fn<(audio: Uint8Array) => void>(), interrupt: vi.fn<() => void>(), stop: vi.fn<() => void>() };
            },
            destroyRef: destroy.asDestroyRef,
            threadKey: "t1",
            voice: makeVoiceRef("agents:supportVoice"),
        });

        await result.startCall();

        expect(FakeWebSocketImpl).toHaveBeenCalledTimes(1);
        expect(openedUrls).toStrictEqual(["ws://localhost:8787/_lunora/voice/support?threadKey=t1"]);

        destroy.destroy();
    });

    it("resolves a reactive threadKey afresh every time a call opens", async () => {
        let key = "t1";
        const { destroy, openedUrls, result } = renderVoice({ threadKey: () => key });

        await result.startCall();
        result.endCall();

        key = "t2";

        await result.startCall();

        // A `Signal<string>` is a getter, so this is the signal form too: destructuring
        // the key once froze every later call onto the thread the component started on.
        expect(openedUrls).toStrictEqual(["ws://localhost:8787/_lunora/voice/support?threadKey=t1", "ws://localhost:8787/_lunora/voice/support?threadKey=t2"]);

        destroy.destroy();
    });

    it("registers the socket and the capture graph outside Angular’s zone", async () => {
        const fake = createFakeClient();

        (fake.asClient as unknown as Record<string, unknown>).url = "http://localhost:8787";

        const zone = { runOutsideAngular: vi.fn<<T>(task: () => T) => T>((task) => task()) };
        const injector = Injector.create({
            providers: [
                { provide: NgZone, useValue: zone },
                { provide: DestroyRef, useValue: { onDestroy: () => () => undefined } },
            ],
        });

        let result!: VoiceAgentResult;

        runInInjectionContext(injector, () => {
            result = voiceAgent({
                client: fake.asClient,
                createMicrophone: async () => {
                    return { setMuted: vi.fn<(muted: boolean) => void>(), stop: vi.fn<() => void>() };
                },
                createSocket: () => {
                    return {
                        binaryType: "blob",
                        close: vi.fn<() => void>(),
                        onclose: null,
                        onerror: null,
                        onmessage: null,
                        onopen: null,
                        readyState: 1,
                        send: vi.fn<(data: unknown) => void>(),
                    };
                },
                createSpeaker: () => {
                    return { enqueue: vi.fn<(audio: Uint8Array) => void>(), interrupt: vi.fn<() => void>(), stop: vi.fn<() => void>() };
                },
                threadKey: "t1",
                voice: makeVoiceRef("agents:supportVoice"),
            });
        });

        await result.startCall();

        // Once for the socket, once for the capture graph: their callbacks fire at
        // audio rate, and inside the zone each one is an app-wide change-detection pass.
        expect(zone.runOutsideAngular).toHaveBeenCalledTimes(2);
    });

    // A voice socket's credential is fixed at the upgrade, so nothing
    // re-credentials it. `LunoraClient` bounces its OWN sockets on a credential
    // change; nothing bounced this one, so a sign-out or user switch left the
    // call running (and writing its thread) under the previous user.
    it("ends the call when the signed-in identity changes", async () => {
        expect.hasAssertions();

        const { mic, result, setAuthToken, socket } = renderVoice();

        setAuthToken("token-a", "user-a");
        await result.startCall();

        const micStop = mic().stop;
        const socketClose = socket().close;

        setAuthToken("token-b", "user-b");

        expect(result.status()).toBe("idle");
        expect(result.error()?.message).toMatch(IDENTITY_CHANGED);
        expect(micStop).toHaveBeenCalledTimes(1);
        expect(socketClose).toHaveBeenCalledTimes(1);
    });

    // A cookie session holds no token, so its sign-out or user switch moves
    // none: the client reports it through `onIdentityChange` alone.
    it("ends the call when a cookie session switches users", async () => {
        expect.hasAssertions();

        const { mic, result, setCookieIdentity, socket } = renderVoice();

        setCookieIdentity("user-a");
        await result.startCall();

        const micStop = mic().stop;
        const socketClose = socket().close;

        setCookieIdentity("user-b");

        expect(result.status()).toBe("idle");
        expect(result.error()?.message).toMatch(IDENTITY_CHANGED);
        expect(micStop).toHaveBeenCalledTimes(1);
        expect(socketClose).toHaveBeenCalledTimes(1);
    });

    it("ends the call on a cookie-session sign-out", async () => {
        expect.hasAssertions();

        const { mic, result, setCookieIdentity, socket } = renderVoice();

        setCookieIdentity("user-a");
        await result.startCall();

        const micStop = mic().stop;
        const socketClose = socket().close;

        setCookieIdentity(null);

        expect(result.status()).toBe("idle");
        expect(result.error()?.message).toMatch(IDENTITY_CHANGED);
        expect(micStop).toHaveBeenCalledTimes(1);
        expect(socketClose).toHaveBeenCalledTimes(1);
    });

    it("keeps the call alive through a same-subject token refresh", async () => {
        expect.hasAssertions();

        const { mic, result, setAuthToken, socket } = renderVoice();

        setAuthToken("token-a", "user-a");
        await result.startCall();

        const micStop = mic().stop;
        const socketClose = socket().close;

        // A routine JWT refresh: new token, same subject — the identity did not
        // move, so dropping the call here would be the regression.
        setAuthToken("token-a2", "user-a");

        expect(result.status()).not.toBe("idle");
        expect(result.error()).toBeUndefined();
        expect(micStop).not.toHaveBeenCalled();
        expect(socketClose).not.toHaveBeenCalled();

        result.endCall();
    });

    it("releases the identity watch when the call ends", async () => {
        expect.hasAssertions();

        const { result, setAuthToken } = renderVoice();

        setAuthToken("token-a", "user-a");
        await result.startCall();
        result.endCall();

        // A watch left registered past teardown would set an error on a call
        // that no longer exists.
        setAuthToken("token-b", "user-b");

        expect(result.error()).toBeUndefined();
    });

    it("drops audio still in flight after a local barge-in, until the server acks", async () => {
        expect.hasAssertions();

        const { mic, result, socket, speaker } = renderVoice();

        await result.startCall();

        socket().emitServer({ audioFormat: "mp3", type: "ready" });
        socket().emitServer({ text: "It is sunny.", type: "assistant_delta" });
        socket().emitBinary(new Uint8Array([1, 2, 3]));

        expect(speaker().enqueue).toHaveBeenCalledTimes(1);

        // Local barge-in. The DO has not seen the `interrupt` yet, so audio it
        // already sent is still arriving; playing it would resurrect the speaker
        // the user just silenced.
        mic().config.onInterrupt();
        socket().emitBinary(new Uint8Array([4, 5, 6]));
        socket().emitBinary(new Uint8Array([7, 8, 9]));

        expect(speaker().enqueue).toHaveBeenCalledTimes(1);

        // The server acks — suppression lifts and the next turn's audio plays.
        socket().emitServer({ type: "interrupted" });
        socket().emitBinary(new Uint8Array([10, 11, 12]));

        expect(speaker().enqueue).toHaveBeenCalledTimes(2);

        result.endCall();
    });

    it("lifts barge-in suppression on a user_transcript frame too", async () => {
        expect.hasAssertions();

        const { mic, result, socket, speaker } = renderVoice();

        await result.startCall();

        socket().emitServer({ audioFormat: "mp3", type: "ready" });
        socket().emitServer({ text: "It is sunny.", type: "assistant_delta" });
        socket().emitBinary(new Uint8Array([1, 2, 3]));

        expect(speaker().enqueue).toHaveBeenCalledTimes(1);

        mic().config.onInterrupt();
        socket().emitBinary(new Uint8Array([4, 5, 6]));

        expect(speaker().enqueue).toHaveBeenCalledTimes(1);

        // A barge-in the DO answers by transcribing the new utterance never
        // emits `interrupted`. If suppression only lifted there, every later
        // frame of the call would be dropped and the agent would go permanently
        // silent.
        socket().emitServer({ text: "actually, tomorrow", type: "user_transcript" });
        socket().emitBinary(new Uint8Array([7, 8, 9]));

        expect(speaker().enqueue).toHaveBeenCalledTimes(2);

        result.endCall();
    });

    it("parks the mic's turn detector for the whole committed turn, not just while the agent speaks", async () => {
        expect.hasAssertions();

        const { mic, result, socket } = renderVoice();

        await result.startCall();

        socket().emitServer({ audioFormat: "mp3", type: "ready" });

        expect(mic().config.isTurnActive()).toBe(false);

        mic().config.onSilence();

        // Committed. Gated only on "audibly speaking", turn detection kept
        // running through the whole STT+LLM window: ambient noise at the 0.01 RMS
        // silence threshold plus another quiet gap fired a SECOND `commit`, which
        // the DO refuses — and that refusal returns before draining the audio
        // buffer, so the buffered PCM leaked into the next utterance.
        expect(result.status()).toBe("thinking");
        expect(mic().config.isTurnActive()).toBe(true);

        // `user_transcript` is mid-turn, not the end of one.
        socket().emitServer({ text: "what is the weather", type: "user_transcript" });

        expect(mic().config.isTurnActive()).toBe(true);

        socket().emitServer({ text: "It is sunny.", type: "assistant_delta" });
        socket().emitServer({ text: "It is sunny.", type: "assistant_done" });

        expect(mic().config.isTurnActive()).toBe(false);

        result.endCall();
    });

    it("un-parks the mic's turn detector when a turn ends without speech (an error frame)", async () => {
        expect.hasAssertions();

        const { mic, result, socket } = renderVoice();

        await result.startCall();

        socket().emitServer({ audioFormat: "mp3", type: "ready" });
        mic().config.onSilence();

        expect(mic().config.isTurnActive()).toBe(true);

        // A turn that fails never emits `assistant_done`. If the flag only
        // cleared there, the mic would stay parked for the rest of the call and
        // the user could never take another turn by speaking.
        socket().emitServer({ message: "model unavailable", type: "error" });

        expect(mic().config.isTurnActive()).toBe(false);

        result.endCall();
    });
});
