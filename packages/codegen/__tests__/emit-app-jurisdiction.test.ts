import { describe, expect, it } from "vitest";

import { emitApp } from "../src/emit-app";
import baseOptions from "./emit-app-options";

describe("emitApp — schema jurisdiction", () => {
    it("passes `jurisdiction: false` into the createWorker options when not declared", () => {
        expect.assertions(1);

        // Omitted would follow the isolate's declaration, which a sibling app loaded beside this one may have made.
        const output = emitApp({ ...baseOptions });

        expect(output.split("\n").map((line) => line.trim())).toContain("jurisdiction: false,");
    });

    it("emits jurisdiction into the createWorker options when declared", () => {
        expect.assertions(1);

        const output = emitApp({ ...baseOptions, jurisdiction: "us" });

        expect(output).toContain('jurisdiction: "us",');
    });

    it("pins ctx.scheduler to the jurisdiction when the app uses the scheduler", () => {
        expect.assertions(1);

        const output = emitApp({ ...baseOptions, hasScheduler: true, jurisdiction: "eu" });

        expect(output).toContain('createScheduler({ jurisdiction: "eu", ...{ env }, ...(instanceName === undefined ? {} : { instanceName }), namespace })');
    });

    it("keeps ctx.scheduler un-pinned with an explicit `false` when no jurisdiction is declared", () => {
        expect.assertions(1);

        const output = emitApp({ ...baseOptions, hasScheduler: true });

        expect(output).toContain("createScheduler({ jurisdiction: false, ...(instanceName === undefined ? {} : { instanceName }), namespace })");
    });

    it.each([
        ["declared", "eu", 'jurisdiction: "eu"'],
        ["undeclared", undefined, "jurisdiction: false"],
    ] as const)("passes the jurisdiction to the shard registry and the queue capture sink when %s", (_name, jurisdiction, expected) => {
        expect.assertions(2);

        const output = emitApp({
            ...baseOptions,
            hasQueue: true,
            jurisdiction,
            tables: [{ name: "messages", shardMode: { field: "channelId", kind: "shardBy" } }],
        });

        expect(output).toContain(`createDynamicShardRegistry({ ${expected}, env, namespace: shardRegistry })`);
        expect(output).toContain(`createQueueCaptureSink(queueEnv as Record<string, unknown>, { ${expected} })`);
    });

    it("pins the DO-backed auth object once the move is acknowledged", () => {
        expect.assertions(2);

        const output = emitApp({ ...baseOptions, hasAuth: true, jurisdiction: "eu", jurisdictionPinsAuth: true });
        const wiring = /createDoAuthWiring\(\{[\s\S]*?\}\);/u.exec(output)?.[0] ?? "";

        expect(wiring.match(/jurisdiction: "eu",/gu)).toHaveLength(1);
        // The auth wiring pins while the options are built, before the worker exists to record `env`.
        expect(wiring).toContain("...{ env },");
    });

    it("keeps the DO-backed auth object where its data is until the move is acknowledged", () => {
        expect.assertions(1);

        // Pinning would resolve every user to a NEW, EMPTY auth object.
        const output = emitApp({ ...baseOptions, hasAuth: true, jurisdiction: "eu" });
        const wiring = /createDoAuthWiring\(\{[\s\S]*?\}\);/u.exec(output)?.[0] ?? "";

        expect(wiring).not.toContain("jurisdiction");
    });

    it("leaves the DO-backed auth object un-pinned when no jurisdiction is declared", () => {
        expect.assertions(2);

        const output = emitApp({ ...baseOptions, hasAuth: true });
        const wiring = /createDoAuthWiring\(\{[\s\S]*?\}\);/u.exec(output)?.[0] ?? "";

        expect(wiring).toContain("namespace,");
        expect(wiring).not.toContain("jurisdiction");
    });

    it("declares the jurisdiction at module scope so @lunora/mail pins its shard RPC", () => {
        expect.assertions(3);

        const output = emitApp({ ...baseOptions, jurisdiction: "eu" });

        expect(output.match(/^declareAppJurisdiction\("eu"\);$/gmu)).toHaveLength(1);
        expect(output).toMatch(/^import \{[^}]*\bdeclareAppJurisdiction\b[^}]*\} from "@lunora\/runtime";$/mu);
        // No schema jurisdiction: nothing declared, output unchanged.
        expect(emitApp({ ...baseOptions })).not.toContain("declareAppJurisdiction");
    });

    it("hands the worker its `env` alongside the jurisdiction, so the local runtime can tell development from a deployed worker", () => {
        expect.assertions(3);

        const output = emitApp({ ...baseOptions, jurisdiction: "eu" });
        const lines = output.split("\n").map((line) => line.trim());
        const envLine = lines.indexOf("...{ env },");

        expect(envLine).toBeGreaterThan(-1);
        expect(lines[envLine + 1]).toBe('jurisdiction: "eu",');
        // No schema jurisdiction: the options carry no `env`, output unchanged.
        expect(
            emitApp({ ...baseOptions })
                .split("\n")
                .map((line) => line.trim()),
        ).not.toContain("...{ env },");
    });
});
