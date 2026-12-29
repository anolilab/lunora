import type { LunoraClient } from "@lunora/client";
import { createApp, effectScope } from "vue";

import type { Mounted } from "../../client/__tests__/lib/adapter-scenarios";
import { LUNORA_INJECTION_KEY } from "../src/lunora-provider";

/**
 * Same harness as `fake-client.ts`: a throwaway app supplies `runWithContext` so `useLunora()` resolves without a DOM,
 * and an effect scope stands in for the component lifetime.
 */
const mount = <T>(client: unknown, setup: () => () => T): Mounted<T> => {
    const app = createApp({});

    app.provide(LUNORA_INJECTION_KEY, client as LunoraClient);

    const scope = effectScope();
    const read = app.runWithContext(() => scope.run(setup)) as () => T;

    return {
        current: read,
        dispose: () => {
            scope.stop();
        },
    };
};

export default mount;
