/**
 * Builds the Lunora-flavored context handed to a workflow body. Node-safe (no
 * `cloudflare:workers` import) so the runner and context assembly are unit
 * testable; the workerd-only `src/do` base class consumes it. The `ctx.run`
 * dispatcher + the logger are the shared `@lunora/dispatch` primitives (the same
 * ones `@lunora/queue` uses), POSTing to `/_lunora/scheduler/dispatch` with the
 * admin bearer. Wrap calls in `ctx.step.do(...)` to make them durable.
 */
// eslint-disable-next-line import/no-extraneous-dependencies -- @lunora/dispatch is a devDependency on purpose: packem inlines it into this bundle, so it is not a published runtime dep
import { createDispatchLogger, createDispatchRunner } from "@lunora/dispatch";
import { LunoraError } from "@lunora/errors";
import { decodeWire } from "@lunora/wire";
import type { StandardSchemaV1 } from "@standard-schema/spec";

import { resolveWorkflowHandle } from "../../../shared/workflow-binding";
import { dedupNamespace, pinDedupId } from "./dedup-id";
import { workflowClassName } from "./define-workflow";
import type { NativeNonRetryableErrorConstructor } from "./errors";
import { raiseNonRetryable } from "./errors";
import type { WorkflowBindingResolver } from "./fan-out";
import { createParallel, createSpawn, extractBranchMarker, stripBranchMarker } from "./fan-out";
import { parseWorkflowParams } from "./parse-params";
import { createRunStep } from "./run-step";
import type { WorkflowBindingLike, WorkflowEventLike, WorkflowLogger, WorkflowRunContext, WorkflowRunFunction, WorkflowStepLike } from "./types";
import { createWaitForEvent } from "./wait-for-event";
import { waitOutDeclines } from "./wait-out-declines";

interface RunContextOptions<Params> {
    env: Record<string, unknown>;
    event: WorkflowEventLike<Params>;
    exportName: string;
    /** The invoking context's `ctx.exports`, where Cloudflare exposes the workflows declared in wrangler `exports`. */
    exports?: unknown;
    fetchImpl?: typeof fetch;
    /** Native `cloudflare:workflows` `NonRetryableError` — injected by `src/do`; absent in Node tests. */
    nonRetryableErrorClass?: NativeNonRetryableErrorConstructor;
    /** The params from {@link resolveWorkflowParams}; when omitted, `event.payload` is decoded without a schema check. */
    params?: Readonly<Params>;
    step: WorkflowStepLike;
}

/** Durable-step name holding the run's child-id key. */
const CHILD_ID_KEY_STEP = "lunora:child-id-key";

const toHex = (bytes: Uint8Array): string => Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");

/** 128 random bits, minted once per run. */
const mintChildIdKey = (): string => toHex(crypto.getRandomValues(new Uint8Array(16)));

/**
 * 96 bits of SHA-256 over the run key and the child's counter: one-way, so a child id
 * seen outside the run reveals neither the key nor any sibling's id. Hex keeps it in the
 * engine's id alphabet and leaves most of the 100-character ceiling to the parent id.
 */
const childIdDigest = async (key: string, counter: number): Promise<string> =>
    toHex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${key}:${String(counter)}`)))).slice(0, 24);

/** The logger a workflow's run context carries, for a host that needs one before the context exists. */
const createWorkflowLogger = (exportName: string): WorkflowLogger => createDispatchLogger(`[workflow:${exportName}]`);

/**
 * Decode a run's wire-form params.
 *
 * A scheduled workflow's args travel in wire form because Workflow `params` are
 * JSON-serialised into durable storage, and this is the first point that can
 * hand the handler real `bigint`/`Date`/bytes values. Identity for pure JSON, so
 * a directly created or spawned instance is unaffected.
 *
 * A payload the codec refuses is PERMANENT — the params are already in durable
 * storage and no retry re-serialises them — but `decodeWire` throws a bare
 * `TypeError` (malformed tag) or `RangeError` (past its depth bound), which the
 * platform treats as retryable and re-runs until the budget is gone. Raise it
 * non-retryably, naming the workflow, so it fails once and says why.
 */
const decodeWorkflowParams = (payload: unknown, exportName: string, nonRetryableErrorClass: NativeNonRetryableErrorConstructor | undefined): unknown => {
    try {
        return decodeWire(payload);
    } catch (error) {
        return raiseNonRetryable(
            `@lunora/workflow: workflow "${exportName}" params could not be decoded — ${error instanceof Error ? error.message : String(error)}`,
            error,
            nonRetryableErrorClass,
        );
    }
};

/**
 * The params a run's handler reads: the `ctx.parallel` branch marker removed, the
 * wire form decoded, then checked against the definition's `params` schema when
 * it declares one — in that order, so the schema sees the values the handler
 * would and its output is not decoded a second time.
 */
const resolveWorkflowParams = async <Params>(options: {
    exportName: string;
    nonRetryableErrorClass?: NativeNonRetryableErrorConstructor;
    payload: unknown;
    schema?: StandardSchemaV1<unknown, Params>;
}): Promise<Readonly<Params>> => {
    // Only a payload with a well-formed marker is rebuilt: `stripBranchMarker` spreads
    // its input, which would turn a root array — and so a top-level wire frame — into a
    // plain object, and a malformed reserved key is left for the schema to reject.
    const unmarked = extractBranchMarker(options.payload) === undefined ? options.payload : stripBranchMarker(options.payload);
    const decoded = decodeWorkflowParams(unmarked, options.exportName, options.nonRetryableErrorClass);

    return (options.schema === undefined ? decoded : await parseWorkflowParams(options.schema, decoded, options.exportName)) as Readonly<Params>;
};

/** Assemble the {@link WorkflowRunContext} passed to a `defineWorkflow` handler. */
const createWorkflowRunContext = <Params = Record<string, unknown>>(options: RunContextOptions<Params>): WorkflowRunContext<Params> => {
    const log = createWorkflowLogger(options.exportName);
    // `@lunora/dispatch`'s runner is deliberately loose at the boundary (its
    // `ArgsOf` collapses to `Record<string, unknown>`); this package's
    // `WorkflowRunFunction` reads the reference's `__lunoraPhantom` instead, so a
    // call is checked against the target function's own args. The runtime
    // dispatch is identical — only the arg type narrows — hence the cast. (The
    // `FunctionReference`/`ArgsOf` types stay per-package by design; the mirror
    // is pinned by `packages/client/__tests__/structural-mirrors.test.ts`.)
    //
    // Every dispatch, top-level and in-step, waits out a `DISPATCH_IN_PROGRESS`
    // decline in place rather than throwing it into the engine's retry budget
    // (see `wait-out-declines.ts`). `createRunStep` gets the bare runner and
    // wraps it per attempt, because only there is the step's timeout known.
    const runner = createDispatchRunner({ env: options.env, fetchImpl: options.fetchImpl, label: "@lunora/workflow" }) as unknown as WorkflowRunFunction;
    const dispatch = waitOutDeclines(runner);

    // A top-level `ctx.run` is not durable — the body re-executes from the top on
    // every activation (after a `step.sleep`, a `waitForEvent`, an eviction) — so
    // without a replay-stable dedup id it re-applies its mutation once per
    // activation. Pinning the counter here, per context, is what restarts it at
    // `.1` on each replay so the second activation reproduces the first's ids.
    // `createRunStep` gets the UNPINNED dispatcher: it pins its own per-step
    // scopes, which must not sit inside this one's numbering. See `dedup-id.ts`,
    // including why the namespace carries the workflow and the creation time,
    // not just the instance id.
    const namespace = dedupNamespace(options.exportName, options.event.instanceId, options.event.timestamp);
    const run = pinDedupId(dispatch, `${namespace}#body`);

    // Resolve a child workflow by its export key (the generated class name) via
    // the shared naming helper — the same derivation codegen and the config layer
    // use, so no generated map is needed for the workflow body to spawn children.
    const resolveBinding: WorkflowBindingResolver = (workflow: string) => {
        const key = workflowClassName(workflow);
        const binding = resolveWorkflowHandle<WorkflowBindingLike>(options.env, options.exports, key, ["create", "get"]);

        if (binding === undefined) {
            throw new LunoraError(
                "INTERNAL",
                `@lunora/workflow: cannot spawn child workflow "${workflow}" — no "${key}" on ctx.exports or env (is it declared in lunora/workflows.ts?)`,
            );
        }

        return binding;
    };

    // Child-id allocator. A derived id is `<parentId>-<parentWorkflow>-<digest>-c<n>`.
    //
    // It must be replay-stable: the handler replays in the same order, so the
    // per-invocation counter plus a key memoized in a durable step reproduce every
    // id, and `step.do` memoization re-attaches to the existing children instead
    // of double-spawning. A full `instance.restart()` wipes the key step with the
    // rest of the parent's cache, so a restarted parent spawns fresh children —
    // the same re-execution its own steps get; a restart `from` a later step keeps
    // the key and re-attaches.
    //
    // It must be impossible to compute from outside the run: `createOrAttach`
    // takes an existing instance under the id as this parent's own earlier attempt
    // and `ctx.parallel` adopts its terminal output as the branch result. An id
    // computable from the parent id let whoever can create instances of the child
    // workflow (an app that forwards a caller-chosen `id`) plant that result
    // before the parent spawned — and a shared tag with a plain counter would let
    // one exposed child id give away its siblings, hence a digest per child.
    //
    // The parent's export name is kept for a dashboard reader, folded to the
    // engine's id alphabet so a `$` in an export name cannot make the id
    // uncreatable.
    //
    // Deliberately unbounded: `options.event.instanceId` is the HOST's id, at
    // whatever length and in whatever alphabet it mints (`@lunora/platform-node`
    // issues `<definitionId>:<uuid>`), and an explicit id is returned verbatim.
    // The engine's 100-character ceiling is applied where the id reaches `create`
    // — `boundInstanceId` in `fan-out.ts` — so both `ctx.parallel` and `ctx.spawn`
    // fold through one place and no `nextChildId` implementation restates the rule.
    const childScope = options.exportName.replaceAll(/\W/gu, "_");
    let childCounter = 0;
    let childKey: Promise<string> | undefined;
    const nextChildId = async (explicit?: string): Promise<string> => {
        if (explicit !== undefined) {
            return explicit;
        }

        // Reserved before the await: concurrent fan-out calls replay in call order, and so must their counters.
        const counter = childCounter;

        childCounter += 1;
        childKey ??= options.step.do(CHILD_ID_KEY_STEP, () => Promise.resolve(mintChildIdKey()));

        return `${options.event.instanceId}-${childScope}-${await childIdDigest(await childKey, counter)}-c${String(counter)}`;
    };

    const fanOutDeps = {
        env: options.env,
        exports: options.exports,
        instanceId: options.event.instanceId,
        log,
        nextChildId,
        parentClassName: workflowClassName(options.exportName),
        resolveBinding,
        step: options.step,
    };

    // Keyed on presence, not value: a schema may resolve the params to `undefined` or `null`.
    const params =
        "params" in options
            ? (options.params as Readonly<Params>)
            : (decodeWorkflowParams(options.event.payload, options.exportName, options.nonRetryableErrorClass) as Readonly<Params>);

    return {
        env: options.env,
        exports: options.exports,
        event: options.event,
        // Re-exposed, not just consumed: a body that builds its own dispatcher
        // (the agent loop does) must dispatch through the same implementation
        // this context's `run` uses. Omitted when absent — the key's presence
        // would otherwise read as "the host injected `undefined`".
        ...(options.fetchImpl === undefined ? {} : { fetchImpl: options.fetchImpl }),
        log,
        parallel: createParallel(fanOutDeps),
        params,
        run,
        runStep: createRunStep({
            dedupNamespace: namespace,
            env: options.env,
            log,
            nonRetryableErrorClass: options.nonRetryableErrorClass,
            run: runner,
            step: options.step,
        }),
        spawn: createSpawn(fanOutDeps),
        step: options.step,
        waitForEvent: createWaitForEvent({ nonRetryableErrorClass: options.nonRetryableErrorClass, step: options.step }),
    };
};

export { createWorkflowLogger, createWorkflowRunContext, resolveWorkflowParams };
