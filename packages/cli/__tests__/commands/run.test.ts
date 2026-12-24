import { describe, expect, it } from "vitest";

import type { FetchLike } from "../../src/commands/run/handler";
import { runRpcCommand } from "../../src/commands/run/handler";
import { EXIT_CODE } from "../../src/util/exit-code";
import type { Logger } from "../../src/util/logger";
import { JSON_RAW_CONTROL } from "../helpers/terminal-control";

const silentLogger = (): Logger => {
    return {
        error: () => {},
        info: () => {},
        success: () => {},
        warn: () => {},
    };
};

/**
 * A fetch stub for the "must never reach the network" cases: it records that it
 * was called — which is the failure those tests pin — and answers a bare 200.
 */
const recordingFetch = (): { called: () => boolean; fetchImpl: FetchLike } => {
    let called = false;

    return {
        called: () => called,
        fetchImpl: async () => {
            called = true;

            return {
                json: async () => {
                    return {};
                },
                ok: true,
                status: 200,
                text: async () => "",
            };
        },
    };
};

describe("lunora run", () => {
    it("pOSTs the RPC payload to the configured URL", async () => {
        expect.assertions(4);

        const calls: { body: unknown; url: string }[] = [];

        const fetchImpl: FetchLike = async (url, init) => {
            calls.push({ body: init?.body ? JSON.parse(init.body) : undefined, url });

            return {
                json: async () => {
                    return { ok: true, result: 42 };
                },
                ok: true,
                status: 200,
                text: async () => "",
            };
        };

        const result = await runRpcCommand({
            args: JSON.stringify({ channelId: "channel:1", text: "hi" }),
            fetchImpl,
            functionPath: "messages:send",
            logger: silentLogger(),
            url: "http://localhost:9999",
        });

        expect(result.code).toBe(0);
        expect(result.requestUrl).toBe("http://localhost:9999/_lunora/rpc");
        expect(calls).toHaveLength(1);
        expect(calls[0]?.body).toEqual({
            args: { channelId: "channel:1", text: "hi" },
            functionPath: "messages:send",
        });
    });

    it("attaches --shard to the payload when given", async () => {
        expect.assertions(1);

        const calls: { body: unknown }[] = [];

        const fetchImpl: FetchLike = async (_url, init) => {
            calls.push({ body: init?.body ? JSON.parse(init.body) : undefined });

            return {
                json: async () => {
                    return { ok: true };
                },
                ok: true,
                status: 200,
                text: async () => "",
            };
        };

        await runRpcCommand({
            fetchImpl,
            functionPath: "messages:list",
            logger: silentLogger(),
            shard: "channel:42",
        });

        expect((calls[0]?.body as { shardKey?: string })?.shardKey).toBe("channel:42");
    });

    it("returns non-zero on HTTP error responses", async () => {
        expect.assertions(1);

        const fetchImpl: FetchLike = async () => {
            return {
                json: async () => {
                    return { error: "boom" };
                },
                ok: false,
                status: 500,
                text: async () => "",
            };
        };

        const result = await runRpcCommand({
            fetchImpl,
            functionPath: "x:y",
            logger: silentLogger(),
        });

        expect(result.code).toBe(1);
    });

    it("surfaces a non-JSON error body without throwing on a consumed stream", async () => {
        expect.assertions(3);

        // Mirror undici/Node fetch: reading the body twice throws. The old
        // code did `json()` (which disturbs the stream on non-JSON input) then
        // fell back to `text()` on the consumed body — throwing "Body is
        // unusable" and masking the real server message. The fix reads the
        // body exactly once via text(), so this must surface the plain text.
        let bodyRead = false;

        const fetchImpl: FetchLike = async () => {
            return {
                json: async () => {
                    bodyRead = true;

                    throw new SyntaxError("Unexpected token '<', \"<html>...\" is not valid JSON");
                },
                ok: false,
                status: 502,
                text: async () => {
                    if (bodyRead) {
                        throw new TypeError("Body is unusable");
                    }

                    bodyRead = true;

                    return "<html><body>502 Bad Gateway</body></html>";
                },
            };
        };

        const result = await runRpcCommand({
            fetchImpl,
            functionPath: "x:y",
            logger: silentLogger(),
        });

        expect(result.code).toBe(EXIT_CODE.UNAVAILABLE);
        expect(bodyRead).toBe(true);
        expect(result.body).toBe("<html><body>502 Bad Gateway</body></html>");
    });

    it("prints the response body as indented JSON, unchanged when it holds nothing a terminal acts on", async () => {
        expect.assertions(1);

        const infos: string[] = [];
        const body = { error: { code: "NOPE", message: "plain\ttext" } };

        await runRpcCommand({
            fetchImpl: async () => {
                return { json: async () => body, ok: false, status: 500, text: async () => JSON.stringify(body) };
            },
            functionPath: "x:y",
            logger: { ...silentLogger(), info: (message) => infos.push(message) },
        });

        expect(infos).toContain(JSON.stringify(body, undefined, 2));
    });

    it("escapes the C1 and BIDI controls JSON leaves raw in a printed response body, so it parses back unchanged", async () => {
        expect.assertions(3);

        const infos: string[] = [];
        const body = { error: { message: "a\u009B2Jb\u202Ec\u007F" } };

        await runRpcCommand({
            fetchImpl: async () => {
                return { json: async () => body, ok: false, status: 500, text: async () => JSON.stringify(body) };
            },
            functionPath: "x:y",
            logger: { ...silentLogger(), info: (message) => infos.push(message) },
        });

        const printed = infos.find((line) => line.includes('"message"'));

        expect(printed).toContain(String.raw`a\u009b2Jb\u202ec\u007f`);
        expect(printed).not.toMatch(JSON_RAW_CONTROL);
        expect(JSON.parse(printed ?? "")).toStrictEqual(body);
    });

    it("returns non-zero when --args is invalid JSON", async () => {
        expect.assertions(2);

        const errors: string[] = [];

        const fetchImpl: FetchLike = async () => {
            return {
                json: async () => {
                    return {};
                },
                ok: true,
                status: 200,
                text: async () => "",
            };
        };

        const result = await runRpcCommand({
            args: "not json",
            fetchImpl,
            functionPath: "x:y",
            logger: { ...silentLogger(), error: (message) => errors.push(message) },
        });

        expect(result.code).toBe(EXIT_CODE.USAGE);
        expect(errors.join("\n")).toContain("failed to parse --args");
    });

    it("returns non-zero when --args parses to a non-object", async () => {
        expect.assertions(2);

        const errors: string[] = [];
        const { called, fetchImpl } = recordingFetch();

        const result = await runRpcCommand({
            args: "5",
            fetchImpl,
            functionPath: "x:y",
            logger: { ...silentLogger(), error: (message) => errors.push(message) },
        });

        expect(result.code).toBe(EXIT_CODE.USAGE);
        expect(called()).toBe(false);
    });

    it("refuses --claims without --as instead of making an anonymous call", async () => {
        expect.assertions(3);

        const errors: string[] = [];
        const { called, fetchImpl } = recordingFetch();

        // Regression: `claims` was only threaded into the `runAs` branch, so this
        // exited 0 having made an ANONYMOUS call — an authoritative-looking wrong
        // answer when debugging a claims-gated procedure.
        const result = await runRpcCommand({
            claims: JSON.stringify({ role: "admin" }),
            fetchImpl,
            functionPath: "x:y",
            logger: { ...silentLogger(), error: (message) => errors.push(message) },
            url: "http://localhost:9999",
        });

        expect(result.code).toBe(EXIT_CODE.USAGE);
        expect(called()).toBe(false);
        expect(errors.join("\n")).toContain("--claims requires --as");
    });
});

/** Capture the single request a run makes, answering with `status`/`text`. */
const capturing = (
    calls: { body: Record<string, unknown>; headers?: Record<string, string>; url: string }[],
    replyStatus = 200,
    replyText = "{}",
): FetchLike => {
    const reply = { status: replyStatus, text: replyText };

    return async (url, init) => {
        calls.push({ body: init?.body ? (JSON.parse(init.body) as Record<string, unknown>) : {}, headers: init?.headers, url });

        return {
            json: async () => JSON.parse(reply.text) as unknown,
            ok: reply.status < 400,
            status: reply.status,
            text: async () => reply.text,
        };
    };
};

describe("lunora run --as", () => {
    it("dispatches through the admin runAs op, nesting the target call", async () => {
        expect.assertions(3);

        const calls: { body: Record<string, unknown>; headers?: Record<string, string>; url: string }[] = [];

        await runRpcCommand({
            args: JSON.stringify({ text: "hi" }),
            as: "user_123",
            fetchImpl: capturing(calls),
            functionPath: "messages:send",
            logger: silentLogger(),
            token: "admin-secret",
            url: "http://localhost:9999",
        });

        // A plain RPC carries no session, so an app with `authorizeShard` denies
        // it; `runAs` forges the identity and is admin-gated instead.
        expect(calls[0]?.body["functionPath"]).toBe("__lunora_admin__:runAs");
        // `identity` is absent, not null: an undefined claims bag drops out of the JSON body.
        expect(calls[0]?.body["args"]).toStrictEqual({ args: { text: "hi" }, functionPath: "messages:send", userId: "user_123" });
        expect(calls[0]?.headers?.["authorization"]).toBe("Bearer admin-secret");
    });

    it("forwards extra claims alongside the user id", async () => {
        expect.assertions(1);

        const calls: { body: Record<string, unknown>; headers?: Record<string, string>; url: string }[] = [];

        await runRpcCommand({
            as: "user_123",
            claims: JSON.stringify({ org: "acme" }),
            fetchImpl: capturing(calls),
            functionPath: "messages:list",
            logger: silentLogger(),
            token: "admin-secret",
            url: "http://localhost:9999",
        });

        expect((calls[0]?.body["args"] as Record<string, unknown>)["identity"]).toStrictEqual({ org: "acme" });
    });

    it("refuses to run as an identity without an admin bearer", async () => {
        expect.assertions(2);

        const calls: { body: Record<string, unknown>; headers?: Record<string, string>; url: string }[] = [];
        const messages: string[] = [];
        const logger = { ...silentLogger(), error: (message: string) => messages.push(message) };

        // A remote target never falls back to `.dev.vars`, so this has no source.
        const result = await runRpcCommand({
            as: "user_123",
            fetchImpl: capturing(calls),
            functionPath: "messages:list",
            logger,
            url: "https://app.example.com",
        });

        expect(result.code).toBe(EXIT_CODE.AUTH);
        expect(calls).toHaveLength(0);
    });

    it("sends the admin bearer for a reserved admin path even without --as", async () => {
        expect.assertions(2);

        const calls: { body: Record<string, unknown>; headers?: Record<string, string>; url: string }[] = [];

        await runRpcCommand({
            fetchImpl: capturing(calls),
            functionPath: "__lunora_admin__:listTables",
            logger: silentLogger(),
            token: "admin-secret",
            url: "http://localhost:9999",
        });

        expect(calls[0]?.headers?.["authorization"]).toBe("Bearer admin-secret");
        expect(calls[0]?.body["functionPath"]).toBe("__lunora_admin__:listTables");
    });

    it("refuses to put the admin bearer on the wire in cleartext to a remote host", async () => {
        expect.assertions(2);

        const calls: { body: Record<string, unknown>; headers?: Record<string, string>; url: string }[] = [];
        const messages: string[] = [];
        const logger = { ...silentLogger(), error: (message: string) => messages.push(message) };

        // The bearer is full-access admin; a MITM on a plaintext hop would own the
        // deployment. Every other bearer-carrying command refuses this, and so
        // must `run --as`.
        const result = await runRpcCommand({
            as: "user_123",
            fetchImpl: capturing(calls),
            functionPath: "messages:list",
            logger,
            token: "admin-secret",
            url: "http://staging.example.com",
        });

        expect(result.code).toBe(EXIT_CODE.USAGE);
        expect(calls).toHaveLength(0);
    });

    it("points a shard denial at --as instead of leaving the operator to guess", async () => {
        expect.assertions(1);

        const calls: { body: Record<string, unknown>; headers?: Record<string, string>; url: string }[] = [];
        const messages: string[] = [];
        const logger = { ...silentLogger(), info: (message: string) => messages.push(message) };

        await runRpcCommand({
            fetchImpl: capturing(calls, 403, '{"error":{"code":"FORBIDDEN_SHARD","message":"Forbidden shard"}}'),
            functionPath: "messages:list",
            logger,
            url: "http://localhost:9999",
        });

        expect(messages.some((message) => message.includes("--as"))).toBe(true);
    });
});

describe("lunora run --internal", () => {
    it("dispatches through the admin runInternal op on the named shard", async () => {
        expect.assertions(2);

        const calls: { body: Record<string, unknown>; headers?: Record<string, string>; url: string }[] = [];

        await runRpcCommand({
            args: JSON.stringify({ batch: 10 }),
            fetchImpl: capturing(calls),
            functionPath: "backfills:fillSlugs",
            internal: true,
            logger: silentLogger(),
            shard: "channel:demo",
            token: "admin-secret",
            url: "http://localhost:9999",
        });

        expect(calls[0]?.body).toStrictEqual({
            args: { args: { batch: 10 }, functionPath: "backfills:fillSlugs" },
            functionPath: "__lunora_admin__:runInternal",
            shardKey: "channel:demo",
        });
        expect(calls[0]?.headers?.["authorization"]).toBe("Bearer admin-secret");
    });

    it("needs the admin bearer", async () => {
        expect.assertions(2);

        const { called, fetchImpl } = recordingFetch();
        // A remote target never falls back to `.dev.vars`, so this has no source.
        const result = await runRpcCommand({
            fetchImpl,
            functionPath: "backfills:fillSlugs",
            internal: true,
            logger: silentLogger(),
            url: "https://app.example.com",
        });

        expect(result.code).toBe(EXIT_CODE.AUTH);
        expect(called()).toBe(false);
    });

    it.each([
        ["--as", { as: "user_123" }],
        ["--claims", { claims: "{}" }],
        ["a reserved admin path", { functionPath: "__lunora_admin__:listTables" }],
    ])("refuses %s", async (_label, options) => {
        expect.assertions(2);

        const { called, fetchImpl } = recordingFetch();
        const result = await runRpcCommand({
            fetchImpl,
            functionPath: "backfills:fillSlugs",
            internal: true,
            logger: silentLogger(),
            token: "admin-secret",
            url: "http://localhost:9999",
            ...options,
        });

        expect(result.code).toBe(EXIT_CODE.USAGE);
        expect(called()).toBe(false);
    });

    it("points an unknown function on a plain run at --internal", async () => {
        expect.assertions(1);

        const messages: string[] = [];

        await runRpcCommand({
            fetchImpl: capturing([], 404, '{"error":{"code":"FUNCTION_NOT_FOUND","message":"function not registered: backfills:fillSlugs"}}'),
            functionPath: "backfills:fillSlugs",
            logger: { ...silentLogger(), info: (message: string) => messages.push(message) },
            url: "http://localhost:9999",
        });

        expect(messages.some((message) => message.includes("--internal"))).toBe(true);
    });
});
