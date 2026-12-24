/**
 * Writes into a project directory that refuse to follow a symlink the checkout
 * put there.
 *
 * Git checks symlinks out as symlinks, so a cloned repository decides what any
 * path below its root resolves to. A command that writes a generated file to a
 * fixed project-relative path (`sdk/python/lunora-transport.json`, a checkpoint
 * under the schema directory) would otherwise overwrite or append to whatever a
 * committed link points at — a shell rc file, `authorized_keys` — with the
 * user's permissions. Nothing a caller does after the write can undo that, so
 * the check runs before it.
 */
import { closeSync, constants, lstatSync, mkdirSync, openSync, writeFileSync } from "node:fs";
import { appendFile, mkdir } from "node:fs/promises";
import { dirname, relative, resolve, sep } from "node:path";

import { LunoraError } from "@lunora/errors";

import isInsideDirectory from "./path-containment";

// The final component is opened without following a link as well, so a link
// created between the check and the open still fails rather than being written
// through. Windows has no O_NOFOLLOW; the lstat walk is the whole guard there.
const NO_FOLLOW = process.platform === "win32" ? 0 : constants.O_NOFOLLOW;
// eslint-disable-next-line no-bitwise -- open(2) flags are a bit set, and Node's string flags have no no-follow form
const WRITE_FLAGS = constants.O_WRONLY | constants.O_CREAT | constants.O_TRUNC | NO_FOLLOW;
// eslint-disable-next-line no-bitwise -- open(2) flags are a bit set, and Node's string flags have no no-follow form
const APPEND_FLAGS = constants.O_WRONLY | constants.O_CREAT | constants.O_APPEND | NO_FOLLOW;

/**
 * Throw unless `target` resolves inside `root` and no existing component of it
 * below `root` — the file itself or any directory on the way — is a symlink.
 * Returns the absolute path that was checked, which is the one to write: a
 * caller that re-joins the raw `target` could reintroduce a `..` the OS would
 * resolve through a link.
 *
 * `root` itself and everything above it are trusted: a home directory or a
 * project that sits behind a link is the user's own layout, not the checkout's.
 * A component that does not exist yet ends the walk, since the caller creates
 * it as a real directory.
 */
const assertNoSymlinkInside = (root: string, target: string): string => {
    const absoluteRoot = resolve(root);
    const absolute = resolve(absoluteRoot, target);

    if (absolute === absoluteRoot || !isInsideDirectory(absoluteRoot, absolute)) {
        throw new LunoraError("BAD_REQUEST", `refusing to write ${absolute}: it is not inside ${absoluteRoot}`);
    }

    let current = absoluteRoot;

    for (const segment of relative(absoluteRoot, absolute).split(sep)) {
        current = `${current}${current.endsWith(sep) ? "" : sep}${segment}`;

        const stats = lstatSync(current, { throwIfNoEntry: false });

        if (stats === undefined) {
            break;
        }

        if (stats.isSymbolicLink()) {
            throw new LunoraError(
                "BAD_REQUEST",
                `refusing to write ${absolute}: ${relative(absoluteRoot, current)} is a symlink, so the write would land outside ${absoluteRoot}. Replace it with a real ${current === absolute ? "file" : "directory"} or remove it.`,
            );
        }
    }

    return absolute;
};

/**
 * Create `target`'s parents and open it truncated for writing. Exported for a caller that hands the descriptor on (a
 * child process's log); the refusals are {@link assertNoSymlinkInside}'s.
 */
const openFileInside = (root: string, target: string, mode = 0o666): number => {
    const absolute = assertNoSymlinkInside(root, target);

    mkdirSync(dirname(absolute), { recursive: true });

    return openSync(absolute, WRITE_FLAGS, mode);
};

/**
 * The root to check a write into `directory` against: the project root when `directory` lies inside it, since the
 * checkout decides what every path below that root resolves to; otherwise `directory` itself, which the user named
 * outside the project (an explicit `--out`, a `schemaDir` beside it) and so is trusted along with its ancestors.
 */
const writeRootFor = (projectRoot: string, directory: string): string => {
    const absoluteRoot = resolve(projectRoot);
    const absoluteDirectory = resolve(absoluteRoot, directory);

    return isInsideDirectory(absoluteRoot, absoluteDirectory) ? absoluteRoot : absoluteDirectory;
};

/** Create `target`'s parent directories and write it, refusing a symlink at the file or any parent below `root`. */
const writeFileInside = (root: string, target: string, contents: string | Uint8Array): void => {
    const descriptor = openFileInside(root, target);

    try {
        writeFileSync(descriptor, contents, "utf8");
    } finally {
        closeSync(descriptor);
    }
};

/** Append to `target`, creating it and its parents, refusing a symlink at the file or any parent below `root`. */
const appendFileInside = async (root: string, target: string, contents: string): Promise<void> => {
    const absolute = assertNoSymlinkInside(root, target);

    await mkdir(dirname(absolute), { recursive: true });
    await appendFile(absolute, contents, { encoding: "utf8", flag: APPEND_FLAGS });
};

export { appendFileInside, assertNoSymlinkInside, openFileInside, writeFileInside, writeRootFor };
