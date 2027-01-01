/**
 * The emitted ShardDO's context builder: the `buildCtx` method every dispatch
 * builds its `ctx` with. Split out of `emitShard`; the fragments it splices in
 * are computed there from the project's feature flags.
 */

/** The pre-rendered fragments `buildCtx` splices in. */
interface BuildContextParts {
    /** The ActionCtx-only helpers' builds, attached only on an `action` ctx. */
    actionOnlyBuild: string;
    /** The ctx field each ActionCtx-only helper is attached as (named after its local). */
    actionOnlyFields: ReadonlyArray<string>;
    agentsBuild: string;
    agentsContextField: string;
    containersBuild: string;
    containersContextField: string;
    databaseOptions: string;
    everyContextBuild: string;
    everyContextField: string;
    facadeBlock: string;
    globalDatabaseLine: string;
    /** The project declares events: `ctx.events` rides every ctx but a query's. */
    hasEvents?: boolean;
    /** The app declares `incomingCalls`: every ctx carries `ctx.caller`, read off the verified service-call token. */
    hasIncomingCalls?: boolean;
    hasSensitiveArgs?: boolean;
    lazyFunctions?: boolean;
    notifyBuild: string;
    ormContextField: string;
    paymentsBuild: string;
    paymentsContextField: string;
    queuesBuild: string;
    queuesContextField: string;
    topicsBuild: string;
    topicsContextField: string;
    vectorsBuild: string;
    vectorsContextField: string;
    workflowsBuild: string;
    workflowsContextField: string;
}

/**
 * The `ctx.caller` pieces of `buildCtx`, only for an app that declares `incomingCalls`, so every other app's generated shard
 * is unchanged.
 */
const serviceCallerFragments = (
    hasIncomingCalls: boolean,
): { serviceCallerField: string; serviceCallerLocal: string; serviceCallerReader: string; serviceCallerSpread: string } => {
    const serviceCallerLocal = hasIncomingCalls ? `\n                const serviceCaller = this.getCurrentCaller();` : "";
    const serviceCallerSpread = hasIncomingCalls ? `\n                    ...(serviceCaller === undefined ? {} : { serviceCaller }),` : "";
    const serviceCallerReader = hasIncomingCalls
        ? `
            const readServiceCaller = (): { readonly app: string; readonly depth: number } | null => {
                noteCallerRead();

                return caller.serviceCaller ?? null;
            };`
        : "";
    const serviceCallerField = hasIncomingCalls
        ? `
                // Read through, for the same reason \`ip\` is: reading it marks this function as caller-dependent.
                caller: readServiceCaller,`
        : "";

    return { serviceCallerField, serviceCallerLocal, serviceCallerReader, serviceCallerSpread };
};

const renderBuildContext = ({
    actionOnlyBuild,
    actionOnlyFields,
    agentsBuild,
    agentsContextField,
    containersBuild,
    containersContextField,
    databaseOptions,
    everyContextBuild,
    everyContextField,
    facadeBlock,
    globalDatabaseLine,
    hasEvents = false,
    hasIncomingCalls = false,
    hasSensitiveArgs = false,
    lazyFunctions = false,
    notifyBuild,
    ormContextField,
    paymentsBuild,
    paymentsContextField,
    queuesBuild,
    queuesContextField,
    topicsBuild,
    topicsContextField,
    vectorsBuild,
    vectorsContextField,
    workflowsBuild,
    workflowsContextField,
}: BuildContextParts): string => {
    const actionOnlyHasAny = actionOnlyFields.length > 0;
    const databaseContextReturn = ormContextField === "" ? "{ db }" : "{ db, orm: bindOrm(facade) }";
    const databaseContextField = ormContextField === "" ? "" : "\n                orm: databaseContext.orm,";
    const mutationOrmDescriptor =
        ormContextField === ""
            ? ""
            : "\n                                orm: { configurable: true, enumerable: true, value: mutationDatabase.orm, writable: true },";
    // The builds are written at `buildCtx` body depth (they are shared with the
    // every-context helpers' shape); here they sit one block deeper.
    const actionOnlyBlock = actionOnlyHasAny
        ? `
            // ActionCtx-only helpers (external, non-deterministic I/O): constructed
            // and attached only for an \`action\` so query/mutation ctx never carry them.
            if (isAction) {
${actionOnlyBuild.replaceAll(/^(?=.)/gmu, "    ")}${actionOnlyFields.map((field) => `                ctx.${field} = ${field};`).join("\n")}
            }
`
        : "";
    // Only emit `isAction` when an action-only helper is wired — otherwise it
    // would be an unused local.
    const isActionLine = actionOnlyHasAny ? `            const isAction = contextKind === "action";\n` : "";
    // Only with a `v.sensitive` argument somewhere in the app: the key is the one
    // `admitSensitiveArgs` in `@lunora/server` looks up, and a validator can only
    // hand over a marked value when one exists.
    const sensitiveAdmitField = hasSensitiveArgs
        ? `
                [Symbol.for("lunora.admitSensitiveArgs")]: (args: Record<string, unknown>, names: ReadonlySet<string>): void => this.admitSensitiveValues(options.sensitive, args, names),`
        : "";

    // A getter rather than a value: a composed mutation's ctx is a descriptor copy of
    // its caller's with its own deferring scheduler, and an emit there must go
    // through that scheduler so it waits for the composed transaction's commit.
    // The ctx's `shardKey` goes with each job, so a listener runs on the emitting tenant's shard.
    // Only a mutation or an action may emit: a query, a stream, a shape predicate and an
    // admin ctx with no registered kind are read-only, so none of them carries it.
    const eventsDescriptor = `{
                    configurable: true,
                    enumerable: true,
                    get(this: { scheduler: SchedulerLike; shardKey: string }) {
                        return createEvents(eventCatalog, LUNORA_EVENT_LISTENERS, this.scheduler, this.shardKey);
                    },
                }`;
    const { serviceCallerField, serviceCallerLocal, serviceCallerReader, serviceCallerSpread } = serviceCallerFragments(hasIncomingCalls);
    const eventsBlock = hasEvents
        ? `
            if (contextKind === "mutation" || contextKind === "action") {
                Object.defineProperty(ctx, "events", ${eventsDescriptor});
            }
`
        : "";
    // A composed mutation emits whatever ctx composed it, even one with no kind of its own.
    const composedSendsDescriptors = [...(queuesBuild === "" ? [] : ["queues"]), ...(topicsBuild === "" ? [] : ["topics"])]
        .map(
            (field) => `
                                ${field}: { configurable: true, enumerable: true, value: ${field}For(mutationScheduler), writable: true },`,
        )
        .join("");
    const composedEventsDescriptor = hasEvents ? `\n                                events: ${eventsDescriptor.replaceAll("\n", "\n                ")},` : "";
    const queryViewEventsDelete = hasEvents ? "                    delete descriptors.events;\n" : "";

    return `        private buildCtx(options: { bookmarks?: DispatchBookmark | undefined; functionPath?: string | undefined; headroom?: TransactionHeadroomTracker | undefined; identity?: SubscriptionIdentity | undefined; kind?: "query" | undefined; onRead?: ((table: string, idOrScan?: string) => void) | undefined; onReadRange?: ((range: KeyRange) => void) | undefined; readBookmark?: string | undefined; replayKey?: boolean | undefined; runDepth?: number | undefined; scope?: QueryReadScope | undefined; sensitive?: SensitiveScope | undefined; trusted?: boolean | undefined } = {}): unknown {
            const env = (this.env ?? {}) as Record<string, unknown>;
            // The caller context this ctx runs under, resolved ONCE on one
            // discriminant. When the caller threads an explicit identity
            // (subscription seed / refresh / stream pull / shape resolve — all
            // deferred or interleaved), it is used by value and the shared
            // per-request fields are never read, because a concurrent RPC owns
            // them: a refresh in particular runs inside the writing dispatch's
            // \`flushChangedTables\`, BEFORE its \`endDispatch\`, so \`getCurrentIp()\`
            // there is the MUTATING caller's address. Otherwise (the synchronous
            // RPC dispatch path) it falls back to those fields as before.
            //
            // One expression, not one per field: three parallel ternaries on the
            // same discriminant is how \`ip\` came to be the only one still reading
            // the shared field.
            const caller: SubscriptionIdentity = options.identity ?? (() => {
                const identity = this.getCurrentIdentity();
                const ip = this.getCurrentIp();
                const userId = this.getCurrentUserId();${serviceCallerLocal}

                return {
                    ...(identity === undefined ? {} : { identity }),
                    ...(ip === undefined ? {} : { ip }),${serviceCallerSpread}
                    ...(userId === undefined ? {} : { userId }),
                };
            })();
            // The ONLY way to the caller: there are deliberately no \`identity\` /
            // \`userId\` / \`ip\` locals. Each reader marks this function path as
            // reading its caller, which is what keeps a live query that reads it from
            // sharing one run across subscribers (see \`noteIdentityRead\`). A consumer
            // that copies a value at build time marks every ctx of the app; one that
            // reads it lazily marks only the handlers that reach it.
            //
            // Only a registered path is marked: only one can ever be shared, and a
            // client-chosen name (a shape, a relation fan-out) must not grow the set.
            const identityPath = Object.hasOwn(LUNORA_FUNCTIONS, options.functionPath ?? "") ? options.functionPath : undefined;
            const noteCallerRead = (): void => {
                options.identity?.onCallerRead?.();

                if (identityPath !== undefined) {
                    this.noteIdentityRead(identityPath);
                }
            };
            const readIdentity = (): Record<string, unknown> | undefined => {
                noteCallerRead();

                return caller.identity;
            };
            const readUserId = (): string | undefined => {
                noteCallerRead();

                return caller.userId;
            };
            const readIp = (): string | undefined => {
                noteCallerRead();
                options.scope?.markIpRead();

                return caller.ip;
            };${serviceCallerReader}
            // Where a read this shard cannot watch is reported: to a live query's footprint, or to the scope of a cached
            // dispatch, whose result is then not kept, since nothing here would ever drop it.
            const onUntrackedRead = options.onRead ?? options.scope?.markUntracked;
${vectorsBuild}${everyContextBuild}${containersBuild}${workflowsBuild}${queuesBuild}${topicsBuild}${agentsBuild}
            // Which dispatch this ctx belongs to. Drives the two deferral facades
            // below and the \`ctx.run*\` caller guard; a ctx built for an
            // admin/lifecycle path has no registered function, and so no kind. An
            // untracked \`ctx.runQuery\` overrides it with \`"query"\`: the sub-query
            // keeps the caller's \`functionPath\` for attribution but runs as a query.
            const contextKind = options.kind ?? LUNORA_FUNCTIONS[options.functionPath ?? ""]?.kind;
            // \`list\`/\`get\` are the two methods \`ctx.db.system.query("_scheduled_functions")\`
            // reaches through, and pending jobs live in the SchedulerDO — nothing the
            // CDC changelog records — so reading them must forfeit a delta resume.
            // The scheduler's own \`runAfter\`/\`runAt\`/\`cancel\` are writes and stay unstamped.
            const schedulerBase = markUnvouchableReads((config.scheduler?.(env, this.schedulerShardKey()) ?? schedulerStub) as SchedulerLike, onUntrackedRead, ["get", "list"]);
            // \`ctx.scheduler.runAfter(0, ...)\` is documented as the deterministic
            // equivalent of an \`afterCommit\` hook, and the SchedulerDO persists the
            // job the moment it is called — so inside a mutation the call is BUFFERED
            // and replayed after the transaction commits (a rollback drops it).
            // Composed mutations get their own facade when the caller is outside
            // a transaction. True nested calls share the enclosing facade and open
            // a nested window. The action's own schedules stay immediate.
            //
            // Every kind but \`query\` is wrapped, because \`runMutationTransaction\`
            // is installed on \`ctx.runMutation\` for every kind but \`query\`: a
            // STREAM ctx, and an admin/lifecycle ctx with no registered kind at all,
            // both get the BEGIN/COMMIT span for a mutation they compose, and need its
            // deferral too, or that mutation's job reaches the SchedulerDO while its
            // transaction is still open and survives the rollback. A query cannot host a
            // mutation handler (\`dispatchRun\` refuses it) and its ctx is built on the hot
            // subscription path, so it stays unwrapped.
            //
            // Wrapped OUTSIDE the read-stamping facade so \`get\`/\`list\` stay stamped.
            //
            // \`this.scheduleOutbox()\` is what keeps the buffer honest. Everything
            // between the COMMIT and the scheduler's acknowledgement is outside the
            // transaction, so a failure there leaves writes that are durable and a
            // job that exists nowhere — and the mutation's replay-dedup row committed
            // inside the span, so the client's retry is answered from cache and told
            // it succeeded. The outbox takes custody of each buffered call inside the
            // transaction and releases it once the scheduler has the job; what
            // survives is retried by \`pollScheduleOutbox\` on the shared poll alarm.
            //
            // The shard key is where a job that names none runs: the shard scheduling it, whose rows it is about.
            //
            // \`caller.userId\` is read directly, not through \`readUserId()\`: that reader marks the path
            // identity-reading to keep live queries apart, and this facade is never on a query ctx.
            const scheduler = contextKind === "query" ? schedulerBase : withDeferredSchedules(schedulerBase, this.scheduleOutbox(), () => caller.userId, this.currentShardKey());
            // Build the storage adapter once and share it between \`ctx.storage\`
            // and \`ctx.db.system._storage\` so both read the same R2 binding. The
            // \`storageStub\` fallback satisfies SystemReaderStorageLike structurally
            // (its \`list\`/\`getMetadata\` throw the "no storage configured" error).
            //
            // Wrapped BEFORE the split so both consumers share one stamping facade.
            // Only the methods that actually reach R2 are stamped: \`getUrl\` and
            // \`getSignedUrl\` build a URL from the configured base (and an HMAC) and
            // read nothing, and they are what handlers overwhelmingly call — stamping
            // them would forfeit resumes for a dependency that cannot move the result.
            // \`bucket\` IS stamped: it hands back a sub-facade this wrapper does not
            // reach, so the selection is the last point at which the read can be seen.
            //
            // The request origin is the storage base fallback for mutations and
            // actions on the synchronous dispatch only. A deferred caller
            // (\`options.identity\` set) runs outside the dispatch that owns the
            // field, the same hazard \`getCurrentIp\` has. A query never gets it: a
            // live query re-runs with no request behind it, and the reactive
            // cache does not key on the host, so a query that signs URLs needs a
            // declared \`publicBaseUrl\` either way.
            const requestOrigin = contextKind !== "query" && options.identity === undefined ? this.getCurrentOrigin() : undefined;
            const makeStorage = (origin?: string): SystemReaderStorageLike =>
                markUnvouchableReads(asBucketStorage(config.storage?.(env, origin) ?? storageStub) as SystemReaderStorageLike, onUntrackedRead, [
                    "bucket",
                    "download",
                    "getMetadata",
                    "list",
                ]);
            const storage = makeStorage(requestOrigin);
            // \`ctx.storage.deleteAfterCommit(key)\`, on every dispatch that can host
            // a MUTATION handler — which is not only a mutation dispatch. An
            // action's composed mutation gets a child ctx with its own deferred
            // delete queue, while mutations reuse the admitted ctx. Queries stay
            // unwrapped: they cannot host one, and their ctx is built on the hot
            // subscription path.
            //
            // Every dispatch wrapped here also flushes (see \`handleRpc\` and
            // \`runReactor\`) — a queue nothing drains leaks silently, which is worse
            // than not having the method at all.
            //
            // Wrapped OUTSIDE the read-stamping facade so \`bucket(name)\` still
            // resolves through it and stays stamped, and applied only to
            // \`ctx.storage\` so \`ctx.db.system._storage\` (which shares the adapter
            // above) is untouched.
            const contextStorage = contextKind === "mutation" || contextKind === "action" ? withDeferredDeletes(storage) : storage;
            // \`ctx.log\`: the DO base builds the attributed logger (structured
            // fields + \`.with(...)\` child + trace correlation) and routes each call
            // to the optional \`observability\` sink. It also buffers the line (studio
            // Logs panel) and emits a structured console event the dev-server formats.
            //
            // Resolved BEFORE \`ctx.db\` below, because the database is wrapped in
            // auto-instrumentation that needs the sink, the trace anchor, and the
            // dispatch's wide-event handle.
            const observability = config.observability?.(env);
            const logFunctionPath = options.functionPath ?? "";
            // The trace and user all telemetry below is filed under, resolved once: a
            // handler logs after its awaits, when the per-request fields may belong to
            // another dispatch, and a deferred caller (\`options.identity\`) never owned them.
            const traceAnchor = this.resolveDispatchAnchor(options.identity);
            const log = this.makeLogger(logFunctionPath, observability, traceAnchor, options.sensitive);

            // \`ctx.span\`: the handle onto the DISPATCH's own span — the wide-event
            // surface. Attributes attached here accumulate for the whole request
            // and are folded into the one span it already emits, instead of
            // becoming N separate log lines. Shares \`traceAnchor\` with \`ctx.trace\`
            // so both write to the same trace.
            const span = this.makeDispatchSpan(traceAnchor, observability, options.sensitive);

${globalDatabaseLine}            // \`ctx.db\`, wrapped in automatic instrumentation: by default this
            // adds aggregate counters (call count, total time, per-operation
            // breakdown) to the wide event rather than a span per call, so a
            // handler making hundreds of queries stays readable. See
            // \`instrumentDatabase\` for the \`"spans"\` / \`"off"\` levels.
            // Schema triggers close over this DB's scheduler, so a composed
            // mutation must rebuild its DB and table/ORM views with its own queue.
            // \`kind\` is the function the db writes for: an action's composed mutation writes as a mutation.
            const makeDatabaseContext = (scheduler: SchedulerLike, kind: string | undefined) => {
                const db: DatabaseWriterLike = this.handlerDb(this.instrumentDb(createShardCtxDb(${databaseOptions}), logFunctionPath, traceAnchor, observability, options.sensitive), logFunctionPath, kind);
${facadeBlock}                return ${databaseContextReturn};
            };
            const databaseContext = makeDatabaseContext(scheduler, contextKind);
            const db = databaseContext.db;
${paymentsBuild}

            // \`ctx.trace\` / \`ctx.metrics\`: spans and measurements to the same sink.
            const trace = this.makeTracer(logFunctionPath, observability, traceAnchor, options.sensitive);
            const metrics = this.makeMetrics(logFunctionPath, observability, traceAnchor, options.sensitive);
${notifyBuild}
            // \`ctx.now\`: the wall-clock instant (epoch ms) this function began,
            // captured ONCE so the whole handler body sees a single stable value.
            // A \`query\` handler is re-run by every live subscription that reads it,
            // so \`Date.now()\` there flickers between re-evaluations. A \`mutation\`
            // handler does not replay under ordinary dispatch (an OCC conflict throws
            // to the caller rather than retrying internally), but one called from a
            // workflow step or queue consumer runs again when that step replays. Both
            // read time through \`ctx.now\` — the \`nondeterministic_query_mutation\`
            // advisor flags \`Date.now()\`. Actions may still use ambient \`Date.now()\`.
            const now = Date.now();
            // A value that is new for each call, so a result that used one is not kept for the next.
            const perCall = <T>(draw: () => T) => (): T => {
                options.scope?.markUntracked();

                return draw();
            };

            // A reactor run is driven by the writer's inline refresh, not replayed by the writer, so it must not
            // inherit the writer's key: every run would restart the same id and random sequence.
            const stableKey = options.replayKey !== false && options.identity === undefined && this.idempotencyNamespace() !== undefined ? this.getCurrentMutationId() : undefined;
            // The scope reads the caller, so a factory is only built (and the read only made) on its first draw: a
            // query that carries a replay key but never draws must not count as reading its caller. Both factories
            // ignore the scope without a replay key, and most dispatches have none.
            // The request-scoped parts are captured now: instance state may belong to another request by the first draw.
            const scopeHead = stableKey === undefined ? [] : [this.currentShardKey(), options.functionPath ?? "", this.idempotencyNamespace() ?? ""];
            let scopeText: string | undefined;
            const stableScope = (): string => (scopeText ??= JSON.stringify([...scopeHead, readUserId() ?? ""]));
            const scoped = <T>(create: (scope: string) => () => T): (() => T) => {
                if (stableKey === undefined) {
                    return create("");
                }

                let made: (() => T) | undefined;

                return () => (made ??= create(stableScope()))();
            };
            // One sequence for every mutation this run composes: their ids share one counter (the copied \`newId\`), so their draws must too.
            // Created on the first composed mutation that gets a ctx of its own; most dispatches compose none.
            let composedRandom: (() => number) | undefined;
            // The caller a composed mutation's span runs for, resolved now: by the time an action's
            // \`ctx.runMutation\` opens its span a sibling dispatch may own the per-request fields. Its replay key is
            // the action's and the call's position among the mutations it composed, so an action retried with the
            // same key, composing the same calls in order, is answered by the deployed dedup row of a
            // \`lunora dev --allow-remote-writes\` session instead of committing twice.
            const callerSystem = options.identity === undefined && this.isSystemDispatch();
            const replayNamespace = stableKey === undefined ? undefined : this.idempotencyNamespace();
            let composedCalls = 0;
            const composedCaller = (): TransactionCaller => {
                const call = composedCalls;

                composedCalls += 1;

                return {
                    ...(caller.identity === undefined ? {} : { identity: caller.identity }),
                    ...(stableKey === undefined || replayNamespace === undefined ? {} : { replay: { mutationId: \`\${stableKey}/runMutation/\${String(call)}\`, namespace: replayNamespace } }),
                    system: callerSystem,
                    ...(caller.userId === undefined ? {} : { userId: caller.userId }),
                };
            };

            // The \`run*\` of the ctx \`targetOf\` answers, and the ctx to hand a call that runs at a given
            // depth: the same fields, with \`run*\` that call back into the target's own and name their
            // depth. The target stays the one ctx that is watched for unawaited work and that
            // \`mutationContexts\` and the deferral queues are keyed by. Parallel calls share a level.
            const createRun = (targetOf: () => Record<string, unknown>, kind: typeof contextKind, base: number) => {
                const levels = new Map<number, Record<string, unknown>>();
                const runFrom = (name: "runAction" | "runMutation" | "runQuery", depth: number): PropertyDescriptor => ({
                    configurable: true,
                    enumerable: true,
                    value: (reference: FunctionReference, fnArgs: Record<string, unknown>, runOptions?: { untracked?: boolean }) =>
                        (targetOf()[name] as (...args: unknown[]) => Promise<unknown>)(reference, fnArgs, runOptions, depth),
                    writable: true,
                });
                const contextAt = (depth: number): Record<string, unknown> => {
                    let level = levels.get(depth);

                    if (level === undefined) {
                        level = Object.defineProperties({}, {
                            ...Object.getOwnPropertyDescriptors(targetOf()),
                            runAction: runFrom("runAction", depth),
                            runMutation: runFrom("runMutation", depth),
                            runQuery: runFrom("runQuery", depth),
                        }) as Record<string, unknown>;
                        levels.set(depth, level);
                    }

                    return level;
                };

                const runAction = (reference: FunctionReference, fnArgs: Record<string, unknown>, _runOptions?: unknown, depth = base) => {
                    // The callee runs inside this invocation, so its marked arguments are scrubbed here too.
                    this.admitSensitiveArgs(options.sensitive, reference.__lunoraRef, fnArgs);

                    return dispatchRun("action", reference.__lunoraRef, fnArgs, contextAt(depth + 1), depth, kind${lazyFunctions ? ", undefined, captureScope" : ""});
                };
                // The composed mutation runs under the SAME wrapper the top-level RPC
                // uses, so "do the transactional work in a mutation and call it from the
                // action" — the recipe the docs give for atomicity — actually is atomic.
                const runMutation = (reference: FunctionReference, fnArgs: Record<string, unknown>, _runOptions?: unknown, depth = base) => {
                    this.admitSensitiveArgs(options.sensitive, reference.__lunoraRef, fnArgs);
                    // An action can start sibling mutations concurrently. Each owns its
                    // context and deferral queues; only calls from an admitted mutation
                    // inherit that mutation's transaction.
                    const target = targetOf();
                    const mutationCtx: Record<string, unknown> = this.mutationContexts.has(target)
                        ? target
                        : (() => {
                            const mutationScheduler = withDeferredSchedules(schedulerBase, this.scheduleOutbox(), () => caller.userId, this.currentShardKey());
                            const mutationDatabase = makeDatabaseContext(mutationScheduler, "mutation");
                            // The composed mutation's ids come from the action's replay key and counter, so its draws do too; a
                            // fresh factory per call would repeat the same draws across sibling mutations.
                            const mutationRandom = (composedRandom ??= scoped((scope) => createStableRandomFactory(stableKey, scope)));

                            // Copied from an action's ctx, which carries the real \`fetch\`; a mutation
                            // refuses network I/O wherever it runs, so its \`fetch\` is overridden here.
                            const composed: Record<string, unknown> = Object.defineProperties({}, {
                                ...Object.getOwnPropertyDescriptors(target),
                                db: { configurable: true, enumerable: true, value: mutationDatabase.db, writable: true },${mutationOrmDescriptor}
                                fetch: { configurable: true, enumerable: true, value: refuseFetch, writable: true },
                                // The action can have run for minutes: the mutation begins now, not when the action did.
                                now: { configurable: true, enumerable: true, value: Date.now(), writable: true },
                                random: { configurable: true, enumerable: true, value: mutationRandom, writable: true },
                                scheduler: { configurable: true, enumerable: true, value: mutationScheduler, writable: true },
                                storage: { configurable: true, enumerable: true, value: withDeferredDeletes(storage), writable: true },${composedSendsDescriptors}${composedEventsDescriptor}
                            });

                            this.guardRemoteSideEffects(composed, "mutation");

                            return composed;
                        })();
                    // A nested call rides its caller's span, which already has one.
                    const ridesSpan = mutationCtx === target;
                    const spanCaller = ridesSpan ? undefined : composedCaller();

                    if (!ridesSpan) {
                        installRun(mutationCtx, kind, depth + 1);
                    }

                    return dispatchRun("mutation", reference.__lunoraRef, fnArgs, ridesSpan ? contextAt(depth + 1) : mutationCtx, depth, kind, async (work) => this.runMutationTransaction(mutationCtx, work, spanCaller)${lazyFunctions ? ", captureScope" : ""});
                };
                // \`ctx.runQuery(ref, args, { untracked: true })\` runs the sub-query on
                // its OWN query context, built without the subscription's read-footprint
                // hooks — so its reads never enter this subscription's footprint and a
                // write to the tables it touched does not re-run us. Everything else is
                // inherited: \`functionPath\` (log/metric attribution), \`headroom\` (the
                // sub-query must not escape this dispatch's resource ceiling),
                // \`scope\` (the reactive-cache capture — an untracked sub-query's reads
                // must still be deps of the entry the OUTER query is memoized as, or
                // the memo goes stale), and — load-bearing — the resolved \`caller\` BY VALUE
                // (identity, userId AND ip). Omitting it would let \`buildCtx\` fall back
                // to the shared per-request fields, which a concurrent RPC may have
                // re-set, and an RLS-scoped sub-query would then read as the wrong user
                // from the wrong address. A tracked call runs on
                // \`contextAt\` from a query, and on \`queryContext\` below from any other kind.
                const runQuery = (reference: FunctionReference, fnArgs: Record<string, unknown>, runOptions?: { untracked?: boolean }, depth = base) => {
                    this.admitSensitiveArgs(options.sensitive, reference.__lunoraRef, fnArgs);

                    return dispatchRun(
                        "query",
                        reference.__lunoraRef,
                        fnArgs,
                        runOptions?.untracked === true
                            ? this.buildCtx({ bookmarks: options.bookmarks, functionPath: options.functionPath, headroom: options.headroom, identity: caller, kind: "query", readBookmark: options.readBookmark, runDepth: depth + 1, scope: options.scope, sensitive: options.sensitive, trusted: options.trusted })
                            : kind === "query"
                              ? contextAt(depth + 1)
                              : queryContext(depth + 1),
                        depth,
                        kind,${lazyFunctions ? "\n                        undefined,\n                        captureScope," : ""}
                    );
                };

                return { contextAt, run: { runAction, runMutation, runQuery } };
            };
            const installRun = (target: Record<string, unknown>, kind: typeof contextKind, base: number): ((depth: number) => Record<string, unknown>) => {
                const { contextAt, run } = createRun(() => target, kind, base);

                Object.assign(target, run);

                return contextAt;
            };
            // Built with its \`run*\`, and with getters from \`defineReaders\`. V8 records a getter written here, and a function
            // assigned to the object later, in the object's hidden class, which only a full collection frees: either one
            // would keep this whole request in memory until then.
            const ctx: Record<string, unknown> = defineReaders({
                auth: defineReaders({ getIdentity: async () => readIdentity() ?? null }, { userId: () => readUserId() ?? null }),
                db,
                // \`ctx.newId()\`: a replay of the same top-level mutation gets the same ids. A nested or
                // subscription-driven build (\`options.identity\`) is not a replay.
                // A replay key only means something inside the caller's dedup namespace; without one the call is not
                // deduplicated, so its ids stay random.
                // \`ctx.random()\` shares the replay key and scope, so a replay reproduces both sequences.
                // A query is never replayed, so its ids skip \`scoped\` (whose first draw reads the caller) and stay random.
                newId: contextKind === "query" ? perCall(createStableIdFactory(undefined, "")) : scoped((scope) => createStableIdFactory(stableKey, scope)),
                // Only a mutation is a replay the key reproduces; a query or action carrying the header draws Math.random,
                // and never goes through \`scoped\`, whose first draw reads the caller.
                random: contextKind === "mutation" ? scoped((scope) => createStableRandomFactory(stableKey, scope)) : perCall(createStableRandomFactory(undefined, "")),
                shardKey: this.currentShardKey(),
                // Instrumented \`fetch\`: a CLIENT span per outbound call plus W3C
                // \`traceparent\` propagation, so time spent in a downstream service
                // is visible and its spans join this trace. Degrades to the bare
                // global when no sink is configured. Not built for a query or a
                // mutation: those refuse network I/O (see \`refuseFetch\`).
                fetch: contextKind === "query" || contextKind === "mutation" ? refuseFetch : this.makeFetch(logFunctionPath, traceAnchor, observability, options.sensitive),
                log,
                metrics,
                // The same request origin the storage fallback above uses, handed
                // to the handler so code that signs its own URLs (a copy-in
                // \`createStorage\`) can fall back to it too. \`undefined\` for a
                // query and for a deferred dispatch, for the reasons given there.
                origin: requestOrigin,${databaseContextField}
                scheduler,
                span,
                storage: contextStorage,
                trace,${vectorsContextField}${everyContextField}${containersContextField}${workflowsContextField}${queuesContextField}${topicsContextField}${agentsContextField}${sensitiveAdmitField}
                ...createRun(() => ctx, contextKind, options.runDepth ?? 0).run,
            }, {
                // READ THROUGH, not a plain field, so the reactive cache can tell a
                // handler that reads the caller's address from the majority that
                // never do. \`ctx.ip\` is per-request state the memo must be keyed
                // by — otherwise two anonymous callers share one entry and the
                // second is served the first's address — but keying every entry
                // by address would shard the cache per client for every query.
                // Reading it here marks the dispatch's scope; \`runCachedQuery\`
                // folds the address into the key for this function from then on.
                ip: readIp,${serviceCallerField}
                // For the reason \`ip\` is: only a handler that reads the time has a result that ages.
                now: () => {
                    options.scope?.markUntracked();

                    return now;
                },${paymentsContextField}
            });
${isActionLine}${actionOnlyBlock}${eventsBlock}
${
    lazyFunctions
        ? `            const captureScope = (): (() => void) => {
                const requestScope = this.captureRequestScope();
                return () => this.restoreRequestScope(requestScope);
            };

`
        : ""
}            // A query composed from a mutation or action runs on a QUERY view of
            // this ctx, so it behaves exactly as it does when called directly or
            // live: same \`db\`, read hooks and trace, but every field that
            // depends on the dispatch kind or the request origin is re-derived for a
            // query — no \`ctx.origin\`, storage with no origin fallback (and no
            // \`deleteAfterCommit\`), the unwrapped scheduler, no ActionCtx-only
            // helpers, no \`fetch\` (a query is re-run, see \`refuseFetch\`), and a \`run*\` guard
            // that refuses a mutation or action. A new kind- or origin-dependent ctx field must
            // be overridden here too.
            // Copied by descriptor so the \`ip\` getter is carried over, not read.
            // A mutation is one instant, so its queries share its \`now\` and one view, built on the first composed
            // call. An action can run for minutes, so each query it composes gets a view that begins at the call.
            // A query ctx never needs one.
            let queryContextAt: ((depth: number) => Record<string, unknown>) | undefined;
            const queryContext = (depth: number): Record<string, unknown> => {
                if (queryContextAt === undefined || contextKind === "action") {
                    const descriptors: PropertyDescriptorMap = Object.getOwnPropertyDescriptors(ctx);
${actionOnlyFields.map((field) => `                    delete descriptors.${field};\n`).join("")}${queryViewEventsDelete}                    // Writable and configurable, like the plain fields they replace.
                    const field = (value: unknown): PropertyDescriptor => ({ configurable: true, enumerable: true, value, writable: true });

                    const queryView = Object.defineProperties({}, {
                        ...descriptors,
                        fetch: field(refuseFetch),
                        now: field(contextKind === "action" ? Date.now() : now),
                        origin: field(undefined),
                        // A composed query is not a mutation replay, so it must not advance the mutation's random sequence.
                        random: field(scoped((scope) => createStableRandomFactory(undefined, scope))),
                        scheduler: field(schedulerBase),
                        storage: field(makeStorage()),
                    }) as Record<string, unknown>;
                    queryContextAt = installRun(queryView, "query", depth);
                }

                return queryContextAt(depth);
            };

            // On a \`--remote-data\` mirror, the calls a rolled-back capture cannot hold back are refused here.
            this.guardRemoteSideEffects(ctx, contextKind);

            return ctx;
        }`;
};

export default renderBuildContext;
