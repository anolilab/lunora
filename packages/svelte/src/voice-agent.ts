import type { FunctionReference, LunoraClient } from "@lunora/client";
import type { Readable } from "svelte/store";
import { get, writable } from "svelte/store";

import { agentNameFromReference, voiceCloseError, voiceSocketUrl, watchVoiceIdentity } from "../../../shared/voice-socket";
import { isClient } from "./agent";
import { getLunoraClient } from "./context";
import type { CreateMicrophone, CreateSpeaker, VoiceAudioFormat, VoiceMicrophone, VoiceSpeaker } from "./voice-audio";
import { createBrowserMicrophone, createBrowserSpeaker } from "./voice-audio";

/**
 * A server-to-client control frame (JSON). Client-safe mirror of
 * `@lunora/agent`'s `VoiceServerFrame`. Audio never rides these frames — it
 * arrives as separate binary WebSocket messages.
 */
type VoiceServerFrame =
    | { audioFormat: VoiceAudioFormat; type: "ready" }
    | { message: string; type: "error" }
    | { text: string; type: "assistant_delta" }
    | { text: string; type: "assistant_done" }
    | { text: string; type: "user_transcript" }
    | { type: "assistant_discarded" }
    | { type: "interrupted" };

/**
 * A client-to-server control frame (JSON). Client-safe mirror of
 * `@lunora/agent`'s `VoiceClientFrame`. `text` submits a typed turn (no audio);
 * `commit` closes the current spoken utterance; `interrupt` barges in on an
 * in-flight assistant turn.
 */
type VoiceClientFrame = { text: string; type: "text" } | { type: "commit" } | { type: "interrupt" };

/**
 * The `agents.<name>Voice` reference codegen emits for a voice-enabled agent — a
 * live, WS-backed session keyed by `threadKey`. A structural subset of the
 * generated member, so passing `api.agents.<name>Voice` type-checks.
 */
type VoiceReference = FunctionReference<"stream", { threadKey: string }, Record<string, unknown>>;

/** The lifecycle of a voice call, mirrored to the UI. */
type VoiceStatus = "idle" | "listening" | "speaking" | "thinking";

/** A minimal structural subset of the DOM `WebSocket` the handle drives. */
interface VoiceSocket {
    binaryType: string;
    close: () => void;
    onclose: ((event: unknown) => void) | null;
    onerror: ((event: unknown) => void) | null;

    onmessage: ((event: { data: unknown }) => void) | null;
    onopen: ((event: unknown) => void) | null;
    readonly readyState: number;
    send: (data: ArrayBufferView | ArrayBufferLike | string) => void;
}

type CreateSocket = (url: string) => VoiceSocket;

interface VoiceAgentOptions {
    /**
     * Advanced/test seam: build the microphone capture subsystem. Defaults to a
     * `getUserMedia` + Web Audio implementation. Injected wholesale so the Web
     * Audio graph stays isolated (and mockable in a non-browser test env).
     */
    createMicrophone?: CreateMicrophone;

    /**
     * Advanced/test seam: open the transport. Defaults to the WebSocket
     * implementation the client was built with (`client.getWebSocketImpl()`),
     * NOT a raw `globalThis.WebSocket`.
     */
    createSocket?: CreateSocket;
    /** Advanced/test seam: build the audio playback subsystem. Defaults to a Web Audio implementation. */
    createSpeaker?: CreateSpeaker;

    /** Consecutive above-`interruptThreshold` chunks that trigger a barge-in. Default `3`. */
    interruptChunks?: number;
    /** Input RMS above which the user is treated as barging in while the agent speaks. Default `0.15`. */
    interruptThreshold?: number;
    /** Milliseconds of silence (after speech) that auto-commits an utterance. Default `1200`. */
    silenceDurationMs?: number;
    /** Input RMS below which audio counts as silence. Default `0.01`. */
    silenceThreshold?: number;
    /** The thread to converse on — shared with the agent's text turns. */
    threadKey: string;
    /** The generated `api.agents.<name>Voice` reference — identifies the voice DO endpoint. */
    voice: VoiceReference;
}

interface VoiceAgentHandle {
    /** Svelte readable store of the current input RMS (0–1) — drive a mic level meter. Read with `$audioLevel`. */
    audioLevel: Readable<number>;
    /** Svelte readable store: `true` once the WS `ready` handshake completed. Read with `$connected`. */
    connected: Readable<boolean>;
    /** Tear down the call: close the socket, stop the mic, release audio. Idempotent. Call in `onDestroy`. */
    endCall: () => void;
    /** Svelte readable store of the last transport/pipeline error, or `undefined`. Read with `$error`. */
    error: Readable<Error | undefined>;
    /** Svelte readable store of the live assistant text for the in-flight turn (grows via deltas; finalized on done). Read with `$interimTranscript`. */
    interimTranscript: Readable<string>;
    /** Svelte readable store: `true` while the mic is muted. Read with `$isMuted`. */
    isMuted: Readable<boolean>;
    /** Send a typed turn (no audio) — a text message spoken back by the agent. */
    sendText: (text: string) => void;
    /** Open the mic, connect the socket, and start the conversation. Idempotent while active. */
    startCall: () => Promise<void>;
    /** Svelte readable store of the current call lifecycle. Read with `$status`. */
    status: Readable<VoiceStatus>;
    /** Mute/unmute the microphone. Returns the new muted state. */
    toggleMute: () => boolean;
    /** Svelte readable store of the last finalized user utterance (STT result). Read with `$transcript`. */
    transcript: Readable<string>;
}

/** WebSocket `readyState` OPEN, read structurally so no DOM `WebSocket` global is required at module load. */
const WS_OPEN = 1;

const DEFAULT_SILENCE_THRESHOLD = 0.01;
const DEFAULT_SILENCE_DURATION_MS = 1200;
const DEFAULT_INTERRUPT_THRESHOLD = 0.15;
const DEFAULT_INTERRUPT_CHUNKS = 3;

/** Mutable per-call connection state, held in a closure so callbacks share one source of truth. */
interface VoiceConnection {
    audioFormat: VoiceAudioFormat;

    /**
     * `true` from the moment a turn is committed (`commit` / `text`) until it
     * completes — the `thinking` half of a turn, which `speaking` does not cover
     * because that only flips once the first `assistant_delta` lands. Together
     * they are the mic's `isTurnActive` gate: without the first half, turn
     * detection kept running through the whole STT+LLM window and ambient noise
     * fired a second, refused `commit`.
     */
    awaitingTurn: boolean;
    microphone: VoiceMicrophone | undefined;
    socket: VoiceSocket;
    speaker: VoiceSpeaker | undefined;

    speaking: boolean;

    /**
     * Set on a LOCAL barge-in to drop inbound audio frames until the server acks
     * the interrupt — otherwise audio already in flight (queued before the DO saw
     * the `interrupt`) would resurrect a speaker the user just silenced. Cleared
     * on the next `interrupted` / `user_transcript` / `ready` frame.
     */
    suppressAudio: boolean;

    /** Releases the `onAuthTokenChange` watch that ends the call on an identity switch. */
    unwatchIdentity: (() => void) | undefined;
}

const createVoiceAgentHandle = (client: LunoraClient, options: VoiceAgentOptions): VoiceAgentHandle => {
    const {
        createMicrophone = createBrowserMicrophone,
        createSpeaker = createBrowserSpeaker,
        createSocket,
        interruptChunks = DEFAULT_INTERRUPT_CHUNKS,
        interruptThreshold = DEFAULT_INTERRUPT_THRESHOLD,
        silenceDurationMs = DEFAULT_SILENCE_DURATION_MS,
        silenceThreshold = DEFAULT_SILENCE_THRESHOLD,
        threadKey,
        voice,
    } = options;

    const statusStore = writable<VoiceStatus>("idle");
    const connectedStore = writable(false);
    const transcriptStore = writable("");
    const interimTranscriptStore = writable("");
    const audioLevelStore = writable(0);
    const isMutedStore = writable(false);
    const errorStore = writable<Error | undefined>();

    // The live per-call connection (React's `connectionRef.current`) and the
    // "start in flight" guard (React's `startingRef.current`) — plain closure
    // variables, since a handle instance is created once per component.
    let current: VoiceConnection | undefined;
    let starting = false;

    const sendFrame = (frame: VoiceClientFrame): boolean => {
        const socket = current?.socket;

        if (socket?.readyState === WS_OPEN) {
            socket.send(JSON.stringify(frame));

            return true;
        }

        return false;
    };

    const teardown = (): void => {
        const connection = current;

        current = undefined;

        if (connection) {
            connection.unwatchIdentity?.();
            connection.microphone?.stop();
            connection.speaker?.stop();

            // Detach before closing: a frame that arrives (or was already queued)
            // after teardown would otherwise still run the handlers and write the
            // status/transcript/error of a call that no longer exists — the
            // handlers guard the CONNECTION mutations, not the UI writes.
            /* eslint-disable unicorn/prefer-add-event-listener -- the injectable `VoiceSocket` exposes only `on*` handler slots, not an EventTarget */
            // eslint-disable-next-line unicorn/no-null -- the socket seam types its handler slots as `... | null`
            connection.socket.onmessage = null;
            // eslint-disable-next-line unicorn/no-null -- as above
            connection.socket.onerror = null;
            // eslint-disable-next-line unicorn/no-null -- as above
            connection.socket.onclose = null;
            /* eslint-enable unicorn/prefer-add-event-listener */

            try {
                connection.socket.close();
            } catch {
                /* already closed */
            }
        }

        starting = false;
        connectedStore.set(false);
        statusStore.set("idle");
        audioLevelStore.set(0);
    };

    const endCall = teardown;

    const handleServerFrame = (frame: VoiceServerFrame): void => {
        const connection = current;

        switch (frame.type) {
            case "assistant_delta": {
                if (connection) {
                    connection.speaking = true;
                }

                statusStore.set("speaking");
                interimTranscriptStore.update((text) => text + frame.text);

                break;
            }
            case "assistant_discarded": {
                // The turn failed, so the text streamed for it is not an answer. Drop it,
                // and silence any of its audio still queued or in flight.
                if (connection) {
                    connection.suppressAudio = true;
                }

                connection?.speaker?.interrupt();
                interimTranscriptStore.set("");

                break;
            }
            case "assistant_done": {
                if (connection) {
                    connection.awaitingTurn = false;
                    connection.speaking = false;
                }

                interimTranscriptStore.set(frame.text);
                statusStore.set("listening");

                break;
            }
            case "error": {
                // A non-fatal turn failure: surface it and return the call to a
                // usable state rather than leaving it stuck "speaking"/"thinking".
                if (connection) {
                    connection.awaitingTurn = false;
                    connection.speaking = false;
                }

                errorStore.set(new Error(frame.message));
                statusStore.set("listening");

                break;
            }
            case "interrupted": {
                if (connection) {
                    connection.awaitingTurn = false;
                    connection.speaking = false;
                    connection.suppressAudio = false;
                }

                connection?.speaker?.interrupt();
                statusStore.set("listening");

                break;
            }
            case "ready": {
                if (connection) {
                    connection.audioFormat = frame.audioFormat;
                    connection.suppressAudio = false;
                }

                connectedStore.set(true);
                statusStore.set("listening");

                break;
            }
            case "user_transcript": {
                if (connection) {
                    connection.suppressAudio = false;
                }

                transcriptStore.set(frame.text);
                interimTranscriptStore.set("");
                statusStore.set("thinking");

                break;
            }
            default: {
                break;
            }
        }
    };

    const handleAudioChunk = (audio: Uint8Array): void => {
        const connection = current;

        if (!connection || connection.suppressAudio) {
            return;
        }

        connection.speaker ??= createSpeaker({ audioFormat: connection.audioFormat });
        connection.speaking = true;
        statusStore.set("speaking");
        connection.speaker.enqueue(audio);
    };

    const startCall = async (): Promise<void> => {
        if (current || starting) {
            return;
        }

        starting = true;
        errorStore.set(undefined);
        transcriptStore.set("");
        interimTranscriptStore.set("");

        let connection: VoiceConnection | undefined;

        try {
            const url = voiceSocketUrl({ agent: agentNameFromReference(voice["__lunoraRef"]), httpUrl: client.url, threadKey, wsUrl: client.wsUrl });
            // Default to the CLIENT's configured WebSocket implementation (not a
            // raw `globalThis.WebSocket`) — on React Native the client wraps this
            // constructor to inject the auth-headers factory's credential onto the
            // upgrade request, which a bare global reference would silently bypass,
            // leaving the voice socket uncredentialed on the native runtime
            // the auth design exists for.
            const openSocket: CreateSocket =
                createSocket ??
                ((target) => {
                    const WebSocketImpl = client.getWebSocketImpl() as unknown as (new (u: string) => VoiceSocket) | undefined;

                    if (!WebSocketImpl) {
                        throw new Error("voiceAgent: no WebSocket implementation available (pass createSocket explicitly)");
                    }

                    return new WebSocketImpl(target);
                });
            const socket = openSocket(url);

            socket.binaryType = "arraybuffer";

            connection = {
                audioFormat: "mp3",
                microphone: undefined,
                socket,
                speaker: undefined,
                speaking: false,
                awaitingTurn: false,
                suppressAudio: false,
                unwatchIdentity: undefined,
            };

            current = connection;

            // A voice socket's credential is fixed at the upgrade, so a sign-out
            // or user switch mid-call would otherwise leave the session running
            // (and writing its thread) as the previous user.
            connection.unwatchIdentity = watchVoiceIdentity(client, "voiceAgent", (identityError) => {
                if (current !== connection) {
                    return;
                }

                errorStore.set(identityError);
                teardown();
            });

            // The injectable `VoiceSocket` exposes only `on*` handler slots (not a
            // real EventTarget), so assign them directly.
            /* eslint-disable unicorn/prefer-add-event-listener -- the injectable `VoiceSocket` exposes only `on*` handler slots, not an EventTarget */
            socket.onmessage = (event): void => {
                if (typeof event.data === "string") {
                    try {
                        handleServerFrame(JSON.parse(event.data) as VoiceServerFrame);
                    } catch {
                        /* ignore malformed control frame */
                    }

                    return;
                }

                handleAudioChunk(new Uint8Array(event.data as ArrayBuffer));
            };

            socket.onerror = (): void => {
                errorStore.set(new Error("voiceAgent: voice socket error"));
            };

            socket.onclose = (event): void => {
                if (current !== connection) {
                    return;
                }

                const closeError = voiceCloseError("voiceAgent", event);

                if (closeError) {
                    errorStore.set(closeError);
                }

                teardown();
            };
            /* eslint-enable unicorn/prefer-add-event-listener */

            const microphone = await createMicrophone({
                interruptChunks,
                interruptThreshold,
                isTurnActive: () => (current?.speaking ?? false) || (current?.awaitingTurn ?? false),
                onAudio: (pcm) => {
                    if (socket.readyState === WS_OPEN) {
                        socket.send(pcm);
                    }
                },
                onInterrupt: () => {
                    sendFrame({ type: "interrupt" });
                    current?.speaker?.interrupt();

                    if (current) {
                        current.awaitingTurn = false;
                        current.speaking = false;
                        // Drop any audio already in flight until the server acks —
                        // cleared on the next `interrupted`/`user_transcript`/`ready`.
                        current.suppressAudio = true;
                    }

                    statusStore.set("listening");
                },
                onLevel: (rms) => {
                    audioLevelStore.set(rms);
                },
                onSilence: () => {
                    sendFrame({ type: "commit" });

                    if (current) {
                        current.awaitingTurn = true;
                    }

                    statusStore.set("thinking");
                },
                silenceDurationMs,
                silenceThreshold,
            });

            // The call may have been torn down while getUserMedia was pending.
            if (current === connection) {
                connection.microphone = microphone;
                isMutedStore.set(false);
                // Optimistically show "listening" once the mic is live — the server's
                // `ready` frame follows and flips `connected` true. Unless the agent is
                // ALREADY speaking: the DO streams its greeting right after `ready`,
                // routinely before `getUserMedia` resolves, and overwriting that would
                // report "listening" over audio the user is hearing.
                if (!connection.speaking) {
                    statusStore.set("listening");
                }
            } else {
                microphone.stop();
            }
        } catch (error_) {
            // `endCall()` then a second `startCall()` while `getUserMedia` was still
            // pending leaves this start owning a connection that is no longer current;
            // reporting its failure — or tearing down — would kill the NEWER call. The
            // success path above already checks the same identity. `connection` is
            // still `undefined` when the socket itself failed to open, which matches
            // the equally-undefined `current` and so reports normally.
            if (current === connection) {
                errorStore.set(error_ instanceof Error ? error_ : new Error(String(error_)));
                teardown();
            }
        } finally {
            starting = false;
        }
    };

    const toggleMute = (): boolean => {
        const next = !get(isMutedStore);

        current?.microphone?.setMuted(next);
        isMutedStore.set(next);

        return next;
    };

    const sendText = (text: string): void => {
        // Only advance to "thinking" if the frame actually reached an open socket;
        // otherwise the UI would stick in "thinking" with no call.
        if (sendFrame({ text, type: "text" })) {
            // A typed turn commits just like a spoken one, so park the mic's
            // silence timer for its duration too.
            if (current) {
                current.awaitingTurn = true;
            }

            statusStore.set("thinking");
        }
    };

    return {
        audioLevel: { subscribe: audioLevelStore.subscribe },
        connected: { subscribe: connectedStore.subscribe },
        endCall,
        error: { subscribe: errorStore.subscribe },
        interimTranscript: { subscribe: interimTranscriptStore.subscribe },
        isMuted: { subscribe: isMutedStore.subscribe },
        sendText,
        startCall,
        status: { subscribe: statusStore.subscribe },
        toggleMute,
        transcript: { subscribe: transcriptStore.subscribe },
    };
};

/**
 * A first-class voice-call surface for a voice-enabled agent: it opens a
 * WebSocket to the agent's `VoiceSessionDO`, captures mic audio as 16 kHz PCM,
 * streams the agent's synthesized speech back through the browser's audio output,
 * and mirrors the call lifecycle (`status`, `transcript`, `interimTranscript`,
 * `audioLevel`) to Svelte readable stores you read with `$`. Pass the generated
 * `api.agents.<name>Voice` reference (never a string), matching `agentChat`'s
 * reference-passing style. The Svelte counterpart to React's `useVoiceAgent`,
 * re-expressed as stores; the per-call connection lives in a closure variable (a
 * handle is created once per component, so no store-of-store indirection is
 * needed).
 *
 * v1 transport is plain binary WebSocket frames with push-to-talk / silence-timer
 * turn detection and client-side RMS barge-in. The heavy Web Audio capture and
 * playback subsystems are injectable (`createMicrophone` / `createSpeaker` /
 * `createSocket`) so the handle is drivable outside a browser.
 *
 * There is no auto-dispose in Svelte — call `endCall` in `onDestroy`
 * (`onDestroy(handle.endCall)`) to tear the call down if the component unmounts
 * mid-call.
 *
 * Pass `client` explicitly, or omit it to resolve the ambient client published by
 * `setLunoraClient`.
 */
export function voiceAgent(options: VoiceAgentOptions): VoiceAgentHandle;
export function voiceAgent(client: LunoraClient, options: VoiceAgentOptions): VoiceAgentHandle;
export function voiceAgent(clientOrOptions: VoiceAgentOptions | LunoraClient, maybeOptions?: VoiceAgentOptions): VoiceAgentHandle {
    const hasExplicitClient = isClient(clientOrOptions);
    const client = hasExplicitClient ? clientOrOptions : getLunoraClient();
    const options = (hasExplicitClient ? maybeOptions : clientOrOptions) as VoiceAgentOptions;

    return createVoiceAgentHandle(client, options);
}

export type { VoiceAgentHandle, VoiceAgentOptions, VoiceReference, VoiceStatus };
export type { VoiceAudioFormat } from "./voice-audio";
