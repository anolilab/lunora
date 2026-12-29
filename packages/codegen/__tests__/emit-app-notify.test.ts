import { describe, expect, it } from "vitest";

import { emitApp } from "../src/emit-app";
import baseOptions from "./emit-app-options";

describe("emitApp — notify subscription store wiring", () => {
    it("widens `env` when handing it to the `defineNotify` store factory", () => {
        expect.assertions(2);

        // `Env` may be an `interface`, which does not satisfy the `NotifyEnv` record `store` takes (TS2345),
        // so the emitted call must widen it.
        const output = emitApp({ ...baseOptions, hasNotify: true });

        expect(output).toContain("options.notifySubscriptionStore = notifyConfig.store(env as Record<string, unknown>);");
        expect(output).toContain('import notifyConfig from "../notify.js";');
    });

    it("emits nothing notify-related when the app declares no lunora/notify.ts", () => {
        expect.assertions(2);

        const output = emitApp(baseOptions);

        expect(output).not.toContain("notifySubscriptionStore");
        expect(output).not.toContain("notifyConfig");
    });
});
