import type { FetchLike } from "../../src/commands/run/handler";

/** A response body that retitles the window (OSC) and clears the screen. */
export const HOSTILE_BODY = "bad\u001B]0;owned\u0007\u001B[2Jtail";

/** {@link HOSTILE_BODY} with its controls stripped: what a sanitized message carries, byte for byte. */
export const HOSTILE_BODY_INERT = "bad]0;owned[2Jtail";

/** What a terminal acts on — the set `shared/display-safe.ts` strips: C0 but TAB, DEL, C1, and the BIDI overrides. */
// eslint-disable-next-line no-control-regex -- matching the controls is the assertion
export const TERMINAL_CONTROL = /[\u0000-\u0008\u000A-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069]/u;

/** The part of {@link TERMINAL_CONTROL} that `JSON.stringify` writes raw; it escapes C0 itself. */
export const JSON_RAW_CONTROL = /[\u007F-\u009F\u202A-\u202E\u2066-\u2069]/u;

/** A worker that answers `status` with `text` as its raw body. */
export const rawBodyFetch =
    (status: number, text: string): FetchLike =>
    async () => {
        return {
            json: async () => JSON.parse(text) as unknown,
            ok: status < 300,
            status,
            text: async () => text,
        };
    };
