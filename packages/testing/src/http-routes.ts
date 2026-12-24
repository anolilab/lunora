/**
 * `t.http`: the context `@lunora/runtime`'s `buildHttpActionContext` builds for an `httpRouter()`
 * request, over the harness. The route runs in the Worker, outside every shard, so each `ctx.run*`
 * is a dispatch of its own and takes only what crosses that boundary: a generated reference.
 */
import { LunoraError, toErrorBody } from "@lunora/errors";
import type { AuthState, HttpActionCtx, HttpRunners, LunoraHttpApp, Scheduler, ServiceCaller } from "@lunora/server";

import { stubProxy } from "./context-fakes";
import { DEFAULT_SHARD_KEY } from "./fake-scheduler";

/** The router `t.http` sends a request to: what `httpRouter()` returns. */
type TestHttpRouter = Pick<LunoraHttpApp, "fetch">;

/** What the harness view behind one request provides. */
interface HttpRouteHost {
    auth: AuthState;
    caller: null | ServiceCaller;
    /** Run the function registered under `path` on `shardKey`, as a request of its own; `undefined` when none is. */
    dispatch: (shardKey: string, path: string, args: unknown) => Promise<unknown> | undefined;
    env: Record<string, unknown> | undefined;
    fetch: typeof globalThis.fetch;
    scheduler: Scheduler;
}

/** The function path a generated `api` / `internal` reference carries, else `undefined`. */
const referencePath = (reference: unknown): string | undefined => {
    const path = (reference as { __lunoraRef?: unknown } | null | undefined)?.__lunoraRef;

    return typeof path === "string" ? path : undefined;
};

/**
 * The Worker's scheduler refuses anything but a generated reference (a bare `"ns:fn"` string
 * included): a route can be reached unauthenticated.
 */
const assertScheduleTarget = (target: unknown): void => {
    const binding = (target as { binding?: unknown } | null | undefined)?.binding;

    if (referencePath(target) === undefined && typeof binding !== "string") {
        throw new LunoraError(
            "BAD_REQUEST",
            "ctx.scheduler: expected a reference from the generated `internal` / `workflows` / `agents` — an HTTP route cannot schedule by function-path string",
        );
    }
};

const routeScheduler = (scheduler: Scheduler): Scheduler => {
    return {
        ...scheduler,
        runAfter: async (...parameters) => {
            assertScheduleTarget(parameters[1]);

            return scheduler.runAfter(...parameters);
        },
        runAt: async (...parameters) => {
            assertScheduleTarget(parameters[1]);

            return scheduler.runAt(...parameters);
        },
    };
};

/**
 * A failed run as the route sees it in production: what the Worker rebuilds from the shard's error
 * envelope. An unhandled or internal error keeps no message, and `data` never crosses.
 */
const routeError = (thrown: unknown): LunoraError => {
    const { body, redacted, status } = toErrorBody(thrown, { fallbackCode: "RPC_FAILED", redactedMessage: "internal error" });

    if (redacted) {
        // eslint-disable-next-line no-console -- the shard logs what it redacts; without this a test has no way to see the cause
        console.error("[lunora] function error (redacted for the route):", thrown);
    }

    const error = new LunoraError(body.code, body.message, { ...(body.docsUrl === undefined ? {} : { docsUrl: body.docsUrl }), status });

    return body.committed === true ? Object.assign(error, { committed: true }) : error;
};

/**
 * Send one request to `router` and return its response, once everything handed to `waitUntil`
 * has settled. A rejection among that work rejects the call: production only logs it, which a
 * test could not see. So does a `ctx.run*` of an unregistered path, whose 404 would otherwise
 * pass for the route's own.
 */
const serveHttpRoute = async (host: HttpRouteHost, router: TestHttpRouter, path: string, init?: RequestInit): Promise<Response> => {
    const deferred: Promise<void>[] = [];
    let failure: { error: unknown } | undefined;
    let resolved = false;

    const waitUntil = (promise: Promise<unknown>): void => {
        deferred.push(
            Promise.resolve(promise).then(
                () => undefined,
                (error: unknown) => {
                    if (resolved) {
                        // Registered by a streaming body: the call has resolved, so it can only be reported.
                        // eslint-disable-next-line no-console -- as the Worker logs a failed `waitUntil`
                        console.error("[lunora] waitUntil work failed after t.http resolved:", error);
                    } else {
                        failure ??= { error };
                    }
                },
            ),
        );
    };

    const runnersFor = (shardKey: string): HttpRunners => {
        // One function behind all three, as in the Worker: the reference says what runs.
        const run = async (reference: unknown, args?: unknown): Promise<unknown> => {
            const functionPath = referencePath(reference);

            if (functionPath === undefined) {
                throw new LunoraError("BAD_REQUEST", "ctx.run*: expected a function reference from the generated `api`");
            }

            const dispatched = host.dispatch(shardKey, functionPath, args);

            if (dispatched === undefined) {
                // A generated reference always names a function in production, so this is the test's setup.
                const error = new LunoraError(
                    "FUNCTION_NOT_FOUND",
                    `unknown functionPath "${functionPath}" — pass lunoraTest(schema, { functions: { "${functionPath}": … } })`,
                );

                failure ??= { error };

                throw error;
            }

            try {
                return await dispatched;
            } catch (error) {
                throw routeError(error);
            }
        };

        return { runAction: run, runMutation: run, runQuery: run };
    };

    const context: HttpActionCtx = {
        ...runnersFor(DEFAULT_SHARD_KEY),
        auth: host.auth,
        caller: host.caller,
        fetch: host.fetch,
        fetchShard: stubProxy("fetchShard") as HttpActionCtx["fetchShard"],
        forShard: runnersFor,
        live: stubProxy("live") as HttpActionCtx["live"],
        scheduler: routeScheduler(host.scheduler),
        storage: stubProxy("storage") as HttpActionCtx["storage"],
        waitUntil,
    };

    const response = await router.fetch(
        new Request(new URL(path, "http://localhost"), init),
        { ...host.env, __lunoraCtx: context },
        // Hono's `c.executionCtx`, which the Worker passes through as the third argument.
        { passThroughOnException: () => undefined, props: {}, waitUntil },
    );

    // An array iterator re-reads the length, so work handed over by settling work is awaited too.
    for (const work of deferred) {
        // eslint-disable-next-line no-await-in-loop -- the list grows while it is being drained
        await work;
    }

    resolved = true;

    if (failure !== undefined) {
        throw failure.error;
    }

    return response;
};

export type { TestHttpRouter };
export { serveHttpRoute };
