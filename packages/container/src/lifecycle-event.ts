/**
 * Emit a Lunora-tagged lifecycle event for a container instance.
 *
 * The generated Container DO classes call this on start/stop/error so the dev
 * log stream can surface container lifecycle — correlated by instance — in the
 * same terminal as `ctx.log` and RPC lines. The envelope mirrors the
 * `source: "lunora"` shape `@lunora/do` emits for request/log events, so
 * `@lunora/config`'s `formatLunoraEvent` formats it without a new transport.
 *
 * Node-safe (just `console`), so it's importable by the workerd-only DO entry
 * and unit-testable by spying `console`.
 */

/** A container lifecycle transition worth a log line. */
type ContainerLifecycle = "error" | "sleep" | "start" | "stop" | "stopping";

/** The `source` tag every Lunora console event carries (mirrors `LUNORA_EVENT_SOURCE`). */
const LUNORA_EVENT_SOURCE = "lunora";

/**
 * The structured `type: "container"` lunora event one lifecycle transition
 * produces. The single envelope feeds BOTH the terminal (printed by
 * {@link emitContainerLifecycle}, formatted by `@lunora/config`'s
 * `formatLunoraEvent`) and the best-effort push into the ShardDO `LogBuffer`
 * (the Studio Logs panel), so the two views can never diverge.
 */
interface ContainerLifecycleEvent {
    /** The `lunora/containers.ts` export name. */
    container: string;
    /** The lifecycle transition. */
    event: ContainerLifecycle;
    /** Per-instance correlation id (the Durable Object id / `CLOUDFLARE_DURABLE_OBJECT_ID`). */
    instance: string;

    /**
     * Severity. The `error` transition is always `"error"`; any other transition
     * is `"info"` unless the caller says otherwise (a `stop` that was a crash).
     * The shard keys its Issues row off this, so it is the one source of truth.
     */
    level: "error" | "info";
    /** Optional human-readable detail (an error message, the stop reason/exit code). */
    message?: string;
    /** The `source` tag every Lunora console event carries. */
    source: typeof LUNORA_EVENT_SOURCE;
    /** Epoch-ms the event was produced. */
    ts: number;
    /** Discriminator marking this as a container event. */
    type: "container";
}

/**
 * Build the structured lifecycle envelope for a container transition. Pure (no
 * I/O), so it can feed both the console print and the best-effort ShardDO push
 * from a single source of truth — the two never diverge.
 */
const buildContainerLifecycleEvent = (
    container: string,
    instance: string,
    event: ContainerLifecycle,
    message?: string,
    level?: ContainerLifecycleEvent["level"],
): ContainerLifecycleEvent => {
    return {
        container,
        event,
        instance,
        level: event === "error" ? "error" : (level ?? "info"),
        message,
        source: LUNORA_EVENT_SOURCE,
        ts: Date.now(),
        type: "container",
    };
};

/**
 * Print one `type: "container"` lunora event. Errors go to `console.error` (so
 * they surface at the right severity even without the formatter); everything
 * else to `console.log`. `instance` is the per-instance correlation id (the
 * Durable Object id, a.k.a. the container's `CLOUDFLARE_DURABLE_OBJECT_ID`).
 *
 * Returns the envelope it printed so the caller can also forward it
 * (best-effort) to the ShardDO log buffer without rebuilding it.
 */
const emitContainerLifecycle = (
    container: string,
    instance: string,
    event: ContainerLifecycle,
    message?: string,
    level?: ContainerLifecycleEvent["level"],
): ContainerLifecycleEvent => {
    const envelope = buildContainerLifecycleEvent(container, instance, event, message, level);
    const line = JSON.stringify(envelope);

    if (envelope.level === "error") {
        // eslint-disable-next-line no-console -- structured lifecycle event for the dev log stream
        console.error(line);
    } else {
        // eslint-disable-next-line no-console -- structured lifecycle event for the dev log stream
        console.log(line);
    }

    return envelope;
};

/** Exit code of a process ended by SIGTERM (128 + 15): what `sleepAfter`, `hardTimeout` and `stop()` produce. */
const SIGTERM_EXIT_CODE = 143;

/**
 * Severity and wording of a container's `stop` row.
 *
 * The exit code decides the severity: 0 and SIGTERM are the routine ways a
 * container ends, anything else is a crash. `recordedCause` (why Lunora asked
 * the container to stop) names only a routine exit: an app that traps SIGTERM
 * keeps running, so a later crash must not read as the stop that was asked for
 * earlier. The `(exit <n>)` suffix is parsed back out by the shard for Studio's
 * exit-code column, so it stays in the text.
 */
const classifyContainerStop = (
    stop: { exitCode: number; reason: string },
    recordedCause?: string,
): { level: ContainerLifecycleEvent["level"]; message: string } => {
    const routine = stop.exitCode === 0 || stop.exitCode === SIGTERM_EXIT_CODE;
    let cause = stop.reason;

    if (routine) {
        cause = recordedCause ?? (stop.exitCode === SIGTERM_EXIT_CODE ? "SIGTERM" : stop.reason);
    }

    return { level: routine ? "info" : "error", message: `${cause} (exit ${String(stop.exitCode)})` };
};

export type { ContainerLifecycleEvent };
export { buildContainerLifecycleEvent, classifyContainerStop, emitContainerLifecycle };
