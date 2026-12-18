import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";

import { Project } from "ts-morph";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import discoverFunctions from "../../../src/discover/functions";
import { warnUnwiredComponents } from "../../../src/discover/functions/internal/registered-type";
import { emitApi } from "../../../src/emit/api";
import { emitFunctions } from "../../../src/emit/functions";
import type { FunctionIR } from "../../../src/ir";
import { objectSchema, validatorIrToJsonSchema } from "../../../src/schema-ir";

// The built `@lunora/server`. Linked into a scratch project, its `definePresence`
// reaches the checker only as `dist/*.d.ts`, the way it does from npm: the
// functions bag has no call literal to resolve back to.
const SERVER_PACKAGE = resolve(import.meta.dirname, "../../../../server");
const VALUES_PACKAGE = resolve(import.meta.dirname, "../../../../values");

let workdir: string;

const discover = (files: Record<string, string>): FunctionIR[] => {
    mkdirSync(join(workdir, "lunora"), { recursive: true });
    mkdirSync(join(workdir, "node_modules/@lunora"), { recursive: true });
    symlinkSync(SERVER_PACKAGE, join(workdir, "node_modules/@lunora/server"), "dir");
    symlinkSync(VALUES_PACKAGE, join(workdir, "node_modules/@lunora/values"), "dir");
    writeFileSync(
        join(workdir, "tsconfig.json"),
        JSON.stringify({ compilerOptions: { module: "esnext", moduleResolution: "bundler", strict: true, target: "es2022" }, include: ["lunora"] }),
    );

    for (const [name, source] of Object.entries(files)) {
        writeFileSync(join(workdir, "lunora", name), source);
    }

    const project = new Project({ skipAddingFilesFromTsConfig: true, tsConfigFilePath: join(workdir, "tsconfig.json") });
    const functions = discoverFunctions(project, join(workdir, "lunora"));

    // What `run-codegen` does once after discovery.
    warnUnwiredComponents(
        Object.keys(files).map((name) => project.getSourceFileOrThrow(join(workdir, "lunora", name))),
        (source) => relative(join(workdir, "lunora"), source.getFilePath()),
    );

    return functions;
};

const summary = (functions: FunctionIR[]): Record<string, Pick<FunctionIR, "args" | "kind" | "lifecycle" | "returnType" | "visibility">> =>
    Object.fromEntries(
        functions.map(({ args, exportName, kind, lifecycle, returnType, visibility }) => [
            exportName,
            { args, kind, ...(lifecycle ? { lifecycle } : {}), returnType, visibility },
        ]),
    );

describe("discoverFunctions — a component published as .d.ts", () => {
    beforeEach(() => {
        workdir = mkdtempSync(join(tmpdir(), "lunora-published-component-"));
    });

    afterEach(() => {
        rmSync(workdir, { force: true, recursive: true });
    });

    it("reads the documented presence re-export off its declared types", () => {
        expect.assertions(1);

        const found = discover({
            "presence.ts": `import { definePresence } from "@lunora/server";
export const presence = definePresence({ ttlMs: 10_000 });
export const { disconnect, heartbeat, listPresent, sweep } = presence.functions;
`,
        });

        expect(summary(found)).toStrictEqual({
            disconnect: { args: {}, kind: "mutation", lifecycle: "disconnect", returnType: "void", visibility: "internal" },
            heartbeat: {
                args: {
                    data: { inner: { keyType: { kind: "string" }, kind: "record", valueType: { kind: "any" } }, kind: "optional" },
                    roomId: { kind: "string" },
                    sessionId: { kind: "string" },
                },
                kind: "mutation",
                returnType: "{ lastSeen: number; }",
                visibility: "public",
            },
            listPresent: {
                args: { roomId: { kind: "string" } },
                kind: "query",
                returnType: 'import("@lunora/server").PresenceMember[]',
                visibility: "public",
            },
            sweep: {
                args: { roomId: { kind: "string" }, tenantId: { kind: "string" } },
                kind: "mutation",
                returnType: "{ deleted: number; }",
                visibility: "internal",
            },
        });
    });

    it("registers a published function eagerly under lazy functions, and marks its client reference sensitive", () => {
        expect.assertions(3);

        const functions = discover({
            "presence.ts": `import { definePresence } from "@lunora/server";
export const presence = definePresence();
export const { heartbeat } = presence.functions;
`,
        });
        const registry = emitFunctions({ functions, lazyFunctions: true });

        // The type does not say whether the function is paid or carries meta, so no stub may stand in for it.
        expect(registry).toContain('"presence:heartbeat": lunora_presence_0.heartbeat as unknown as RegisteredLunoraFunction');
        expect(registry).not.toContain('"presence:heartbeat": { args: {}, handler: unloadedFunctionHandler');
        // Nor does it say which arguments are `v.sensitive`, so the client keeps them out of the offline queue.
        expect(emitApi({ functions })).toContain('heartbeat: { __lunoraRef: "presence:heartbeat", sensitive: true }');
    });

    it("discovers the property-access form of the same re-export", () => {
        expect.assertions(1);

        const found = discover({
            "presence.ts": `import { definePresence } from "@lunora/server";
const presence = definePresence();
export const heartbeat = presence.functions.heartbeat;
`,
        });

        expect(found.map((entry) => [entry.exportName, entry.kind, entry.visibility])).toStrictEqual([["heartbeat", "mutation", "public"]]);
    });

    it("maps each argument's value type to a real validator kind", () => {
        expect.assertions(1);

        mkdirSync(join(workdir, "node_modules/shaped-component"), { recursive: true });
        writeFileSync(join(workdir, "node_modules/shaped-component/package.json"), JSON.stringify({ name: "shaped-component", types: "index.d.ts" }));
        writeFileSync(
            join(workdir, "node_modules/shaped-component/index.d.ts"),
            `import type { RegisteredMutation } from "@lunora/server";
import type { ColumnValidator, GeoPoint, ObjectColumnValidator, TimestampColumnValidator, Validator } from "@lunora/values";
export declare const functions: {
    save: RegisteredMutation<{
        empty: ObjectColumnValidator<{}>;
        seenAt: TimestampColumnValidator;
        where: ColumnValidator<GeoPoint, GeoPoint>;
        blob: Validator<ArrayBuffer>;
        at: Validator<Date>;
        flags: Validator<boolean[]>;
        mode: Validator<"draft" | "live">;
        limit: Validator<5n>;
        note: Validator<string | null>;
        note_id: Validator<string & { readonly __table: "notes" }>;
        owner: Validator<string & { readonly __brand: "owner" }>;
        point: Validator<{ x: number; label?: string }>;
        pinned: Validator<boolean | undefined>;
    }, void>;
};
`,
        );

        const [save] = discover({
            "shaped.ts": `import { functions } from "shaped-component";
export const { save } = functions;
`,
        });

        expect(save?.args).toStrictEqual({
            at: { kind: "from", tsType: "Date" },
            blob: { kind: "bytes" },
            empty: { kind: "object", shape: {} },
            flags: { inner: { kind: "boolean" }, kind: "array" },
            limit: { kind: "literal", literalValue: "5n", sensitive: true },
            mode: {
                kind: "union",
                members: [
                    { kind: "literal", literalValue: '"draft"', sensitive: true },
                    { kind: "literal", literalValue: '"live"', sensitive: true },
                ],
            },
            note: { kind: "union", members: [{ kind: "null" }, { kind: "string" }] },
            note_id: { kind: "id", tableName: "notes" },
            owner: { kind: "from", tsType: 'string & { readonly __brand: "owner"; }' },
            pinned: { inner: { kind: "boolean" }, kind: "optional" },
            seenAt: { kind: "timestamp" },
            where: { kind: "geoPoint" },
            point: { kind: "object", shape: { label: { inner: { kind: "string" }, kind: "optional" }, x: { kind: "number" } } },
        });
    });

    it("types a published argument by what the caller sends, not what the handler receives", () => {
        expect.assertions(1);

        mkdirSync(join(workdir, "node_modules/defaulting-component"), { recursive: true });
        writeFileSync(join(workdir, "node_modules/defaulting-component/package.json"), JSON.stringify({ name: "defaulting-component", types: "index.d.ts" }));
        // A `v.from(...)` over a schema with a default: the handler always sees `draft`, the caller may leave it out.
        writeFileSync(
            join(workdir, "node_modules/defaulting-component/index.d.ts"),
            `import type { RegisteredMutation } from "@lunora/server";
import type { Validator } from "@lunora/values";
export declare const functions: {
    save: RegisteredMutation<{ post: Validator<{ draft: boolean }, { draft?: boolean }> }, void>;
};
`,
        );

        const [save] = discover({
            "defaulting.ts": `import { functions } from "defaulting-component";
export const { save } = functions;
`,
        });

        expect(save?.args).toStrictEqual({ post: { kind: "object", shape: { draft: { inner: { kind: "boolean" }, kind: "optional" } } } });
    });

    it("does not name a brand the generated file cannot reach in a published argument's input", () => {
        expect.assertions(2);

        mkdirSync(join(workdir, "node_modules/branded-component"), { recursive: true });
        writeFileSync(join(workdir, "node_modules/branded-component/package.json"), JSON.stringify({ name: "branded-component", types: "index.d.ts" }));
        // The input is a string branded by a symbol only the package declares; the handler receives a number.
        writeFileSync(
            join(workdir, "node_modules/branded-component/index.d.ts"),
            `import type { RegisteredMutation } from "@lunora/server";
import type { Validator } from "@lunora/values";
declare const emailBrand: unique symbol;
export declare const functions: {
    save: RegisteredMutation<{ email: Validator<number, string & { readonly [emailBrand]: true }> }, void>;
};
`,
        );

        const functions = discover({
            "branded.ts": `import { functions } from "branded-component";
export const { save } = functions;
`,
        });

        expect(functions[0]?.args).toStrictEqual({ email: { kind: "from" } });
        expect(emitApi({ functions })).not.toContain("emailBrand");
    });

    it("keeps a published argument required when its schema coerces from a bare unknown", () => {
        expect.assertions(3);

        mkdirSync(join(workdir, "node_modules/coercing-component"), { recursive: true });
        writeFileSync(join(workdir, "node_modules/coercing-component/package.json"), JSON.stringify({ name: "coercing-component", types: "index.d.ts" }));
        // `z.coerce.number()` declares an input of `unknown` and refuses `undefined`; `loose` takes anything, absent too.
        writeFileSync(
            join(workdir, "node_modules/coercing-component/index.d.ts"),
            `import type { RegisteredMutation } from "@lunora/server";
import type { Validator } from "@lunora/values";
export declare const functions: {
    save: RegisteredMutation<{ count: Validator<number, unknown>; loose: Validator<unknown, unknown> }, void>;
};
`,
        );

        const functions = discover({
            "coercing.ts": `import { functions } from "coercing-component";
export const { save } = functions;
`,
        });

        expect(functions[0]?.args).toStrictEqual({ count: { kind: "from" }, loose: { kind: "any" } });
        expect(emitApi({ functions })).toMatch(/count: unknown;/u);
        expect(objectSchema(functions[0]?.args ?? {}, "input")).toMatchObject({ required: ["count"] });
    });

    it("discovers a published stream with its chunk type", () => {
        expect.assertions(1);

        mkdirSync(join(workdir, "node_modules/stream-component"), { recursive: true });
        writeFileSync(join(workdir, "node_modules/stream-component/package.json"), JSON.stringify({ name: "stream-component", types: "index.d.ts" }));
        writeFileSync(
            join(workdir, "node_modules/stream-component/index.d.ts"),
            `import type { RegisteredInternalStream, RegisteredStream } from "@lunora/server";
import type { Validator } from "@lunora/values";
export declare const functions: {
    ticks: RegisteredStream<{ roomId: Validator<string> }, { at: number }>;
    audit: RegisteredInternalStream<{}, string>;
    loose: RegisteredStream<{}, string, "internal">;
};
`,
        );

        expect(
            summary(
                discover({
                    "ticker.ts": `import { functions } from "stream-component";
export const { audit, ticks } = functions;
`,
                }),
            ),
        ).toStrictEqual({
            audit: { args: {}, kind: "stream", returnType: "string", visibility: "internal" },
            ticks: { args: { roomId: { kind: "string" } }, kind: "stream", returnType: "{ at: number; }", visibility: "public" },
        });
    });

    const installArgless = (): void => {
        mkdirSync(join(workdir, "node_modules/argless-component"), { recursive: true });
        writeFileSync(join(workdir, "node_modules/argless-component/package.json"), JSON.stringify({ name: "argless-component", types: "index.d.ts" }));
        writeFileSync(
            join(workdir, "node_modules/argless-component/index.d.ts"),
            `import type { RegisteredMutation } from "@lunora/server";
import type { Validator } from "@lunora/values";
export declare const functions: { ping: RegisteredMutation<{}, void>; open: RegisteredMutation<Record<string, Validator>, void> };
`,
        );
    };

    it("exempts an argument-free published function from the sensitive marking", () => {
        expect.assertions(1);

        installArgless();

        const ping = discover({ "ping.ts": `import { functions } from "argless-component";\nexport const { ping } = functions;\n` });

        // Nothing to leak, so the client may queue it offline.
        expect(emitApi({ functions: ping })).toContain('ping: { __lunoraRef: "ping:ping" }');
    });

    it("refuses a published function whose args type does not list its keys", () => {
        expect.assertions(1);

        installArgless();

        expect(() => discover({ "open.ts": `import { functions } from "argless-component";\nexport const { open } = functions;\n` })).toThrow(
            /does not list its arguments/u,
        );
    });

    it("routes a published hook by the moment its factory returns, and names the fix for one that hides it", () => {
        expect.assertions(2);

        mkdirSync(join(workdir, "node_modules/hook-component"), { recursive: true });
        writeFileSync(join(workdir, "node_modules/hook-component/package.json"), JSON.stringify({ name: "hook-component", types: "index.d.ts" }));
        writeFileSync(
            join(workdir, "node_modules/hook-component/index.d.ts"),
            `import type { onConnect, RegisteredLifecycleHook } from "@lunora/server";
export declare const functions: { join: ReturnType<typeof onConnect>; leave: RegisteredLifecycleHook };
`,
        );

        expect(summary(discover({ "hooks.ts": `import { functions } from "hook-component";\nexport const { join } = functions;\n` }))).toStrictEqual({
            join: { args: {}, kind: "mutation", lifecycle: "connect", returnType: "void", visibility: "internal" },
        });

        rmSync(join(workdir, "lunora"), { force: true, recursive: true });
        rmSync(join(workdir, "node_modules/@lunora"), { force: true, recursive: true });

        expect(() => discover({ "hooks.ts": `import { functions } from "hook-component";\nexport const { leave } = functions;\n` })).toThrow(
            /does not say which moment it runs at/u,
        );
    });

    it("renders an async handler's awaited result, as dispatch returns it", () => {
        expect.assertions(2);

        mkdirSync(join(workdir, "node_modules/async-component"), { recursive: true });
        writeFileSync(join(workdir, "node_modules/async-component/package.json"), JSON.stringify({ name: "async-component", types: "index.d.ts" }));
        writeFileSync(
            join(workdir, "node_modules/async-component/index.d.ts"),
            `export declare const functions: {
    load: { readonly args: {}; readonly handler: (context: unknown, args: {}) => Promise<{ ready: boolean }>; readonly kind: "query"; readonly visibility?: "public" };
    count: { readonly args: {}; readonly handler: (context: unknown, args: {}) => Promise<string> | number; readonly kind: "query"; readonly visibility?: "public" };
};
`,
        );

        const found = discover({ "load.ts": `import { functions } from "async-component";\nexport const { count, load } = functions;\n` });

        expect(found.find((entry) => entry.exportName === "load")?.returnType).toBe("{ ready: boolean; }");
        // Each member is awaited: a sync `number` member is not dropped in favour of the promise's `string`.
        expect(found.find((entry) => entry.exportName === "count")?.returnType).toBe("number | string");
    });

    it("refuses a published room with advice that fits a room", () => {
        expect.assertions(1);

        mkdirSync(join(workdir, "node_modules/room-component"), { recursive: true });
        writeFileSync(join(workdir, "node_modules/room-component/package.json"), JSON.stringify({ name: "room-component", types: "index.d.ts" }));
        writeFileSync(
            join(workdir, "node_modules/room-component/index.d.ts"),
            `import type { RegisteredRoom } from "@lunora/server";
export declare const functions: { lobby: RegisteredRoom<{ text: string }> };
`,
        );

        expect(() => discover({ "rooms.ts": `import { functions } from "room-component";\nexport const { lobby } = functions;\n` })).toThrow(
            /re-exports a room from a published package/u,
        );
    });

    it("refuses a published listener, which no emit of this app could reach", () => {
        expect.assertions(1);

        mkdirSync(join(workdir, "node_modules/listener-component"), { recursive: true });
        writeFileSync(join(workdir, "node_modules/listener-component/package.json"), JSON.stringify({ name: "listener-component", types: "index.d.ts" }));
        writeFileSync(
            join(workdir, "node_modules/listener-component/index.d.ts"),
            `export declare const functions: {
    onCreated: {
        readonly args: { payload: { readonly kind: "string" } };
        readonly handler: (context: unknown, args: { payload: string }) => Promise<void>;
        readonly kind: "action";
        readonly listener: { readonly event: "created" };
        readonly visibility: "internal";
    };
};
`,
        );

        expect(() => discover({ "events-relay.ts": `import { functions } from "listener-component";\nexport const { onCreated } = functions;\n` })).toThrow(
            /re-exports an event listener from a published package/u,
        );
    });

    it("refuses an internal function whose type lets the value omit its marker", () => {
        expect.assertions(1);

        mkdirSync(join(workdir, "node_modules/stream-component"), { recursive: true });
        writeFileSync(join(workdir, "node_modules/stream-component/package.json"), JSON.stringify({ name: "stream-component", types: "index.d.ts" }));
        writeFileSync(
            join(workdir, "node_modules/stream-component/index.d.ts"),
            `import type { RegisteredStream } from "@lunora/server";
export declare const functions: { loose: RegisteredStream<{}, string, "internal"> };
`,
        );

        // Dispatch would serve it (the value has no marker) while the client api hid it.
        expect(() => discover({ "ticker.ts": `import { functions } from "stream-component";\nexport const { loose } = functions;\n` })).toThrow(
            /makes `visibility` optional/u,
        );
    });

    it("keeps a published literal's value out of the generated JSON schema", () => {
        expect.assertions(2);

        mkdirSync(join(workdir, "node_modules/key-component"), { recursive: true });
        writeFileSync(join(workdir, "node_modules/key-component/package.json"), JSON.stringify({ name: "key-component", types: "index.d.ts" }));
        writeFileSync(
            join(workdir, "node_modules/key-component/index.d.ts"),
            `import type { RegisteredMutation } from "@lunora/server";
import type { Validator } from "@lunora/values";
export declare const functions: { unlock: RegisteredMutation<{ key: Validator<"sk_live_secret"> }, void> };
`,
        );

        const [unlock] = discover({ "unlock.ts": `import { functions } from "key-component";\nexport const { unlock } = functions;\n` });
        // `v.sensitive` cannot be seen in a type, so the value could be the secret it guards.
        const schema = JSON.stringify(validatorIrToJsonSchema(unlock?.args["key"] ?? { kind: "unknown" }, "input"));

        expect(schema).not.toContain("sk_live_secret");
        expect(schema).toContain('"type":"string"');
    });

    it("refuses a published function whose type leaves its visibility open", () => {
        expect.assertions(1);

        mkdirSync(join(workdir, "node_modules/loose-component"), { recursive: true });
        writeFileSync(join(workdir, "node_modules/loose-component/package.json"), JSON.stringify({ name: "loose-component", types: "index.d.ts" }));
        writeFileSync(
            join(workdir, "node_modules/loose-component/index.d.ts"),
            `import type { RegisteredFunction } from "@lunora/server";
export declare const functions: { purge: RegisteredFunction<{}, void, "mutation"> };
`,
        );

        expect(() =>
            discover({
                "loose.ts": `import { functions } from "loose-component";
export const { purge } = functions;
`,
            }),
        ).toThrow(/does not say whether it is internal or public/u);
    });

    it("warns when a component's functions are exported nowhere", () => {
        expect.assertions(2);

        const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);

        try {
            const found = discover({
                "presence.ts": `import { definePresence } from "@lunora/server";
export const presence = definePresence();
`,
            });

            expect(found).toStrictEqual([]);
            expect(warn.mock.calls.map(([message]) => String(message))).toStrictEqual([
                "@lunora/codegen: presence.ts:presence ships functions (disconnect, heartbeat, leave, listPresent, sweep) that nothing re-exports, so none is in the generated api. " +
                    "Add `export const { disconnect, heartbeat, leave, listPresent, sweep } = presence.functions;` (or export your own wrappers of them).",
            ]);
        } finally {
            warn.mockRestore();
        }
    });

    it("stays quiet when another module reads the component's functions, in any form", () => {
        expect.assertions(2);

        const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);

        try {
            const found = discover({
                "collab.ts": `import { presence } from "./presence";
export const { heartbeat } = presence.functions;
`,
                "rooms.ts": `import { roomPresence } from "./presence";
const { functions } = roomPresence;
export const listPresent = functions.listPresent;
`,
                "sweeper.ts": `import { sweepPresence } from "./presence";
export const sweep = sweepPresence["functions"].sweep;
`,
                "presence.ts": `import { definePresence } from "@lunora/server";
export const presence = definePresence();
export const roomPresence = definePresence();
export const sweepPresence = definePresence();
`,
            });

            expect(found.map((entry) => entry.exportName)).toStrictEqual(["heartbeat", "listPresent", "sweep"]);
            expect(warn).not.toHaveBeenCalled();
        } finally {
            warn.mockRestore();
        }
    });

    it("leaves a non-function export of a published component alone", () => {
        expect.assertions(1);

        const found = discover({
            "presence.ts": `import { definePresence } from "@lunora/server";
const presence = definePresence();
export const { extension } = presence;
`,
        });

        expect(found).toStrictEqual([]);
    });
});
