import { describe, expect, it } from "vitest";

import { emitApp } from "../src/emit-app";
import baseOptions from "./emit-app-options";

/**
 * The plain-data `ShardDOConfig` knobs that `createShardDO` reads and the docs
 * tell you to pass. `emit-app.ts` owns the ONLY `createShardDO(...)` call a
 * `defineApp()` project makes, so a knob with no builder method here is a knob
 * no app can set — whatever the generated type says.
 */
describe("emitApp — ShardDOConfig knobs reachable from the builder", () => {
    /* eslint-disable no-secrets/no-secrets -- false positive: `NonNullable<ShardConfig["…"]>` is emitted TypeScript asserted below, not a credential. */
    it("emits an `.observability()` method that reaches createShardDO", () => {
        expect.assertions(3);

        // Without it the shard's logs, spans and metrics reach no collector.
        const output = emitApp(baseOptions);

        expect(output).toContain('public observability(selector: NonNullable<ShardConfig["observability"]>): this {');
        expect(output).toContain("this.observabilitySink = selector;");
        expect(output).toContain("...(this.observabilitySink === undefined ? {} : { observability: this.observabilitySink }),");
    });

    it("emits `.maxRelationKeys()` and `.relationExistsPushDown()` that reach createShardDO", () => {
        expect.assertions(4);

        const output = emitApp(baseOptions);

        expect(output).toContain('public maxRelationKeys(limit: NonNullable<ShardConfig["maxRelationKeys"]>): this {');
        expect(output).toContain("...(this.maxRelationKeysLimit === undefined ? {} : { maxRelationKeys: this.maxRelationKeysLimit }),");
        expect(output).toContain('public relationExistsPushDown(mode: NonNullable<ShardConfig["relationExistsPushDown"]>): this {');
        expect(output).toContain("...(this.relationExistsPushDownMode === undefined ? {} : { relationExistsPushDown: this.relationExistsPushDownMode }),");
    });

    it("passes the delivery authorization selector to the shard", () => {
        expect.assertions(2);

        const output = emitApp(baseOptions);

        expect(output).toContain('public deliveryAuthorization(selector: (env: Env) => ReturnType<NonNullable<ShardConfig["deliveryAuthorization"]>>): this {');
        expect(output).toContain("...(this.deliveryAuthorizationSelector === undefined ? {} : { deliveryAuthorization: this.deliveryAuthorizationSelector }),");
    });

    it("declares the ShardConfig alias the always-on methods type against, with no capability enabled", () => {
        expect.assertions(1);

        // The always-on methods type against it, so a plain app needs it too.
        expect(emitApp(baseOptions)).toContain("type ShardConfig = NonNullable<Parameters<typeof createShardDO>[0]>;");
    });
    /* eslint-enable no-secrets/no-secrets -- re-enable after the emitted-type assertions above */
});
