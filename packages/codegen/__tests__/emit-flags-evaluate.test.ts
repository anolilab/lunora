import { describe, expect, it } from "vitest";

import { emitShard } from "../src/index";
import loadEmittedFlagsHost from "./_helpers/emitted-flags-host";

interface Deferred {
    key: string;
    resolve: (value: unknown) => void;
}

interface Evaluated {
    clientKeys: string[];
    flags: { key: string; value: unknown }[];
}

const loadEvaluateFlags = (
    output: string,
    createFlags: () => unknown,
    flagsConfig: Record<string, unknown> = {},
): ((context?: Record<string, unknown>) => Promise<Evaluated>) => {
    const host = loadEmittedFlagsHost(output, "async evaluateFlags(", createFlags, flagsConfig) as {
        evaluateFlags: (context?: Record<string, unknown>) => Promise<Evaluated>;
    };

    return host.evaluateFlags.bind(host);
};

describe("emitShard — evaluateFlags", () => {
    it("evaluates every discovered flag concurrently and keeps their order", async () => {
        expect.assertions(2);

        const output = emitShard({
            flagKeys: [
                { key: "dark-mode", type: "boolean" },
                { key: "page-size", type: "number" },
                { key: "theme", type: "string" },
            ],
            hasFlags: true,
            schema: { tables: [], vectorIndexes: [] },
        });

        const inFlight: Deferred[] = [];
        const read = async (key: string): Promise<unknown> =>
            new Promise((resolve) => {
                inFlight.push({ key, resolve });
            });
        const details = { boolean: read, number: read, object: read, string: read };
        const evaluateFlags = loadEvaluateFlags(output, () => {
            return { details };
        });

        const pending = evaluateFlags();

        // Every provider read must be issued before any of them settles: a remote
        // provider would otherwise cost one serial round trip per flag.
        expect(inFlight.map(({ key }) => key)).toStrictEqual(["dark-mode", "page-size", "theme"]);

        // Settle out of order; the result still follows LUNORA_FLAG_KEYS.
        for (const { key, resolve } of inFlight.toReversed()) {
            resolve({ reason: "STATIC", value: key });
        }

        const result = await pending;

        expect(result.flags.map(({ key, value }) => [key, value])).toStrictEqual([
            ["dark-mode", "dark-mode"],
            ["page-size", "page-size"],
            ["theme", "theme"],
        ]);
    });

    describe("clientKeys", () => {
        const output = emitShard({ flagKeys: [{ key: "dark-mode", type: "boolean" }], hasFlags: true, schema: { tables: [], vectorIndexes: [] } });
        const read = async (key: string): Promise<unknown> => {
            return { reason: "STATIC", value: key };
        };
        const createFlags = () => {
            return { details: { boolean: read, number: read, object: read, string: read } };
        };

        it("reports the declared client keys, including one no server code reads", async () => {
            expect.assertions(1);

            const result = await loadEvaluateFlags(output, createFlags, { clientKeys: ["dark-mode", "client-only"] })();

            expect(result.clientKeys).toStrictEqual(["dark-mode", "client-only"]);
        });

        it("reports no client keys when the app declares none", async () => {
            expect.assertions(1);

            const result = await loadEvaluateFlags(output, createFlags)();

            expect(result.clientKeys).toStrictEqual([]);
        });

        it("reports no client keys for a string-valued clientKeys, matching what the channel serves", async () => {
            expect.assertions(1);

            const result = await loadEvaluateFlags(output, createFlags, { clientKeys: "dark-mode" })();

            expect(result.clientKeys).toStrictEqual([]);
        });
    });
});
