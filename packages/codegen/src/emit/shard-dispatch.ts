/**
 * The emitted ShardDO's static dispatch source: the module-level `dispatchRun`
 * (the in-process `ctx.run*` dispatcher), the RPC/mutation-transaction methods
 * and the subscription/stream executors. Split out of `emitShard`; none of it
 * varies by project.
 */

const DISPATCH_RUN_SOURCE = `// Bound in-process \`ctx.run*\` composition depth so a self- or cyclically-
// referencing call fails loudly with a clear error instead of overflowing the
// stack. The depth belongs to the calling \`ctx\` (see \`installRun\`), not to the
// module: a count of running calls would refuse a wide \`Promise.all\` of
// \`ctx.run*\` and add up the calls of every concurrent request.
const MAX_RUN_DEPTH = 32;

const dispatchRun = async (
    expected: FunctionKind,
    functionPath: string,
    args: Record<string, unknown>,
    ctx: unknown,
    // How many \`ctx.run*\` calls deep the calling ctx already is.
    depth: number,
    // The kind of the context making the call, and — for a mutation target — the
    // transaction wrapper to run it under. Both are supplied by \`buildCtx\`, which
    // is the only place that knows which dispatch this \`ctx\` belongs to. Widened
    // past \`FunctionKind\` because the registry also carries \`"stream"\`, and
    // \`undefined\` for a ctx built outside a registered function (admin, migration).
    callerKind?: "stream" | FunctionKind,
    runTransactional?: (work: () => Promise<unknown>) => Promise<unknown>,
): Promise<unknown> => {
    // A query and a stream are read-only: their declared ctx is the query ctx. The
    // ctx object installs \`run*\` on every kind (one shape, built once), so the
    // TYPE is all that stops them writing — and a cast walks straight past it,
    // inside a subscription re-run that can execute many times per write. Checked
    // on the CALLER, before the registry lookup, so \`ctx.runMutation\` from a
    // query or stream fails identically whatever it aimed at.
    if ((callerKind === "query" || callerKind === "stream") && expected !== "query") {
        throw new LunoraError(
            "RUN_KIND_FORBIDDEN",
            \`ctx.run\${expected[0]!.toUpperCase()}\${expected.slice(1)}: a \${callerKind} may only compose other queries (tried to run "\${functionPath}")\`,
        );
    }

    const registered = LUNORA_FUNCTIONS[functionPath];

    if (!registered) {
        throw new Error(\`unknown function: \${functionPath}\`);
    }

    if (registered.kind !== expected) {
        throw new Error(\`ctx.run\${expected[0]!.toUpperCase()}\${expected.slice(1)}: "\${functionPath}" is registered as a \${registered.kind}, not a \${expected}\`);
    }

    if (depth >= MAX_RUN_DEPTH) {
        throw new LunoraError("RUN_DEPTH_EXCEEDED", \`ctx.run*: composition depth limit (\${MAX_RUN_DEPTH}) exceeded — likely a cyclic runQuery/runMutation\`);
    }

    // A mutation composed from an action (or an http action) is the shape the
    // docs prescribe for atomicity — "do the transactional reads and writes in
    // a mutation and call it from the action". It only holds if the composed
    // dispatch gets the same BEGIN/COMMIT span and single-writer gate the
    // top-level mutation path gets; without it every write autocommits and a
    // mid-handler throw leaves the earlier ones durable. A \`runMutation\` from
    // inside a mutation rides the enclosing span instead of opening a second
    // one (see \`runMutationTransaction\`).
    if (runTransactional) {
        return runTransactional(async () => registered.handler(ctx, args));
    }

    return registered.handler(ctx, args);
};`;

const dispatchRunSource = (lazyFunctions: boolean): string => {
    if (!lazyFunctions) {
        return DISPATCH_RUN_SOURCE;
    }

    // The loadedFunction const preserves handler narrowing inside callbacks on TypeScript 5.0 through 5.3.
    return DISPATCH_RUN_SOURCE.replace(
        "    runTransactional?: (work: () => Promise<unknown>) => Promise<unknown>,",
        "    runTransactional?: (work: () => Promise<unknown>) => Promise<unknown>,\n    captureScope?: () => () => void,",
    )
        .replace(
            "    // A mutation composed from an action",
            `    let loaded = getLoadedFunction(functionPath);

    if (loaded === undefined) {
        const restoreScope = captureScope?.();

        try {
            loaded = await loadFunction(functionPath);
        } finally {
            restoreScope?.();
        }
    }

    if (!loaded) {
        throw new Error(\`unknown function: \${functionPath}\`);
    }

    const loadedFunction = loaded;

    // A mutation composed from an action`,
        )
        .replaceAll("registered.handler", "loadedFunction.handler");
};

const DISPATCH_METHODS_TEMPLATE = `        public override async handleRpc(functionPath: string, args: Record<string, unknown>, headroom?: TransactionHeadroomTracker, scope?: QueryReadScope, bookmarks?: DispatchBookmark, sensitive?: SensitiveScope): Promise<unknown> {
            // A dispatch that did not come through the shard's \`/rpc\` (a scheduled call,
            // a lifecycle hook, an admin run) has no scope of its own, so it opens one here
            // and releases it when the handler settles.
            if (sensitive === undefined) {
                const own = this.openSensitiveScope(functionPath, args);

                try {
                    return await this.handleRpc(functionPath, args, headroom, scope, bookmarks, own);
                } finally {
                    own.clear();
                }
            }

__PREPARE_FUNCTION__            const registered = LUNORA_FUNCTIONS[functionPath];

            // Internal functions are reachable server-side only: via \`ctx.run*\`
            // composition, or a trusted system dispatch (scheduler/cron, marked by
            // \`isSystemDispatch()\`). A client RPC never carries that flag, so its
            // internals stay not-found and never leak across the external boundary.
            if (!registered || (registered.visibility === "internal" && !this.isSystemDispatch())) {
                throw new LunoraError("FUNCTION_NOT_FOUND", \`function not registered: \${functionPath}\`);
            }

            // A stream yields chunks over its WebSocket procedure stream. Run here it
            // would return an async iterator, which the wire encoder cannot carry as a
            // single result, so refuse it before the handler runs.
            if (registered.kind === "stream") {
                throw new LunoraError("BAD_REQUEST", \`"\${functionPath}" is a stream: open it over the WebSocket, not RPC\`);
            }

            this.ensureServable();

            // \`headroom\`, when the caller supplied one, is threaded straight
            // through to \`buildCtx\` — bypassing its \`this.transactionHeadroom()\`
            // fallback (the racy shared-field read) entirely for THIS dispatch.
            // The main \`/rpc\` path always supplies one; \`dispatchLifecycle\` /
            // \`handleRunAs\` don't mint their own and omit it, so they use that fallback.
            //
            // \`scope\` is the reactive cache's per-dispatch read capture, threaded
            // the same way and for the same reason: the ctx-db read hooks resolve
            // their tracker at READ time, so binding them to the scope THIS
            // dispatch was handed is what keeps a concurrent query's reads out of
            // our dep set — and ours out of theirs. A dispatch with no scope (a
            // mutation, an action, a cache-less shard) builds unbound hooks that
            // stamp no deps.
            const ctx = this.buildCtx({ bookmarks, functionPath, headroom, scope, sensitive, trusted: registered.lifecycle === "init" });

            // A mutation's writes must commit all-or-nothing, so its dispatch runs
            // under \`runMutationTransaction\` — the ONE place that opens the span,
            // settles the deferred schedules and flushes the deferred deletes. The
            // same helper backs \`ctx.runMutation\` and \`runReactor\`, because a
            // mutation reached by composition is promised exactly these guarantees.
            //
            // The replay bookkeeping (idempotency dedup row + custom-mutator
            // watermark advance) commits INSIDE the span via
            // \`commitMutationBookkeeping\`, so the writes, the dedup row, and the
            // watermark are atomic — a crash can't leave the writes durable without
            // the replay guard. It is deliberately NOT in the shared helper: it is
            // per-REQUEST bookkeeping, and a composed sub-mutation has no request of
            // its own to record.
            if (registered.kind === "mutation") {
                return await this.runMutationTransaction(ctx, async () => {
                    const value = await registered.handler(ctx, args);

                    this.commitMutationBookkeeping(value);

                    return value;
                });
            }

            // An action's unawaited I/O can be cancelled after the response, so its
            // ctx counts what is still in flight when the handler returns.
            // Reported on a throw too: the pending calls are just as abandoned.
            const finishActionWork = registered.kind === "action" ? this.watchActionWork(functionPath, ctx) : undefined;
            let result: unknown;

            try {
                result = await registered.handler(ctx, args);
            } finally {
                finishActionWork?.();
            }

            // Composed mutations settle their own delete queues. An action can
            // also queue deletes outside those mutations; drain its own queue here.
            await this.deferPastResponse(flushDeferredDeletes(ctx));

            return result;
        }

        private readonly mutationContexts = new WeakSet<object>();

        /**
         * Run one mutation handler with the atomicity every caller of a mutation is
         * promised: a BEGIN/COMMIT span (with the single-writer gate
         * \`ShardRunner.runInTransaction\` composes in front of it), scheduled jobs
         * held until that span commits, and the deferred object deletes flushed
         * only once it has.
         *
         * Shared by the three entry points that dispatch a mutation handler — the
         * top-level RPC, \`ctx.runMutation\` from an action or http action, and a
         * reactor — because the guarantee is a property of the mutation, not of how
         * it was reached. The docs tell users to put the transactional part in a
         * mutation and call it from the action precisely so that composition is
         * atomic.
         *
         * A \`ctx.runMutation\` issued from inside a mutation is NESTED: SQLite-in-DO
         * has no savepoints and \`runInTransaction\` rejects a second open, so it
         * rides the enclosing span, which also owns its commit and therefore its
         * scheduler flush.
         *
         * Both deferral windows are opened here and settled against the SAME
         * outcome. True nested calls share their caller's context, so each window
         * must discard its own failed delete and schedule intents even when the
         * outer handler catches the error and commits.
         */
        private async runMutationTransaction<T>(ctx: unknown, work: () => Promise<T>, caller?: TransactionCaller): Promise<T> {
            const settleSchedules = beginDeferredSchedules(ctx as { scheduler?: unknown });
            // Synchronous and non-throwing (it only moves queue entries), so it can
            // settle first on every path and cannot mask the outcome.
            let settleDeletes = beginDeferredDeletes(ctx);

            if (this.mutationContexts.has(ctx as object)) {
                try {
                    const nested = await work();

                    settleDeletes(true);
                    await settleSchedules(true);

                    return nested;
                } catch (error) {
                    settleDeletes(false);
                    await settleSchedules(false);

                    throw error;
                }
            }

            let result: T;

            try {
                result = await this.runInTransaction(async () => {
                    this.mutationContexts.add(ctx as object);

                    try {
                        return await work();
                    } finally {
                        this.mutationContexts.delete(ctx as object);
                    }
                }, {
                    // An action's composed mutation passes the caller its ctx resolved (see \`buildCtx\`).
                    ...(caller === undefined ? {} : { caller }),
                    independent: true,
                    // A \`--remote-data\` mirror runs \`work\` again after a write conflict: the abandoned run's
                    // object deletes must not ride the run that commits.
                    onRetry: () => {
                        settleDeletes(false);
                        settleDeletes = beginDeferredDeletes(ctx);
                    },
                });
            } catch (error) {
                // The span rolled back, so the rows are gone and the jobs that were
                // to run "after I commit" must go with them. Dropping them is the
                // whole point of buffering: a persisted job for a write that never
                // landed fires against state that does not exist.
                //
                // The queued object deletes go the same way, and for a sharper
                // reason: the rows they were to clean up after are still there, and
                // an R2 delete cannot be undone.
                settleDeletes(false);
                await settleSchedules(false);

                throw error;
            }

            // Committed, so this span's queued keys join whatever the flush below
            // (or an enclosing span's) will drain.
            settleDeletes(true);

            // Committed. Schedules first and AWAITED: \`runAfter(0, ...)\` is
            // documented as the deterministic equivalent of an \`afterCommit\` hook,
            // so the job is handed over after the commit and before the reply. A
            // hand-off the outbox retries is logged there, not raised.
            //
            // In a \`finally\`, because both halves of this are post-commit cleanup
            // and neither is allowed to cancel the other: \`settleSchedules\` still
            // throws for a job the scheduler can never accept (marked
            // \`committed: true\`), and the object cleanup has to run regardless.
            try {
                await settleSchedules(true);
            } finally {
                // Then the objects whose rows are now durably gone. Deliberately AFTER
                // the span, never inside it: an R2 delete cannot roll back, so a delete
                // issued from within a transaction that later aborts destroys data the
                // surviving row still points at.
                //
                // \`flushDeferredDeletes\` never rejects — the mutation has already
                // succeeded, so a failed cleanup must not turn into a failed response.
                // A leaked object is reported through \`ctx.log\` instead, with its key.
                await this.deferPastResponse(flushDeferredDeletes(ctx));
            }

            return result;
        }

        // Only a \`mutation\` may enter the base class's single-writer gate for
        // mutation-replay dedup — it is \`blockConcurrencyWhile\`, so gating an
        // action would stall every other dispatch on the shard for the length of
        // its outbound I/O, on nothing but a caller-supplied header. Unregistered
        // paths answer \`false\`; \`handleRpc\` above rejects them anyway.
        protected override isMutationFunction(functionPath: string): boolean {
            return LUNORA_FUNCTIONS[functionPath]?.kind === "mutation";
        }

        // Every \`query\`, internal and per-dispatch ones included, runs under the
        // host's read gate, so on a host without an input gate it waits for an open
        // mutation instead of being refused. Never an action: it would hold every
        // mutation on the shard for the length of its outbound I/O.
        protected override isQueryFunction(functionPath: string): boolean {
            return LUNORA_FUNCTIONS[functionPath]?.kind === "query";
        }

        // The scheduler the deferred-schedule outbox retries through. Only the
        // CONFIGURED one: falling back to \`schedulerStub\` would have an app with no
        // scheduler retry every entry against a thrower until the attempt ceiling
        // parked it, and there is nothing to park — an app with no scheduler has no
        // \`ctx.scheduler\` call that reached the buffer in the first place.
        protected override scheduleOutboxScheduler(): SchedulerLike | undefined {
            // The same instance the live call used: a job handed over to another one could not be cancelled from here.
            return config.scheduler?.((this.env ?? {}) as Record<string, unknown>, this.schedulerShardKey()) as SchedulerLike | undefined;
        }`;

const SUBSCRIPTION_METHODS = `        protected override async executeSubscription(functionPath: string, args: Record<string, unknown>, identity?: SubscriptionIdentity, readBookmark?: string): Promise<{ identityTracked?: boolean; ranges?: Map<string, KeyRange[]>; result: unknown; tables: Set<string> } | null> {
            const registered = LUNORA_FUNCTIONS[functionPath];

            if (!registered || registered.kind !== "query" || registered.visibility === "internal") {
                return null;
            }

__PREPARE_FUNCTION__            this.ensureServable();

            const footprint = createReadFootprint();
            // Identity is threaded EXPLICITLY from the (deferred/interleaved)
            // subscription caller — never read from the shared per-request field
            // here — so a concurrent RPC can't leak its identity into this re-run.
__SUBSCRIPTION_RUN__
            // Ranges come from THIS run's reads, never a shared field on the DO:
            // a deferred re-run interleaves with unrelated dispatches.
            const ranges = footprint.ranges();

            // \`identityTracked\`: this ctx reports every read of its caller through
            // \`noteIdentityRead\`, so the base may share the run across subscribers
            // of a path observed never reading it.
            return { identityTracked: true, ...(ranges === undefined ? {} : { ranges }), result, tables: footprint.tables };
        }

        // Read off the loaded registration: a stub that has not loaded its module yet cannot say. The base loads it first.
        protected override isGuardedQuery(functionPath: string): boolean {
            const registered = __LOADED_FUNCTION__;

            return registered?.kind === "query" && registered.visibility !== "internal" && registered.guarded !== undefined;
        }

        protected override async runGuardedHalf(functionPath: string, args: Record<string, unknown>, run: GuardedRun): Promise<unknown> {
            const guarded = __LOADED_FUNCTION__?.guarded;

            if (guarded === undefined) {
                throw new LunoraError("INTERNAL", "not a guarded query: " + functionPath);
            }

            this.ensureServable();

            const { grant, identity, onRead, onReadRange, readBookmark, scope } = run;
__GUARDED_RUN__        }

        protected override executeStream(functionPath: string, args: Record<string, unknown>, identity?: SubscriptionIdentity): null | { durable?: { ttlMs?: number }; iterator: (signal: AbortSignal) => AsyncIterable<unknown> } {
            const registered = LUNORA_FUNCTIONS[functionPath];

            if (!registered || registered.kind !== "stream" || registered.visibility === "internal") {
                return null;
            }

            this.ensureServable();

            return {
                ...(registered.durable ? { durable: registered.durable as { ttlMs?: number } } : {}),
                // Identity threaded EXPLICITLY from the socket, exactly as
                // \`executeSubscription\` above: the iterator is pulled after this
                // frame returned, interleaved with unrelated dispatches, so
                // \`buildCtx\`'s per-request fallback would run an \`rls()\` /
                // \`ctx.auth\` stream as nobody — or as a concurrent RPC's caller.
                iterator: (signal) => {
                    const headroom = this.streamHeadroom(functionPath, identity);

                    return this.windowStreamReads(headroom, (registered.handler as (context: unknown, args: Record<string, unknown>, signal: AbortSignal) => AsyncIterable<unknown>)(this.buildCtx({ functionPath, headroom, identity }), args, signal));
                },
            };
        }`;

/** The dispatch methods for a shard. */
const dispatchMethods = (lazyFunctions = false): string => {
    const preflightVisibility = lazyFunctions
        ? '            const registeredBeforeLoad = LUNORA_FUNCTIONS[functionPath];\n\n            if (registeredBeforeLoad?.visibility === "internal" && !this.isSystemDispatch()) {\n                throw new LunoraError("FUNCTION_NOT_FOUND", "function not registered: " + functionPath);\n            }\n\n'
        : "";
    const preparation = lazyFunctions
        ? '            const requestScope = this.captureRequestScope();\n            const preparation = this.prepareFunction(functionPath, "rpc");\n\n            if (preparation !== undefined) {\n                try {\n                    await preparation;\n                } finally {\n                    this.restoreRequestScope(requestScope);\n                }\n            }\n\n'
        : "";

    return DISPATCH_METHODS_TEMPLATE.replace("__PREPARE_FUNCTION__", `${preflightVisibility}${preparation}`);
};

const SUBSCRIPTION_RUN_PLAIN = `            const ctx = this.buildCtx({ functionPath, headroom: this.subscriptionHeadroom(functionPath, identity), identity, onRead: footprint.onRead, onReadRange: footprint.onReadRange, readBookmark });
            const result = await registered.handler(ctx, args);
`;

// With a \`v.sensitive\` argument in the app, a subscription run opens the scope from its raw args and hands it to the ctx,
// which admits the validator's transformed values, so an error the handler throws is masked at the throw site, before
// the shard logs it. Apps without one keep the plain body, so their \`shard.ts\` is byte-identical.
const SUBSCRIPTION_RUN_SENSITIVE = `            const sensitive = this.openSensitiveScope(functionPath, args);
            let result: unknown;

            try {
                const ctx = this.buildCtx({ functionPath, headroom: this.subscriptionHeadroom(functionPath, identity), identity, onRead: footprint.onRead, onReadRange: footprint.onReadRange, readBookmark, sensitive });

                result = await registered.handler(ctx, args);
            } catch (error) {
                throw this.maskSensitiveError(error, sensitive);
            } finally {
                sensitive.clear();
            }
`;

const GUARDED_RUN_PLAIN = `            const ctx = this.buildCtx({ functionPath, headroom: this.subscriptionHeadroom(functionPath, identity), identity, onRead, onReadRange, readBookmark, scope });

            return grant === undefined ? await guarded.guard(ctx, args) : await guarded.body(ctx, args, grant);
`;

// See SUBSCRIPTION_RUN_SENSITIVE.
const GUARDED_RUN_SENSITIVE = `            const sensitive = this.openSensitiveScope(functionPath, args);

            try {
                const ctx = this.buildCtx({ functionPath, headroom: this.subscriptionHeadroom(functionPath, identity), identity, onRead, onReadRange, readBookmark, scope, sensitive });

                return grant === undefined ? await guarded.guard(ctx, args) : await guarded.body(ctx, args, grant);
            } catch (error) {
                throw this.maskSensitiveError(error, sensitive);
            } finally {
                sensitive.clear();
            }
`;

const subscriptionMethods = (hasSensitiveArgs: boolean, lazyFunctions: boolean): string =>
    SUBSCRIPTION_METHODS.replace("__SUBSCRIPTION_RUN__", hasSensitiveArgs ? SUBSCRIPTION_RUN_SENSITIVE : SUBSCRIPTION_RUN_PLAIN)
        .replace("__GUARDED_RUN__", hasSensitiveArgs ? GUARDED_RUN_SENSITIVE : GUARDED_RUN_PLAIN)
        .replaceAll("__LOADED_FUNCTION__", lazyFunctions ? "getLoadedFunction(functionPath)" : "LUNORA_FUNCTIONS[functionPath]");

export { dispatchMethods, dispatchRunSource, subscriptionMethods };
