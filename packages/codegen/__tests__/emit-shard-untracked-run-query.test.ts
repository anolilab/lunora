import { describe, expect, it } from "vitest";

import { emitShard } from "../src/emit";

/**
 * `ctx.runQuery(ref, args, { untracked: true })` — the read that does not make
 * the caller reactive.
 *
 * The emitted shard is a STRING; nothing in this package compiles it (see
 * `emitted-shard-contract.ts` for why). So this suite asserts the two things
 * that make the branch correct and that a careless edit would silently break:
 * the untracked path builds its own context WITHOUT the read-footprint hooks,
 * and it pins the identity BY VALUE rather than letting `buildCtx` fall back to
 * the shared per-request fields a concurrent RPC may have re-set.
 */
const shard = (): string => emitShard({ schema: { tables: [], vectorIndexes: [] } });

describe("emitShard — untracked ctx.runQuery", () => {
    it("accepts the options bag and branches on `untracked`", () => {
        expect.assertions(2);

        const emitted = shard();

        expect(emitted).toContain("runOptions?: { untracked?: boolean }");
        expect(emitted).toContain("runOptions?.untracked === true");
    });

    it("builds the untracked sub-context without the read-footprint hooks", () => {
        expect.assertions(2);

        const emitted = shard();
        const branch = emitted.slice(emitted.indexOf("const runQuery = ("), emitted.indexOf("return { contextAt, run: {"));

        // The whole point: no `onRead`/`onReadRange` on the sub-context, so the
        // sub-query's reads never reach the subscription's footprint.
        expect(branch).not.toContain("onRead");
        expect(branch).toContain("this.buildCtx({ bookmarks: options.bookmarks, functionPath: options.functionPath, headroom: options.headroom");
    });

    it("runs the untracked sub-context as a query", () => {
        expect.assertions(2);

        const emitted = shard();

        // It keeps the caller's `functionPath` for attribution, so the kind is
        // overridden rather than looked up — otherwise a sub-query spawned from a
        // mutation could compose a mutation of its own.
        // The sub-context carries the dispatch's sensitive-value scope, so a value marked
        // sensitive is scrubbed from records the untracked query writes too.
        // RLS: without an explicit `identity` (and `ip`, same channel), `buildCtx` reads the shared
        // per-request fields, so a deferred refresh would run the sub-query as whoever touched them last.
        expect(emitted).toContain(
            'identity: caller, kind: "query", readBookmark: options.readBookmark, runDepth: depth + 1, scope: options.scope, sensitive: options.sensitive, trusted: options.trusted })',
        );
        expect(emitted).toContain("const contextKind = options.kind ?? ");
    });

    it("runs a tracked runQuery on a query view of the caller's ctx", () => {
        expect.assertions(4);

        const emitted = shard();

        // A query ctx is already a query view, so it only needs its next nesting level.
        expect(emitted).toContain(
            ': kind === "query"\n                              ? contextAt(depth + 1)\n                              : queryContext(depth + 1),\n                        depth,\n                        kind,\n                    );',
        );
        // No request origin, in `ctx.origin` or the storage signed-URL fallback,
        // so a composed query behaves as it does when called directly or live.
        expect(emitted).toContain("origin: field(undefined),");
        expect(emitted).toContain("storage: field(makeStorage()),");
        // Its own `run*` are guarded as a query's.
        expect(emitted).toContain('installRun(queryView, "query", depth);');
    });

    it("copies the caller's ctx by descriptor so the `ip` getter is not read", () => {
        expect.assertions(1);

        // A spread would invoke the getter and mark the dispatch's reactive-cache
        // scope as address-dependent for every composed query.
        expect(shard()).toContain("const descriptors: PropertyDescriptorMap = Object.getOwnPropertyDescriptors(ctx);");
    });

    it("keeps actions on the caller ctx and gives mutations a transaction ctx", () => {
        expect.assertions(6);

        const emitted = shard();

        expect(emitted).toContain('return dispatchRun("action", reference.__lunoraRef, fnArgs, contextAt(depth + 1), depth, kind);');
        expect(emitted).not.toContain('dispatchRun("action", reference.__lunoraRef, fnArgs, queryContext()');
        // Every composed call admits the callee's sensitive arguments into the caller's scope first.
        expect(emitted.match(/this\.admitSensitiveArgs\(options\.sensitive, reference\.__lunoraRef, fnArgs\);/g)).toHaveLength(3);
        expect(emitted).toContain(
            'return dispatchRun("mutation", reference.__lunoraRef, fnArgs, ridesSpan ? contextAt(depth + 1) : mutationCtx, depth, kind, async (work) => this.runMutationTransaction(mutationCtx, work, spanCaller));',
        );
        expect(emitted).not.toContain('dispatchRun("mutation", reference.__lunoraRef, fnArgs, target, kind,');
        expect(emitted).toContain("...createRun(() => ctx, contextKind, options.runDepth ?? 0).run,");
    });
});

describe("emitShard — what a function context leaves in memory", () => {
    it("writes no getter into buildCtx and assigns no function to a finished ctx", () => {
        expect.assertions(3);

        const emitted = emitShard({ hasFlags: true, schema: { tables: [], vectorIndexes: [] } });
        const buildContext = emitted.slice(emitted.indexOf("private buildCtx("), emitted.indexOf("return ctx;"));

        expect(buildContext).toContain("defineReaders(");
        // V8 keeps either one in the object's hidden class, which outlives the request until a full collection, and with it
        // everything the function can reach (see `defineReaders`).
        expect(buildContext).not.toMatch(/\bget \w+\(\)/u);
        expect(buildContext).not.toMatch(/\bctx\.\w+ = /u);
    });
});
