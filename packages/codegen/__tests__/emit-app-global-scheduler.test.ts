import { describe, expect, it } from "vitest";

import { emitApp } from "../src/emit-app";
import baseOptions from "./emit-app-options";

/**
 * `ctx.scheduler` inside a `.global()` table's triggers.
 *
 * A global table's `defineTrigger` handlers run inside the D1/Hyperdrive writer,
 * which takes its own `scheduler` option and otherwise substitutes a stub that
 * throws on use. The shard-side factory does nothing for them, so unless the app
 * builder threads the resolved scheduler into the writer too,
 * `ctx.scheduler.runAfter(...)` in a global trigger fails at runtime in an app
 * that has a scheduler wired — and nothing rejects it at build time.
 */

/** The writer entry the emitter must produce, parameterised by that backend's options type. */
const schedulerEntry = (optionsType: string): string =>
    `...(this.schedulerDeclaration ? { scheduler: this.globalTriggerScheduler(env, request?.shardKey) as unknown as ${optionsType}["scheduler"] } : {}),`;

describe("emitApp — scheduler on the .global() writers", () => {
    it("threads the resolved scheduler into the D1 global writer", () => {
        expect.assertions(1);

        const output = emitApp({ ...baseOptions, hasGlobal: true, hasScheduler: true });

        expect(output).toContain(schedulerEntry("D1CtxDbOptions"));
    });

    it("threads the resolved scheduler into the Hyperdrive global writer", () => {
        expect.assertions(1);

        const output = emitApp({ ...baseOptions, hasHyperdriveGlobal: true, hasScheduler: true });

        expect(output).toContain(schedulerEntry("SqlCtxDbOptions"));
    });

    it("emits no scheduler entry — and no resolver — for a global app with no scheduler declared", () => {
        expect.assertions(2);

        const output = emitApp({ ...baseOptions, hasGlobal: true });

        expect(output).not.toContain("globalTriggerScheduler");
        expect(output).not.toContain("private resolveScheduler(");
    });

    it("shares one resolver between the shard factory and the global writer", () => {
        expect.assertions(2);

        const output = emitApp({ ...baseOptions, hasGlobal: true, hasScheduler: true });

        expect(output).toContain("private resolveScheduler(env: Env, shardKey: string | undefined)");
        expect(output).toContain("scheduler: (rawEnv: Record<string, unknown>, shardKey: string) => this.resolveScheduler(rawEnv as Env, shardKey),");
    });
});

describe("emitApp — a scheduler instance per shard", () => {
    it("builds the scheduler for the instance the declaration names, and tells the worker the same rule", () => {
        expect.assertions(3);

        const output = emitApp({ ...baseOptions, hasScheduler: true });

        expect(output).toContain("instanceName?: (shardKey: string) => string;");
        expect(output).toContain("this.schedulerDeclaration?.instanceName?.(shardKey)");
        expect(output).toContain("options.schedulerInstanceForShard = this.schedulerDeclaration.instanceName;");
    });

    it("withholds the option when the target's scheduler is a single instance", () => {
        expect.assertions(2);

        const output = emitApp({ ...baseOptions, hasScheduler: true, hasSchedulerInstances: false });

        expect(output).not.toContain("instanceName");
        expect(output).not.toContain("schedulerInstanceForShard");
    });
});
