/**
 * The `ctx.containers` action surface: typed handles over the `CONTAINER_*`
 * Durable Object namespace bindings the config layer reconciles.
 *
 * Deliberately structural (no `@cloudflare/containers` import): a Durable
 * Object namespace stub is all that is needed to route a request to a
 * container-enabled DO, so this module stays Node-safe and the test double
 * below can satisfy the exact same shape without a workerd runtime.
 */
import { LunoraError } from "@lunora/errors";

import { readCapped } from "../../../shared/read-capped";
import { SAMPLE_ERRORS_HEADER } from "../../../shared/sampling";
import { containerBindingName } from "./define-container";
import type { ContainerExecOptions, ContainerExecResult } from "./exec";
import { CONTAINER_EXEC_HEADER, execViaFetch, pathMatchesAnyDecoding } from "./exec";
import type { DurableObjectJurisdiction } from "./jurisdiction";
import { applyJurisdiction } from "./jurisdiction";
import type {
    ContainerBackupOptions,
    ContainerFileContent,
    ContainerFileOptions,
    ContainerMountRequest,
    ContainerSandboxControls,
    DirectoryBackupRecord,
    S3MountInspection,
    SandboxDirectoryEntry,
    SandboxFileStat,
} from "./sandbox-types";
import type { ContainerProcess, ContainerSpawnOptions, ContainerSpawnRequest, SpawnResult } from "./spawn";
import { toContainerProcess, toSpawnRequest } from "./spawn";
import type { ContainerTerminalOptions } from "./terminal";
import { openTerminal } from "./terminal";
import createTestDisk from "./test-files";
import type { ContainerRuntimeInstanceType, ContainerSnapshot } from "./types";

/**
 * Options for explicitly starting an instance (mirrors `@cloudflare/containers`).
 */
interface ContainerStartOptions {
    /** Override outbound internet access for this start. */
    enableInternet?: boolean;
    /** Override the container entrypoint. */
    entrypoint?: string[];

    /**
     * Per-instance environment. REPLACES the definition's `env`, `secrets` and
     * `secretsStore` (the Secrets Store is not read), so pass every variable the
     * container needs. It is persisted for the instance: every later start —
     * including the implicit restart a `fetch`/`exec` triggers after the
     * container slept, crashed or hit `hardTimeout` — uses it, until
     * `destroy()`. The override cannot change while the container is running
     * or still starting: a start whose `envVars` differ is rejected with
     * `CONFLICT` in either case, so `stop()` it (and let any start in flight
     * finish) first. So
     * `start({ envVars: {} })` is a sandbox without the declared credentials,
     * for as long as the instance exists.
     */
    envVars?: Record<string, string>;

    /**
     * The image to start (`schedulingPolicy: "durable_object"` only): a key of
     * the definition's `images`, or a Cloudflare-managed `"cloudflare/…"` image.
     * Persisted like `envVars`, so the implicit restart after a sleep boots the
     * same image. Mutually exclusive with `snapshot`.
     */
    image?: string;

    /**
     * The instance size (`schedulingPolicy: "durable_object"` only). Persisted
     * with `image`; defaults to the definition's `instanceType`, else `"lite"`.
     */
    instanceType?: ContainerRuntimeInstanceType;
    /** Metadata labels attached for metrics/observability. */
    labels?: Record<string, string>;

    /**
     * Restore a filesystem saved by `snapshot()` instead of starting from an
     * image (`schedulingPolicy: "durable_object"` only). Applies to this start
     * only — a later restart after a sleep boots the image again.
     */
    snapshot?: ContainerSnapshot;
}

/**
 * A container instance's runtime state, as returned by `getState()`. Structural — the platform adds fields over time.
 */
interface ContainerInstanceState {
    [key: string]: unknown;
    /** Process exit code, present once the instance has `stopped_with_code`. */
    exitCode?: number;
    /** Epoch-ms of the last state transition. */
    lastChange?: number;
    /** Lifecycle status. Widening union — Cloudflare adds values over time. */
    status?: "healthy" | "running" | "stopped" | "stopped_with_code" | "stopping";
}

/** What a handle needs from a Durable Object stub — `fetch` plus the optional lifecycle/egress RPCs the container DO exposes. */
interface ContainerStubLike {
    allowHost?: (hostname: string) => Promise<void>;
    denyHost?: (hostname: string) => Promise<void>;
    destroy?: () => Promise<void>;
    fetch: (input: Request) => Promise<Response>;
    getState?: () => Promise<ContainerInstanceState>;
    lunoraBackup?: (directory: string, options?: ContainerBackupOptions) => Promise<DirectoryBackupRecord>;
    lunoraDeleteBackup?: (backup: DirectoryBackupRecord) => Promise<void>;
    /** The container DO's exec entry (`LunoraContainer.lunoraExec`), the only way a request reaches `/__lunora/exec`. */
    lunoraExec?: (request: Request) => Promise<Response>;
    lunoraInspectMount?: (path: string) => Promise<S3MountInspection>;
    lunoraMkdir?: (path: string, options?: ContainerFileOptions & { recursive?: boolean }) => Promise<void>;
    lunoraMount?: (request: ContainerMountRequest) => Promise<void>;
    lunoraReadDirectory?: (path: string, options?: ContainerFileOptions) => Promise<SandboxDirectoryEntry[]>;
    lunoraReadFile?: (path: string, options?: ContainerFileOptions) => Promise<Response>;
    lunoraRemove?: (path: string, options?: ContainerFileOptions & { force?: boolean; recursive?: boolean }) => Promise<void>;
    lunoraRename?: (source: string, destination: string, options?: ContainerFileOptions) => Promise<void>;
    lunoraRestore?: (backup: DirectoryBackupRecord, options?: { directory?: string }) => Promise<void>;
    /** The container DO's snapshot entry (`LunoraContainer.lunoraSnapshot`). */
    lunoraSnapshot?: (options?: { name?: string }) => Promise<ContainerSnapshot>;
    /** The container DO's streaming-exec entry (`LunoraContainer.lunoraSpawn`). */
    lunoraSpawn?: (request: ContainerSpawnRequest) => Promise<SpawnResult>;
    lunoraStat?: (path: string, options?: ContainerFileOptions) => Promise<SandboxFileStat>;
    lunoraUnmount?: (path: string) => Promise<void>;
    lunoraWriteFile?: (path: string, content: ContainerFileContent, options?: ContainerFileOptions) => Promise<void>;
    removeAllowedHost?: (hostname: string) => Promise<void>;
    removeDeniedHost?: (hostname: string) => Promise<void>;
    renewActivityTimeout?: () => Promise<void>;
    setAllowedHosts?: (hosts: string[]) => Promise<void>;
    setDeniedHosts?: (hosts: string[]) => Promise<void>;
    start?: (options?: ContainerStartOptions) => Promise<void>;
    stop?: (signal?: number | string) => Promise<void>;
}

/**
 * What the client needs from a Durable Object namespace binding.
 */
interface ContainerNamespaceLike {
    get: (id: unknown) => ContainerStubLike;
    idFromName: (name: string) => unknown;

    /**
     * Derive a jurisdiction-restricted subnamespace. Optional because older
     * workers-types releases (and test doubles) may not expose it.
     */
    jurisdiction?: (jurisdiction: DurableObjectJurisdiction) => ContainerNamespaceLike;
}

/**
 * A handle on one container instance (one Durable Object).
 */
interface ContainerHandle {
    /**
     * Run a command inside the container and return its exit code and output.
     *
     * A container is an HTTP server, so there is no platform-level exec to call:
     * the command is POSTed to `/__lunora/exec` and the container app
     * serves that route. What this method adds over hand-rolling that fetch is
     * the **contract** — a pinned path, a typed request and response, and the
     * distinction between "the command failed" (a `code`) and "the command could
     * not be run" (a throw). Before it existed every caller invented its own
     * `/exec` convention and read the raw body back as if it were output, which
     * silently turned a runner's 500 into a successful-looking result.
     *
     * The container side must accept `{ args, command, cwd, env, timeoutMs }`
     * and answer `{ code, stdout, stderr }` as JSON.
     */
    exec: (command: string, options?: ContainerExecOptions) => Promise<ContainerExecResult>;

    /**
     * Send an HTTP (or WebSocket-upgrade) request to the container. A path
     * string (`"/transcode"`) is resolved against a synthetic origin; a full
     * `Request`/URL passes through unchanged.
     */
    fetch: (input: Request | string, init?: RequestInit) => Promise<Response>;

    /**
     * Return a handle that routes every request to `targetPort` on the
     * container instead of the definition's `defaultPort` — for multi-port
     * containers (declare the ports in `requiredPorts`). Sets the
     * `cf-container-target-port` header the way `@cloudflare/containers`'
     * `switchPort` does, so it composes with `.get()`, `.any()`, and `.pool()`:
     * `ctx.containers.app.get("u1").port(9090).fetch("/admin")`.
     */
    port: (targetPort: number) => ContainerHandle;
}

/**
 * A handle on a *named* instance (from `.get(name)`) — `fetch` plus explicit
 * lifecycle control. The per-entity pattern (a sandbox per user, a room per
 * game, a job runner per id) often needs to tear down or inspect the instance
 * rather than wait for `sleepAfter`, so these wrap the container DO's
 * `start`/`stop`/`destroy`/`getState`.
 */
interface ContainerInstanceHandle extends ContainerHandle {
    /** Stop and discard the instance (its ephemeral disk is lost). */
    destroy: () => Promise<void>;

    /**
     * Adjust this instance's egress allow/deny lists at runtime — the dynamic
     * counterpart to the static `allowedHosts`/`deniedHosts` config. Useful for
     * per-tenant egress policy. Requires the worker to export `ContainerProxy`
     * (codegen re-exports it from the generated container file whenever any
     * container is defined, so the runtime controls always work).
     */
    egress: ContainerEgressControls;
    /** Read the instance's current runtime state. */
    getState: () => Promise<ContainerInstanceState>;

    /**
     * Reset the instance's `sleepAfter` idle timer. The platform renews it on
     * each proxied request, and because `@lunora/container` proxies WebSocket
     * frames through the Durable Object, message traffic on an open socket
     * renews it too (the WebSocket-keepalive gap of cloudflare/containers#147 is
     * closed in the bundled base). This manual control is the escape hatch for
     * keeping a container awake during activity that is neither an HTTP request
     * nor a WS message — e.g. a long out-of-band job running inside it.
     */
    renewActivityTimeout: () => Promise<void>;

    /**
     * Save the running container's filesystem and return a handle to restore it
     * with `start({ snapshot })` — here or in another instance of the same
     * container (`schedulingPolicy: "durable_object"` only; Cloudflare beta).
     * Memory and processes are not captured.
     */
    snapshot: (options?: { name?: string }) => Promise<ContainerSnapshot>;

    /**
     * Start a process and stream it, rather than buffer it the way `exec`
     * does: its stdout/stderr arrive as streams, `stdin` can be piped, and the
     * process can be killed or (under `pty`) resized while it runs. Needs the
     * runtime's native exec; the container is started first when it is not
     * running, and kept awake until the process exits.
     */
    spawn: (command: string, options?: ContainerSpawnOptions) => Promise<ContainerProcess>;
    /** Explicitly start the instance, optionally with per-instance env/entrypoint. */
    start: (options?: ContainerStartOptions) => Promise<void>;
    /** Stop the instance (optionally with a signal); it can start again on the next request. */
    stop: (signal?: number | string) => Promise<void>;

    /**
     * Answer a WebSocket upgrade `request` with a browser terminal: a shell
     * (default `sh`) on a PTY, bridged to the socket. Binary frames are
     * keystrokes, a text frame `{"cols":n,"rows":n}` resizes, and the socket
     * closes when the shell exits. Authenticate the request first — whoever
     * holds the socket has a shell in the container. Call it from a Worker
     * route (see {@link getContainer}) and return the response as-is.
     */
    terminal: (request: Request, options?: ContainerTerminalOptions) => Promise<Response>;
}

/**
 * A named instance of a `defineContainer({ sandbox: true })` container: the
 * {@link ContainerInstanceHandle} plus the Sandbox SDK helpers — structured
 * file operations, directory backups to R2 and S3-compatible bucket mounts.
 */
interface SandboxContainerInstanceHandle extends ContainerInstanceHandle, ContainerSandboxControls {}

/**
 * Runtime egress-firewall controls for a named instance (`handle.egress.*`).
 * Each maps to the corresponding `@cloudflare/containers` `Container` RPC, so
 * an app can tighten or relax a single instance's allowed/denied hosts after
 * start without redeploying.
 */
interface ContainerEgressControls {
    /** Add one hostname (or glob) to the allow-list. */
    allow: (hostname: string) => Promise<void>;
    /** Add one hostname (or glob) to the deny-list. */
    deny: (hostname: string) => Promise<void>;
    /** Remove one hostname from the allow-list. */
    removeAllowed: (hostname: string) => Promise<void>;
    /** Remove one hostname from the deny-list. */
    removeDenied: (hostname: string) => Promise<void>;
    /** Replace the entire allow-list. */
    setAllowed: (hosts: ReadonlyArray<string>) => Promise<void>;
    /** Replace the entire deny-list. */
    setDenied: (hosts: ReadonlyArray<string>) => Promise<void>;
}

/**
 * The per-definition accessor exposed as `ctx.containers.<exportName>`.
 */
interface ContainerAccessor {
    /**
     * A random instance from a fixed pool of `count` (defaults to the
     * definition's `maxInstances`, else 3 — mirroring `getRandom` from
     * `@cloudflare/containers`). For stateless, interchangeable workloads.
     *
     * Like `.get()`, a path/URL-string fetch transparently retries the
     * cold-start "instance is provisioning" transients (cloudflare/containers#45,
     * #139); pass {@link InstanceRetryOptions} to tune or disable it.
     */
    any: (count?: number, options?: InstanceRetryOptions) => ContainerHandle;

    /**
     * The instance for `name` — one container per entity (user, room, job…),
     * with lifecycle control.
     *
     * A path/URL-string fetch transparently retries the platform's cold-start
     * transients — "there is no Container instance available" / "container is
     * not listening" while an instance is still provisioning
     * (cloudflare/containers#45, #139) — on the *same* instance with backoff,
     * since the request never reached the app. Pass {@link InstanceRetryOptions}
     * to tune attempts/backoff or disable it (`{ attempts: 1 }`). A pre-built
     * `Request` (possibly a one-shot stream body) is sent once, never retried.
     */
    get: (name: string, options?: InstanceRetryOptions) => ContainerInstanceHandle;

    /**
     * A resilient handle over the pool: each `fetch` picks a random instance and,
     * on a thrown error or a retryable response (5xx by default), retries on a
     * freshly-picked instance with exponential backoff. Until Cloudflare ships
     * native autoscaling + health-aware routing this is the recommended way to
     * call a stateless container pool — it rides over a single cold/unhealthy
     * instance instead of failing the whole request.
     *
     * Because a retry re-issues the request, pass a **replayable** body — a path
     * string plus an `init.body` string/`ArrayBuffer` (re-created each attempt).
     * A pre-built `Request` carrying a stream body can only be sent once, so it
     * is not retry-safe here; use `.get()`/`.any()` for those.
     */
    pool: (options?: PoolOptions) => ContainerHandle;
}

/** `ctx.containers.<name>` for a `defineContainer({ sandbox: true })` container: `.get()` adds the sandbox helpers. */
interface SandboxContainerAccessor extends ContainerAccessor {
    get: (name: string, options?: InstanceRetryOptions) => SandboxContainerInstanceHandle;
}

/**
 * Tuning for a pooled, retrying container handle. See {@link ContainerAccessor.pool}.
 */
interface PoolOptions {
    /** Total attempts before giving up (each on a freshly-picked instance). Default 3. */
    attempts?: number;
    /** Base backoff in ms between attempts; doubles each retry (0 disables the wait). Default 100. */
    backoffMs?: number;

    /**
     * Upper bound on a single backoff sleep, in ms. The doubling delay is clamped
     * to this ceiling so a large `attempts` count can't produce an unboundedly
     * long wait. Default {@link DEFAULT_MAX_BACKOFF_MS} (30s).
     */
    maxBackoffMs?: number;

    /**
     * Whether a *returned* response should be retried on another instance.
     * Defaults to retrying any `5xx`. A thrown error (network/start failure) is
     * always retried regardless of this predicate.
     *
     * Applies to `fetch` only. `exec` retries on the cold-start transients
     * alone, because its caller never chose the request and a command that
     * already ran must not be re-run just because the runner failed afterwards.
     */
    retryOn?: (response: Response) => boolean;
    /** Pool size to spread picks across. Defaults to the definition's `maxInstances`, else 3. */
    size?: number;
}

/**
 * Tuning for the cold-start retry on a `.get()`/`.any()` handle. The retry fires
 * only on the platform's provisioning transients (no-instance / not-listening /
 * rate-limited — see {@link isColdStartTransient}), which is why it's safe by
 * default: those responses mean the request never reached the container.
 */
interface InstanceRetryOptions {
    /**
     * Total attempts on a cold-start transient before the last outcome is
     * surfaced as-is. `1` disables the retry. Default
     * {@link DEFAULT_COLD_START_ATTEMPTS}.
     */
    attempts?: number;
    /** Base backoff in ms between attempts; doubles each retry (0 disables the wait). Default {@link DEFAULT_COLD_START_BACKOFF_MS}. */
    backoffMs?: number;
    /** Upper bound on a single backoff sleep, in ms. Default {@link DEFAULT_MAX_BACKOFF_MS} (30s). */
    maxBackoffMs?: number;
}

/**
 * Wiring info for one definition, emitted by codegen into the generated DO.
 */
interface ContainerBindingSpec {
    /** Durable Object binding name, e.g. `CONTAINER_TRANSCODER`. */
    binding: string;
    /** The `lunora/containers.ts` export name, e.g. `transcoder`. */
    exportName: string;
    /** Pool size default for `.any()`. */
    maxInstances?: number;
}

/**
 * Mirror of `getRandom`'s default pool size in `@cloudflare/containers`, used
 * when a definition declares no `maxInstances`.
 */
const DEFAULT_POOL_SIZE = 3;

/**
 * Default ceiling for a single pool-retry backoff sleep. Caps the exponential
 * doubling so a large `attempts` count can't yield an unboundedly long wait.
 */
const DEFAULT_MAX_BACKOFF_MS = 30_000;

/** Default attempts for the `.get()`/`.any()` cold-start retry (1 = disabled). */
const DEFAULT_COLD_START_ATTEMPTS = 3;

/**
 * Default base backoff for the cold-start retry. Larger than the pool default
 * because the wait is for an instance to *provision*, which is slower than the
 * load-balancing re-pick a pool retry does.
 */
const DEFAULT_COLD_START_BACKOFF_MS = 500;

/** The header `@cloudflare/containers`' `switchPort` sets to target a non-default container port. */
const TARGET_PORT_HEADER = "cf-container-target-port";

/**
 * First path segment reserved for framework routes on the container — today
 * just the exec contract's `CONTAINER_EXEC_PATH`.
 */
const RESERVED_PATH_SEGMENT = "__lunora";

/** A path segment without its `;params` suffix (`__lunora;x` → `__lunora`). */
const withoutSegmentParams = (segment: string): string => {
    const semicolon = segment.indexOf(";");

    return semicolon === -1 ? segment : segment.slice(0, semicolon);
};

/**
 * The leading path segment of `pathname` as a router would match it: empty
 * segments skipped, `;params` dropped (servlet-style routers strip them before
 * matching) and letter case folded (Express and most Node routers match
 * case-insensitively by default). `"//__LUNORA;x//exec"` → `"__lunora"`.
 */
const firstSegment = (pathname: string): string => {
    const segment = pathname.split("/").find((part) => part !== "") ?? "";

    return withoutSegmentParams(segment).toLowerCase();
};

/**
 * Refuse a caller-supplied `fetch` into the reserved namespace.
 *
 * `handle.exec` owns those routes and reaches them through the *inner* fetch,
 * so a `fetch` aimed there is either a mistake or an end-run: `@lunora/agent`
 * gates `op: "exec"` behind human approval, and a model that reaches the same
 * route as `op: "fetch"` runs a command unattended. Guarding here rather than
 * in the gate is what makes that total — this is the last place that sees the
 * request before the container does, and it compares the same resolved
 * pathname the container's own router will, including every percent-decoded
 * spelling (routers unescape before matching, and a proxy chain may unescape
 * more than once), in any letter case and with `;params` removed. The container
 * Durable Object refuses the namespace on its HTTP entry points too, so a
 * spelling this misses still does not reach the route.
 */
const assertPathNotReserved = (input: Request | string, label: string): void => {
    // Resolved exactly the way `toRequest` resolves it, or the guard reads a
    // different path than the one that gets sent: `new URL("/\\x", base)` sees
    // the leading `/\` as an authority and yields `/x`, while the concatenation
    // `toRequest` does yields `//\x` → `//x`.
    const raw = typeof input === "string" ? input : input.url;
    const url = URL.parse(raw.startsWith("/") ? `http://container${raw}` : raw);

    if (url === null) {
        // Not a URL `toRequest` can build either — it will reject this input on
        // its own terms, and an unparseable path reaches no route.
        return;
    }

    if (pathMatchesAnyDecoding(url.pathname, (form) => firstSegment(form) === RESERVED_PATH_SEGMENT)) {
        throw new LunoraError(
            "BAD_REQUEST",
            `${label}: \`/${RESERVED_PATH_SEGMENT}/*\` is reserved for Lunora's own container routes and cannot be reached with \`fetch\`. ` +
                `Use \`exec\` to run a command.`,
        );
    }
};

/**
 * A caller's `fetch` arguments with the exec mark removed, so only `exec`
 * itself can present it to the container Durable Object.
 */
const withoutExecMark = (input: Request | string, init?: RequestInit): [Request | string, RequestInit | undefined] => {
    if (typeof input !== "string") {
        const request = new Request(input, init);

        request.headers.delete(CONTAINER_EXEC_HEADER);

        return [request, undefined];
    }

    if (init?.headers === undefined) {
        return [input, init];
    }

    const headers = new Headers(init.headers);

    headers.delete(CONTAINER_EXEC_HEADER);

    return [input, { ...init, headers }];
};

/**
 * The dispatch's telemetry context, carried onto every outbound container
 * request. One object rather than two positionals threaded through six
 * helpers — they always travel together, and a helper that forwarded one but
 * not the other would be a silent hole (`.port()` re-binds, pools re-pick).
 */
interface OutboundTraceContext {
    /**
     * The runtime's tail-bias toggle. Absent means no verdict was propagated,
     * and the header is then omitted so the container stays on its own
     * configuration rather than being told "off".
     */
    sampleErrors?: boolean;
    /** The dispatch's W3C `traceparent`. */
    traceparent?: string;
}

const toRequest = (input: Request | string, init?: RequestInit, port?: number, trace?: OutboundTraceContext): Request => {
    const request = typeof input === "string" && input.startsWith("/") ? new Request(`http://container${input}`, init) : new Request(input, init);

    if (port !== undefined) {
        request.headers.set(TARGET_PORT_HEADER, String(port));
    }

    if (trace?.traceparent !== undefined) {
        // Propagate the Worker RPC's W3C trace context so the container's own OTLP
        // spans (via `@lunora/container/otel`) stitch under the same trace.
        request.headers.set("traceparent", trace.traceparent);
    }

    if (trace?.sampleErrors !== undefined) {
        // The tail-bias half of the same verdict. Without it the container can
        // only fall back to its own env and agree with the worker by
        // coincidence; with it, all three tiers are told the same thing.
        request.headers.set(SAMPLE_ERRORS_HEADER, trace.sampleErrors ? "1" : "0");
    }

    return request;
};

const sleep = async (ms: number): Promise<void> => {
    if (ms <= 0) {
        return;
    }

    await new Promise((resolve) => {
        setTimeout(resolve, ms);
    });
};

/**
 * Thrown-error shapes the platform raises while an instance is still coming up:
 * "There is no Container instance…", "the container is not listening", a
 * rate-limited start, or a "try again later". Always safe to retry — the request
 * never reached the app.
 */
const COLD_START_ERROR_PATTERN = /no container instance|not listening|try again later|rate.?limit|provision/i;

/** Body sentinels `@cloudflare/containers` returns (as 503/500) for the same cold-start transients. */
const COLD_START_NO_INSTANCE_BODY = "no Container instance available";
const COLD_START_START_FAILURE_BODY = "Failed to start container:";

/**
 * Bytes of a 500/503 body we scan for a cold-start sentinel. The platform's
 * provisioning errors are short, fixed strings that lead the body, so a small
 * prefix is enough — and capping the read keeps a large or streaming *app* error
 * (which we never match and pass straight through) from stalling the retry path
 * or buffering megabytes just to decide not to retry.
 */
const COLD_START_SENTINEL_SCAN_BYTES = 1024;

/**
 * Read at most {@link COLD_START_SENTINEL_SCAN_BYTES} of a response body off a
 * clone, so the caller's `response` stays untouched.
 */
const readBodyPrefix = async (response: Response): Promise<string> => {
    const body = await readCapped(response.clone().body, COLD_START_SENTINEL_SCAN_BYTES);

    return body.text;
};

/** True when a thrown error is one of the platform's cold-start/provisioning transients. */
const isColdStartError = (error: unknown): boolean => error instanceof Error && COLD_START_ERROR_PATTERN.test(error.message);

/**
 * True when a *returned* response is a cold-start transient the base class
 * surfaced instead of throwing: a `429` (rate-limited start) or a `503`/`500`
 * whose body carries the no-instance / start-failure sentinel. Only a bounded
 * prefix is read off a clone, so the caller still gets an untouched response and
 * a large/streaming app error never has to be drained. A plain app `5xx` (no
 * sentinel) is left alone — this is not a blanket 5xx retry.
 */
const isColdStartTransient = async (response: Response): Promise<boolean> => {
    if (response.status === 429) {
        return true;
    }

    if (response.status !== 500 && response.status !== 503) {
        return false;
    }

    try {
        const body = await readBodyPrefix(response);

        return body.includes(COLD_START_NO_INSTANCE_BODY) || body.startsWith(COLD_START_START_FAILURE_BODY);
    } catch {
        // An unreadable/streaming body can't carry the sentinel we match — treat
        // it as a real (non-transient) response rather than retrying blindly.
        return false;
    }
};

/** Error-message prefix naming the accessor a handle came from. */
const handleLabel = (spec: ContainerBindingSpec): string => `ctx.containers.${spec.exportName}`;

/**
 * Wrap a per-attempt `send` with the cold-start retry: rebuild the request each
 * attempt and, on a provisioning transient (thrown {@link isColdStartError} or a
 * {@link isColdStartTransient} response), back off and try the *same* instance
 * again. A retry must re-issue the request, so it only kicks in for a replayable
 * path/URL-string input — a pre-built `Request` (possibly a one-shot stream
 * body) is sent exactly once. `.port()` re-binds the same `send`, so multi-port
 * routing composes with the retry uniformly.
 */
const coldStartRetryingHandle = (
    send: (request: Request, signal: AbortSignal | null | undefined) => Promise<Response>,
    label: string,
    options: InstanceRetryOptions = {},
    port?: number,
    trace?: OutboundTraceContext,
): ContainerHandle => {
    const attempts = Math.max(1, options.attempts ?? DEFAULT_COLD_START_ATTEMPTS);
    const baseBackoff = options.backoffMs ?? DEFAULT_COLD_START_BACKOFF_MS;
    const maxBackoff = options.maxBackoffMs ?? DEFAULT_MAX_BACKOFF_MS;

    const fetchWithRetry: ContainerHandle["fetch"] = async (input, init) => {
        // Only a string input can be re-issued safely; a pre-built Request
        // may carry a body that can be consumed only once.
        const totalAttempts = typeof input === "string" ? attempts : 1;
        let lastError: unknown;

        for (let attempt = 0; attempt < totalAttempts; attempt += 1) {
            const isLastAttempt = attempt === totalAttempts - 1;

            if (attempt > 0) {
                // eslint-disable-next-line no-await-in-loop -- sequential retry with backoff between attempts
                await sleep(Math.min(baseBackoff * 2 ** (attempt - 1), maxBackoff));
            }

            try {
                // eslint-disable-next-line no-await-in-loop -- attempts are inherently sequential
                const response = await send(toRequest(input, init, port, trace), init?.signal);

                // eslint-disable-next-line no-await-in-loop -- the cold-start check peeks the body
                if (isLastAttempt || !(await isColdStartTransient(response))) {
                    return response;
                }
            } catch (error: unknown) {
                lastError = error;

                // A non-transient throw (or the final attempt) propagates immediately.
                if (isLastAttempt || !isColdStartError(error)) {
                    throw error;
                }
            }
        }

        // Unreachable in practice (every iteration returns or throws), but
        // keeps the control flow total for the type checker.
        throw lastError instanceof Error ? lastError : new Error("ctx.containers: cold-start retry exhausted");
    };

    return {
        // Built over this handle's own `fetch`, so exec inherits the cold-start
        // retry and `.port()` routing rather than re-deriving them — and over
        // the *inner* one, since exec is what the reserved namespace is for.
        exec: execViaFetch(fetchWithRetry, label),
        // `async` so a refusal surfaces as a rejected promise, like every other
        // failure on this handle, rather than throwing synchronously past a
        // caller that only awaits.
        fetch: async (input, init) => {
            assertPathNotReserved(input, label);

            return fetchWithRetry(...withoutExecMark(input, init));
        },
        port: (targetPort) => coldStartRetryingHandle(send, label, options, targetPort, trace),
    };
};

/** `pending`, or a rejection with `signal`'s reason as soon as it aborts. */
const raceAbort = async <T>(pending: Promise<T>, signal: AbortSignal): Promise<T> => {
    if (signal.aborted) {
        // The call is already in flight; keep its eventual rejection from going unhandled.
        pending.catch(() => undefined);

        throw signal.reason;
    }

    // Aborted in `finally` to detach the listener once the race is settled.
    const detach = new AbortController();
    const aborted = new Promise<never>((_resolve, reject) => {
        signal.addEventListener(
            "abort",
            () => {
                reject(signal.reason as Error);
            },
            { once: true, signal: detach.signal },
        );
    });

    try {
        return await Promise.race([pending, aborted]);
    } finally {
        detach.abort();
        pending.catch(() => undefined);
    }
};

/**
 * Deliver one request to a container DO stub. An `exec` request (carrying the
 * in-worker {@link CONTAINER_EXEC_HEADER} mark, which every caller `fetch` has
 * stripped) goes through the DO's `lunoraExec` RPC with the mark removed;
 * everything else through `fetch`, whose entry refuses `/__lunora/*`. An RPC
 * is only callable by code holding the binding, so nothing in a request —
 * header, path, or an inbound request forwarded as-is — can reach the exec
 * route through `fetch`.
 */
const sendToStub = async (stub: ContainerStubLike, request: Request, signal: AbortSignal | null | undefined): Promise<Response> => {
    if (!request.headers.has(CONTAINER_EXEC_HEADER)) {
        return stub.fetch(request);
    }

    if (typeof stub.lunoraExec !== "function") {
        throw new TypeError("ctx.containers: this container DO does not expose lunoraExec() — is @lunora/container/do up to date?");
    }

    request.headers.delete(CONTAINER_EXEC_HEADER);

    // An RPC argument cannot carry an AbortSignal — workerd rejects the call
    // with "AbortSignal serialization is not enabled" — so the request crosses
    // without one and the deadline is enforced here, by racing the call.
    // ponytail: a timed-out RPC is abandoned, not cancelled — the DO keeps
    // proxying until the container answers. The runner is told `timeoutMs` in
    // the body and is expected to stop the command itself.
    //
    // `signal` is the caller's own, passed alongside: a Request built from
    // `init.signal` only FOLLOWS it (through a weak reference in undici), so
    // `request.signal` is not a deadline anything should depend on.
    //
    // Rebuilt from its parts, not `new Request(request)`, which would inherit
    // the signal. The exec body is a small JSON document, so buffering it is fine.
    const call = stub.lunoraExec(new Request(request.url, { body: await request.text(), headers: request.headers, method: request.method }));

    return signal ? raceAbort(call, signal) : call;
};

const handleFor = (
    namespace: ContainerNamespaceLike,
    instanceName: string,
    label: string,
    options?: InstanceRetryOptions,
    trace?: OutboundTraceContext,
): ContainerHandle =>
    coldStartRetryingHandle(
        async (request, signal) => sendToStub(namespace.get(namespace.idFromName(instanceName)), request, signal),
        label,
        options,
        undefined,
        trace,
    );

/** Lifecycle/egress RPCs `instanceHandleFor` forwards to the container DO stub. */
type ContainerStubMethod = keyof Omit<ContainerStubLike, "fetch" | "lunoraExec">;

/** The RPCs only `LunoraSandboxContainer` (a `sandbox: true` container) exposes. */
const SANDBOX_METHODS: ReadonlySet<ContainerStubMethod> = new Set([
    "lunoraBackup",
    "lunoraDeleteBackup",
    "lunoraInspectMount",
    "lunoraMkdir",
    "lunoraMount",
    "lunoraReadDirectory",
    "lunoraReadFile",
    "lunoraRemove",
    "lunoraRename",
    "lunoraRestore",
    "lunoraStat",
    "lunoraUnmount",
    "lunoraWriteFile",
]);

/** Invoke an optional lifecycle/egress RPC on a stub, with a directed error if the runtime doesn't expose it. */
const lifecycleCall = async <Result>(stub: ContainerStubLike, method: ContainerStubMethod, binding: string, ...args: unknown[]): Promise<Result> => {
    const rpc = stub[method];

    if (typeof rpc !== "function") {
        throw SANDBOX_METHODS.has(method)
            ? new LunoraError(
                  "BAD_REQUEST",
                  `ctx.containers: the "${binding}" container DO does not expose ${method}() — sandbox helpers need \`sandbox: true\` in its defineContainer() definition`,
              )
            : new TypeError(`ctx.containers: the "${binding}" container DO does not expose ${method}() — is @lunora/container/do up to date?`);
    }

    return (rpc as (...args: unknown[]) => Promise<Result>)(...args);
};

/** The sandbox helpers on a named instance, each one RPC on the container DO. */
const sandboxControlsFor = (stub: () => ContainerStubLike, binding: string): ContainerSandboxControls => {
    return {
        backup: async (directory, options) => lifecycleCall(stub(), "lunoraBackup", binding, directory, options),
        deleteBackup: async (backup) => lifecycleCall(stub(), "lunoraDeleteBackup", binding, backup),
        files: {
            mkdir: async (path, options) => lifecycleCall(stub(), "lunoraMkdir", binding, path, options),
            readDirectory: async (path, options) => lifecycleCall(stub(), "lunoraReadDirectory", binding, path, options),
            readFile: async (path, options) => lifecycleCall(stub(), "lunoraReadFile", binding, path, options),
            remove: async (path, options) => lifecycleCall(stub(), "lunoraRemove", binding, path, options),
            rename: async (source, destination, options) => lifecycleCall(stub(), "lunoraRename", binding, source, destination, options),
            stat: async (path, options) => lifecycleCall(stub(), "lunoraStat", binding, path, options),
            writeFile: async (path, content, options) => lifecycleCall(stub(), "lunoraWriteFile", binding, path, content, options),
        },
        inspectMount: async (path) => lifecycleCall(stub(), "lunoraInspectMount", binding, path),
        mount: async (request) => lifecycleCall(stub(), "lunoraMount", binding, request),
        restore: async (backup, options) => lifecycleCall(stub(), "lunoraRestore", binding, backup, options),
        unmount: async (path) => lifecycleCall(stub(), "lunoraUnmount", binding, path),
    };
};

/**
 * The runtime egress controls for a named instance, each mapping a `handle.egress.*`
 * method to its `@cloudflare/containers` `Container` RPC. Re-derives the stub per
 * call (DO stubs are cheap and shouldn't be cached across the await boundary).
 */
const egressControlsFor = (stub: () => ContainerStubLike, binding: string): ContainerEgressControls => {
    return {
        allow: async (hostname) => lifecycleCall(stub(), "allowHost", binding, hostname),
        deny: async (hostname) => lifecycleCall(stub(), "denyHost", binding, hostname),
        removeAllowed: async (hostname) => lifecycleCall(stub(), "removeAllowedHost", binding, hostname),
        removeDenied: async (hostname) => lifecycleCall(stub(), "removeDeniedHost", binding, hostname),
        setAllowed: async (hosts) => lifecycleCall(stub(), "setAllowedHosts", binding, [...hosts]),
        setDenied: async (hosts) => lifecycleCall(stub(), "setDeniedHosts", binding, [...hosts]),
    };
};

/**
 * A named-instance handle: `fetch`/`.port()` plus the container DO's
 * lifecycle, egress, spawn and sandbox RPCs. The sandbox helpers are always
 * wired; their types appear only on a `sandbox: true` container's accessor,
 * and the DO of any other container answers them with a directed error.
 */
const instanceHandleFor = (
    namespace: ContainerNamespaceLike,
    spec: ContainerBindingSpec,
    instanceName: string,
    options?: InstanceRetryOptions,
    trace?: OutboundTraceContext,
): SandboxContainerInstanceHandle => {
    const stub = (): ContainerStubLike => namespace.get(namespace.idFromName(instanceName));
    const spawn: ContainerInstanceHandle["spawn"] = async (command, spawnOptions = {}) =>
        toContainerProcess(await lifecycleCall<SpawnResult>(stub(), "lunoraSpawn", spec.binding, toSpawnRequest(command, spawnOptions)), spawnOptions.signal);

    return {
        ...coldStartRetryingHandle(async (request, signal) => sendToStub(stub(), request, signal), handleLabel(spec), options, undefined, trace),
        ...sandboxControlsFor(stub, spec.binding),
        destroy: async () => lifecycleCall(stub(), "destroy", spec.binding),
        egress: egressControlsFor(stub, spec.binding),
        getState: async () => lifecycleCall(stub(), "getState", spec.binding),
        renewActivityTimeout: async () => lifecycleCall(stub(), "renewActivityTimeout", spec.binding),
        snapshot: async (snapshotOptions) => lifecycleCall(stub(), "lunoraSnapshot", spec.binding, snapshotOptions),
        spawn,
        start: async (startOptions) => lifecycleCall(stub(), "start", spec.binding, startOptions),
        stop: async (signal) => lifecycleCall(stub(), "stop", spec.binding, signal),
        terminal: async (request, terminalOptions) => openTerminal(spawn, request, terminalOptions),
    };
};

/**
 * Prefix of the instance names `.any()` / `.pool()` pick. Reserved, so a
 * `.get(name)` for an entity can never land on a pool member's Durable Object
 * and share its disk or lifecycle — `.get("pool-0")` used to BE the pool's
 * first instance, and its `destroy()` stopped a pool member.
 *
 * The pool keeps the `pool-N` names rather than moving to a new prefix: the
 * names are Durable Object ids, and renaming them would start a second set of
 * instances while the warm old ones still count against `max_instances`
 * until they sleep — a deploy that could leave no capacity at all.
 */
const POOL_INSTANCE_PREFIX = "pool-";

/** A random pool-instance name in `[0, size)`. */
const randomPoolName = (size: number): string =>
    // eslint-disable-next-line sonarjs/pseudo-random -- load-balancing pick across interchangeable instances, not a security decision
    `${POOL_INSTANCE_PREFIX}${String(Math.floor(Math.random() * size))}`;

/** Refuse a `.get(name)` into the pool's reserved instance names. */
const assertInstanceNameNotReserved = (name: string, spec: ContainerBindingSpec): void => {
    if (name.startsWith(POOL_INSTANCE_PREFIX)) {
        throw new LunoraError(
            "BAD_REQUEST",
            `${handleLabel(spec)}.get(${JSON.stringify(name)}): the "${POOL_INSTANCE_PREFIX}" prefix is reserved for the instances .any()/.pool() pick, so this name would share a container (disk, lifecycle) with a pool member. Pick a name that does not start with "${POOL_INSTANCE_PREFIX}".`,
        );
    }
};

/** Default retry predicate: a server error (5xx) is worth another instance. */
const retryOnServerError = (response: Response): boolean => response.status >= 500;

/**
 * A pooled handle: each fetch picks a random instance, and on a thrown error or
 * a retryable response retries on a freshly-picked instance with exponential
 * backoff. Pure over the namespace, so it's testable with a fake. The final
 * attempt's outcome (response or thrown error) is returned/propagated as-is.
 */
const poolHandleFor = (
    namespace: ContainerNamespaceLike,
    spec: ContainerBindingSpec,
    options: PoolOptions = {},
    port?: number,
    trace?: OutboundTraceContext,
): ContainerHandle => {
    const size = options.size ?? spec.maxInstances ?? DEFAULT_POOL_SIZE;
    const attempts = Math.max(1, options.attempts ?? 3);
    const baseBackoff = options.backoffMs ?? 100;
    const maxBackoff = options.maxBackoffMs ?? DEFAULT_MAX_BACKOFF_MS;
    const poolLabel = `${handleLabel(spec)}.pool()`;
    const retryingFetch =
        (shouldRetry: (response: Response) => boolean | Promise<boolean>, shouldRetryError: (error: unknown) => boolean): ContainerHandle["fetch"] =>
        async (input, init) => {
            // Only a string input can be re-issued safely; a pre-built Request
            // may carry a body that's consumed on the first send, so re-building
            // it on a retry throws "Body has already been used". Mirror
            // `coldStartRetryingHandle` and send such inputs exactly once.
            const totalAttempts = typeof input === "string" ? attempts : 1;
            let lastError: unknown;

            for (let attempt = 0; attempt < totalAttempts; attempt += 1) {
                if (attempt > 0) {
                    // Clamp the doubling delay to the ceiling so a high `attempts`
                    // value can't produce an unboundedly long sleep.
                    // eslint-disable-next-line no-await-in-loop -- sequential retry with backoff between attempts
                    await sleep(Math.min(baseBackoff * 2 ** (attempt - 1), maxBackoff));
                }

                const request = toRequest(input, init, port, trace);

                try {
                    // eslint-disable-next-line no-await-in-loop -- attempts are inherently sequential
                    const response = await sendToStub(namespace.get(namespace.idFromName(randomPoolName(size))), request, init?.signal);

                    // eslint-disable-next-line no-await-in-loop -- the cold-start predicate peeks the body
                    if (attempt === totalAttempts - 1 || !(await shouldRetry(response))) {
                        return response;
                    }
                } catch (error: unknown) {
                    lastError = error;

                    // The throw path needs the same narrowing as the response
                    // path, or the exec guarantee below is only half true: a
                    // container that ran the command and *then* threw (isolate
                    // OOM, "Network connection lost", a DO reset) would have it
                    // re-run on two more instances. It also lets a fired
                    // deadline out immediately instead of being swallowed and
                    // slept on.
                    if (!shouldRetryError(error)) {
                        throw error;
                    }
                }
            }

            // Exhausted attempts after a thrown error on the last try.
            throw lastError instanceof Error ? lastError : new Error(`ctx.containers.${spec.exportName}.pool(): all ${String(totalAttempts)} attempts failed`);
        };

    // A pooled `fetch` keeps the blanket retry on both arms: its caller chose
    // the method and can reason about replaying it.
    const poolFetch = retryingFetch(options.retryOn ?? retryOnServerError, () => true);

    return {
        // A pooled exec re-picks an instance per attempt — so it retries only on
        // the platform's cold-start transients, NOT on the any-5xx default a
        // pooled `fetch` uses. A `fetch` caller chose its own method and can
        // reason about replaying it; an `exec` caller did not, and a runner that
        // ran the command and *then* 500'd (crashed while serialising, or maps a
        // non-zero exit onto a 5xx) would otherwise have it run on two more
        // instances — `pool().exec("pnpm", { args: ["publish"] })` publishing
        // three times. A cold-start transient means the request never reached
        // the container, so re-running it is safe by construction.
        exec: execViaFetch(retryingFetch(isColdStartTransient, isColdStartError), poolLabel),
        fetch: async (input, init) => {
            assertPathNotReserved(input, poolLabel);

            return poolFetch(...withoutExecMark(input, init));
        },
        port: (targetPort) => poolHandleFor(namespace, spec, options, targetPort, trace),
    };
};

const accessorFor = (namespace: ContainerNamespaceLike, spec: ContainerBindingSpec, trace?: OutboundTraceContext): ContainerAccessor => {
    return {
        any: (count, options) => handleFor(namespace, randomPoolName(count ?? spec.maxInstances ?? DEFAULT_POOL_SIZE), handleLabel(spec), options, trace),
        get: (name, options) => {
            assertInstanceNameNotReserved(name, spec);

            return instanceHandleFor(namespace, spec, name, options, trace);
        },
        pool: (options) => poolHandleFor(namespace, spec, options, undefined, trace),
    };
};

/** Accessor used when the binding is absent: every call throws a directed error. */
const missingBindingAccessor = (spec: ContainerBindingSpec): ContainerAccessor => {
    const fail = (): never => {
        throw new LunoraError(
            "INTERNAL",
            `ctx.containers.${spec.exportName}: no "${spec.binding}" Durable Object binding found. Run \`lunora dev\` (or \`lunora deploy\`) to reconcile wrangler.jsonc, and make sure the worker entry re-exports the generated container classes.`,
        );
    };

    return { any: fail, get: fail, pool: fail };
};

/**
 * Build the `ctx.containers` record from the Worker `env`. Called by the
 * generated ShardDO with the specs codegen derived from `lunora/containers.ts`.
 * A missing binding doesn't throw here — only when the handle is actually used —
 * so one unprovisioned container never breaks unrelated functions.
 *
 * The last two arguments carry the dispatch's telemetry verdict onto every
 * outbound container `fetch`, both read off the inbound request by the DO:
 *
 * - `traceparent` — the W3C trace context, so the container's own spans stitch
 * under the Worker's trace rather than starting a disconnected one.
 * - `sampleErrors` — the tail-bias toggle, so the container exports what THIS
 * dispatch decided instead of falling back to its own environment and agreeing
 * with the other tiers only by coincidence. `undefined` (an alarm, a
 * subscription re-run, a non-Lunora caller propagated no verdict) omits the
 * header and leaves the container on its own configuration.
 */
const createContainerContext = (
    env: Record<string, unknown>,
    specs: ReadonlyArray<ContainerBindingSpec>,
    jurisdiction?: DurableObjectJurisdiction | false,
    traceparent?: string,
    sampleErrors?: boolean,
): Record<string, ContainerAccessor> => {
    const containers: Record<string, ContainerAccessor> = {};

    for (const spec of specs) {
        const binding = env[spec.binding] as ContainerNamespaceLike | undefined;

        containers[spec.exportName] =
            binding && typeof binding.idFromName === "function" && typeof binding.get === "function"
                ? accessorFor(applyJurisdiction(binding, jurisdiction, env), spec, {
                      ...(sampleErrors === undefined ? {} : { sampleErrors }),
                      ...(traceparent === undefined ? {} : { traceparent }),
                  })
                : missingBindingAccessor(spec);
    }

    return containers;
};

/**
 * A named container instance straight off the Worker `env`, for code that has
 * no `ctx.containers` — typically an `httpRouter` route that opens a
 * {@link ContainerInstanceHandle.terminal} or proxies a preview port, both of
 * which must hand a WebSocket upgrade response back to the browser. The
 * binding is derived from `exportName` exactly as codegen derives it. Pass
 * {@link SandboxContainerInstanceHandle} as the type argument for a
 * `sandbox: true` container.
 *
 * ```ts
 * app.get("/terminal", async (c) => getContainer(c.env, "box", userId).terminal(c.req.raw));
 * ```
 */
// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- the caller names the handle type for the container it addresses (sandbox or not); there is nothing to infer it from
const getContainer = <Handle extends ContainerInstanceHandle = ContainerInstanceHandle>(
    env: Record<string, unknown>,
    exportName: string,
    name: string,
    options: InstanceRetryOptions & { jurisdiction?: DurableObjectJurisdiction | false } = {},
): Handle => {
    const { jurisdiction, ...retry } = options;
    const spec: ContainerBindingSpec = { binding: containerBindingName(exportName), exportName };
    const accessor = createContainerContext(env, [spec], jurisdiction)[exportName] as ContainerAccessor;

    return accessor.get(name, retry) as Handle;
};

/**
 * A test handler: receives the request plus the targeted instance name.
 */
type ContainerTestHandler = (request: Request, instance: { name: string }) => Promise<Response> | Response;

/** What the test double cannot run: there is no process to stream and no bucket to back up to or mount. */
const unsupportedInTests = (operation: string) => (): Promise<never> =>
    Promise.reject(
        new LunoraError(
            "NOT_IMPLEMENTED",
            `createContainerTestContext: ${operation}() needs a real container — the test double has no processes or buckets. Stub the handle method in your test instead.`,
        ),
    );

/**
 * A fake DO namespace backing the test double: every instance's `fetch` plays
 * the user's handler, the lifecycle/egress RPCs are inert (resolve void / a
 * stub state), and the sandbox file RPCs work on an in-memory disk per
 * instance. Built so the double reuses the *real* `instanceHandleFor` /
 * `handleFor` wiring — it can't drift from the production handle shape — while
 * staying Docker-free. `idFromName` is identity so the handler sees the
 * instance name unchanged.
 */
const testNamespaceFor = (handler: ContainerTestHandler): ContainerNamespaceLike => {
    const disks = new Map<string, ReturnType<typeof createTestDisk>>();
    const stubFor = (name: string): ContainerStubLike => {
        const disk = disks.get(name) ?? createTestDisk();

        disks.set(name, disk);

        return {
            allowHost: () => Promise.resolve(),
            denyHost: () => Promise.resolve(),
            destroy: () => Promise.resolve(),
            fetch: (request) => Promise.resolve(handler(request, { name })),
            lunoraBackup: unsupportedInTests("backup"),
            lunoraDeleteBackup: unsupportedInTests("deleteBackup"),
            lunoraExec: (request) => Promise.resolve(handler(request, { name })),
            lunoraInspectMount: unsupportedInTests("inspectMount"),
            lunoraMkdir: disk.mkdir,
            lunoraMount: unsupportedInTests("mount"),
            lunoraReadDirectory: disk.readDirectory,
            lunoraReadFile: disk.readFile,
            lunoraRemove: disk.remove,
            lunoraRename: disk.rename,
            lunoraRestore: unsupportedInTests("restore"),
            lunoraSnapshot: (options) =>
                Promise.resolve({ id: `test-snapshot-${name}`, size: 0, ...(options?.name === undefined ? {} : { name: options.name }) }),
            lunoraSpawn: unsupportedInTests("spawn"),
            lunoraStat: disk.stat,
            lunoraUnmount: unsupportedInTests("unmount"),
            lunoraWriteFile: disk.writeFile,
            getState: () => Promise.resolve({ lastChange: 0 }),
            removeAllowedHost: () => Promise.resolve(),
            removeDeniedHost: () => Promise.resolve(),
            renewActivityTimeout: () => Promise.resolve(),
            setAllowedHosts: () => Promise.resolve(),
            setDeniedHosts: () => Promise.resolve(),
            start: () => Promise.resolve(),
            stop: () => Promise.resolve(),
        };
    };

    return { get: (id) => stubFor(String(id)), idFromName: (name) => name };
};

/**
 * Docker-free test double for `ctx.containers`: each export name maps to a
 * fetch handler that plays the container. Mirrors the real accessor shape
 * (`get`, `any`, `pool`, `files`), so action handlers under test can't tell the
 * difference, with one deliberate exception: retries and their backoff are not simulated.
 * `pool({ attempts })` always runs a single attempt (and `get`/`any` default to
 * one), so a handler's own 5xx is returned as-is instead of being retried on
 * another instance. Test retry behaviour against a real container or a
 * hand-written double.
 *
 * ```ts
 * const containers = createContainerTestContext({
 *     transcoder: (request) => new Response("ok"),
 * });
 * ```
 */
const createContainerTestContext = (handlers: Record<string, ContainerTestHandler>): Record<string, ContainerAccessor> => {
    const containers: Record<string, ContainerAccessor> = {};

    for (const [exportName, handler] of Object.entries(handlers)) {
        const namespace = testNamespaceFor(handler);
        const spec: ContainerBindingSpec = { binding: containerBindingName(exportName), exportName };

        containers[exportName] = {
            // Each accessor picks instances the way its real counterpart does,
            // and the two do NOT agree with each other — which is the whole
            // point. `.any()` fixes one instance for the life of the handle;
            // `.pool()` re-picks inside every request, so a stateful sequence
            // through one pooled handle lands on a different container with its
            // own disk each time. The double used to pin `pool-0` for both,
            // which made it more permissive than production in exactly that
            // shape: "exec a build, then exec a test against its output" passed
            // here and failed live. A test that needs a fixed instance asks for
            // one with `.get(name)`. Retry/backoff is still not simulated
            // (`attempts: 1` keeps a handler's own 5xx from looping).
            any: (count, options) =>
                handleFor(namespace, randomPoolName(count ?? spec.maxInstances ?? DEFAULT_POOL_SIZE), handleLabel(spec), { attempts: 1, ...options }),
            get: (name, options) => {
                assertInstanceNameNotReserved(name, spec);

                return instanceHandleFor(namespace, spec, name, { attempts: 1, ...options });
            },
            pool: (options) => poolHandleFor(namespace, spec, { ...options, attempts: 1 }),
        };
    }

    return containers;
};

export type {
    ContainerAccessor,
    ContainerBindingSpec,
    ContainerEgressControls,
    ContainerHandle,
    ContainerInstanceHandle,
    ContainerInstanceState,
    ContainerNamespaceLike,
    ContainerStartOptions,
    ContainerTestHandler,
    InstanceRetryOptions,
    PoolOptions,
    SandboxContainerAccessor,
    SandboxContainerInstanceHandle,
};
export { createContainerContext, createContainerTestContext, getContainer };

export { type DurableObjectJurisdiction } from "./jurisdiction";
