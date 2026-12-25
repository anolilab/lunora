/**
 * The `app-events` fixture: `lunora/events.ts` plus two `defineListener`s, with its whole
 * `_generated/` tree committed. `ctx.events`, the typed `defineListener` and the shard's
 * listener map are emitted only for an app that declares events, so no other fixture
 * reaches them. `emit-shard-app-events.dispatch.test.ts` drives the emitted shard; this
 * file pins the emission and the two declarations codegen must refuse.
 */
import { cpSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { CodegenResult } from "../src/index";
import { runCodegen } from "../src/index";
import { GOLDEN_OUTPUTS, makeFixtureWorkdir } from "./golden-fixtures";

const here = dirname(fileURLToPath(import.meta.url));
const fixtureRoot = join(here, "fixtures", "app-events");
const expectedDirectory = join(fixtureRoot, "lunora", "_generated");

const workdirs: string[] = [];

const freshWorkdir = (): string => {
    const workdir = makeFixtureWorkdir(fixtureRoot);

    workdirs.push(workdir);

    return workdir;
};

const generate = (workdir: string): CodegenResult["generated"] => runCodegen({ lint: false, projectRoot: workdir, wranglerQueueProducers: [] }).generated;

/** The `module:export` of each listener codegen warns it could not trace to lunora/events.ts. */
const untracedListeners = (workdir: string): string[] =>
    runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] })
        .advisories.filter((finding) => finding.name === "listener_event_untraced")
        .map((finding) => `${String(finding.metadata?.filePath)}:${String(finding.metadata?.exportName)}`);

/** The registry entry of a listener whose payload is masked as a whole. */
const maskedEntry = (module: string, exportName: string): RegExp =>
    new RegExp(
        String.raw`"${module}:${exportName}": \(lunora_${module}_\d+\.${exportName} === undefined \? undefined : \{ \.\.\.lunora_${module}_\d+\.${exportName}, sensitiveArgs: \["payload"\] \}\)`,
        "u",
    );

/** The compiled parser codegen installs over a listener's payload. */
const compiledParser = (module: string, exportName: string): RegExp =>
    new RegExp(String.raw`installCompiledValidatorMap\(lunora_${module}_\d+\.${exportName}\.args`, "u");

/**
 * Generates `workdir` with its listeners removed and no `@lunora/scheduler` dependency, so a
 * catalog codegen wrongly wired would fail the run on the missing package.
 */
const generateUnwired = (workdir: string): CodegenResult["generated"] => {
    writeFileSync(join(workdir, "package.json"), JSON.stringify({ dependencies: { "@lunora/server": "*" }, name: "app-events" }));
    unlinkSync(join(workdir, "lunora", "welcome.ts"));

    return generate(workdir);
};

/** A module under `lunora/` that imports the typed `defineListener` and the wired catalog, then holds `lines`. */
const listenerModule = (...lines: string[]): string =>
    ['import { defineListener } from "./_generated/server.js";', 'import events from "./events.js";', "", ...lines, ""].join("\n");

describe("app-events fixture", () => {
    let generated: CodegenResult["generated"];

    beforeAll(() => {
        generated = generate(freshWorkdir());
    }, 300_000);

    afterAll(() => {
        for (const workdir of workdirs) {
            rmSync(workdir, { force: true, recursive: true });
        }
    });

    it("output matches the committed lunora/_generated files (snapshot)", () => {
        expect.assertions(1);

        const emitted = Object.fromEntries(GOLDEN_OUTPUTS.map(([file, key]) => [file, generated[key]]));
        const committed = Object.fromEntries(GOLDEN_OUTPUTS.map(([file]) => [file, readFileSync(join(expectedDirectory, file), "utf8")]));

        expect(emitted).toStrictEqual(committed);
    });

    it("types a listener's internal reference with its event's payload", () => {
        expect.assertions(1);

        expect(generated.internal).toContain('sendWelcome: FunctionReference<"action", { payload: { name: string; userId: Id<"users"> } }, void>;');
    });

    it("maps the event to both listeners and keeps them internal", () => {
        expect.assertions(3);

        expect(generated.shard).toContain(
            'const LUNORA_EVENT_LISTENERS: Readonly<Record<string, readonly string[]>> = {"userSignedUp":["welcome:auditSignUp","welcome:sendWelcome"]};',
        );
        expect(generated.api).not.toContain("sendWelcome");
        expect(generated.internal).toContain("sendWelcome");
    });

    it("wires the scheduler that delivers the listeners, with no cron or ctx.scheduler use", () => {
        expect.assertions(2);

        expect(generated.app).toContain("public scheduler(declaration: SchedulerDeclaration<Env>): this {");
        expect(generated.shard).toContain(String.raw`\"scheduler\":true`);
    });

    it("asks for @lunora/scheduler, which the generated app imports to deliver events", () => {
        expect.assertions(1);

        const workdir = freshWorkdir();

        writeFileSync(join(workdir, "package.json"), JSON.stringify({ dependencies: { "@lunora/server": "*" }, name: "app-events" }));

        expect(() => generate(workdir)).toThrow(/@lunora\/scheduler/u);
    }, 300_000);

    it("leaves a lunora/events.ts that codegen.exclude matches unwired", () => {
        expect.assertions(2);

        const workdir = freshWorkdir();

        writeFileSync(join(workdir, "lunora.config.ts"), `export default { codegen: { exclude: ["events.ts"] } };\n`);

        const { server, shard } = generateUnwired(workdir);

        expect(shard).not.toContain("LUNORA_EVENT_LISTENERS");
        expect(server).not.toContain("defineListener");
    }, 300_000);

    it("leaves a lunora/events.ts with no default export unwired", () => {
        expect.assertions(2);

        const workdir = freshWorkdir();

        writeFileSync(join(workdir, "lunora", "events.ts"), "export const auditTrail = [] as string[];\n");

        const { server, shard } = generateUnwired(workdir);

        expect(shard).not.toContain("LUNORA_EVENT_LISTENERS");
        expect(server).not.toContain("defineListener");
    }, 300_000);

    it("wires a catalog lunora/events.ts default-exports through a specifier", () => {
        expect.assertions(1);

        const workdir = freshWorkdir();
        const eventsPath = join(workdir, "lunora", "events.ts");

        writeFileSync(
            eventsPath,
            `${readFileSync(eventsPath, "utf8").replace("export default defineEvents(", "const catalog = defineEvents(")}\nexport { catalog as default };\n`,
        );

        expect(generate(workdir).shard).toContain('{"userSignedUp":["welcome:auditSignUp","welcome:sendWelcome"]}');
    }, 300_000);

    it("wires a catalog lunora/events.ts re-exports as its default", () => {
        expect.assertions(1);

        const workdir = freshWorkdir();
        const eventsPath = join(workdir, "lunora", "events.ts");

        writeFileSync(join(workdir, "lunora", "catalog.ts"), readFileSync(eventsPath, "utf8"));
        writeFileSync(eventsPath, 'export { default } from "./catalog.js";\n');

        expect(generate(workdir).shard).toContain('{"userSignedUp":["welcome:auditSignUp","welcome:sendWelcome"]}');
    }, 300_000);

    it("leaves a lunora/events.ts default-exporting a @lunora/replica defineEvents unwired", () => {
        expect.assertions(2);

        const workdir = freshWorkdir();

        writeFileSync(
            join(workdir, "lunora", "events.ts"),
            ['import { defineEvents } from "@lunora/replica";', "", 'export default defineEvents({ todoAdded: { title: "" } });', ""].join("\n"),
        );

        const { server, shard } = generateUnwired(workdir);

        expect(shard).not.toContain("LUNORA_EVENT_LISTENERS");
        expect(server).not.toContain("defineListener");
    }, 300_000);

    it("wires a factory catalog whose entries are typed by a string index signature", () => {
        expect.assertions(1);

        const workdir = freshWorkdir();

        writeFileSync(
            join(workdir, "lunora", "events.ts"),
            [
                'import type { EventDefinition } from "@lunora/server";',
                'import { defineEvents, v } from "@lunora/server";',
                "",
                'const signedUp = v.object({ name: v.string(), userId: v.id("users") });',
                'const build = (): Record<string, EventDefinition<"userSignedUp", typeof signedUp>> => defineEvents({ userSignedUp: signedUp });',
                "",
                "export default build();",
                "",
            ].join("\n"),
        );
        // An indexed entry reads `| undefined` under the repo's noUncheckedIndexedAccess, which no single event is.
        writeFileSync(
            join(workdir, "tsconfig.json"),
            JSON.stringify({
                compilerOptions: { module: "esnext", moduleResolution: "bundler", skipLibCheck: true, strict: true, target: "es2022" },
                include: ["lunora"],
            }),
        );

        expect(generate(workdir).shard).toContain('{"userSignedUp":["welcome:auditSignUp","welcome:sendWelcome"]}');
    }, 300_000);

    it("leaves a lunora/events.ts whose default export is type-only unwired", () => {
        expect.assertions(2);

        const workdir = freshWorkdir();
        const eventsPath = join(workdir, "lunora", "events.ts");

        writeFileSync(join(workdir, "lunora", "catalog.ts"), readFileSync(eventsPath, "utf8"));
        writeFileSync(eventsPath, 'export type { default } from "./catalog.js";\n');

        const { server, shard } = generateUnwired(workdir);

        expect(shard).not.toContain("LUNORA_EVENT_LISTENERS");
        expect(server).not.toContain("defineListener");
    }, 300_000);

    it("leaves a lunora/events.ts whose default export is no event catalog unwired", () => {
        expect.assertions(2);

        const workdir = freshWorkdir();

        writeFileSync(join(workdir, "lunora", "events.ts"), "export default { retries: 3 };\n");

        const { server, shard } = generateUnwired(workdir);

        expect(shard).not.toContain("LUNORA_EVENT_LISTENERS");
        expect(server).not.toContain("defineListener");
    }, 300_000);

    it("refuses a listener when lunora/events.ts is missing", () => {
        expect.assertions(1);

        const workdir = freshWorkdir();
        const welcome = join(workdir, "lunora", "welcome.ts");

        // The listener keeps its import so only the missing declaration is under test. The catalog is
        // built by a factory, which discovery does not read, so the collector is what refuses it.
        writeFileSync(
            join(workdir, "lunora", "catalog.ts"),
            `${readFileSync(join(workdir, "lunora", "events.ts"), "utf8").replace("export default defineEvents(", "const build = () => defineEvents(")}\nexport default build();\n`,
        );
        writeFileSync(welcome, readFileSync(welcome, "utf8").replace('from "./events.js"', 'from "./catalog.js"'));
        unlinkSync(join(workdir, "lunora", "events.ts"));
        writeFileSync(
            join(workdir, "lunora", "users.ts"),
            readFileSync(join(workdir, "lunora", "users.ts"), "utf8").replaceAll('await ctx.events.emit("userSignedUp", { name: args.name, userId });', ""),
        );

        expect(() => generate(workdir)).toThrow(/welcome:auditSignUp listens to "userSignedUp", but lunora\/events\.ts does not exist/u);
    }, 300_000);

    it("reads the event from the listener's type when it is reached through another property", () => {
        expect.assertions(1);

        const workdir = freshWorkdir();

        writeFileSync(
            join(workdir, "lunora", "routed.ts"),
            listenerModule(
                "const route = { event: events.userSignedUp };",
                "",
                "export const routed = defineListener(route.event, { handler: () => undefined });",
            ),
        );

        expect(generate(workdir).shard).toContain('{"userSignedUp":["routed:routed","welcome:auditSignUp","welcome:sendWelcome"]}');
    }, 300_000);

    it("maps an event named like an Object.prototype member", () => {
        expect.assertions(1);

        const workdir = freshWorkdir();

        writeFileSync(
            join(workdir, "lunora", "events.ts"),
            readFileSync(join(workdir, "lunora", "events.ts"), "utf8").replace(
                "defineEvents({",
                "defineEvents({\n    constructor: v.object({ at: v.number() }),",
            ),
        );
        writeFileSync(
            join(workdir, "lunora", "built.ts"),
            listenerModule("export const onBuilt = defineListener(events.constructor, { handler: () => undefined });"),
        );

        expect(generate(workdir).shard).toContain('"constructor":["built:onBuilt"]');
    }, 300_000);

    it("keeps a listener of an event named __proto__ as an own key of the listener map", () => {
        expect.assertions(2);

        const workdir = freshWorkdir();

        writeFileSync(
            join(workdir, "lunora", "events.ts"),
            readFileSync(join(workdir, "lunora", "events.ts"), "utf8").replace(
                "defineEvents({",
                'defineEvents({\n    ["__proto__"]: v.object({ at: v.number() }),',
            ),
        );
        writeFileSync(
            join(workdir, "lunora", "proto.ts"),
            listenerModule('export const onProto = defineListener(events["__proto__"], { handler: () => undefined });'),
        );

        const { shard } = generate(workdir);

        // Computed, so the literal declares the key instead of setting the map's prototype.
        expect(shard).toContain('["__proto__"]:["proto:onProto"]');
        expect(shard).not.toContain('"__proto__":[');
    }, 300_000);

    it("maps a listener of a numeric event when its type names no event to read", () => {
        expect.assertions(1);

        const workdir = freshWorkdir();

        writeFileSync(
            join(workdir, "lunora", "events.ts"),
            readFileSync(join(workdir, "lunora", "events.ts"), "utf8").replace("defineEvents({", "defineEvents({\n    404: v.string(),"),
        );
        writeFileSync(
            join(workdir, "lunora", "missing.ts"),
            listenerModule(
                // Untyped, so the written key is what codegen reads, as before _generated/server types it.
                "const loose = events as any;",
                "",
                "export const onMissing = defineListener(loose[404], { handler: () => undefined });",
            ),
        );

        expect(generate(workdir).shard).toContain('"404":["missing:onMissing"]');
    }, 300_000);

    it("maps a listener of a numeric event by the key the runtime registers", () => {
        expect.assertions(1);

        const workdir = freshWorkdir();

        writeFileSync(
            join(workdir, "lunora", "events.ts"),
            readFileSync(join(workdir, "lunora", "events.ts"), "utf8").replace("defineEvents({", "defineEvents({\n    1e21: v.string(),"),
        );
        writeFileSync(
            join(workdir, "lunora", "huge.ts"),
            listenerModule("const loose = events as any;", "", "export const onHuge = defineListener(loose[1e21], { handler: () => undefined });"),
        );

        // String(1e21) is "1e+21", the key `defineEvents` registers.
        expect(generate(workdir).shard).toContain('"1e+21":["huge:onHuge"]');
    }, 300_000);

    it("refuses a listener whose event's type is a union of events", () => {
        expect.assertions(1);

        const workdir = freshWorkdir();

        writeFileSync(
            join(workdir, "lunora", "events.ts"),
            readFileSync(join(workdir, "lunora", "events.ts"), "utf8").replace(
                "defineEvents({",
                "defineEvents({\n    orderPlaced: v.object({ orderId: v.string() }),",
            ),
        );
        writeFileSync(
            join(workdir, "lunora", "routed.ts"),
            listenerModule(
                "declare const pickOrder: boolean;",
                "",
                "const route = { event: pickOrder ? events.orderPlaced : events.userSignedUp };",
                "",
                "export const routed = defineListener(route.event, { handler: () => undefined });",
            ),
        );

        expect(() => generate(workdir)).toThrow(/which names no single event/u);
    }, 300_000);

    it("schedules a listener exported under two names once", () => {
        expect.assertions(1);

        const workdir = freshWorkdir();
        const welcome = join(workdir, "lunora", "welcome.ts");

        writeFileSync(welcome, `${readFileSync(welcome, "utf8")}\nexport { sendWelcome as greet };\n`);

        expect(generate(workdir).shard).toMatch(/\{"userSignedUp":\["welcome:auditSignUp","welcome:(?:greet|sendWelcome)"\]\}/u);
    }, 300_000);

    it("schedules each listener a factory builds, once per call of the factory", () => {
        expect.assertions(1);

        const workdir = freshWorkdir();

        writeFileSync(
            join(workdir, "lunora", "kit.ts"),
            listenerModule(
                "const listeners = () => ({ greet: defineListener(events.userSignedUp, { handler: () => undefined }) });",
                "",
                "const first = listeners();",
                "const second = listeners();",
                "",
                "export const firstGreet = first.greet;",
                "export const { greet: secondGreet } = second;",
                "export const firstAgain = firstGreet;",
            ),
        );

        expect(generate(workdir).shard).toMatch(/\{"userSignedUp":\["kit:firstGreet","kit:secondGreet","welcome:auditSignUp","welcome:sendWelcome"\]\}/u);
    }, 300_000);

    it("schedules a factory's listener once when an object literal re-exports it", () => {
        expect.assertions(1);

        const workdir = freshWorkdir();

        writeFileSync(
            join(workdir, "lunora", "kit.ts"),
            listenerModule(
                "const listeners = () => ({ greet: defineListener(events.userSignedUp, { handler: () => undefined }) });",
                "",
                "const first = listeners();",
                "const wrapped = { greet: first.greet };",
                "",
                "export const firstGreet = first.greet;",
                "export const viaWrapper = wrapped.greet;",
            ),
        );

        expect(generate(workdir).shard).toMatch(/\{"userSignedUp":\["kit:(?:firstGreet|viaWrapper)","welcome:auditSignUp","welcome:sendWelcome"\]\}/u);
    }, 300_000);

    it("schedules a factory's listener once when an object literal with a quoted key re-exports it", () => {
        expect.assertions(1);

        const workdir = freshWorkdir();

        writeFileSync(
            join(workdir, "lunora", "kit.ts"),
            listenerModule(
                "const listeners = () => ({ greet: defineListener(events.userSignedUp, { handler: () => undefined }) });",
                "",
                "const first = listeners();",
                'const wrapped = { "greet": first.greet };',
                "",
                "export const firstGreet = first.greet;",
                "export const viaWrapper = wrapped.greet;",
            ),
        );

        expect(generate(workdir).shard).toMatch(/\{"userSignedUp":\["kit:(?:firstGreet|viaWrapper)","welcome:auditSignUp","welcome:sendWelcome"\]\}/u);
    }, 300_000);

    it("schedules a factory's listener an object literal member is reassigned to", () => {
        expect.assertions(1);

        const workdir = freshWorkdir();

        writeFileSync(
            join(workdir, "lunora", "kit.ts"),
            listenerModule(
                "const listeners = () => ({ greet: defineListener(events.userSignedUp, { handler: () => undefined }) });",
                "",
                "const first = listeners();",
                "const second = listeners();",
                "const wrapped = { greet: first.greet };",
                "",
                "wrapped.greet = second.greet;",
                "",
                "export const firstGreet = first.greet;",
                "export const viaWrapper = wrapped.greet;",
            ),
        );

        expect(generate(workdir).shard).toMatch(/\{"userSignedUp":\["kit:firstGreet","kit:viaWrapper","welcome:auditSignUp","welcome:sendWelcome"\]\}/u);
    }, 300_000);

    it("schedules a factory's listener a let holds apart from the one it was first assigned", () => {
        expect.assertions(1);

        const workdir = freshWorkdir();

        writeFileSync(
            join(workdir, "lunora", "kit.ts"),
            listenerModule(
                "const listeners = () => ({ greet: defineListener(events.userSignedUp, { handler: () => undefined }) });",
                "",
                "const first = listeners();",
                "let current = first;",
                "",
                "current = listeners();",
                "",
                "export const firstGreet = first.greet;",
                "export const currentGreet = current.greet;",
            ),
        );

        expect(generate(workdir).shard).toMatch(/\{"userSignedUp":\["kit:currentGreet","kit:firstGreet","welcome:auditSignUp","welcome:sendWelcome"\]\}/u);
    }, 300_000);

    it("types an argument a let validator holds as required, and masks it", () => {
        expect.assertions(1);

        const workdir = freshWorkdir();

        writeFileSync(
            join(workdir, "lunora", "counter.ts"),
            [
                'import { v } from "@lunora/server";',
                "",
                'import { mutation } from "./_generated/server.js";',
                "",
                "let count = v.number();",
                "",
                "count = v.number().min(1);",
                "",
                "export const bump = mutation.input({ count }).mutation(async () => undefined);",
                "",
            ].join("\n"),
        );

        expect(generate(workdir).api).toContain('bump: FunctionReference<"mutation", { count: number }, undefined> & { readonly sensitive: true };');
    }, 300_000);

    it("schedules a listener re-exported from another module once", () => {
        expect.assertions(1);

        const workdir = freshWorkdir();

        writeFileSync(
            join(workdir, "lunora", "relay.ts"),
            ['import * as welcome from "./welcome.js";', "", "export const { sendWelcome } = welcome;", ""].join("\n"),
        );

        expect(generate(workdir).shard).toMatch(
            /\{"userSignedUp":\["(?:relay:sendWelcome","welcome:auditSignUp|welcome:auditSignUp","welcome:sendWelcome)"\]\}/u,
        );
    }, 300_000);

    it("marks a listener's sensitive payload for redaction", () => {
        expect.assertions(1);

        const workdir = freshWorkdir();

        writeFileSync(
            join(workdir, "lunora", "events.ts"),
            readFileSync(join(workdir, "lunora", "events.ts"), "utf8").replace(
                "defineEvents({",
                "defineEvents({\n    tokenIssued: v.object({ token: v.sensitive(v.string()) }),",
            ),
        );
        writeFileSync(
            join(workdir, "lunora", "tokens.ts"),
            listenerModule("export const onToken = defineListener(events.tokenIssued, { handler: () => undefined });"),
        );

        expect(generate(workdir).functions).toMatch(/sensitiveArgs/u);
    }, 300_000);

    it("reads a listener's payload when the catalog also declares a hyphenated event", () => {
        expect.assertions(2);

        const workdir = freshWorkdir();

        writeFileSync(
            join(workdir, "lunora", "events.ts"),
            readFileSync(join(workdir, "lunora", "events.ts"), "utf8").replace(
                "defineEvents({",
                'defineEvents({\n    "order-paid": v.object({ orderId: v.string() }),',
            ),
        );
        writeFileSync(
            join(workdir, "lunora", "orders.ts"),
            listenerModule('export const onPaid = defineListener(events["order-paid"], { handler: () => undefined });'),
        );

        const { internal } = generate(workdir);

        expect(internal).toContain('onPaid: FunctionReference<"action", { payload: { orderId: string } }, void>;');
        expect(internal).toContain('sendWelcome: FunctionReference<"action", { payload: { name: string; userId: Id<"users"> } }, void>;');
    }, 300_000);

    it("installs no compiled parser for a payload a spread it cannot read may replace", () => {
        expect.assertions(2);

        const workdir = freshWorkdir();

        writeFileSync(
            join(workdir, "lunora", "events.ts"),
            readFileSync(join(workdir, "lunora", "events.ts"), "utf8").replace(
                'userId: v.id("users") }),',
                'userId: v.id("users") }),\n    ...(Math.random() > 2 ? { userSignedUp: v.any() } : {}),',
            ),
        );

        const { functions } = generate(workdir);

        expect(functions).not.toMatch(/installCompiledValidatorMap\(lunora_welcome_1\.sendWelcome\.args/u);
        // The registry entry the shard's sensitiveArgNames reads: the runtime validator carries no marker.
        expect(functions).toMatch(
            /"welcome:sendWelcome": \(lunora_welcome_\d+\.sendWelcome === undefined \? undefined : \{ \.\.\.lunora_welcome_\d+\.sendWelcome, sensitiveArgs: \["payload"\] \}\)/u,
        );
    }, 300_000);

    it("drops an eager sensitive listener entry whose export a later save removed", () => {
        expect.assertions(2);

        const workdir = freshWorkdir();

        writeFileSync(
            join(workdir, "lunora", "events.ts"),
            readFileSync(join(workdir, "lunora", "events.ts"), "utf8").replace(
                'userId: v.id("users") }),',
                'userId: v.id("users") }),\n    ...(Math.random() > 2 ? { userSignedUp: v.any() } : {}),',
            ),
        );

        const entry = /"welcome:sendWelcome": (.+) as unknown as RegisteredLunoraFunction,/u.exec(generate(workdir).functions)?.[1] ?? "";
        // The registry entry evaluated against the module a dev server may load after the export is gone, and before.
        const evaluate = (module: Record<string, unknown>): unknown =>
            // eslint-disable-next-line sonarjs/code-eval -- evaluates codegen's own emitted entry, the behaviour under test
            runInNewContext(entry.replaceAll(/lunora_welcome_\d+/gu, "module"), { module });

        expect(evaluate({})).toBeUndefined();
        // Compared as JSON: the context's objects come from another realm, whose prototypes a strict equality tells apart.
        expect(JSON.stringify(evaluate({ sendWelcome: { kind: "action" } }))).toBe('{"kind":"action","sensitiveArgs":["payload"]}');
    }, 300_000);

    it("masks the payload of an event declared with a validator a helper returns", () => {
        expect.assertions(1);

        const workdir = freshWorkdir();

        writeFileSync(
            join(workdir, "lunora", "events.ts"),
            readFileSync(join(workdir, "lunora", "events.ts"), "utf8")
                .replace("export default defineEvents({", "const secret = () => v.object({ token: v.sensitive(v.string()) });\n\nexport default defineEvents({")
                .replace("defineEvents({", "defineEvents({\n    tokenIssued: v.object({ issued: secret() }),"),
        );
        writeFileSync(
            join(workdir, "lunora", "tokens.ts"),
            listenerModule("export const onToken = defineListener(events.tokenIssued, { handler: () => undefined });"),
        );

        expect(generate(workdir).functions).toMatch(
            /"tokens:onToken": \(lunora_tokens_\d+\.onToken === undefined \? undefined : \{ \.\.\.lunora_tokens_\d+\.onToken, sensitiveArgs: \["payload"\] \}\)/u,
        );
    }, 300_000);

    it("masks the payload under every export name of a listener whose validator a helper returns", () => {
        expect.assertions(3);

        const workdir = freshWorkdir();

        writeFileSync(
            join(workdir, "lunora", "events.ts"),
            readFileSync(join(workdir, "lunora", "events.ts"), "utf8")
                .replace("export default defineEvents({", "const issued = () => v.object({ token: v.string() });\n\nexport default defineEvents({")
                .replace("defineEvents({", "defineEvents({\n    tokenIssued: issued(),"),
        );
        writeFileSync(
            join(workdir, "lunora", "tokens.ts"),
            listenerModule(
                "export const onToken = defineListener(events.tokenIssued, { handler: () => undefined });",
                "",
                "export { onToken as onTokenAlias };",
            ),
        );

        const { functions, shard } = generate(workdir);

        expect(functions).toMatch(
            /"tokens:onToken": \(lunora_tokens_\d+\.onToken === undefined \? undefined : \{ \.\.\.lunora_tokens_\d+\.onToken, sensitiveArgs: \["payload"\] \}\)/u,
        );
        expect(functions).toMatch(
            /"tokens:onTokenAlias": \(lunora_tokens_\d+\.onTokenAlias === undefined \? undefined : \{ \.\.\.lunora_tokens_\d+\.onTokenAlias, sensitiveArgs: \["payload"\] \}\)/u,
        );
        expect(shard).toMatch(/"tokenIssued":\["tokens:onToken(?:Alias)?"\]/u);
    }, 300_000);

    it("installs no compiled parser for an event whose object fields a helper builds, and types every field", () => {
        expect.assertions(2);

        const workdir = freshWorkdir();

        writeFileSync(
            join(workdir, "lunora", "events.ts"),
            readFileSync(join(workdir, "lunora", "events.ts"), "utf8")
                .replace("export default defineEvents({", "const orderFields = () => ({ orderId: v.string() });\n\nexport default defineEvents({")
                .replace("defineEvents({", "defineEvents({\n    orderPaid: v.object(orderFields()),"),
        );
        writeFileSync(
            join(workdir, "lunora", "orders.ts"),
            listenerModule("export const onPaid = defineListener(events.orderPaid, { handler: () => undefined });"),
        );

        const { functions, internal } = generate(workdir);

        expect(functions).not.toMatch(/installCompiledValidatorMap\(lunora_orders_\d+\.onPaid\.args/u);
        expect(internal).toContain('onPaid: FunctionReference<"action", { payload: {} & { orderId: string; } }, void>');
    }, 300_000);

    it("types the payload of a listener whose event it reaches through a const", () => {
        expect.assertions(1);

        const workdir = freshWorkdir();

        writeFileSync(
            join(workdir, "lunora", "aliased.ts"),
            listenerModule("const signedUp = events.userSignedUp;", "", "export const viaAlias = defineListener(signedUp, { handler: () => undefined });"),
        );

        expect(generate(workdir).internal).toContain('viaAlias: FunctionReference<"action", { payload: { name: string; userId: Id<"users"> } }, void>;');
    }, 300_000);

    it("types the payload of a listener whose event it destructures from the wired catalog", () => {
        expect.assertions(1);

        const workdir = freshWorkdir();

        writeFileSync(
            join(workdir, "lunora", "destructured.ts"),
            listenerModule("const { userSignedUp } = events;", "", "export const viaDestructure = defineListener(userSignedUp, { handler: () => undefined });"),
        );

        expect(generate(workdir).internal).toContain('viaDestructure: FunctionReference<"action", { payload: { name: string; userId: Id<"users"> } }, void>;');
    }, 300_000);

    it("refuses a listener whose event it destructures from a catalog outside lunora/events.ts", () => {
        expect.assertions(1);

        const workdir = freshWorkdir();

        writeFileSync(join(workdir, "lunora", "catalog.ts"), readFileSync(join(workdir, "lunora", "events.ts"), "utf8"));
        writeFileSync(
            join(workdir, "lunora", "foreign.ts"),
            [
                'import { defineListener } from "./_generated/server.js";',
                'import foreignEvents from "./catalog.js";',
                "",
                "const { userSignedUp } = foreignEvents;",
                "",
                "export const foreign = defineListener(userSignedUp, { handler: () => undefined });",
                "",
            ].join("\n"),
        );

        expect(() => generate(workdir)).toThrow(/catalog in catalog\.ts, but only the default export of lunora\/events\.ts is wired/u);
    }, 300_000);

    it("types the payload of a listener on a factory-built catalog from the factory's return type", () => {
        expect.assertions(2);

        const workdir = freshWorkdir();
        const eventsPath = join(workdir, "lunora", "events.ts");

        writeFileSync(
            eventsPath,
            `${readFileSync(eventsPath, "utf8").replace("export default defineEvents(", "const build = () => defineEvents(")}\nexport default build();\n`,
        );

        const { functions, internal } = generate(workdir);

        expect(internal).toContain(
            'sendWelcome: FunctionReference<"action", { payload: {} & { name: string; userId: import("@lunora/values").Id<"users">; } }, void>',
        );
        // The shape is unread, so the payload stays masked.
        expect(functions).toMatch(
            /"welcome:sendWelcome": \(lunora_welcome_\d+\.sendWelcome === undefined \? undefined : \{ \.\.\.lunora_welcome_\d+\.sendWelcome, sensitiveArgs: \["payload"\] \}\)/u,
        );
    }, 300_000);

    it("wires a listener whose event comes from a const copy of the wired catalog", () => {
        expect.assertions(1);

        const workdir = freshWorkdir();
        const eventsPath = join(workdir, "lunora", "events.ts");

        writeFileSync(
            eventsPath,
            `${readFileSync(eventsPath, "utf8").replace("export default defineEvents(", "const catalog = defineEvents(")}\nexport default catalog;\nexport const sameCatalog = catalog;\n`,
        );
        writeFileSync(
            join(workdir, "lunora", "copied.ts"),
            [
                'import { defineListener } from "./_generated/server.js";',
                'import { sameCatalog } from "./events.js";',
                "",
                "export const viaCopy = defineListener(sameCatalog.userSignedUp, { handler: () => undefined });",
                "",
            ].join("\n"),
        );

        expect(generate(workdir).shard).toContain('{"userSignedUp":["copied:viaCopy","welcome:auditSignUp","welcome:sendWelcome"]}');
    }, 300_000);

    it("masks and compiles nothing for a listener whose catalog is a reassigned let", () => {
        expect.assertions(2);

        const workdir = freshWorkdir();
        const eventsPath = join(workdir, "lunora", "events.ts");

        // The initializer's validator is not the one the exported catalog holds, so codegen must not read it.
        writeFileSync(
            eventsPath,
            `${readFileSync(eventsPath, "utf8").replace("export default defineEvents(", "let catalog = defineEvents(")}
catalog = defineEvents({ userSignedUp: v.object({ token: v.sensitive(v.string()) }) });

export default catalog;
`,
        );

        const { functions } = generate(workdir);

        expect(functions).not.toMatch(/installCompiledValidatorMap\(lunora_welcome_\d+\.sendWelcome\.args/u);
        expect(functions).toMatch(
            /"welcome:sendWelcome": \(lunora_welcome_\d+\.sendWelcome === undefined \? undefined : \{ \.\.\.lunora_welcome_\d+\.sendWelcome, sensitiveArgs: \["payload"\] \}\)/u,
        );
    }, 300_000);

    it("refuses a listener whose event comes from a catalog outside lunora/events.ts", () => {
        expect.assertions(1);

        const workdir = freshWorkdir();

        writeFileSync(join(workdir, "lunora", "catalog.ts"), readFileSync(join(workdir, "lunora", "events.ts"), "utf8"));
        writeFileSync(
            join(workdir, "lunora", "foreign.ts"),
            [
                'import { defineListener } from "./_generated/server.js";',
                'import events from "./catalog.js";',
                "",
                "export const foreign = defineListener(events.userSignedUp, { handler: () => undefined });",
                "",
            ].join("\n"),
        );

        expect(() => generate(workdir)).toThrow(/catalog in catalog\.ts, but only the default export of lunora\/events\.ts is wired/u);
    }, 300_000);

    it("refuses a listener whose event from a catalog outside lunora/events.ts is wrapped in parentheses", () => {
        expect.assertions(1);

        const workdir = freshWorkdir();

        writeFileSync(join(workdir, "lunora", "catalog.ts"), readFileSync(join(workdir, "lunora", "events.ts"), "utf8"));
        writeFileSync(
            join(workdir, "lunora", "foreign.ts"),
            [
                'import { defineListener } from "./_generated/server.js";',
                'import other from "./catalog.js";',
                "",
                "export const foreign = defineListener((other.userSignedUp)!, { handler: () => undefined });",
                "",
            ].join("\n"),
        );

        expect(() => generate(workdir)).toThrow(/catalog in catalog\.ts, but only the default export of lunora\/events\.ts is wired/u);
    }, 300_000);

    it("refuses a listener whose event comes from another factory-built catalog", () => {
        expect.assertions(1);

        const workdir = freshWorkdir();
        const eventsPath = join(workdir, "lunora", "events.ts");
        const factory = readFileSync(eventsPath, "utf8").replace("export default defineEvents(", "const build = () => defineEvents(");

        writeFileSync(eventsPath, `${factory}\nexport default build();\n`);
        writeFileSync(join(workdir, "lunora", "catalog.ts"), `${factory}\nexport default build();\n`);
        writeFileSync(
            join(workdir, "lunora", "foreign.ts"),
            [
                'import { defineListener } from "./_generated/server.js";',
                'import events from "./catalog.js";',
                "",
                "export const foreign = defineListener(events.userSignedUp, { handler: () => undefined });",
                "",
            ].join("\n"),
        );

        expect(() => generate(workdir)).toThrow(/catalog in catalog\.ts, but only the default export of lunora\/events\.ts is wired/u);
    }, 300_000);

    it("wires a listener of a catalog lunora/events.ts imports and default-exports through a const", () => {
        expect.assertions(1);

        const workdir = freshWorkdir();
        const eventsPath = join(workdir, "lunora", "events.ts");
        const welcome = join(workdir, "lunora", "welcome.ts");

        writeFileSync(
            join(workdir, "lunora", "catalog.ts"),
            readFileSync(eventsPath, "utf8").replace("export default defineEvents(", "export const catalog = defineEvents("),
        );
        writeFileSync(eventsPath, 'import { catalog } from "./catalog.js";\n\nconst copy = catalog;\n\nexport default copy;\n');
        writeFileSync(welcome, readFileSync(welcome, "utf8").replace('import events from "./events.js";', 'import { catalog as events } from "./catalog.js";'));

        expect(generate(workdir).shard).toContain('{"userSignedUp":["welcome:auditSignUp","welcome:sendWelcome"]}');
    }, 300_000);

    it("reads an event from shapes that spread one shape twice, level after level", () => {
        expect.assertions(1);

        const workdir = freshWorkdir();
        const eventsPath = join(workdir, "lunora", "events.ts");
        // 40 levels: walked once per path, that is 2^40 visits of the first shape.
        const levels = Array.from({ length: 40 }, (_, index) => `const s${String(index + 1)} = { ...s${String(index)}, ...s${String(index)} };`);

        writeFileSync(
            eventsPath,
            readFileSync(eventsPath, "utf8").replace(
                "export default defineEvents({",
                ["const s0 = { other: v.string() };", ...levels, "", "export default defineEvents({", "    ...s40,"].join("\n"),
            ),
        );

        expect(generate(workdir).shard).toContain('{"userSignedUp":["welcome:auditSignUp","welcome:sendWelcome"]}');
    }, 120_000);

    it("compiles no parser from a catalog member code replaces after the shape is written", () => {
        expect.assertions(2);

        const workdir = freshWorkdir();

        writeFileSync(
            join(workdir, "lunora", "events.ts"),
            [
                'import { defineEvents, v } from "@lunora/server";',
                "",
                'const shape = { userSignedUp: v.object({ name: v.string(), userId: v.id("users") }) };',
                "",
                'shape.userSignedUp = v.object({ name: v.string().min(5), userId: v.id("users") });',
                "",
                "export default defineEvents(shape);",
                "",
            ].join("\n"),
        );

        const { functions } = generate(workdir);

        expect(functions).not.toMatch(/installCompiledValidatorMap\(lunora_welcome_\d+\.sendWelcome\.args/u);
        expect(functions).toMatch(
            /"welcome:sendWelcome": \(lunora_welcome_\d+\.sendWelcome === undefined \? undefined : \{ \.\.\.lunora_welcome_\d+\.sendWelcome, sensitiveArgs: \["payload"\] \}\)/u,
        );
    }, 300_000);

    it("compiles no parser from a member a spread shape that code writes to may replace", () => {
        expect.assertions(2);

        const workdir = freshWorkdir();

        writeFileSync(
            join(workdir, "lunora", "events.ts"),
            [
                'import { defineEvents, v } from "@lunora/server";',
                "",
                'const signedUp = v.object({ name: v.string(), userId: v.id("users") });',
                "const extra: Record<string, typeof signedUp> = {};",
                "",
                'extra.userSignedUp = v.object({ name: v.string().min(5), userId: v.id("users") });',
                "",
                "export default defineEvents({ userSignedUp: signedUp, ...extra });",
                "",
            ].join("\n"),
        );

        const { functions } = generate(workdir);

        expect(functions).not.toMatch(/installCompiledValidatorMap\(lunora_welcome_\d+\.sendWelcome\.args/u);
        expect(functions).toMatch(/\{ \.\.\.lunora_welcome_\d+\.sendWelcome, sensitiveArgs: \["payload"\] \}/u);
    }, 300_000);

    it("types the payload of a listener whose catalog entry is out of reach by its event", () => {
        expect.assertions(1);

        const workdir = freshWorkdir();

        writeFileSync(
            join(workdir, "lunora", "kit.ts"),
            listenerModule("const pick = () => events.userSignedUp;", "", "export const viaPick = defineListener(pick(), { handler: () => undefined });"),
        );

        expect(generate(workdir).internal).toContain(
            'viaPick: FunctionReference<"action", { payload: {} & { name: string; userId: import("@lunora/values").Id<"users">; } }, void> & { readonly sensitive: true };',
        );
    }, 300_000);

    it("compiles the parser of a listener whose event a const object literal holds", () => {
        expect.assertions(3);

        const workdir = freshWorkdir();

        writeFileSync(
            join(workdir, "lunora", "routed.ts"),
            listenerModule(
                "const route = { event: events.userSignedUp } as const;",
                "",
                "export const viaRoute = defineListener(route.event, { handler: () => undefined });",
            ),
        );

        const { functions, internal } = generate(workdir);

        expect(functions).toMatch(compiledParser("routed", "viaRoute"));
        expect(functions).not.toMatch(maskedEntry("routed", "viaRoute"));
        expect(internal).toContain('viaRoute: FunctionReference<"action", { payload: { name: string; userId: Id<"users"> } }, void>;');
    }, 300_000);

    it("compiles the parser of a listener whose event a const object reaches through a shorthand, a key or a destructure", () => {
        expect.assertions(4);

        const workdir = freshWorkdir();

        writeFileSync(
            join(workdir, "lunora", "routed.ts"),
            listenerModule(
                "const signedUp = events.userSignedUp;",
                "const routes = { signedUp } satisfies Record<string, unknown>;",
                "const alias = routes;",
                "const { signedUp: picked } = alias;",
                "",
                'export const viaKey = defineListener(alias["signedUp"], { handler: () => undefined });',
                "export const viaPick = defineListener(picked, { handler: () => undefined });",
            ),
        );

        const { functions } = generate(workdir);

        expect(functions).toMatch(compiledParser("routed", "viaKey"));
        expect(functions).toMatch(compiledParser("routed", "viaPick"));
        expect(functions).not.toMatch(maskedEntry("routed", "viaKey"));
        expect(functions).not.toMatch(maskedEntry("routed", "viaPick"));
    }, 300_000);

    it("masks and compiles nothing for a listener whose event object code writes to", () => {
        expect.assertions(2);

        const workdir = freshWorkdir();

        writeFileSync(
            join(workdir, "lunora", "routed.ts"),
            listenerModule(
                "const route = { event: events.userSignedUp };",
                "",
                "route.event = events.userSignedUp;",
                "",
                "export const viaRoute = defineListener(route.event, { handler: () => undefined });",
            ),
        );

        const { functions } = generate(workdir);

        expect(functions).not.toMatch(compiledParser("routed", "viaRoute"));
        expect(functions).toMatch(maskedEntry("routed", "viaRoute"));
    }, 300_000);

    it("masks and compiles nothing for a listener whose event object a let holds", () => {
        expect.assertions(2);

        const workdir = freshWorkdir();

        writeFileSync(
            join(workdir, "lunora", "routed.ts"),
            listenerModule(
                "let route = { event: events.userSignedUp };",
                "",
                "export const viaRoute = defineListener(route.event, { handler: () => undefined });",
            ),
        );

        const { functions } = generate(workdir);

        expect(functions).not.toMatch(compiledParser("routed", "viaRoute"));
        expect(functions).toMatch(maskedEntry("routed", "viaRoute"));
    }, 300_000);

    it("compiles no parser from the member of the object a destructured binding is read from", () => {
        expect.assertions(1);

        const workdir = freshWorkdir();

        writeFileSync(
            join(workdir, "lunora", "events.ts"),
            readFileSync(join(workdir, "lunora", "events.ts"), "utf8").replace(
                "defineEvents({",
                "defineEvents({\n    orderPaid: v.object({ orderId: v.string() }),",
            ),
        );
        writeFileSync(
            join(workdir, "lunora", "routed.ts"),
            listenerModule(
                "const { inner } = { event: events.orderPaid, inner: { event: events.userSignedUp } };",
                "",
                "export const viaInner = defineListener(inner.event, { handler: () => undefined });",
            ),
        );

        // `inner.event` is the userSignedUp event: a parser read from the outer `event` would parse orderPaid's payload.
        expect(generate(workdir).functions).not.toMatch(compiledParser("routed", "viaInner"));
    }, 300_000);

    it("does not warn for a listener whose catalog lunora/events.ts holds in a let", () => {
        expect.assertions(1);

        const workdir = freshWorkdir();
        const eventsPath = join(workdir, "lunora", "events.ts");

        writeFileSync(
            eventsPath,
            `${readFileSync(eventsPath, "utf8").replace("export default defineEvents(", "let catalog = defineEvents(")}\nexport default catalog;\n`,
        );

        expect(untracedListeners(workdir)).toStrictEqual([]);
    }, 300_000);

    it("warns for a listener whose event comes from a function's parameter or result, and for no traced one", () => {
        expect.assertions(1);

        const workdir = freshWorkdir();

        writeFileSync(
            join(workdir, "lunora", "kit.ts"),
            listenerModule(
                "const pick = () => events.userSignedUp;",
                "const listen = (event: typeof events.userSignedUp) => ({ greet: defineListener(event, { handler: () => undefined }) });",
                "const route = { event: events.userSignedUp };",
                "",
                "export const viaResult = defineListener(pick(), { handler: () => undefined });",
                "export const viaParameter = listen(events.userSignedUp).greet;",
                "export const viaRoute = defineListener(route.event, { handler: () => undefined });",
            ),
        );

        expect(untracedListeners(workdir)).toStrictEqual(["kit:viaParameter", "kit:viaResult"]);
    }, 300_000);

    it("masks and compiles nothing for a listener whose event object a delete or a method may change", () => {
        expect.assertions(4);

        const workdir = freshWorkdir();

        writeFileSync(
            join(workdir, "lunora", "routed.ts"),
            listenerModule(
                "const deleted = { event: events.userSignedUp };",
                "const swapped = { event: events.userSignedUp, swap() { this.event = events.userSignedUp; } };",
                "",
                "delete (deleted as Partial<typeof deleted>).event;",
                "swapped.swap();",
                "",
                "export const viaDeleted = defineListener(deleted.event, { handler: () => undefined });",
                "export const viaSwapped = defineListener(swapped.event, { handler: () => undefined });",
            ),
        );

        const { functions } = generate(workdir);

        expect(functions).not.toMatch(compiledParser("routed", "viaDeleted"));
        expect(functions).not.toMatch(compiledParser("routed", "viaSwapped"));
        expect(functions).toMatch(maskedEntry("routed", "viaDeleted"));
        expect(functions).toMatch(maskedEntry("routed", "viaSwapped"));
    }, 300_000);

    it("masks, compiles nothing and warns for a listener whose event object another module may change", () => {
        expect.assertions(3);

        const workdir = freshWorkdir();

        writeFileSync(
            join(workdir, "lunora", "routed.ts"),
            listenerModule(
                "export const route = { event: events.userSignedUp };",
                "",
                "export const viaRoute = defineListener(route.event, { handler: () => undefined });",
            ),
        );
        writeFileSync(
            join(workdir, "lunora", "rewire.ts"),
            ['import events from "./events.js";', 'import { route } from "./routed.js";', "", "Object.assign(route, { event: events.userSignedUp });", ""].join(
                "\n",
            ),
        );

        const { functions } = generate(workdir);

        expect(functions).not.toMatch(compiledParser("routed", "viaRoute"));
        expect(functions).toMatch(maskedEntry("routed", "viaRoute"));
        expect(untracedListeners(workdir)).toStrictEqual(["routed:viaRoute"]);
    }, 300_000);

    it("warns for a listener that reads its event off a let in lunora/events.ts other than the wired catalog", () => {
        expect.assertions(1);

        const workdir = freshWorkdir();
        const eventsPath = join(workdir, "lunora", "events.ts");

        writeFileSync(
            eventsPath,
            `${readFileSync(eventsPath, "utf8").replace("export default defineEvents(", "const catalog = defineEvents(")}\nexport default catalog;\nexport let mutable = catalog;\n`,
        );
        writeFileSync(
            join(workdir, "lunora", "kit.ts"),
            [
                'import { defineListener } from "./_generated/server.js";',
                'import { mutable } from "./events.js";',
                "",
                "export const viaMutable = defineListener(mutable.userSignedUp, { handler: () => undefined });",
                "",
            ].join("\n"),
        );

        expect(untracedListeners(workdir)).toStrictEqual(["kit:viaMutable"]);
    }, 300_000);

    it("spells the remediation of an untraced listener with brackets when its event name is no identifier", () => {
        expect.assertions(1);

        const workdir = freshWorkdir();
        const eventsPath = join(workdir, "lunora", "events.ts");

        writeFileSync(
            eventsPath,
            readFileSync(eventsPath, "utf8").replace("defineEvents({", 'defineEvents({\n    "order-paid": v.object({ orderId: v.string() }),'),
        );
        writeFileSync(
            join(workdir, "lunora", "kit.ts"),
            listenerModule('const pick = () => events["order-paid"];', "", "export const viaPick = defineListener(pick(), { handler: () => undefined });"),
        );

        const remediations = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] })
            .advisories.filter((finding) => finding.name === "listener_event_untraced")
            .map((finding) => finding.remediation);

        expect(remediations).toStrictEqual([expect.stringContaining('Pass `events["order-paid"]`')]);
    }, 300_000);

    it("masks, compiles nothing and warns for a listener whose event object a getter or __proto__ may change on read", () => {
        expect.assertions(3);

        const workdir = freshWorkdir();

        writeFileSync(
            join(workdir, "lunora", "routed.ts"),
            listenerModule(
                "const base = {};",
                "const getter = { event: events.userSignedUp, get trigger() { return events.userSignedUp; } };",
                "const proto = { __proto__: base, event: events.userSignedUp };",
                "",
                "String(getter.trigger);",
                "",
                "export const viaGetter = defineListener(getter.event, { handler: () => undefined });",
                "export const viaProto = defineListener(proto.event, { handler: () => undefined });",
            ),
        );

        const { functions } = generate(workdir);

        expect(functions).not.toMatch(compiledParser("routed", "viaGetter"));
        expect(functions).toMatch(maskedEntry("routed", "viaGetter"));
        expect(untracedListeners(workdir)).toStrictEqual(["routed:viaGetter", "routed:viaProto"]);
    }, 300_000);

    it("lets advisor.accept name an untraced listener by its file", () => {
        expect.assertions(2);

        const workdir = freshWorkdir();

        writeFileSync(
            join(workdir, "lunora", "kit.ts"),
            listenerModule("const pick = () => events.userSignedUp;", "", "export const viaPick = defineListener(pick(), { handler: () => undefined });"),
        );
        writeFileSync(
            join(workdir, "lunora.config.ts"),
            `export default { advisor: { accept: [{ rule: "listener_event_untraced", file: "lunora/kit.ts", exportName: "viaPick", level: "warn", reason: "reviewed" }] } };\n`,
        );

        const { advisories } = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] });

        expect(advisories.find((finding) => finding.name === "listener_event_untraced")?.level).toBe("INFO");
        expect(advisories.filter((finding) => finding.name === "advisor_accept_unused")).toHaveLength(0);
    }, 300_000);

    it("types the payload of a catalog member code replaces by the type the catalog declares", () => {
        expect.assertions(1);

        const workdir = freshWorkdir();

        writeFileSync(
            join(workdir, "lunora", "events.ts"),
            [
                'import type { Validator } from "@lunora/server";',
                'import { defineEvents, v } from "@lunora/server";',
                "",
                "const shape: { userSignedUp: Validator<number | string> } = { userSignedUp: v.string() };",
                "",
                "shape.userSignedUp = v.number();",
                "",
                "export default defineEvents(shape);",
                "",
            ].join("\n"),
        );

        expect(generate(workdir).internal).toContain(
            'sendWelcome: FunctionReference<"action", { payload: number | string }, void> & { readonly sensitive: true };',
        );
    }, 300_000);

    it("masks and compiles nothing for a payload whose object fields code replaces after they are written", () => {
        expect.assertions(2);

        const workdir = freshWorkdir();

        writeFileSync(
            join(workdir, "lunora", "events.ts"),
            [
                'import { defineEvents, v } from "@lunora/server";',
                "",
                'const fields = { name: v.string(), userId: v.id("users") };',
                "",
                "fields.name = v.sensitive(v.string());",
                "",
                "export default defineEvents({ userSignedUp: v.object(fields) });",
                "",
            ].join("\n"),
        );

        const { functions } = generate(workdir);

        expect(functions).not.toMatch(/installCompiledValidatorMap\(lunora_welcome_\d+\.sendWelcome\.args/u);
        expect(functions).toMatch(
            /"welcome:sendWelcome": \(lunora_welcome_\d+\.sendWelcome === undefined \? undefined : \{ \.\.\.lunora_welcome_\d+\.sendWelcome, sensitiveArgs: \["payload"\] \}\)/u,
        );
    }, 300_000);

    it("compiles the parser of a payload whose object fields a const holds that only the payload reads", () => {
        expect.assertions(1);

        const workdir = freshWorkdir();

        writeFileSync(
            join(workdir, "lunora", "events.ts"),
            [
                'import { defineEvents, v } from "@lunora/server";',
                "",
                'const fields = { name: v.string(), userId: v.id("users") };',
                "",
                "export default defineEvents({ userSignedUp: v.object(fields) });",
                "",
            ].join("\n"),
        );

        expect(generate(workdir).functions).toMatch(/installCompiledValidatorMap\(lunora_welcome_\d+\.sendWelcome\.args/u);
    }, 300_000);

    it("compiles the parser of a catalog shape a const holds that only the catalog reads", () => {
        expect.assertions(1);

        const workdir = freshWorkdir();

        writeFileSync(
            join(workdir, "lunora", "events.ts"),
            [
                'import { defineEvents, v } from "@lunora/server";',
                "",
                'const shape = { userSignedUp: v.object({ name: v.string(), userId: v.id("users") }) };',
                "",
                "export default defineEvents((shape));",
                "",
            ].join("\n"),
        );

        expect(generate(workdir).functions).toMatch(/installCompiledValidatorMap\(lunora_welcome_\d+\.sendWelcome\.args/u);
    }, 300_000);

    it("compiles no parser from the initializer of a reassigned let payload validator", () => {
        expect.assertions(2);

        const workdir = freshWorkdir();
        const eventsPath = join(workdir, "lunora", "events.ts");

        writeFileSync(
            eventsPath,
            [
                'import { defineEvents, v } from "@lunora/server";',
                "",
                'let signedUp = v.object({ name: v.string(), userId: v.id("users") });',
                'signedUp = v.object({ name: v.string().min(5), userId: v.id("users") });',
                "",
                "export default defineEvents({ userSignedUp: signedUp });",
                "",
            ].join("\n"),
        );

        const { functions } = generate(workdir);

        expect(functions).not.toMatch(/installCompiledValidatorMap\(lunora_welcome_\d+\.sendWelcome\.args/u);
        expect(functions).toMatch(
            /"welcome:sendWelcome": \(lunora_welcome_\d+\.sendWelcome === undefined \? undefined : \{ \.\.\.lunora_welcome_\d+\.sendWelcome, sensitiveArgs: \["payload"\] \}\)/u,
        );
    }, 300_000);

    it("wires aliased and destructured listeners when the checker cannot type defineListener", () => {
        expect.assertions(1);

        // Outside the workspace no `@lunora/server` resolves, so defineListener types as `any`
        // and codegen reads the event from the written argument.
        const workdir = mkdtempSync(join(tmpdir(), "lunora-app-events-"));

        workdirs.push(workdir);
        cpSync(join(fixtureRoot, "lunora"), join(workdir, "lunora"), { filter: (source) => !source.includes("_generated"), recursive: true });
        writeFileSync(
            join(workdir, "lunora", "aliased.ts"),
            listenerModule(
                "const signedUp = events.userSignedUp;",
                "const { userSignedUp: renamed } = events;",
                "",
                "export const viaAlias = defineListener(signedUp, { handler: () => undefined });",
                "export const viaDestructure = defineListener(renamed, { handler: () => undefined });",
                "export const viaParentheses = defineListener((events).userSignedUp, { handler: () => undefined });",
            ),
        );

        expect(generate(workdir).shard).toContain(
            '{"userSignedUp":["aliased:viaAlias","aliased:viaDestructure","aliased:viaParentheses","welcome:auditSignUp","welcome:sendWelcome"]}',
        );
    }, 300_000);

    it("refuses a listener read through an untraced object when the checker cannot type defineListener", () => {
        expect.assertions(2);

        // Outside the workspace defineListener types as `any`, so the written member is all codegen
        // has, and `getter.event` names the wrapper's key, not an event.
        const outsideWorkdir = (file: string, ...lines: string[]): string => {
            const workdir = mkdtempSync(join(tmpdir(), "lunora-app-events-"));

            workdirs.push(workdir);
            cpSync(join(fixtureRoot, "lunora"), join(workdir, "lunora"), { filter: (source) => !source.includes("_generated"), recursive: true });
            writeFileSync(join(workdir, "lunora", file), listenerModule(...lines));

            return workdir;
        };
        const unresolved = /defineListener needs its event written as `events.<name>`/u;

        expect(() =>
            generate(
                outsideWorkdir(
                    "getter.ts",
                    "const getter = { event: events.userSignedUp, get trigger() { return events.userSignedUp; } };",
                    "",
                    "export const viaGetter = defineListener(getter.event, { handler: () => undefined });",
                ),
            ),
        ).toThrow(unresolved);
        expect(() =>
            generate(
                outsideWorkdir(
                    "routed.ts",
                    "let route = { event: events.userSignedUp };",
                    "",
                    "route = { event: events.userSignedUp };",
                    "",
                    "export const viaLet = defineListener(route.event, { handler: () => undefined });",
                ),
            ),
        ).toThrow(unresolved);
    }, 300_000);

    it("refuses a listener whose event lunora/events.ts does not declare", () => {
        expect.assertions(1);

        const workdir = freshWorkdir();

        writeFileSync(
            join(workdir, "lunora", "typo.ts"),
            listenerModule("export const typo = defineListener(events.userSignedIn, { handler: () => undefined });"),
        );

        expect(() => generate(workdir)).toThrow(/listens to "userSignedIn", which lunora\/events\.ts does not declare/u);
    }, 300_000);

    it("refuses a listener whose event is not written as events.<name>", () => {
        expect.assertions(1);

        const workdir = freshWorkdir();

        writeFileSync(
            join(workdir, "lunora", "late.ts"),
            listenerModule(
                "const pick = (): typeof events.userSignedUp => events.userSignedUp;",
                "",
                "export const late = defineListener(pick() as never, { handler: () => undefined });",
            ),
        );

        expect(() => generate(workdir)).toThrow(/defineListener needs its event written as `events.<name>`/u);
    }, 300_000);
});
