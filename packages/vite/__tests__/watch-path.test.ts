import { appendFileSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, sep } from "node:path";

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
const startServer = async (root: string, missing: string): Promise<ViteDevServer> => {
    const lunora = join(root, "lunora");

    return createServer({
        configFile: false,
        logLevel: "silent",
        plugins: [
            {
                configureServer(devServer) {
                    devServer.watcher.add(lunora);
                    watchPath(devServer, missing, [lunora]);
                },
                name: "watch-path-test",
            },
        ],
        root,
        server: { middlewareMode: true },
    });
};

/**
 * Resolves once `directory` has a live watch of its own, by appending to `file`
 * in it until that watch reports the write. chokidar's `ready` is no such
 * milestone: it can fire before a directory added from `configureServer` is
 * watched, and it fires once only.
 */
const directoryWatched = async (server: ViteDevServer, directory: string, file: string): Promise<void> => {
    let live = false;
    const onRaw = (_event: string, _path: string, details: { path?: string; watchedPath?: string } | undefined): void => {
        // inotify names the directory that was watched; FSEvents watches a tree and names only the path that changed.
        const reported = details?.watchedPath === undefined ? details?.path?.startsWith(`${directory}${sep}`) === true : details.watchedPath === directory;

        if (reported) {
            live = true;
        }
    };

    server.watcher.on("raw", onRaw);

    try {
        await vi.waitFor(
            () => {
                if (!live) {
                    appendFileSync(file, "\n", "utf8");

                    throw new Error(`${directory} is not watched yet`);
                }
            },
            { interval: 50, timeout: 10_000 },
        );
    } finally {
        server.watcher.off("raw", onRaw);
    }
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
    let root: string | undefined;
    let server: ViteDevServer | undefined;

    afterEach(async () => {
        await server?.close();
        server = undefined;
        if (root !== undefined) {
            rmSync(root, { force: true, recursive: true });
            root = undefined;
        }
    });

    const project = (): string => {
        // The real path: the temp directory is a symlink on macOS (`/var` -> `/private/var`), and Vite's root and its watcher report real paths.
        const directory = realpathSync.native(mkdtempSync(join(tmpdir(), "lunora-watch-path-")));

        root = directory;
        mkdirSync(join(directory, "lunora"));
        writeFileSync(join(directory, "lunora", "schema.ts"), "export {};\n", "utf8");
        writeFileSync(join(directory, "README.md"), "\n", "utf8");

        return directory;
    };

    it("still reports a new file beside a watched path that does not exist yet", async () => {
        expect.assertions(1);

        const projectRoot = project();
        const directory = join(projectRoot, "lunora");
        server = await startServer(projectRoot, join(directory, "env.ts"));
        await directoryWatched(server, directory, join(directory, "schema.ts"));

        const created = join(directory, "probe.ts");
        const added = nextAdd(server, created);

        writeFileSync(created, "export {};\n", "utf8");

        await expect(added).resolves.toBe(created);
    });

    it("reports the creation of a missing file in the project root", async () => {
        expect.assertions(1);

        const projectRoot = project();
        const missing = join(projectRoot, "wrangler.json");

        server = await startServer(projectRoot, missing);
        await directoryWatched(server, projectRoot, join(projectRoot, "README.md"));

        const added = nextAdd(server, missing);

        writeFileSync(missing, "{}\n", "utf8");

        await expect(added).resolves.toBe(missing);
    });

    it("reports the creation of the missing path itself", async () => {
        expect.assertions(1);

        const projectRoot = project();
        const missing = join(projectRoot, "lunora", "env.ts");

        server = await startServer(projectRoot, missing);
        await directoryWatched(server, join(projectRoot, "lunora"), join(projectRoot, "lunora", "schema.ts"));

        const added = nextAdd(server, missing);

        writeFileSync(missing, "export {};\n", "utf8");

        await expect(added).resolves.toBe(missing);
    });

    it("adds a path only when no watched directory already covers it", () => {
        expect.assertions(1);

        const add = vi.fn<(path: string) => void>();
        const stub = { config: { root: "/app/web", server: {} }, watcher: { add } } as unknown as ViteDevServer;

        watchPath(stub, "/app/web/wrangler.jsonc");
        watchPath(stub, "/app/lunora/env.ts", ["/app/lunora"]);
        watchPath(stub, "/app/wrangler.jsonc", ["/app/lunora"]);
        watchPath(stub, "/app/web-old/wrangler.jsonc");
        // A folder whose name starts with `..` is still inside the root.
        watchPath(stub, "/app/web/..lunora/env.ts");

        expect(add.mock.calls.map(([path]) => path)).toStrictEqual(["/app/wrangler.jsonc", "/app/web-old/wrangler.jsonc"]);
    });

    it("still adds a path inside the root when a bounded watch depth stops the root's watch short of it", () => {
        expect.assertions(1);

        const add = vi.fn<(path: string) => void>();
        const stub = { config: { root: "/app", server: { watch: { depth: 0 } } }, watcher: { add } } as unknown as ViteDevServer;

        watchPath(stub, "/app/src");
        watchPath(stub, "/app/lunora/env.ts", ["/app/lunora"]);

        expect(add.mock.calls.map(([path]) => path)).toStrictEqual(["/app/src"]);
    });
});
