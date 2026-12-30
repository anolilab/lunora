/**
 * Spreads the shards of one server over several threads.
 *
 * Every thread runs the whole server, and each shard belongs to one of them for as long as the process lives. A request that
 * arrives in another thread is handed over (`./thread-channel`), so no caller has to know. The first thread is the process's
 * main one. It starts the others and leads the shutdown, and it is where work belongs that a server must not do twice.
 */

import { createServer } from "node:net";
import { availableParallelism } from "node:os";
import { isMainThread, MessageChannel, Worker, workerData } from "node:worker_threads";

import type { DirectShardDirectory, ShardStub } from "@lunora/platform";

import type { Drainable, DrainOptions, DrainResult } from "./drain-deadline";
import { drainTimeoutMs, drainTogether, MAX_DRAIN_TIMEOUT_MS } from "./drain-deadline";
import type { ThreadPort } from "./thread-channel";
import { ThreadChannel } from "./thread-channel";

/** What the first thread hands each other one: its place, and a port to every thread, its own place left empty. */
interface ThreadStart {
    count: number;
    index: number;
    ports: (ThreadPort | undefined)[];
}

/** The key `workerData` carries a {@link ThreadStart} under, so a worker an app started for itself is not mistaken for one. */
const THREAD_START = "lunoraThread";

/** How one thread stood when it finished a round of draining. */
interface RoundReport {
    failed: string[];
    idle: boolean;
    pending: string[];
    received: number;
    round: number;
    sent: number;
    timedOut: boolean;
}

/** What the threads tell each other besides shard traffic. */
type Control =
    | { code: number; type: "stop" }
    | { code: number; type: "stopped" }
    | { report: RoundReport; type: "report" }
    | { result: DrainResult; type: "drained" }
    | { round: number; timeoutMs: number; type: "round" }
    | { time: number; type: "ready" };

/** How long past the deadline a thread is waited for before it counts as cut off: its own deadline fires at about that time. */
const REPORT_GRACE_MS = 1000;

/** Options for {@link createNodeThreads}. */
interface NodeThreadsOptions {
    /** How many threads run the server, this one included. With 1 nothing is started and nothing crosses a thread. */
    count: number;
    /** The module each other thread runs: the server's own entry, which calls `createNodeThreads` again there. */
    entry: URL;
}

/** One thread's view of the threads its server runs in. */
interface NodeThreads {
    /** How many threads the server runs in. */
    count: number;

    /**
     * Drain `parts` here and in every other thread until all are idle at once with nothing on its way between them, or the
     * deadline passes. Every thread calls it, each with its own parts; no thread may close a database before it resolves.
     */
    drain: (parts: ReadonlyArray<Drainable>, options?: DrainOptions) => Promise<DrainResult>;
    /** This thread's place, from 0. The thread at 0 runs what must run once: crons, polls, signal handlers. */
    index: number;
    /** Call `stop` when another thread asks the server to stop, with the exit code it asks for. */
    onStop: (stop: (code: number) => void) => void;

    /**
     * Resolves once every thread has called it as often as this one: first with its shards in place, which lets the others reach
     * them, and again at any later point all must have passed.
     */
    ready: () => Promise<void>;
    /** The registry option that sends each shard's requests of `binding` to the thread that owns it. `undefined` when there is one thread. */
    remote: (binding: string) => ((key: string) => ShardStub | undefined) | undefined;
    /** Answer the other threads' requests for the shards of `binding` that live here. */
    serve: (binding: string, directory: DirectShardDirectory) => void;
    /** Ask every other thread to stop. */
    stop: (code: number) => void;
    /** Say that this thread has stopped, with its exit code. In the first thread it resolves with the highest of all of them. */
    stopped: (code: number) => Promise<number>;
}

const SINGLE_THREAD: Omit<NodeThreads, "drain"> = {
    count: 1,
    index: 0,
    onStop: () => undefined,
    ready: () => Promise.resolve(),
    remote: () => undefined,
    serve: () => undefined,
    stop: () => undefined,
    stopped: (code) => Promise.resolve(code),
};

/**
 * The thread a shard lives in: a hash (FNV-1a) over the binding and the key, so every thread works out the same one without
 * asking. It changes with the number of threads, which is fine between two runs: nothing on disk depends on it.
 */
const threadOf = (binding: string, key: string, count: number): number => {
    let hash = 0x81_1c_9d_c5;

    for (const character of `${binding}/${key}`) {
        // eslint-disable-next-line no-bitwise -- FNV-1a mixes by XOR
        hash = Math.imul(hash ^ (character.codePointAt(0) ?? 0), 0x01_00_01_93);
    }

    // eslint-disable-next-line no-bitwise -- the product is signed, and a negative remainder names no thread
    return (hash >>> 0) % count;
};

/** What {@link joinThreads} needs beyond this thread's place, in the thread that starts the others. */
interface ThreadLead {
    /** Called when the server starts to stop, after which a thread that ends is not a failure. */
    onStopping: () => void;
    /** Start the other threads. `onExit` hears of each one that ends. */
    start: (onExit: (index: number, code: number) => void) => void;
}

/** Prepare the other threads. One that ends before the server stops takes the process with it: its shards would be served by nobody. */
const prepareThreads = ({ count, entry }: NodeThreadsOptions): { lead: ThreadLead; ports: (ThreadPort | undefined)[] } => {
    let stopping = false;
    const ports = Array.from({ length: count }, () => Array.from<MessagePort | undefined>({ length: count }));

    for (let from = 0; from < count; from += 1) {
        for (let to = from + 1; to < count; to += 1) {
            const { port1, port2 } = new MessageChannel();

            (ports[from] as unknown[])[to] = port1;
            (ports[to] as unknown[])[from] = port2;
        }
    }

    const startOne = (index: number, onExit: (index: number, code: number) => void): void => {
        const own = ports[index] ?? [];
        const worker = new Worker(entry, {
            transferList: own.filter((port) => port !== undefined) as never,
            workerData: { [THREAD_START]: { count, index, ports: own } },
        });
        const failed = (reason: string, error?: unknown): void => {
            if (!stopping) {
                // eslint-disable-next-line no-console -- the process ends here, so the log is the only record of why
                console.error("lunora: thread %d %s, so the server ends", index, reason, ...(error === undefined ? [] : [error]));
                process.exit(1);
            }
        };

        worker.on("error", (error) => {
            failed("failed", error);
        });
        worker.on("exit", (code) => {
            failed(`exited with code ${String(code)}`);
            onExit(index, code);
        });
    };

    return {
        lead: {
            onStopping: () => {
                stopping = true;
            },
            start: (onExit) => {
                for (let index = 1; index < count; index += 1) {
                    startOne(index, onExit);
                }
            },
        },
        ports: (ports[0] ?? []) as unknown as (ThreadPort | undefined)[],
    };
};

const THREAD_COUNT = /^[1-9]\d{0,2}$/u;

/** `count` from an environment value: a whole number from 1, or `auto` for as many as the process may use. `undefined` for anything else. */
const parseThreadCount = (value: string | undefined): number | undefined => {
    if (value === undefined || value === "") {
        return 1;
    }

    if (value === "auto") {
        // Sees a container's CPU limit, on Node and on Bun. One thread where a port cannot be shared.
        return process.platform === "linux" ? availableParallelism() : 1;
    }

    return THREAD_COUNT.test(value) ? Number(value) : undefined;
};

/**
 * Whether nothing listens on `port` yet. Threads share theirs, and so would a second server started on the same one by mistake:
 * the system lets both listen, where without threads the second is refused. An entry asks before it starts any.
 */
const isPortFree = async ({ host, port }: { host: string; port: number }): Promise<boolean> =>
    new Promise((resolve) => {
        const probe = createServer();

        probe.once("error", () => {
            resolve(false);
        });
        probe.listen({ exclusive: true, host, port }, () => {
            probe.close(() => {
                resolve(true);
            });
        });
    });

const mergeReports = (reports: ReadonlyArray<RoundReport | undefined>): DrainResult => {
    return {
        failed: reports.flatMap((report) => report?.failed ?? []),
        pending: reports.flatMap((report, index) => report?.pending ?? [`thread ${String(index)}, which did not answer`]),
        timedOut: reports.some((report) => report === undefined || report.timedOut),
    };
};

/** Take this thread's place among `count` threads, over the ports it was given. */
const joinThreads = ({ count, index, ports }: ThreadStart, lead?: ThreadLead): NodeThreads => {
    const directories = new Map<string, DirectShardDirectory>();
    let onStop: ((code: number) => void) | undefined;
    /** A stop another thread asked for before this one could act on it. */
    let earlyStop: number | undefined;
    const waiting = new Set<() => void>();
    const readyTimes = new Map<number, number>();
    let ownReadyTimes = 0;
    const exitCodes = new Map<number, number>();
    const reports = new Map<number, RoundReport>();
    let round: { round: number; timeoutMs: number } | undefined;
    let drained: DrainResult | undefined;

    /** Resolves with whether `condition` came true in time. It is looked at again whenever another thread says something. */
    const until = async (condition: () => boolean, timeoutMs?: number): Promise<boolean> =>
        new Promise((resolve) => {
            let timer: ReturnType<typeof setTimeout> | undefined;
            const check = (): void => {
                if (condition()) {
                    clearTimeout(timer);
                    waiting.delete(check);
                    resolve(true);
                }
            };

            waiting.add(check);

            if (timeoutMs !== undefined) {
                timer = setTimeout(
                    () => {
                        waiting.delete(check);
                        resolve(false);
                    },
                    // A longer one would fire at once.
                    Math.min(timeoutMs, MAX_DRAIN_TIMEOUT_MS),
                );
            }

            check();
        });

    const hear = (from: number, control: Control): void => {
        switch (control.type) {
            case "drained": {
                drained = control.result;
                break;
            }
            case "ready": {
                readyTimes.set(from, control.time);
                break;
            }
            case "report": {
                reports.set(from, control.report);
                break;
            }
            case "round": {
                round = control;
                break;
            }
            case "stop": {
                if (onStop === undefined) {
                    earlyStop = control.code;
                } else {
                    onStop(control.code);
                }

                break;
            }
            default: {
                exitCodes.set(from, control.code);
            }
        }

        for (const check of waiting) {
            check();
        }
    };

    const channels = ports.map((port, from) =>
        port === undefined
            ? undefined
            : new ThreadChannel(port, {
                  onControl: (data) => {
                      hear(from, data as Control);
                  },
                  onRequest: async (binding, key, request) => {
                      const directory = directories.get(binding);

                      if (directory === undefined) {
                          throw new Error(`@lunora/platform-node: thread ${String(index)} serves no shards of ${binding}`);
                      }

                      return directory.getByName(key).fetch(request);
                  },
              }),
    );

    const tellAll = (control: Control): void => {
        for (const channel of channels) {
            channel?.control(control);
        }
    };

    /** Drain this thread's parts once and say how it stands. The counts are read in the same turn as `idle`. */
    const runRound = async (parts: ReadonlyArray<Drainable>, number: number, timeoutMs: number): Promise<RoundReport> => {
        const { failed, pending, timedOut } = await drainTogether(parts, { timeoutMs });

        return {
            failed,
            idle: parts.every((part) => part.idle()),
            pending: pending.map((label) => `thread ${String(index)}: ${label}`),
            received: channels.reduce((total, channel) => total + (channel?.received ?? 0), 0),
            round: number,
            sent: channels.reduce((total, channel) => total + (channel?.sent ?? 0), 0),
            timedOut,
        };
    };

    /**
     * Rounds until one finds every thread idle, as many messages received as sent, and the same counts as the round before. A
     * message on its way makes the totals differ, and one handled between two threads' reports changes them by the next round.
     */
    const leadDrain = async (parts: ReadonlyArray<Drainable>, timeoutMs: number): Promise<DrainResult> => {
        const deadlineAt = Date.now() + timeoutMs;
        const failed: string[] = [];
        let previous = "";

        for (let number = 1; ; number += 1) {
            const remaining = Math.max(0, deadlineAt - Date.now());

            tellAll({ round: number, timeoutMs: remaining, type: "round" });
            // eslint-disable-next-line no-await-in-loop -- each round waits for what the last one let start
            reports.set(0, await runRound(parts, number, remaining));
            // eslint-disable-next-line no-await-in-loop -- see above
            await until(
                () => channels.every((_channel, thread) => reports.get(thread)?.round === number),
                Math.max(0, deadlineAt - Date.now()) + REPORT_GRACE_MS,
            );

            const all = channels.map((_channel, thread) => {
                const report = reports.get(thread);

                return report?.round === number ? report : undefined;
            });
            const result = mergeReports(all);

            failed.push(...result.failed);

            const counts = JSON.stringify(all.map((report) => [report?.sent, report?.received]));
            const total = (messages: "received" | "sent"): number => all.reduce((sum, report) => sum + (report?.[messages] ?? 0), 0);

            if (result.timedOut || (all.every((report) => report?.idle === true) && total("sent") === total("received") && counts === previous)) {
                return { ...result, failed };
            }

            previous = counts;
        }
    };

    const followDrain = async (parts: ReadonlyArray<Drainable>, timeoutMs: number): Promise<DrainResult> => {
        const channel = channels[0];
        const deadlineAt = Date.now() + timeoutMs;

        for (let last = 0; ;) {
            const seen = last;

            // eslint-disable-next-line no-await-in-loop -- the first thread says when the next round starts, or that it was the last
            if (!(await until(() => drained !== undefined || (round !== undefined && round.round > seen), timeoutMs + 2 * REPORT_GRACE_MS))) {
                return { failed: [], pending: ["the first thread, which stopped leading the shutdown"], timedOut: true };
            }

            if (drained !== undefined || round === undefined) {
                // What failed is reported once, by the first thread; every thread learns whether the drain was cut off.
                return { failed: [], pending: [], timedOut: drained?.timedOut === true };
            }

            last = round.round;
            // This thread's own time counts too: its last requests can have used it up since the round was called.
            const remaining = Math.min(round.timeoutMs, Math.max(0, deadlineAt - Date.now()));

            // eslint-disable-next-line no-await-in-loop -- see above
            channel?.control({ report: await runRound(parts, last, remaining), type: "report" } satisfies Control);
        }
    };

    return {
        count,
        drain: async (parts, drainOptions) => {
            const timeoutMs = drainTimeoutMs(drainOptions);

            if (index !== 0) {
                return followDrain(parts, timeoutMs);
            }

            const result = await leadDrain(parts, timeoutMs);

            tellAll({ result, type: "drained" });

            return result;
        },
        index,
        onStop: (stop) => {
            onStop = stop;

            if (earlyStop !== undefined) {
                stop(earlyStop);
            }
        },
        ready: async () => {
            ownReadyTimes += 1;

            const time = ownReadyTimes;

            if (time === 1) {
                for (const channel of channels) {
                    channel?.start();
                }

                // Only now: this thread has created the databases they share, which two threads cannot do at once.
                lead?.start((thread, code) => {
                    // It ends with the code it reported, and this can come before that report does.
                    hear(thread, { code, type: "stopped" });
                });
            }

            tellAll({ time, type: "ready" });
            await until(() => channels.every((channel, thread) => channel === undefined || (readyTimes.get(thread) ?? 0) >= time));
        },
        remote: (binding) => (key) => {
            const owner = threadOf(binding, key, count);

            return owner === index ? undefined : channels[owner]?.stub(binding, key);
        },
        serve: (binding, directory) => {
            directories.set(binding, directory);
        },
        stop: (code) => {
            lead?.onStopping();
            tellAll({ code, type: "stop" });
        },
        stopped: async (code) => {
            if (index !== 0) {
                channels[0]?.control({ code, type: "stopped" } satisfies Control);

                return code;
            }

            // No deadline, as closing the databases has none in one thread: the drain before it is what may take long.
            await until(() => exitCodes.size === count - 1);

            return Math.max(code, ...exitCodes.values());
        },
    };
};

/**
 * Join the threads this server runs in. The entry calls it once in every thread, before it opens a shard. The first
 * {@link NodeThreads.ready} of the main thread starts the others, and nothing crosses to a thread before its own.
 */
const createNodeThreads = (options: NodeThreadsOptions): NodeThreads => {
    const start = isMainThread ? undefined : (workerData as Record<string, ThreadStart | undefined> | undefined)?.[THREAD_START];

    if (start !== undefined) {
        return joinThreads(start);
    }

    if (options.count === 1) {
        return { ...SINGLE_THREAD, drain: async (parts, drainOptions) => drainTogether(parts, drainOptions) };
    }

    const { lead, ports } = prepareThreads(options);

    return joinThreads({ count: options.count, index: 0, ports }, lead);
};

export type { NodeThreads, NodeThreadsOptions };
export { createNodeThreads, isPortFree, joinThreads, parseThreadCount, threadOf };
