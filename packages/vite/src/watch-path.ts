import { isAbsolute, relative, sep } from "node:path";

import type { ViteDevServer } from "vite";

/** Whether `path` is `directory` or lies under it. */
const isWithin = (path: string, directory: string): boolean => {
    const rest = relative(directory, path);

    // `..` as a whole segment only: a child directory may be named `..lunora`.
    return rest === "" || (rest !== ".." && !rest.startsWith(`..${sep}`) && !isAbsolute(rest));
};

/**
 * Make sure Vite's watcher reports `path`'s creation, edits and removal.
 *
 * Inside a directory the watcher already covers — Vite's root, or one of
 * `watchedDirectories` — that directory's watch reports all three, so nothing is
 * added. The root counts only while `server.watch.depth` is unset: a bounded depth
 * stops its watch short of nested directories. Adding the path there anyway breaks the directory when the path does
 * not exist yet: chokidar watches a missing path with a listener on its directory
 * that re-reads it for that one name only. When that listener runs first on a
 * directory event it holds the directory's re-read throttle, and its follow-up
 * read again looks for that name only, so every other file created in the
 * directory goes unreported until a restart.
 */
const watchPath = (server: ViteDevServer, path: string, watchedDirectories: ReadonlyArray<string> = []): void => {
    const covered = server.config.server.watch?.depth === undefined ? [server.config.root, ...watchedDirectories] : watchedDirectories;

    if (!covered.some((directory) => isWithin(path, directory))) {
        server.watcher.add(path);
    }
};

export default watchPath;
