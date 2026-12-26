import type { ErrorBody } from "@lunora/errors";
import { LunoraError } from "@lunora/errors";
import { describe, expect, it } from "vitest";

import type { HttpActionCtx as HttpActionContext } from "../src/index";
import { httpAction, httpRoute, httpRouter } from "../src/index";

/**
 * Every field of the client-facing error envelope (`ErrorBody`) has to reach the client through each transport
 * the server builds one for. A field added to `ErrorBody` and copied by only some of them is a defect a client
 * sees only on the transport that dropped it, so this builds an error carrying every optional field and reads each
 * transport's answer. `FIELDS` is keyed by every optional key of `ErrorBody`, so a new key fails the type check here
 * until it has a value, and then fails the test until each transport carries it or records why it does not.
 */

type OptionalKey = Exclude<keyof ErrorBody, "code" | "message">;

const FIELDS: { [Key in OptionalKey]-?: NonNullable<ErrorBody[Key]> } = {
    committed: true,
    data: { retryAfterMs: 1500 },
    docsUrl: "https://docs.example.test/errors#conflict",
    hint: "Re-read the row and retry.",
    why: "The row moved while the handler ran.",
};

const KEYS = Object.keys(FIELDS) as OptionalKey[];

const failure = (): LunoraError =>
    Object.assign(new LunoraError("CONFLICT", "stale", { data: FIELDS.data, docsUrl: FIELDS.docsUrl, hint: FIELDS.hint, why: FIELDS.why }), {
        committed: FIELDS.committed,
    });

const context = {} as HttpActionContext;

/** The error's body as the client reads it from a plain HTTP action. */
const httpActionBody = async (): Promise<Record<string, unknown>> => {
    const app = httpRouter();

    app.post(
        "/raw",
        httpAction(() => {
            throw failure();
        }),
    );

    const response = await app.fetch(new Request("https://x/raw", { method: "POST" }), { __lunoraCtx: context });

    return await response.json();
};

/** The error's body as the client reads it from the `error` event of a streamed route. */
const streamErrorFrame = async (): Promise<Record<string, unknown>> => {
    const route = httpRoute.get("/api/stream").stream(async function* failing() {
        yield { status: "pending" };

        throw failure();
    });
    const app = httpRouter();

    app.on("GET", "/api/stream", route);

    const response = await app.fetch(new Request("https://x/api/stream"), { __lunoraCtx: context });
    const text = await response.text();
    const block = text.split("\n\n").find((candidate) => candidate.includes("event: error"));
    const line = block?.split("\n").find((candidate) => candidate.startsWith("data: "));

    return JSON.parse(line?.slice("data: ".length) ?? "{}") as Record<string, unknown>;
};

/**
 * Keys a transport does not carry, each with the reason. Everything else in `FIELDS` has to arrive.
 */
const NOT_CARRIED: Readonly<Record<string, Partial<Record<OptionalKey, string>>>> = {
    "http action": {},
    "stream error frame": {},
};

const TRANSPORTS: ReadonlyArray<{ body: () => Promise<Record<string, unknown>>; name: string }> = [
    { body: httpActionBody, name: "http action" },
    { body: streamErrorFrame, name: "stream error frame" },
];

describe("every ErrorBody field reaches the client on every server transport", () => {
    describe.each(TRANSPORTS)("$name", ({ body, name }) => {
        it.each(KEYS)("carries %s", async (key) => {
            expect.assertions(1);

            const carried = NOT_CARRIED[name]?.[key] === undefined;
            const sent = await body();

            expect(sent[key]).toStrictEqual(carried ? FIELDS[key] : undefined);
        });
    });
});
