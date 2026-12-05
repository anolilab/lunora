import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { ViteDevServer } from "vite";
import { createServer } from "vite";
import { afterEach, describe, expect, it, vi } from "vitest";

import watchPath from "../src/watch-path";

/**
 * A real dev server over a project with a `lunora/` folder, wired the way the
 * plugins wire it from `configureServer`: the folder added to the watcher (the
 * codegen plugin does that), and `missing` handed to {@link watchPath} with the
 * folder as already watched.
 */
const startServer = async (root: string, missing: string): Promise<{ ready: Promise<void>; server: ViteDevServer }> => {
    const lunora = join(root, "lunora");
    const { promise: ready, resolve } = Promise.withResolvers<undefined>();
    const server = await createServer({
        configFile: false,
        logLevel: "silent",
        plugins: [
            {
                configureServer(devServer) {
                    devServer.watcher.add(lunora);
                    watchPath(devServer, missing, [lunora]);
                    devServer.watcher.once("ready", () => {
                        resolve(undefined);
                    });
                },
                name: "watch-path-test",
            },
        ],
        root,
        server: { middlewareMode: true },
    });

    return { ready, server };
};

/** The next `add` event for `file`. */
const nextAdd = (server: ViteDevServer, file: string): Promise<string> =>
    new Promise((resolve) => {
        server.watcher.on("add", (added: string) => {
            if (added === file) {
                resolve(added);
            }
        });
    });

describe(watchPath, () => {
    let root: string;
    let server: ViteDevServer | undefined;

    afterEach(async () => {
        await server?.close();
        server = undefined;
        rmSync(root, { force: true, recursive: true });
    });

    const project = (): string => {
        root = mkdtempSync(join(tmpdir(), "lunora-watch-path-"));
        mkdirSync(join(root, "lunora"));
        writeFileSync(join(root, "lunora", "schema.ts"), "export {};\n", "utf8");

        return root;
    };

    it("still reports a new file beside a watched path that does not exist yet", async () => {
        expect.assertions(1);

        const directory = join(project(), "lunora");
        const started = await startServer(root, join(directory, "env.ts"));

        ({ server } = started);
        await started.ready;

        const created = join(directory, "probe.ts");
        const added = nextAdd(server, created);

        writeFileSync(created, "export {};\n", "utf8");

        await expect(added).resolves.toBe(created);
    });

    it("reports the creation of a missing file in the project root", async () => {
        expect.assertions(1);

        const missing = join(project(), "wrangler.json");
        const started = await startServer(root, missing);

        ({ server } = started);
        await started.ready;

        const added = nextAdd(server, missing);

        writeFileSync(missing, "{}\n", "utf8");

        await expect(added).resolves.toBe(missing);
    });

    it("reports the creation of the missing path itself", async () => {
        expect.assertions(1);

        const missing = join(project(), "lunora", "env.ts");
        const started = await startServer(root, missing);

        ({ server } = started);
        await started.ready;

        const added = nextAdd(server, missing);

        writeFileSync(missing, "export {};\n", "utf8");

        await expect(added).resolves.toBe(missing);
    });

    it("adds a path only when no watched directory already covers it", () => {
        expect.assertions(1);

        const add = vi.fn<(path: string) => void>();
        const stub = { config: { root: "/app/web" }, watcher: { add } } as unknown as ViteDevServer;

        watchPath(stub, "/app/web/wrangler.jsonc");
        watchPath(stub, "/app/lunora/env.ts", ["/app/lunora"]);
        watchPath(stub, "/app/wrangler.jsonc", ["/app/lunora"]);
        watchPath(stub, "/app/web-old/wrangler.jsonc");

        expect(add.mock.calls.map(([path]) => path)).toStrictEqual(["/app/wrangler.jsonc", "/app/web-old/wrangler.jsonc"]);
    });
});
