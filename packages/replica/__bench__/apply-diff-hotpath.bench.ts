import { stableWireKey } from "@lunora/wire";
import { describe, test } from "vitest";

import { fnv1a64Hex } from "../../../shared/fnv1a";
import { batched } from "../../../tools/bench-batch";
import { nestedPayload } from "./apply-diff.shared";

/* The two costs inside a derived insert id, each over one fixed input: the hash and the canonical encoding. */

// ---- Fixtures ------------------------------------------------------------

/** A fixed hash input, so the hash benches measure only the arithmetic. */
const hashInput = `users::diff-nested::7::${JSON.stringify(nestedPayload(7))}`;

/** A fixed value tree, so the canonicalization benches measure only the encoding. */
const canonicalInput = nestedPayload(7);

// ---- Benches -------------------------------------------------------------

describe("64-bit FNV-1a over one fixed hash input", () => {
    test("optimized (four 16-bit number limbs) ×1000", async ({ bench }) => {
        await bench(
            "optimized (four 16-bit number limbs) ×1000",
            batched(1000, () => {
                fnv1a64Hex(hashInput);
            }),
        ).run();
    });
});

describe("canonical encoding of one fixed nested payload", () => {
    test("current (stableWireKey) ×1000", async ({ bench }) => {
        await bench(
            "current (stableWireKey) ×1000",
            batched(1000, () => {
                stableWireKey(canonicalInput);
            }),
        ).run();
    });
});
