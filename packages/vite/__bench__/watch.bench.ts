import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import type { Plugin, ViteDevServer } from "vite";
import { afterAll, beforeAll, describe, test } from "vitest";

import { batched } from "../../../tools/bench-batch";
import codegenPlugin from "../src/codegen-plugin";
import { createFixture, removeFixture, resolvedOptions } from "./fixture";

// What a save costs in dev, from the watcher event to the client being told.
//
//   - The synchronous watcher handlers (codegen + config-drift) for a file that
//     is NOT a Lunora input (`src/App.tsx`) and for one that is: this runs on
//     every save in the project, so it has to stay near zero.
//   - A Lunora schema/function save end to end — debounce, codegen, the
//     `postcodegen` probe, invalidation, the HMR notify — split into the FIRST
//     save after startup and a steady-state save, because they take different
//     paths.
//
// The 100ms debounce is real time and identical on both sides of an A/B.
//
// Under CodSpeed only the synchronous rows run: every started instance pays a cold
// codegen pass under its instrumentation, and the end-to-end rows are mostly debounce
// and watcher wall time, which it does not measure.
const reduced = process.env["CODSPEED_ENV"] !== undefined || process.env["CI"] === "true";
const saveIterations = 6;
// The synchronous rows cost the same on any project size; a small one keeps their startup cheap there.
const procedures = reduced ? 10 : 40;

/** The procedure a save renames; one name per save keeps the file the same size. */
const SAVED_PROCEDURE = /export const saved\d+ = query\.input\(\{\}\)\.query\(async \(\) => \d+\);\n$/u;
let saves = 0;

type Listener = (file: string) => void;

/** The slice of Vite's chokidar watcher the codegen plugin uses. */
interface Watcher {
    add: () => void;
    emit: (event: string, file: string) => void;
    off: (event: string, listener: Listener) => void;
    on: (event: string, listener: Listener) => void;
}

interface Harness {
    /** Delivers the server's `close` event, as Vite does on shutdown. */
    close: () => void;
    /** Resolves on the next HMR notification the plugin sends after a regeneration. */
    nextNotify: () => Promise<void>;
    server: ViteDevServer;
    watcher: Watcher;
}

const makeWatcher = (): Watcher => {
    const listeners = new Map<string, Set<Listener>>();

    return {
        add: (): void => {},
        emit: (event, file) => {
            for (const listener of listeners.get(event) ?? []) {
                listener(file);
            }
        },
        off: (event, listener) => {
            listeners.get(event)?.delete(listener);
        },
        on: (event, listener) => {
            listeners.set(event, (listeners.get(event) ?? new Set()).add(listener));
        },
    };
};

const makeHarness = (root: string): Harness => {
    const watcher = makeWatcher();
    const closeListeners: (() => void)[] = [];
    let notify: (() => void) | undefined;
    // Only the client's notification counts: the worker is told first, and a save is done once the browser hears of it.
    const notifyClient = (): void => {
        notify?.();
        notify = undefined;
    };
    const noop = (): void => {};
    const environment = (name: string, send: () => void) => {
        return { hot: { send }, moduleGraph: { idToModuleMap: new Map(), invalidateModule: (): void => {} }, name };
    };

    // Typed as the slice of `ViteDevServer` the codegen plugin reads.
    const server = {
        config: { logger: { error: noop, info: noop, warn: noop }, root, server: {} },
        environments: { client: environment("client", notifyClient), worker: environment("worker", noop) },
        hot: { send: noop },
        httpServer: {
            once: (event: string, listener: () => void): void => {
                if (event === "close") {
                    closeListeners.push(listener);
                }
            },
        },
        restart: async (): Promise<void> => {},
        watcher,
    } as unknown as ViteDevServer;

    return {
        close: (): void => {
            for (const listener of closeListeners.splice(0)) {
                listener();
            }
        },
        nextNotify: async () =>
            new Promise<void>((resolve) => {
                notify = resolve;
            }),
        server,
        watcher,
    };
};

interface Started {
    /** The project this instance serves; its saves edit files here. */
    fixture: string;
    harness: Harness;
    plugin: Plugin;
}

/** Every started instance, closed before its fixture is removed. */
const running: Started[] = [];

/** Run the plugin through Vite's serve startup: config → configResolved → configureServer → buildStart. */
const start = async (fixture: string): Promise<Started> => {
    const plugin = codegenPlugin(resolvedOptions(fixture));
    const harness = makeHarness(fixture);
    const call = (hook: unknown, ...arguments_: unknown[]): unknown =>
        (hook as (...a: unknown[]) => unknown).call({ environment: { name: "client" } }, ...arguments_);

    call(plugin.config, {}, { command: "serve", mode: "development" });
    call(plugin.configResolved, {});
    // The post hook registers the close teardown that cancels a pending regeneration.
    const postConfigure = call(plugin.configureServer, harness.server);

    if (typeof postConfigure === "function") {
        postConfigure();
    }

    await call(plugin.buildStart, {});

    const started = { fixture, harness, plugin };

    running.push(started);

    return started;
};

// Edits the instance's OWN project: CodSpeed's runner calls `beforeAll` a second
// time, reassigning `fixture`, and an instance from the first call ignores (as it
// should) a change outside its project — the save would wait forever.
const save = async ({ fixture: root, harness }: Started, relativePath: string): Promise<void> => {
    const file = join(root, relativePath);

    // An edit to the generated API: the plugin tells the client only when codegen's output changes, so a whitespace
    // edit would wait for a notification that never comes. The name is new on every save, across instances too, so it
    // differs from what each one generated at startup.
    saves += 1;
    writeFileSync(
        file,
        `${readFileSync(file, "utf8").replace(SAVED_PROCEDURE, "")}export const saved${String(saves)} = query.input({}).query(async () => ${String(saves)});\n`,
    );

    const notified = harness.nextNotify();

    harness.watcher.emit("change", file);
    await notified;
};

let fixture: string;
let steady: Started;
// Its own instance AND fixture: the scheduling row leaves a debounced
// regeneration behind, which must not write into a timed save's project.
let schedulingFixture: string;
let scheduling: Started;
const firstSavePool: Started[] = [];

beforeAll(async () => {
    fixture = createFixture("watch", procedures);
    steady = await start(fixture);
    schedulingFixture = createFixture("watch-scheduling", procedures);
    scheduling = await start(schedulingFixture);

    // One started server per measured first save (plus warmup), made outside
    // the timed body: the first save is only "first" once.
    for (let index = 0; index < (reduced ? 0 : saveIterations + 1); index += 1) {
        // eslint-disable-next-line no-await-in-loop -- sequential on purpose: each run writes the same `_generated/`.
        firstSavePool.push(await start(fixture));
    }
});

afterAll(() => {
    for (const started of running.splice(0)) {
        started.harness.close();
    }

    removeFixture(fixture);
    removeFixture(schedulingFixture);
});

describe("watcher handlers (synchronous part)", () => {
    test("non-Lunora file change (src/App.tsx) ×1000", async ({ bench }) => {
        await bench(
            "non-Lunora file change (src/App.tsx) ×1000",
            batched(1000, () => {
                steady.harness.watcher.emit("change", join(fixture, "src", "App.tsx"));
            }),
        ).run();
    });

    test("Lunora function change (schedules a regeneration) ×1000", async ({ bench }) => {
        try {
            await bench(
                "Lunora function change (schedules a regeneration) ×1000",
                batched(1000, () => {
                    scheduling.harness.watcher.emit("change", join(schedulingFixture, "lunora", "mod0.ts"));
                }),
            ).run();
        } finally {
            // Its debounced regeneration would otherwise run codegen during a later row's measurement.
            scheduling.harness.close();
        }
    });
});

describe.skipIf(reduced)("Lunora save → HMR notify (end to end)", () => {
    test("first save after startup", async ({ bench }) => {
        await bench("first save after startup", async () => {
            const started = firstSavePool.pop();

            if (started !== undefined) {
                await save(started, join("lunora", "mod1.ts"));
            }
        }).run({ iterations: saveIterations, time: 0, warmupIterations: 1 });
    });

    test("steady-state save", async ({ bench }) => {
        await bench("steady-state save", async () => {
            await save(steady, join("lunora", "mod1.ts"));
        }).run({ iterations: saveIterations, time: 0, warmupIterations: 1 });
    });
});
