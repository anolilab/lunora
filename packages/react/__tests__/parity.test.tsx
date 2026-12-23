import { describe, expect, it } from "vitest";

import type { AdapterDriver } from "../../client/__tests__/lib/adapter-scenarios";
import { scenarios } from "../../client/__tests__/lib/adapter-scenarios";
import { hydratePreloaded, LunoraProvider, useMutation, usePresence, useQuery, useQueryProvenance, useSubscription } from "../src";
import createReactDriver from "./parity-driver";

const driver: AdapterDriver = createReactDriver({ hydratePreloaded, LunoraProvider, useMutation, usePresence, useQuery, useQueryProvenance, useSubscription });

describe("@lunora/react behavioural parity", () => {
    it.each(scenarios)("$name", async ({ run }) => {
        expect.hasAssertions();

        await run(driver);
    });
});
