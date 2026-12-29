import type { TableDefinition } from "@lunora/server";
import { defineSchema, defineTable } from "@lunora/server";
import { v } from "@lunora/values";
import { describe, test } from "vitest";

import { batched } from "../../../tools/bench-batch";
import type { AdvisorFindRead, AdvisorQueryRead, Lint } from "../src";
import { ALL_LINTS, fromServerSchema, runAdvisor, STATIC_LINTS } from "../src";

/*
 * `runAdvisor` fans a fixed lint set over one context and flattens the findings.
 * It runs on every codegen pass (the static tier) and behind the studio Advisors
 * pages, so its cost is roughly `lint count x schema size` — and the lint count
 * only ever grows.
 *
 * What these benches are for:
 *
 *  - `STATIC_LINTS` is the build-time tier. Its number is the one that shows up
 *    as codegen latency, so it is benched at three schema sizes to make the
 *    scaling visible rather than a single opaque figure.
 *  - `ALL_LINTS` adds the runtime tier. Those lints no-op without runtime
 *    evidence in the context, so the gap between the two is the fixed dispatch
 *    overhead of running a lint that has nothing to look at.
 *  - The single-lint benches isolate two rules with genuinely super-linear
 *    shapes — `circular_fk` walks the relation graph and `duplicate_index`
 *    compares index definitions pairwise — so a regression in either is not
 *    hidden inside the whole-suite total.
 *
 * The context carries only `schema`: every evidence-fed lint (SSRF, auth, mail,
 * container, …) reads an optional field a codegen feeder supplies, so this
 * measures the schema-driven tier plus each other lint's early-out. The one
 * exception is the `duplicate_index` bench, which adds query reads: without them
 * the lint skips the pass that indexes them by table.
 */

/**
 * Build a realistically-shaped schema of `size` tables: a couple of shared
 * parent tables (`users`, `orgs`) that most tables point at, plus a short
 * three-table cycle so `circular_fk` has something real to report.
 *
 * The fan-onto-shared-parents shape is deliberate — it is what actual schemas
 * look like, and it is also the shape that used to make a naive path-DFS
 * `circular_fk` blow up exponentially despite being acyclic. Benching a ring of
 * every table instead would put one lint's worst case in front of the whole
 * suite's number and misrepresent what codegen actually pays.
 */
const buildSchema = (size: number) => {
    const tables: Record<string, TableDefinition> = {
        orgs: defineTable({ name: v.string(), tier: v.string() }).index("by_name", ["name"]),
        users: defineTable({ email: v.string(), orgId: v.id("orgs") })
            .index("by_email", ["email"])
            .relations((r) => {
                return { org: r.one("orgs", { field: "orgId" }) };
            }),
    };

    for (let index = 0; index < size; index += 1) {
        tables[`table${String(index)}`] = defineTable({
            body: v.string(),
            createdAt: v.number(),
            ownerId: v.id("users"),
            orgId: v.id("orgs"),
            priority: v.number(),
            title: v.string(),
        })
            .index("by_title", ["title"])
            .index("by_priority", ["priority", "createdAt"])
            .relations((r) => {
                return { org: r.one("orgs", { field: "orgId" }), owner: r.one("users", { field: "ownerId" }) };
            });
    }

    // One genuine three-table cycle, independent of the fan-out above.
    tables["cycleA"] = defineTable({ bId: v.id("cycleB") }).relations((r) => {
        return { b: r.one("cycleB", { field: "bId" }) };
    });
    tables["cycleB"] = defineTable({ cId: v.id("cycleC") }).relations((r) => {
        return { c: r.one("cycleC", { field: "cId" }) };
    });
    tables["cycleC"] = defineTable({ aId: v.id("cycleA") }).relations((r) => {
        return { a: r.one("cycleA", { field: "aId" }) };
    });

    return fromServerSchema(defineSchema(tables));
};

/**
 * The pathological shape for cycle enumeration: every table in one long FK ring.
 * Benched separately and explicitly, so `circular_fk`'s worst case is visible
 * without being mistaken for the cost of a normal schema.
 */
const buildRingSchema = (size: number) => {
    const tables: Record<string, TableDefinition> = {};

    for (let index = 0; index < size; index += 1) {
        const next = `ring${String((index + 1) % size)}`;

        tables[`ring${String(index)}`] = defineTable({ nextId: v.id(next), title: v.string() }).relations((r) => {
            return { next: r.one(next, { field: "nextId" }) };
        });
    }

    return fromServerSchema(defineSchema(tables));
};

const small = { schema: buildSchema(5) };
const medium = { schema: buildSchema(25) };
const large = { schema: buildSchema(100) };

/** `large` plus an ordered, a `.unique()` and a `findMany` read per table, so `duplicate_index` also pays for indexing the reads. */
const largeWithReads = {
    ...large,
    findReads: large.schema.tables.map((table): AdvisorFindRead => {
        return { creationOrdered: true, file: table.name, line: 2, pinned: [...(table.indexes[0]?.fields ?? [])], table: table.name };
    }),
    queries: large.schema.tables.flatMap((table): AdvisorQueryRead[] =>
        ["take", "unique"].map((terminal) => {
            return {
                file: table.name,
                hasFilter: false,
                hasIndex: true,
                index: { bounds: ["eq"], name: table.indexes[0]?.name },
                line: 1,
                scope: { kind: "export", name: "list" },
                table: table.name,
                terminal,
            };
        }),
    ),
};
const ring = { schema: buildRingSchema(100) };

/*
 * Label from the schema itself rather than from the `size` argument. `buildSchema`
 * adds five tables of its own (`orgs`, `users`, and the three-table cycle), so
 * `buildSchema(5)` is a 10-table schema — hardcoding "5-table" in the title
 * mislabels every dashboard comparison, and would drift again the moment the
 * fixture gains another table.
 */
const sizeLabel = (context: { schema: { tables: ReadonlyArray<unknown> } }): string => `${String(context.schema.tables.length)}-table schema`;

/**
 * Resolve a lint by name, throwing when it is gone.
 *
 * Deliberately not `find(...)?.run(...)`: if a lint is renamed or split, the
 * optional chain would turn its bench into a no-op that reports a near-zero
 * time — which reads on a CodSpeed dashboard as a spectacular improvement. A
 * perf guard that fails silently into "everything got faster" is worse than no
 * guard, so this fails the bench run instead.
 */
const lintNamed = (name: string): Lint => {
    const lint = STATIC_LINTS.find((candidate) => candidate.name === name);

    if (lint === undefined) {
        throw new Error(`bench fixture is stale: no static lint named "${name}"`);
    }

    return lint;
};

const circularFkLint = lintNamed("circular_fk");
const duplicateIndexLint = lintNamed("duplicate_index");

describe("runAdvisor — static tier", () => {
    test(`${sizeLabel(small)} ×100`, async ({ bench }) => {
        await bench(
            `${sizeLabel(small)} ×100`,
            batched(100, () => {
                runAdvisor(small, { lints: STATIC_LINTS, source: "static" });
            }),
        ).run();
    });

    test(`${sizeLabel(medium)} ×100`, async ({ bench }) => {
        await bench(
            `${sizeLabel(medium)} ×100`,
            batched(100, () => {
                runAdvisor(medium, { lints: STATIC_LINTS, source: "static" });
            }),
        ).run();
    });

    test(sizeLabel(large), async ({ bench }) => {
        await bench(sizeLabel(large), () => {
            runAdvisor(large, { lints: STATIC_LINTS, source: "static" });
        }).run();
    });
});

describe(`runAdvisor — every lint, ${sizeLabel(medium)}`, () => {
    // Both arms omit `source`, so they differ ONLY in the lint set. Passing
    // `source: "static"` to one of them would add a per-lint filter comparison
    // that the other does not pay, confounding the very overhead being measured.
    test("ALL_LINTS (runtime lints no-op without evidence) ×100", async ({ bench }) => {
        await bench(
            "ALL_LINTS (runtime lints no-op without evidence) ×100",
            batched(100, () => {
                runAdvisor(medium, { lints: ALL_LINTS });
            }),
        ).run();
    });

    test("STATIC_LINTS only ×100", async ({ bench }) => {
        await bench(
            "STATIC_LINTS only ×100",
            batched(100, () => {
                runAdvisor(medium, { lints: STATIC_LINTS });
            }),
        ).run();
    });
});

describe(`individual lints with super-linear shapes — ${sizeLabel(large)}`, () => {
    test("circular_fk (relation-graph walk, realistic fan-out) ×100", async ({ bench }) => {
        await bench(
            "circular_fk (relation-graph walk, realistic fan-out) ×100",
            batched(100, () => {
                circularFkLint.run(large);
            }),
        ).run();
    });

    test("circular_fk (worst case: every table in one FK ring)", async ({ bench }) => {
        await bench("circular_fk (worst case: every table in one FK ring)", () => {
            circularFkLint.run(ring);
        }).run();
    });

    test("duplicate_index (pairwise index compare) ×100", async ({ bench }) => {
        await bench(
            "duplicate_index (pairwise index compare) ×100",
            batched(100, () => {
                duplicateIndexLint.run(largeWithReads);
            }),
        ).run();
    });
});
