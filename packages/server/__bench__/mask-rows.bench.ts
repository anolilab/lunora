import { describe, test } from "vitest";

import { batchedAsync } from "../../../tools/bench-batch";
import type { MaskPolicies, Middleware } from "../src/index";
import { initLunora, mask } from "../src/index";

/**
 * What `.use(mask(policies))` costs on a read that returns a page of rows. Every masked row is copied and each
 * declared column is replaced, so the per-row and per-cell overhead is paid 1000 x 3 times here. A cell must not
 * allocate more than its masked value: no `[column, strategy]` entry pair per column, and no context object for a
 * `"redact"` or `"hash"` strategy, which never reads it. Those allocations coming back slow both benches about 2x.
 *
 * - **redact-only** — three `"redact"` columns: the cheapest strategy, so the per-cell overhead dominates.
 * - **redact + hash + custom** — one of each strategy.
 */

const ROW_COUNT = 1000;

const rows = Array.from({ length: ROW_COUNT }, (_, index) => {
    return {
        _id: `r${String(index)}`,
        dob: "1990-01-01",
        email: `user${String(index)}@example.com`,
        name: "Ada",
        notes: "note",
        phone: "5551234567",
        score: index,
        ssn: "123-45-6789",
    };
});

const page = { continueCursor: null, isDone: true, page: rows };

const context = {
    auth: { userId: "u1" },
    db: { findMany: async (_table: string) => page },
};

const lunora = initLunora.dataModel<Record<string, never>>().create();

const maskedRead = (policies: MaskPolicies<any>) => {
    const handler = lunora.query
        .use((mask as unknown as (p: MaskPolicies<any>) => Middleware<any, any>)(policies))
        .query(async ({ ctx }) => (ctx as unknown as typeof context).db.findMany("users"));

    return async (): Promise<void> => {
        const { page: masked }: { page: Record<string, unknown>[] } = await handler.handler(context, {});

        if (masked.length !== ROW_COUNT || masked[0]?.["ssn"] !== null) {
            throw new Error("expected every row masked");
        }
    };
};

const redactOnly = maskedRead({ users: { dob: "redact", notes: "redact", ssn: "redact" } });
const mixed = maskedRead({
    users: {
        email: "hash",
        phone: (value: unknown) => (typeof value === "string" ? `${value.slice(0, 3)}***` : value),
        ssn: "redact",
    },
});

describe("mask() on a 1000-row findMany page", () => {
    test("redact-only (3 columns) ×100", async ({ bench }) => {
        await bench("redact-only (3 columns) ×100", batchedAsync(100, redactOnly)).run();
    });

    test("redact + hash + custom (3 columns)", async ({ bench }) => {
        await bench("redact + hash + custom (3 columns)", mixed).run();
    });
});
