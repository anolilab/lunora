/**
 * The `app-events` fixture: `lunora/events.ts` plus two `defineListener`s, with its whole
 * `_generated/` tree committed. `ctx.events`, the typed `defineListener` and the shard's
 * listener map are emitted only for an app that declares events, so no other fixture
 * reaches them. `emit-shard-app-events.dispatch.test.ts` drives the emitted shard; this
 * file pins the emission and the two declarations codegen must refuse.
 */
import { readFileSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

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

    it("refuses a listener when lunora/events.ts is missing", () => {
        expect.assertions(1);

        const workdir = freshWorkdir();
        const welcome = join(workdir, "lunora", "welcome.ts");

        // The listener keeps its import so only the missing declaration is under test.
        writeFileSync(join(workdir, "lunora", "catalog.ts"), readFileSync(join(workdir, "lunora", "events.ts"), "utf8"));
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
            [
                'import { defineListener } from "./_generated/server.js";',
                'import events from "./events.js";',
                "",
                "const route = { event: events.userSignedUp };",
                "",
                "export const routed = defineListener(route.event, { handler: () => undefined });",
                "",
            ].join("\n"),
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
            [
                'import { defineListener } from "./_generated/server.js";',
                'import events from "./events.js";',
                "",
                "export const onBuilt = defineListener(events.constructor, { handler: () => undefined });",
                "",
            ].join("\n"),
        );

        expect(generate(workdir).shard).toContain('"constructor":["built:onBuilt"]');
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
            [
                'import { defineListener } from "./_generated/server.js";',
                'import events from "./events.js";',
                "",
                "declare const pickOrder: boolean;",
                "",
                "const route = { event: pickOrder ? events.orderPlaced : events.userSignedUp };",
                "",
                "export const routed = defineListener(route.event, { handler: () => undefined });",
                "",
            ].join("\n"),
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
            [
                'import { defineListener } from "./_generated/server.js";',
                'import events from "./events.js";',
                "",
                "export const onToken = defineListener(events.tokenIssued, { handler: () => undefined });",
                "",
            ].join("\n"),
        );

        expect(generate(workdir).functions).toMatch(/sensitiveArgs/u);
    }, 300_000);

    it("refuses a listener whose event is not written as events.<name>", () => {
        expect.assertions(1);

        const workdir = freshWorkdir();

        writeFileSync(
            join(workdir, "lunora", "late.ts"),
            [
                'import { defineListener } from "./_generated/server.js";',
                'import events from "./events.js";',
                "",
                "const pick = (): typeof events.userSignedUp => events.userSignedUp;",
                "",
                "export const late = defineListener(pick() as never, { handler: () => undefined });",
                "",
            ].join("\n"),
        );

        expect(() => generate(workdir)).toThrow(/defineListener needs its event written as `events.<name>`/u);
    }, 300_000);
});
