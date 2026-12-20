import { describe, expectTypeOf, it } from "vitest";

import type { LiveQueryProvenanceOptions } from "../src/live-query-provenance";

describe("liveQueryProvenance options", () => {
    it("has no keepWarmMs: the primitive always asks for no window, so an option for one would be ignored", () => {
        expectTypeOf<LiveQueryProvenanceOptions>().not.toHaveProperty("keepWarmMs");
        expectTypeOf<LiveQueryProvenanceOptions>().toHaveProperty("shardKey");
    });
});
