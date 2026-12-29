import { describe, expect, it } from "vitest";

import { emitShard } from "../src/emit";
import discoverSchemaSource from "./_helpers/discover-schema-source";

// TTL sweeps pass their headroom tracker BY VALUE through `runShardWrite`: an ambient instance field
// would race a concurrent `/rpc` dispatch or sibling alarm item. `runShardWrite` is emitted for any
// schema with tables, so no `.ttl()`/`.source()` is needed here.

const PLAIN = `
    import { defineSchema, defineTable, v } from "@lunora/server";

    export const schema = defineSchema({
        documents: defineTable({ title: v.string() }).shardBy("title"),
    });
`;

describe("emitShard — runShardWrite alarm headroom", () => {
    it("threads an optional headroom parameter through to the writer, falling back to the per-dispatch meter", () => {
        expect.assertions(5);

        const shard = emitShard({ schema: discoverSchemaSource(PLAIN) });

        expect(shard).toContain("protected override async runShardWrite(args: RunShardWriteArgs, headroom?: TransactionHeadroomTracker)");
        // An ADMIN rpc has no `transactionHeadroom()`: `handleAdminRpc` answers before `beginDispatch`.
        expect(shard).toContain("const writer = this.adminWriter(headroom ?? this.transactionHeadroom());");
        expect(shard).toContain("const writer = this.adminWriter();");
        // The table is pinned so an id from another table cannot be mutated through this one. Only the bulk
        // arm sets `hard`, so a single-row delete keeps a `.softDelete()` table's tombstone.
        expect(shard).toContain('await writer.delete(args.table, args.id ?? "", { hard: args.hard === true });');
        // Type-only: it must come from the generated import list (buildDoTypeImports).
        expect(shard).toContain("TransactionHeadroomTracker");
    });
});

describe("emitShard — handleRpc dispatch-race fix (plan 207 step 3)", () => {
    it("accepts a by-value headroom override and threads it straight into buildCtx, bypassing the shared-field fallback for this dispatch", () => {
        expect.assertions(2);

        const shard = emitShard({ schema: discoverSchemaSource(PLAIN) });

        // The main `/rpc` dispatch (`handleFetchCloudflare`) now passes its
        // locally-captured tracker here explicitly; `dispatchLifecycle` /
        // `handleRunAs` (which mint no tracker) omit it and fall through to
        // `buildCtx`'s own `options.headroom ?? this.transactionHeadroom()`.
        expect(shard).toContain(
            "public override async handleRpc(functionPath: string, args: Record<string, unknown>, headroom?: TransactionHeadroomTracker, scope?: QueryReadScope, bookmarks?: DispatchBookmark, sensitive?: SensitiveScope): Promise<unknown>",
        );
        // `trusted` rides alongside it (an `onShardInit` hook has no caller
        // identity, so RLS has no user to scope to) — the assertion here is that
        // `headroom` is still threaded BY VALUE rather than falling back to the
        // shared field, which is what this suite exists to protect.
        expect(shard).toContain(
            'const ctx = this.buildCtx({ bookmarks, functionPath, headroom, scope, sensitive, trusted: registered.lifecycle === "init" });',
        );
    });
});
