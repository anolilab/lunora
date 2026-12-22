import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { Project } from "ts-morph";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { discoverMutators } from "../../src/discover/mutators";

let workdir: string;

const newProject = (): Project => new Project({ skipAddingFilesFromTsConfig: true, useInMemoryFileSystem: false });

const writeMutators = (source: string): void => {
    writeFileSync(join(workdir, "mutators.ts"), source);
};

describe("discover/mutators", () => {
    beforeEach(() => {
        workdir = mkdtempSync(join(tmpdir(), "lunora-mutator-disco-"));
    });

    afterEach(() => {
        rmSync(workdir, { force: true, recursive: true });
    });

    it("returns [] when lunora/mutators.ts does not exist", () => {
        expect.assertions(1);

        expect(discoverMutators(newProject(), workdir)).toEqual([]);
    });

    it("lifts exported defineMutator declarations into MutatorIR, sorted by export name", () => {
        expect.assertions(1);

        writeMutators(`
            import { defineMutator } from "@lunora/server";

            export const sendMessage = defineMutator({ server: async () => {} });
            export const editMessage = defineMutator({ server: async () => {} });
        `);

        expect(discoverMutators(newProject(), workdir)).toEqual([
            { args: {}, exportName: "editMessage", filePath: "mutators", line: 5, owner: undefined, returnType: "void" },
            { args: {}, exportName: "sendMessage", filePath: "mutators", line: 4, owner: undefined, returnType: "void" },
        ]);
    });

    // Feeds `mutator_without_owner_scope` (and suppresses the
    // `owner_field_from_args_not_auth` false positive on the owned column).
    it("lifts a string-literal `owner` and leaves a mutator that declares none undefined", () => {
        expect.assertions(2);

        writeMutators(`
            import { defineMutator } from "@lunora/server";

            export const createPost = defineMutator({ owner: "userId", server: async () => {} });
            export const publicPing = defineMutator({ server: async () => {} });
        `);

        const found = discoverMutators(newProject(), workdir);

        expect(found[0]).toMatchObject({ exportName: "createPost", owner: "userId" });
        expect(found[1]).toMatchObject({ exportName: "publicPing", owner: undefined });
    });

    it("leaves a computed `owner` undefined rather than guessing it", () => {
        // A non-literal cannot be resolved here, and guessing both fakes a clean
        // owner scope and suppresses a real `owner_field_from_args_not_auth`.
        expect.assertions(1);

        writeMutators(`
            import { defineMutator } from "@lunora/server";

            const column = "userId";

            export const createPost = defineMutator({ owner: column, server: async () => {} });
        `);

        expect(discoverMutators(newProject(), workdir)[0]).toMatchObject({ owner: undefined });
    });

    it("resolves an aliased defineMutator import from the umbrella subpath", () => {
        expect.assertions(1);

        writeMutators(`
            import { defineMutator as mut } from "lunorash/server";

            export const sendMessage = mut({ server: async () => {} });
        `);

        expect(discoverMutators(newProject(), workdir)).toEqual([
            { args: {}, exportName: "sendMessage", filePath: "mutators", line: 4, owner: undefined, returnType: "void" },
        ]);
    });

    it("discovers a namespace-imported defineMutator (server.defineMutator)", () => {
        expect.assertions(1);

        writeMutators(`
            import * as server from "@lunora/server";

            export const sendMessage = server.defineMutator({ server: async () => {} });
        `);

        expect(discoverMutators(newProject(), workdir)).toEqual([
            { args: {}, exportName: "sendMessage", filePath: "mutators", line: 4, owner: undefined, returnType: "void" },
        ]);
    });

    it("discovers a mutator exported via a separate export statement", () => {
        expect.assertions(1);

        writeMutators(`
            import { defineMutator } from "@lunora/server";

            const sendMessage = defineMutator({ server: async () => {} });
            export { sendMessage };
        `);

        expect(discoverMutators(newProject(), workdir)).toEqual([
            { args: {}, exportName: "sendMessage", filePath: "mutators", line: 4, owner: undefined, returnType: "void" },
        ]);
    });

    it("registers a renamed mutator export under the name the module exports", () => {
        expect.assertions(1);

        // The dispatch table reads `mutators.<exportName>` off the module
        // namespace; the local `createPost` is not exported, so registering it
        // under that name wired `undefined`.
        writeMutators(`
            import { defineMutator } from "@lunora/server";

            const createPost = defineMutator({ owner: "userId", server: async () => {} });
            export { createPost as makePost };
        `);

        expect(discoverMutators(newProject(), workdir)).toEqual([
            { args: {}, exportName: "makePost", filePath: "mutators", line: 4, owner: "userId", returnType: "void" },
        ]);
    });

    it("discovers a defineMutator imported from the generated _generated/server re-export", () => {
        expect.assertions(1);

        // The project-typed form: `_generated/server.ts` re-exports `defineMutator`
        // bound to this schema's `MutationCtx`, so the authoritative `server` impl
        // gets a typed `ctx.db`. Discovery must treat it as a real declaration —
        // otherwise the typed authoring path silently registers nothing.
        writeMutators(`
            import { defineMutator } from "./_generated/server";

            export const sendMessage = defineMutator({ server: async () => {} });
        `);

        expect(discoverMutators(newProject(), workdir)).toEqual([
            { args: {}, exportName: "sendMessage", filePath: "mutators", line: 4, owner: undefined, returnType: "void" },
        ]);
    });

    it("lifts the args validator map and the server impl's return type", () => {
        expect.assertions(1);

        // Feeds the emitted `api.mutators.<name>` reference: the args type a client
        // `defineMutator({ serverRef: api.mutators.send })` infers, and the return
        // type `ctx.runMutation(api.mutators.send, …)` resolves.
        writeMutators(`
            import { defineMutator, v } from "@lunora/server";

            export const send = defineMutator({
                args: { channelId: v.string(), text: v.string(), pinned: v.optional(v.boolean()) },
                server: async () => ({ ok: true }),
            });
        `);

        expect(discoverMutators(newProject(), workdir)).toEqual([
            {
                args: {
                    channelId: { kind: "string" },
                    pinned: { inner: { kind: "boolean" }, kind: "optional" },
                    text: { kind: "string" },
                },
                exportName: "send",
                filePath: "mutators",
                line: 4,
                owner: undefined,
                returnType: "{ ok: boolean; }",
            },
        ]);
    });

    it("discovers a defineMutator initializer wrapped in satisfies/as/parens", () => {
        expect.assertions(1);

        writeMutators(`
            import { defineMutator, type RegisteredMutator } from "@lunora/server";

            export const viaSatisfies = defineMutator({ server: async () => {} }) satisfies RegisteredMutator;
            export const viaAs = defineMutator({ server: async () => {} }) as RegisteredMutator;
            export const viaParens = (defineMutator({ server: async () => {} }));
        `);

        expect(discoverMutators(newProject(), workdir).map((entry) => entry.exportName)).toStrictEqual(["viaAs", "viaParens", "viaSatisfies"]);
    });

    it.each([
        ["a named const", "args: sendArgs"],
        ["the shorthand", "args"],
    ])("lifts an `args` map held in %s", (_label, member) => {
        expect.assertions(1);

        writeMutators(`
            import { defineMutator, v } from "@lunora/server";

            const sendArgs = { text: v.string(), token: v.sensitive(v.string()) };
            const args = sendArgs;

            export const send = defineMutator({ ${member}, server: async () => {} });
        `);

        expect(discoverMutators(newProject(), workdir)[0]?.args).toStrictEqual({ text: { kind: "string" }, token: { kind: "string", sensitive: true } });
    });

    it("ignores a namespace-imported defineMutator from a foreign module", () => {
        expect.assertions(1);

        writeMutators(`
            import * as other from "other-pkg";

            export const sendMessage = other.defineMutator({ server: async () => {} });
        `);

        expect(discoverMutators(newProject(), workdir)).toEqual([]);
    });

    it("ignores a local defineMutator not imported from @lunora/server", () => {
        expect.assertions(1);

        writeMutators(`
            const defineMutator = (config: unknown) => config;

            export const sendMessage = defineMutator({ server: async () => {} });
        `);

        expect(discoverMutators(newProject(), workdir)).toEqual([]);
    });

    it("ignores non-defineMutator and unexported declarations", () => {
        expect.assertions(1);

        writeMutators(`
            import { defineMutator } from "@lunora/server";

            const internal = defineMutator({ server: async () => {} });
            export const notAMutator = { server: async () => {} };
        `);

        expect(discoverMutators(newProject(), workdir)).toEqual([]);
    });
});
