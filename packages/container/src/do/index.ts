/**
 * `@lunora/container/do` — the workerd-only half of the package.
 *
 * `@cloudflare/containers` imports `cloudflare:workers` at module scope, so
 * anything touching it lives behind this subpath: the package root stays
 * importable from Node tooling (codegen, config, app unit tests) while the
 * generated `_generated/containers.ts` imports the base class from here.
 */
import type { StopParams } from "@cloudflare/containers";
import { Container } from "@cloudflare/containers";
import { LunoraError } from "@lunora/errors";

import { abortDeadline } from "../../../../shared/abort-deadline";
import { parseDurationSeconds, resolveContainerEnvVars as resolveContainerEnvVariables } from "../define-container";
import { CONTAINER_EXEC_PATH, pathMatchesAnyDecoding } from "../exec";
import { emitContainerLifecycle } from "../lifecycle-event";
import type { ContainerSpawnRequest } from "../spawn";
import type { ContainerDefinition, ContainerReadinessCheck, ContainerSnapshot } from "../types";
import runNativeExec from "./native-exec";
import type { DurableObjectJurisdiction } from "./report-lifecycle";
import { reportContainerLifecycle } from "./report-lifecycle";
import type { SpawnedProcess } from "./spawn";
import { spawnNative } from "./spawn";
import type { StartOverride } from "./start-override";
import { resolveImageReference, sameStart, START_OVERRIDE_KEY } from "./start-override";

type DurableObjectContext = ConstructorParameters<typeof Container>[0];

/** The runtime's `ctx.container`, once known to be present. */
type ContainerRuntime = NonNullable<DurableObjectContext["container"]>;

/** A running container plus the release for the in-flight count taken on it. See `LunoraContainer.lunoraAcquire`. */
interface AcquiredContainer {
    container: ContainerRuntime;
    /** Drop the in-flight count. Idempotent. */
    release: () => void;
}

/** Interval between `readyOn` probe attempts while waiting for the app to come up. */
const READINESS_POLL_INTERVAL_MS = 500;

/** Exit code of a process ended by SIGTERM (128 + 15): what `sleepAfter`, `hardTimeout` and `stop()` produce. */
const SIGTERM_EXIT_CODE = 143;

/**
 * Upper bound on how long the `readyOn` probes block container start before failing.
 *
 * Equal to the platform's own ceiling for a `blockConcurrencyWhile` callback —
 * "if this timeout is exceeded, the Durable Object will be reset" — so inside
 * the gate the reset would win the race and the `LunoraError` below would be
 * unreachable on the very path it exists for. That is why this wait runs outside
 * it; see `afterContainerStart`.
 *
 * https://developers.cloudflare.com/durable-objects/api/state/
 */
const READINESS_TIMEOUT_MS = 30_000;

/**
 * Durable-storage key holding a monotonically-increasing "run generation". Each
 * start bumps it and stamps the `hardTimeout` schedule with the new value, so a
 * stale schedule left over from a previous run (the container slept or crashed,
 * then restarted) is recognised and ignored instead of killing the fresh run.
 */
const HARD_TIMEOUT_GENERATION_KEY = "__lunoraHardTimeoutGeneration";

/**
 * The `start()` options `LunoraContainer` accepts on top of the base's: the
 * `durable_object`-policy image, size and snapshot to restore.
 */
type LunoraStartOptions = NonNullable<Parameters<Container["start"]>[0]> & Pick<StartOverride, "image" | "instanceType"> & { snapshot?: ContainerSnapshot };

/** Lower-cased marker of Lunora's reserved container namespace (`/__lunora/*`). */
const RESERVED_PATH_MARKER = "__lunora";

/** Path separators a router may split on — `/`, and `\` for the ones that normalise it. */
const PATH_SEPARATORS = /[/\\]/u;

/** A path segment without its `;params` suffix (`__lunora;x` → `__lunora`). */
const withoutSegmentParams = (segment: string): string => {
    const semicolon = segment.indexOf(";");

    return semicolon === -1 ? segment : segment.slice(0, semicolon);
};

/**
 * Whether a path could reach Lunora's reserved container routes under a
 * router's reading of it. Deliberately coarser than the client guard, which
 * only looks at the first segment: ANY segment of the raw path or of any of its
 * successive percent-decodings (split on `/` and `\`) that is `__lunora` once
 * `;params` are dropped and case is folded counts — so a router mounted under a
 * prefix, or behind a proxy that decodes once more, is covered too.
 */
const touchesReservedNamespace = (pathname: string): boolean => {
    const hasReservedSegment = (path: string): boolean =>
        path.split(PATH_SEPARATORS).some((segment) => withoutSegmentParams(segment).toLowerCase() === RESERVED_PATH_MARKER);

    return pathMatchesAnyDecoding(pathname, hasReservedSegment);
};

/** The pathname a `containerFetch(requestOrUrl, …)` call targets, whichever overload was used. */
const containerFetchPathname = (requestOrUrl: unknown): string => {
    const raw = requestOrUrl instanceof Request ? requestOrUrl.url : String(requestOrUrl);

    return URL.parse(raw, "https://container")?.pathname ?? raw;
};

/** The header `@cloudflare/containers`' `switchPort` (and a handle's `.port(n)`) sets to target a non-default port. */
const TARGET_PORT_HEADER = "cf-container-target-port";

/**
 * Base class for the generated Container DO classes. Applies a
 * `defineContainer` definition onto `@cloudflare/containers`' `Container`:
 * port, sleep timeout, internet access, and the container environment (static
 * `env` merged with the declared Worker secrets — a declared-but-unset secret
 * fails fast here rather than starting a container without its credential).
 *
 * Generated subclasses stay one line of behavior:
 *
 * ```ts
 * export class TranscoderContainer extends LunoraContainer {
 *     constructor(ctx: DurableObjectState, env: Env) {
 *         super(ctx, env, transcoder, "transcoder");
 *     }
 * }
 * ```
 */
class LunoraContainer<Env = unknown> extends Container<Env> {
    /** The `lunora/containers.ts` export name, for lifecycle log correlation and error messages. */
    protected readonly lunoraName: string;

    /**
     * Data-residency jurisdiction the app's DOs are pinned to (codegen passes the
     * schema's `.jurisdiction("…")`). Used to pin the best-effort lifecycle report
     * to the same region as the root shard. `undefined` ⇒ the jurisdiction the app declared
     * (none declared: un-pinned); `false` ⇒ un-pinned regardless.
     */
    private readonly lunoraJurisdiction?: DurableObjectJurisdiction | false;
    /** Default port the readiness probes target when a check omits its own `port`. */
    private readonly lunoraDefaultPort?: number;
    /** Hard-cap lifetime in whole seconds (from the `hardTimeout` config), or `undefined`. */
    private readonly lunoraHardTimeoutSeconds?: number;
    /** In-flight `readyOn` gate for the current start; cleared when it fails. See `awaitReadinessGate`. */
    private lunoraReadiness?: Promise<void>;
    /** Declarative readiness probes that gate request proxying (from the `readyOn` config). */
    private readonly lunoraReadyOn: ReadonlyArray<ContainerReadinessCheck>;
    /** Map of container env-var name → Worker Secrets Store binding name (from the `secretsStore` config). */
    private readonly lunoraSecretsStore?: Readonly<Record<string, string>>;
    /** The definition's `env` + `secrets`, as resolved at construction — the env a start uses absent an override. */
    private readonly lunoraDeclaredEnv: Record<string, string>;

    /** The persisted start override, once loaded. See {@link START_OVERRIDE_KEY}. */
    private lunoraOverride?: StartOverride;
    /** Whether the override field reflects storage (read once per DO instance, then kept in step). */
    private lunoraOverrideLoaded = false;
    /** Memoised Secrets Store resolution: the resolved `name → value` map, fetched once. */
    private lunoraSecretsStoreResolved?: Promise<Record<string, string>>;

    /** Whether the definition uses the `durable_object` scheduling policy. */
    private readonly lunoraDurableObjectScheduled: boolean;
    /** The definition's default image name and instance size (`durable_object` policy only). */
    private readonly lunoraDefaultSelection: StartOverride;

    /**
     * Count of runs observed to have ENDED, bumped by the `onStop` hook. Read
     * across a start: a bump means the run that start snapshotted is over,
     * whatever the `running` flag said at snapshot time. See `beginStart`.
     */
    private lunoraStops = 0;

    /**
     * Why Lunora asked the running container to stop, kept until `onStop` reports
     * the exit so that row can name the cause. In memory on purpose: if the DO is
     * evicted before the exit is reported the row falls back to the exit code.
     * The first cause wins — `onActivityExpired` and `onHardTimeoutExpired` both
     * end in `stop()`, which must not relabel them as an explicit stop. A start
     * does not clear it: the base can deliver the previous run's `onStop` from
     * inside the next `startAndWaitForPorts`, and that is when the cause is needed.
     * It is only ever set against a running container, so a `stop()` on a stopped
     * one leaves nothing behind to mislabel a later run.
     */
    private lunoraStopCause?: string;

    public constructor(
        context: DurableObjectContext,
        env: Env,
        definition: ContainerDefinition,
        exportName?: string,
        jurisdiction?: DurableObjectJurisdiction | false,
    ) {
        const declaredEnv = resolveContainerEnvVariables(definition, env as Record<string, unknown>, exportName);

        super(context, env, {
            defaultPort: definition.defaultPort,
            entrypoint: definition.entrypoint ? [...definition.entrypoint] : undefined,
            envVars: declaredEnv,
            sleepAfter: definition.sleepAfter,
        });

        this.lunoraDeclaredEnv = { ...declaredEnv };

        if (definition.enableInternet !== undefined) {
            this.enableInternet = definition.enableInternet;
        }

        // Multi-port + egress-firewall fields are `Container` instance
        // properties (not constructor options), applied here from the
        // definition. Each is guarded so an un-set field leaves the
        // `@cloudflare/containers` default in place.
        if (definition.requiredPorts !== undefined) {
            this.requiredPorts = [...definition.requiredPorts];
        }

        if (definition.interceptHttps !== undefined) {
            this.interceptHttps = definition.interceptHttps;
        }

        if (definition.allowedHosts !== undefined) {
            this.allowedHosts = [...definition.allowedHosts];
        }

        if (definition.deniedHosts !== undefined) {
            this.deniedHosts = [...definition.deniedHosts];
        }

        if (definition.pingEndpoint !== undefined) {
            this.pingEndpoint = definition.pingEndpoint;
        }

        if (definition.labels !== undefined) {
            this.labels = { ...definition.labels };
        }

        this.lunoraName = exportName ?? "container";
        this.lunoraJurisdiction = jurisdiction;
        this.lunoraDefaultPort = definition.defaultPort;
        this.lunoraReadyOn = definition.readyOn ? [...definition.readyOn] : [];
        this.lunoraHardTimeoutSeconds = definition.hardTimeout === undefined ? undefined : parseDurationSeconds(definition.hardTimeout);
        this.lunoraSecretsStore = definition.secretsStore;
        this.lunoraDurableObjectScheduled = definition.schedulingPolicy === "durable_object";
        this.lunoraDefaultSelection =
            definition.schedulingPolicy === "durable_object" ? { image: definition.image, instanceType: definition.instanceType } : {};
    }

    /**
     * Save the running container's filesystem (`durable_object` policy only).
     * The handle is plain data: store it and pass it to `start({ snapshot })` to
     * restore it here or in another instance. Memory and processes are not
     * captured — a restored container runs its entrypoint again.
     */
    public async lunoraSnapshot(options: { name?: string } = {}): Promise<ContainerSnapshot> {
        if (!this.lunoraDurableObjectScheduled) {
            throw new LunoraError("BAD_REQUEST", `container "${this.lunoraName}": snapshots need schedulingPolicy "durable_object"`);
        }

        const { container } = this.ctx;

        if (container?.running !== true || typeof container.snapshotContainer !== "function") {
            throw new LunoraError("BAD_REQUEST", `container "${this.lunoraName}": snapshot() needs a running container — start it first`);
        }

        const { id, name, size } = await container.snapshotContainer({ ...(options.name === undefined ? {} : { name: options.name }) });

        return { id, size, ...(name === undefined ? {} : { name }) };
    }

    /**
     * HTTP entry for every request to this Durable Object. Refuses the reserved
     * `/__lunora/*` namespace unconditionally: `exec` reaches it only through
     * the {@link lunoraExec} RPC, so no header, path spelling, or inbound request
     * an app forwards as-is (`env.CONTAINER_X.get(id).fetch(request)`) opens it.
     * The client-side path guard is the first line; this is the second.
     */
    public override async fetch(request: Request): Promise<Response> {
        return this.refuseReserved(new URL(request.url).pathname) ?? super.fetch(request);
    }

    /**
     * Proxy entry for every `ctx.containers.<name>` fetch — and a public RPC on
     * the stub in its own right, so it applies the same `/__lunora/*` refusal
     * as {@link fetch} rather than trusting that every caller came through it.
     * The base starts the container for this request through
     * {@link startAndWaitForPorts}, which is where the `secretsStore` resolution
     * lives — a request that finds the container already healthy needs no
     * resolution at all.
     */
    public override async containerFetch(...args: Parameters<Container<Env>["containerFetch"]>): Promise<Response> {
        const refused = this.refuseReserved(containerFetchPathname(args[0]));

        if (refused !== undefined) {
            return refused;
        }

        await this.awaitReadinessGate();

        return super.containerFetch(...args);
    }

    /**
     * The exec entry: `handle.exec` delivers its `POST /__lunora/exec` here, as
     * an RPC, never over {@link fetch}. An RPC can only be invoked by code that
     * holds the Durable Object binding, which is what makes the exec route
     * unreachable from request content. Accepts exactly the exec route and
     * nothing else under the reserved namespace, and honours a `.port(n)`
     * handle's target-port header the way the base `fetch` does.
     */
    public async lunoraExec(request: Request): Promise<Response> {
        const { pathname } = new URL(request.url);

        if (request.method !== "POST" || pathname !== CONTAINER_EXEC_PATH) {
            return new Response(`container "${this.lunoraName}": lunoraExec only serves POST ${CONTAINER_EXEC_PATH}.`, { status: 400 });
        }

        const portHeader = request.headers.get(TARGET_PORT_HEADER);
        const port = portHeader === null ? this.defaultPort : Number.parseInt(portHeader, 10);

        if (port === undefined || Number.isNaN(port)) {
            return new Response(`container "${this.lunoraName}": exec needs a port — set \`defaultPort\` or exec through \`.port(n)\`.`, { status: 400 });
        }

        await this.awaitReadinessGate();

        const { container } = this.ctx;

        // Without native exec (an older runtime, another host), the container's
        // own app serves the route, as it always has.
        if (typeof container?.exec !== "function") {
            return super.containerFetch(request, port);
        }

        // The same start the proxied path makes, so a native exec boots the
        // instance with its env, image and readiness gate exactly as a fetch would.
        await this.startAndWaitForPorts(port);

        // Counted in flight like a proxied request, so `sleepAfter` cannot stop
        // the container under a long-running command.
        this.inflightRequests += 1;
        this.renewActivityTimeout();

        try {
            return await runNativeExec(container.exec.bind(container), request, this.envVars ?? {}, this.lunoraName);
        } finally {
            this.decrementInflight();
        }
    }

    /**
     * Start a process and stream it (`handle.spawn()`), through the runtime's
     * native `ctx.container.exec()`. Starts the container first when it is not
     * running, and counts the process in flight until it exits, so `sleepAfter`
     * cannot stop the container under it. The process's streams and a control
     * stub (`exitCode` / `kill` / `resize`) cross back over RPC.
     */
    public async lunoraSpawn(request: ContainerSpawnRequest): Promise<SpawnedProcess> {
        const { container, release } = await this.lunoraAcquire("spawn");

        return spawnNative(container.exec.bind(container), request, this.envVars ?? {}, release);
    }

    /**
     * The start path `containerFetch` takes (and the one an app can call itself).
     * Resolves the `secretsStore` bindings into `envVars` first — `doStartContainer`
     * reads `this.envVars`, so a container started this way would otherwise boot
     * without its Secrets Store values.
     *
     * The base's last act is `blockConcurrencyWhile(… onStart())`, so this
     * override resumes on the far side of that gate — which is where
     * {@link afterContainerStart} has to run. See its docblock.
     */
    public override async startAndWaitForPorts(...args: Parameters<Container<Env>["startAndWaitForPorts"]>): Promise<void> {
        // Resolve BEFORE the snapshot: this is a real Secrets Store RPC on its
        // first call, and a container that exits inside it used to leave the
        // snapshot claiming the run was still up. See {@link beginStart}.
        await this.applyStartEnv();
        await this.applyStartSelection();
        await this.beforeContainerStart();

        const stops = this.lunoraStops;
        const wasRunning = this.beginStart();

        await super.startAndWaitForPorts(...args);

        await this.afterContainerStart(wasRunning && this.lunoraStops === stops);
    }

    /**
     * Explicit start (`ctx.containers.<name>.get(id).start()`).
     *
     * A per-instance `start({ envVars })` REPLACES the declared env (`env`,
     * `secrets`, `secretsStore` — the Secrets Store is not even read) and is
     * PERSISTED: every later start of this instance, explicit or implicit (a
     * `fetch`/`exec` after the container slept, crashed or hit `hardTimeout`),
     * boots with the same variables until `destroy()`. That is what makes
     * `start({ envVars: {} })` a credential-free sandbox rather than one that
     * gets its credentials back on the next restart.
     *
     * A start with `envVars` that differ from what the instance is running (or
     * starting) with is REJECTED rather than silently joined: the base would
     * return early on a live container, reporting a start whose env never took
     * effect. `stop()` it first, or `destroy()` it to drop the override.
     */
    public override async start(options?: LunoraStartOptions, waitOptions?: Parameters<Container<Env>["start"]>[1]): Promise<void> {
        const { image, instanceType, snapshot, ...baseOptions } = options ?? {};

        await this.recordStartOverride({ envVars: options?.envVars, image, instanceType }, snapshot);
        await this.applyStartEnv();
        await this.applyStartSelection(snapshot !== undefined);
        await this.beforeContainerStart();

        const stops = this.lunoraStops;
        const wasRunning = this.beginStart();

        // The patched base forwards `containerSnapshot` to `ctx.container.start()`,
        // where it replaces the image for this one start.
        await super.start({ ...baseOptions, ...(snapshot === undefined ? {} : { containerSnapshot: snapshot }) }, waitOptions);

        await this.afterContainerStart(wasRunning && this.lunoraStops === stops);
    }

    /**
     * Stop the container and forget this instance's start override, so the next
     * start uses the declared env, image and size again.
     */
    public override async destroy(): Promise<void> {
        await super.destroy();
        await this.ctx.storage.delete(START_OVERRIDE_KEY);
        this.lunoraOverride = undefined;
    }

    /**
     * Send SIGTERM (or `signal`) to the container. Records that the stop was
     * requested so the `onStop` row reads as the routine event it is.
     */
    public override async stop(signal?: Parameters<Container<Env>["stop"]>[0]): Promise<void> {
        this.noteStopCause("stop requested");

        await super.stop(signal);
    }

    public override async onActivityExpired(): Promise<void> {
        this.noteStopCause("idle timeout");

        // The container slept after its `sleepAfter` idle window elapsed with no
        // proxied request or WebSocket frame. Surfacing it in the dev log +
        // Studio turns a silent disappearance into an observable event.
        const envelope = emitContainerLifecycle(this.lunoraName, this.instanceId(), "sleep");

        this.surfaceInStudioLogs(envelope);

        await super.onActivityExpired();
    }

    public override onError(error: unknown): unknown {
        const envelope = emitContainerLifecycle(this.lunoraName, this.instanceId(), "error", error instanceof Error ? error.message : String(error));

        this.surfaceInStudioLogs(envelope);

        return super.onError(error);
    }

    public override async onStart(): Promise<void> {
        const envelope = emitContainerLifecycle(this.lunoraName, this.instanceId(), "start");

        this.surfaceInStudioLogs(envelope);

        await super.onStart();
    }

    /**
     * Hook run when the container's `hardTimeout` elapses (dispatched by the base
     * scheduler via the run-generation-stamped schedule armed in
     * {@link onStart}). Default: stop the instance. Override to drain/checkpoint
     * first. A stale schedule from a previous run, or an already-stopped
     * instance, is ignored (upstream cloudflare/containers#85).
     *
     * `stop()` sends SIGTERM and returns; nothing escalates to `destroy()`. The
     * cap is therefore a signal, not a bound — a container that traps or ignores
     * SIGTERM keeps running, and the schedule is ONE-SHOT (the base deletes the
     * row once it fires), so nothing signals it a second time either: an ignored
     * SIGTERM means the cap is spent, not retried. Override this hook and follow
     * the stop with a `destroy()` after a grace period if your workload needs a
     * real ceiling.
     */
    public async onHardTimeoutExpired(payload?: { generation?: number }): Promise<void> {
        const current = await this.ctx.storage.get<number>(HARD_TIMEOUT_GENERATION_KEY);

        // Ignore a schedule left over from a previous run (the container slept or
        // crashed and restarted between arming and firing) — killing the fresh
        // run early would be a surprising, hard-to-debug shutdown.
        if (payload?.generation !== undefined && payload.generation !== current) {
            return;
        }

        if (this.ctx.container?.running !== true) {
            return;
        }

        const envelope = emitContainerLifecycle(this.lunoraName, this.instanceId(), "stop", "hard timeout reached");

        this.surfaceInStudioLogs(envelope);
        this.noteStopCause("hard timeout");

        await this.stop();
    }

    public override async onStop(parameters: StopParams): Promise<void> {
        // The exit code decides the severity, the recorded cause only the wording:
        // an idle or requested stop that still ends in 137 was killed, not stopped.
        // The `(exit <n>)` suffix is parsed back out by the shard for Studio's
        // exit-code column, so it stays in the text.
        const routine = parameters.exitCode === 0 || parameters.exitCode === SIGTERM_EXIT_CODE;
        const cause = this.lunoraStopCause ?? (parameters.exitCode === SIGTERM_EXIT_CODE ? "SIGTERM" : parameters.reason);
        const envelope = emitContainerLifecycle(
            this.lunoraName,
            this.instanceId(),
            "stop",
            `${cause} (exit ${String(parameters.exitCode)})`,
            routine ? "info" : "error",
        );

        this.lunoraStopCause = undefined;
        this.surfaceInStudioLogs(envelope);

        // The gate belongs to the run that just ended; drop it at the earliest
        // point we learn the run is over. This hook is NOT the only place that
        // has to do it — the base reaches `onStop` solely through
        // `syncPendingStoppedEvents`, which `start()` never calls — so
        // {@link beginStart} makes the same decision from the container's own
        // `running` flag on every start path. See its docblock.
        this.lunoraReadiness = undefined;
        // An in-flight start snapshotted the run identity before this; the count
        // is how it learns, on the far side of the base call, that the run it
        // snapshotted has ended.
        this.lunoraStops += 1;

        await super.onStop(parameters);
    }

    /**
     * Get the container running for an operation that talks to it through
     * `ctx.container` rather than over HTTP (`spawn`, and the sandbox helpers),
     * and count the operation in flight so `sleepAfter` cannot stop the
     * container underneath it. Goes through the same readiness gate a proxied
     * request does, and through {@link start} when the container is stopped —
     * `start()` returns once the container runs, so a container that serves no
     * port starts here too. The caller must call `release` when the operation
     * ends, including when the result is a stream that outlives this call.
     */
    protected async lunoraAcquire(operation: string): Promise<AcquiredContainer> {
        const { container } = this.ctx;

        if (typeof container?.exec !== "function") {
            throw new LunoraError(
                "NOT_IMPLEMENTED",
                `container "${this.lunoraName}": ${operation}() needs the runtime's native ctx.container.exec(), which this host does not provide`,
            );
        }

        await this.awaitReadinessGate();

        if (!container.running) {
            await this.start();
        }

        this.inflightRequests += 1;
        this.renewActivityTimeout();

        let released = false;

        return {
            container,
            release: () => {
                if (!released) {
                    released = true;
                    this.decrementInflight();
                }
            },
        };
    }

    /**
     * Runs on every start path after the env and image are settled and before
     * the base starts the container — which is also before the base installs
     * its outbound interception. A subclass that has to register an outbound
     * intercept ahead of the base's catch-all does it here. No-op by default.
     */
    // eslint-disable-next-line class-methods-use-this -- an override point; the base has nothing to do
    protected async beforeContainerStart(): Promise<void> {}

    /** A 403 for a path under the reserved namespace, else `undefined`. */
    private refuseReserved(pathname: string): Response | undefined {
        if (!touchesReservedNamespace(pathname)) {
            return undefined;
        }

        return new Response(`container "${this.lunoraName}": /${RESERVED_PATH_MARKER}/* is reserved for Lunora's own container routes; use exec.`, {
            status: 403,
        });
    }

    /**
     * Arm the hard timeout and block on the `readyOn` probes — the work that has
     * to happen once per real start, **outside** the base's start gate.
     *
     * It cannot live in `onStart`, which is the obvious home for it: the base
     * invokes that hook as `blockConcurrencyWhile(async () => { … onStart() })`
     * (`@cloudflare/containers`, both `start()` and `startAndWaitForPorts()`),
     * and workerd treats a *rejecting* `blockConcurrencyWhile` closure as
     * unrecoverable — it aborts the Durable Object, discards its in-memory state
     * and every hibernating socket on it, and flattens the error to a plain
     * `Error`. A readiness timeout is an ordinary, diagnosable failure: it must
     * surface as the `LunoraError` naming the check, the port and the budget,
     * not cost the object its life and arrive as an opaque message. (The same
     * reasoning, and the same settle-outside-the-gate remedy, is written up on
     * `ShardHost.runSerialized` in `@lunora/platform-cloudflare`.) A 30-second
     * wait also has no business inside a gate that blocks every other dispatch
     * to the object.
     *
     * Both start entry points call this immediately after `super`, so it runs
     * once per start. It does NOT gate proxying on its own: the base commits the
     * healthy state inside the start gate, before this runs, so a concurrent
     * request would sail past `containerFetch`'s status check. That is what
     * `awaitReadinessGate` is for, and it is the seam the move cost us —
     * the in-gate placement got this for free from `blockConcurrencyWhile`.
     */
    private async afterContainerStart(wasRunning: boolean): Promise<void> {
        // Single-flight. The base coalesces the container start itself
        // (`startContainerIfNotRunning`) but not this tail, and it no longer runs
        // inside `blockConcurrencyWhile` — so without this, two concurrent starts
        // both read the same hard-timeout generation and each arm a schedule
        // stamped with it, leaving two live schedules that both look current.
        // `beginStart` has already dropped a gate belonging to a finished run, so
        // anything still here belongs to THIS run.
        const inFlight = this.lunoraReadiness;

        if (inFlight !== undefined) {
            await inFlight;

            return;
        }

        const gate = (async () => {
            // A start that found the container already up began no new run: its
            // hard timeout is already armed (the schedule row is SQLite and
            // outlives the isolate), and arming again would stamp a fresh
            // generation, orphan the live row, and push the "total lifetime" cap
            // out by another full `hardTimeout`. The `readyOn` probes still run —
            // this isolate has no gate on record and must not proxy on the base's
            // healthy state alone.
            if (!wasRunning) {
                await this.armHardTimeout();
            }

            await this.awaitContainerReadiness();
        })();

        // Published before it is awaited, so a request that arrives mid-probe
        // waits on THIS gate instead of proxying (see `awaitReadinessGate`).
        this.lunoraReadiness = gate;

        try {
            await gate;
        } catch (error) {
            // Drop a failed gate rather than leaving it to reject every later
            // request forever: the base has already committed the healthy state,
            // so the next request re-probes instead of trusting it. Identity-
            // checked, so a slow gate failing for a run that has since ended
            // cannot discard the current run's.
            if (this.lunoraReadiness === gate) {
                this.lunoraReadiness = undefined;
            }

            throw error;
        }
    }

    /**
     * Decide — synchronously, before anything is started — whether this start
     * begins a NEW container run, and drop the previous run's readiness gate when
     * it does. Returns whether the container was already running.
     *
     * The gate has to be keyed on the run, and `onStop` alone cannot key it:
     * `@cloudflare/containers` reaches `onStop` only through
     * `syncPendingStoppedEvents`, which `start()` never calls (only
     * `startAndWaitForPorts`, `stop()` and the alarm loop do), while the monitor
     * callback that observes a container exit merely records the state. So a
     * `start()` in the up-to-three-minute window before the next alarm found the
     * finished run's settled gate and skipped BOTH `armHardTimeout` and the
     * `readyOn` probes — run 2 ran uncapped and was proxied to before it reported
     * ready. A `hardTimeout` firing its own SIGTERM lands in exactly that window.
     *
     * The mirror case is why the answer is not "always re-arm": a start that finds
     * the container already up begins no run, and re-arming there moves the cap
     * (see {@link afterContainerStart}).
     *
     * Read with no `await` between it and `super`, so two concurrent starts of a
     * stopped container both observe `false` and the second joins the first's
     * gate instead of arming a second schedule — and so the flag is as fresh as
     * it can be. It is a snapshot either way, and the run can end after it: the
     * base's own pre-start work (`getPortsToCheck`, `syncPendingStoppedEvents`)
     * still runs on the far side of it, and a start that came in on a live
     * container would then arm nothing for the run the base goes on to start.
     * Hence the second half of the answer, in the callers: an `onStop` observed
     * ACROSS the base call ({@link lunoraStops}) demotes the snapshot, because
     * the run it described is over. What that does not cover is an exit inside
     * `start()`'s own base call — that path never syncs pending stop events, so
     * nothing reports the exit until the next alarm or `startAndWaitForPorts`,
     * and the cap for such a run is armed only when one of those arrives.
     */
    private beginStart(): boolean {
        const wasRunning = this.ctx.container?.running === true;

        if (!wasRunning) {
            this.lunoraReadiness = undefined;
        }

        return wasRunning;
    }

    /** Record why a running container is being stopped; the first cause wins. */
    private noteStopCause(cause: string): void {
        if (this.ctx.container?.running === true) {
            this.lunoraStopCause ??= cause;
        }
    }

    /**
     * Block until the `readyOn` probes for the current start have passed.
     *
     * Necessary because the base marks the container healthy *inside* the start
     * gate — `startAndWaitForPorts` runs `setHealthy()` immediately before
     * `onStart()` — while our probes run after it returns. `containerFetch`
     * skips the start path entirely once it observes
     * `container.running && status === "healthy"`, so without this a request
     * arriving mid-probe would proxy to a container that never reported ready,
     * and a request arriving after a *failed* probe would do so permanently.
     * Holding `setHealthy` and the probes together the way the base does would
     * mean putting the probes back inside the gate, which is the defect this
     * whole path exists to avoid.
     */
    private async awaitReadinessGate(): Promise<void> {
        if (this.lunoraReadyOn.length === 0) {
            return;
        }

        if (this.lunoraReadiness === undefined) {
            // Not healthy yet: `super.containerFetch` runs the start path, which
            // routes through our `startAndWaitForPorts` override and gates there.
            const { status } = await this.getState();

            if (status !== "healthy") {
                return;
            }

            // Healthy with no gate on record — a previous probe failed and was
            // dropped, or this isolate was recycled after the start. Re-probe
            // rather than proxy on the base's word alone.
            this.lunoraReadiness = this.awaitContainerReadiness();
        }

        const gate = this.lunoraReadiness;

        try {
            await gate;
        } catch (error) {
            // Identity-checked: a gate that fails late must not discard the one a
            // newer run has since installed.
            if (this.lunoraReadiness === gate) {
                this.lunoraReadiness = undefined;
            }

            throw error;
        }
    }

    /**
     * Arm the hard-timeout kill via the base scheduler (so it integrates with
     * the container's own alarm machinery instead of fighting it). Bumps the run
     * generation and stamps the schedule with it, so {@link onHardTimeoutExpired}
     * can tell a fresh schedule from a stale one. No-op without a `hardTimeout`.
     */
    private async armHardTimeout(): Promise<void> {
        if (this.lunoraHardTimeoutSeconds === undefined) {
            return;
        }

        const generation = ((await this.ctx.storage.get<number>(HARD_TIMEOUT_GENERATION_KEY)) ?? 0) + 1;

        await this.ctx.storage.put(HARD_TIMEOUT_GENERATION_KEY, generation);
        await this.schedule(this.lunoraHardTimeoutSeconds, "onHardTimeoutExpired", { generation });
    }

    /**
     * Resolve the `secretsStore` bindings (async `.get()`) once and merge the
     * values into `envVars`, so they're present when the base starts the
     * container. Memoised on the first call — every later start reuses the
     * resolved promise. A missing binding or a non-string value fails fast (the
     * start surfaces the error), the same fail-closed stance the static
     * `secrets` resolution takes for a missing Worker secret. No-op without
     * `secretsStore`.
     */
    private async resolveSecretsStoreEnv(): Promise<Record<string, string>> {
        const secretsStore = this.lunoraSecretsStore;

        if (secretsStore === undefined) {
            return {};
        }

        this.lunoraSecretsStoreResolved ??= (async () => {
            const workerEnv = this.env as Record<string, unknown>;
            const resolved: Record<string, string> = {};

            for (const [envName, binding] of Object.entries(secretsStore)) {
                const store = workerEnv[binding] as { get?: () => Promise<unknown> } | undefined;

                if (store === undefined || typeof store.get !== "function") {
                    throw new LunoraError(
                        "INTERNAL",
                        `container "${this.lunoraName}": secretsStore env "${envName}" points at binding "${binding}", which is not a Secrets Store binding on the Worker env. Add a \`secrets_store_secrets\` entry binding "${binding}".`,
                    );
                }

                // eslint-disable-next-line no-await-in-loop -- a handful of secrets resolved once at first start; sequencing keeps the failing name obvious.
                const value = await store.get();

                if (typeof value !== "string") {
                    throw new TypeError(
                        `container "${this.lunoraName}": Secrets Store binding "${binding}" (env "${envName}") did not resolve to a string value.`,
                    );
                }

                resolved[envName] = value;
            }

            return resolved;
        })().catch((error: unknown) => {
            // A transient Secrets Store failure (`store.get()` is a remote call)
            // must fail only *this* start — not poison the instance forever.
            // Clear the memo so the next start retries resolution instead of
            // replaying the cached rejection.
            this.lunoraSecretsStoreResolved = undefined;

            throw error;
        });

        return this.lunoraSecretsStoreResolved;
    }

    /** The persisted start override, read from storage once per instance lifetime. */
    private async readOverride(): Promise<StartOverride> {
        if (!this.lunoraOverrideLoaded) {
            this.lunoraOverride = await this.ctx.storage.get<StartOverride>(START_OVERRIDE_KEY);
            this.lunoraOverrideLoaded = true;
        }

        return this.lunoraOverride ?? {};
    }

    /**
     * Validate an explicit start's choices and persist them — merged over the
     * stored override, so `start({ instanceType })` alone keeps a chosen image.
     * Everything is checked before the one write, so a rejected start stores
     * nothing. A start whose choices differ from what a running (or starting)
     * container has is REJECTED rather than silently joined: the base would
     * return early on a live container, reporting a start that never took
     * effect. A snapshot restore only applies to a fresh start, so it is refused
     * on a busy one.
     */
    private async recordStartOverride(chosen: StartOverride, snapshot: ContainerSnapshot | undefined): Promise<void> {
        const chose = chosen.image !== undefined || chosen.instanceType !== undefined;

        if ((chose || snapshot !== undefined) && !this.lunoraDurableObjectScheduled) {
            throw new LunoraError(
                "BAD_REQUEST",
                `container "${this.lunoraName}": start({ image | instanceType | snapshot }) needs schedulingPolicy "durable_object" — a default-policy container's image and size are set in lunora/containers.ts`,
            );
        }

        if (chosen.image !== undefined && snapshot !== undefined) {
            throw new LunoraError(
                "BAD_REQUEST",
                `container "${this.lunoraName}": start() takes an image or a snapshot, not both — the snapshot is the filesystem`,
            );
        }

        if (chosen.image !== undefined) {
            // Throws for an unknown name now, rather than on every later restart.
            this.resolveImage(chosen.image);
        }

        const stored = await this.readOverride();
        const next: StartOverride = {
            ...stored,
            ...(chosen.envVars === undefined ? {} : { envVars: { ...chosen.envVars } }),
            ...(chosen.image === undefined ? {} : { image: chosen.image }),
            ...(chosen.instanceType === undefined ? {} : { instanceType: chosen.instanceType }),
        };
        // `startInFlight` is the base's coalescing marker: a start joined there
        // runs with what it was launched with, not this one.
        const busy = this.ctx.container?.running === true || this.startInFlight !== undefined;

        if (busy && (snapshot !== undefined || !sameStart({ ...this.lunoraDefaultSelection, ...stored }, { ...this.lunoraDefaultSelection, ...next }))) {
            throw new LunoraError(
                "CONFLICT",
                `container "${this.lunoraName}": start() on an instance that is already running with a different env, image or size (or a snapshot to restore) — the running container keeps its own. stop() it first (or destroy() it to also drop the override), then start again.`,
            );
        }

        if (chose || chosen.envVars !== undefined) {
            await this.ctx.storage.put(START_OVERRIDE_KEY, next);
            this.lunoraOverride = next;
        }
    }

    /**
     * Set `envVars` for the start about to happen: the persisted override when
     * there is one (the Secrets Store is not read), else the declared env plus
     * the resolved Secrets Store values.
     */
    private async applyStartEnv(): Promise<void> {
        const { envVars } = await this.readOverride();

        this.envVars = envVars === undefined ? { ...this.lunoraDeclaredEnv, ...(await this.resolveSecretsStoreEnv()) } : { ...envVars };
    }

    /**
     * Resolve the image reference and instance size for the start about to
     * happen (`durable_object` policy only): the persisted explicit choice, else
     * the definition default. A fresh boot with neither an image nor a snapshot
     * would be rejected by the runtime, so it fails here with the fix instead.
     */
    private async applyStartSelection(restoringSnapshot = false): Promise<void> {
        if (!this.lunoraDurableObjectScheduled) {
            return;
        }

        const selection = { ...this.lunoraDefaultSelection, ...(await this.readOverride()) };

        // A running container needs no image — e.g. one restored from a snapshot,
        // whose `fetch` / `exec` reach this through `startAndWaitForPorts`.
        if (selection.image === undefined && !restoringSnapshot && this.ctx.container?.running !== true) {
            throw new LunoraError(
                "BAD_REQUEST",
                `container "${this.lunoraName}": no image to start — pass start({ image }) or start({ snapshot }), or set a default \`image\` in lunora/containers.ts`,
            );
        }

        this.instance = selection.instanceType;
        this.image = selection.image === undefined ? undefined : this.resolveImage(selection.image);
    }

    /** Map an image name to the reference `ctx.container.start()` takes, via `ctx.container.images`. */
    private resolveImage(name: string): string {
        return resolveImageReference(this.ctx.container?.images ?? {}, name, this.lunoraName);
    }

    /**
     * Block until every `readyOn` probe responds with its expected status, or
     * throw once the readiness budget is spent. Probes run in parallel and hit
     * the container's TCP port directly (NOT `containerFetch`, which would
     * recurse back into the start path). No-op without `readyOn`.
     */
    private async awaitContainerReadiness(): Promise<void> {
        if (this.lunoraReadyOn.length === 0) {
            return;
        }

        const { container } = this.ctx;

        if (container === undefined) {
            return;
        }

        const deadline = Date.now() + READINESS_TIMEOUT_MS;

        await Promise.all(this.lunoraReadyOn.map(async (check) => this.awaitReadinessCheck(container, check, deadline)));
    }

    /** Poll one readiness probe until it returns its expected status or the shared deadline passes. */
    private async awaitReadinessCheck(
        container: NonNullable<DurableObjectContext["container"]>,
        check: ContainerReadinessCheck,
        deadline: number,
    ): Promise<void> {
        const port = check.port ?? this.lunoraDefaultPort;

        if (port === undefined) {
            throw new LunoraError(
                "INTERNAL",
                `container "${this.lunoraName}": readyOn check "${check.path}" has no port — set the check's \`port\` or the container \`defaultPort\`.`,
            );
        }

        const expectedStatus = check.status ?? 200;
        const path = check.path.startsWith("/") ? check.path : `/${check.path}`;
        const tcpPort = container.getTcpPort(port);

        for (;;) {
            // A container that accepts the TCP connection but never answers must not
            // hang this loop past the deadline — bound each attempt with an abort
            // signal, floored at one poll interval so the final attempt still gets a
            // fair window instead of an near-instant abort.
            const attemptTimeoutMs = Math.max(READINESS_POLL_INTERVAL_MS, deadline - Date.now());
            // Per-attempt deadline via `shared/abort-deadline.ts` (explicit
            // controller + timer, strongly held) rather than the weakly-held
            // `AbortSignal.timeout` — see its docstring. Disposed after every
            // attempt so a fast probe leaves no pending timer behind.
            const attemptDeadline = abortDeadline(
                undefined,
                attemptTimeoutMs,
                () => new DOMException(`readiness probe timed out after ${String(attemptTimeoutMs)}ms`, "TimeoutError"),
            );

            try {
                // eslint-disable-next-line no-await-in-loop -- sequential poll: each probe waits on the previous attempt before retrying.
                const response = await tcpPort.fetch(`http://container${path}`, { signal: attemptDeadline.signal });

                if (response.status === expectedStatus) {
                    return;
                }
            } catch {
                // Connection refused, app not up yet, or the attempt timed out — fall through and retry below.
            } finally {
                attemptDeadline.dispose();
            }

            if (Date.now() >= deadline) {
                throw new LunoraError(
                    "INTERNAL",
                    `container "${this.lunoraName}": readiness check "${check.path}" (port ${String(port)}) did not return ${String(expectedStatus)} within ${String(READINESS_TIMEOUT_MS)}ms`,
                );
            }

            // eslint-disable-next-line no-await-in-loop -- back-off between poll attempts is intentionally sequential.
            await new Promise((resolve) => {
                setTimeout(resolve, READINESS_POLL_INTERVAL_MS);
            });
        }
    }

    /**
     * Best-effort push of `envelope` into the root ShardDO's log buffer so it
     * also appears in the Studio Logs panel (the terminal already has it via
     * `emitContainerLifecycle`). Fire-and-forget and fully swallowed: a missing
     * `SHARD` binding, a missing admin token, or a fetch failure NEVER throws
     * out of a lifecycle hook — the `console` path stays the source of truth.
     */
    private surfaceInStudioLogs(envelope: ReturnType<typeof emitContainerLifecycle>): void {
        // Fire-and-forget. `reportContainerLifecycle` already swallows every
        // failure internally; the trailing `.catch` is belt-and-suspenders so a
        // rejected promise can never become an unhandled rejection out of a hook.
        reportContainerLifecycle(this.env, envelope, this.lunoraJurisdiction).catch(() => {});
    }

    /**
     * Per-instance correlation id: the Durable Object id, which Cloudflare also
     * injects into the container as `CLOUDFLARE_DURABLE_OBJECT_ID`. Read
     * defensively — the id shape varies and isn't worth crashing a hook over.
     */
    private instanceId(): string {
        try {
            const { id } = this.ctx as { id?: { toString: () => string } };

            return typeof id?.toString === "function" ? id.toString() : "unknown";
        } catch {
            return "unknown";
        }
    }
}

export { LunoraContainer };
// Re-exported so the generated `_generated/containers.ts` can surface it from the
// worker entry: the `Container` outbound-interception path (egress allow/deny
// lists, `interceptHttps`, runtime egress controls) routes container traffic
// through this WorkerEntrypoint, which the deployed worker must therefore export.
// Funneling it through `@lunora/container/do` keeps the app depending only on
// `@lunora/container`, never on `@cloudflare/containers` directly.
export { ContainerProxy } from "@cloudflare/containers";
// Custom outbound-interception handlers (cloudflare/containers#135). These let a
// subclass of `LunoraContainer` rewrite/route a container's egress in worker
// code (e.g. inject auth, mock an upstream, enforce a proxy). They're worker-side
// functions, so they don't fit the data-only `defineContainer` config — surface
// the upstream types/helper here so an advanced app can wire them on its own
// generated subclass without depending on `@cloudflare/containers` directly.
export type { OutboundHandler, OutboundHandlerContext, OutboundHandlerParams, OutboundHandlerParamsOf, OutboundHandlers } from "@cloudflare/containers";
export { outboundParams } from "@cloudflare/containers";
