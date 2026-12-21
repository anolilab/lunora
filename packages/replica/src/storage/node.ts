import { randomUUID } from "node:crypto";
import { link, mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";

import type { ByteStore } from "./types";

/**
 * Where the staging files live: a directory of their own, so no name a caller publishes can be taken for one. A published
 * blob is a file in `directory` itself, so the one name that is this is the store's own and is not written as a blob.
 */
const STAGING_DIRECTORY = ".lunora-staging";

/**
 * What follows `<name>.` in a staging file's name: a random id, one per write. Two writers of one partition (two processes,
 * two worker threads that each load this module, or two sessions of one identity) must not share a staging file, or a rename
 * publishes the bytes the other is still writing and the other's own rename finds nothing to move. Nothing the writer holds in
 * memory can tell them apart: the process id and a counter are shared by every copy of the module in a process.
 */
const STAGING_SUFFIX = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/;

const isMissing = (error: unknown): boolean => typeof error === "object" && error !== null && (error as { code?: unknown }).code === "ENOENT";

const exists = async (path: string): Promise<boolean> =>
    stat(path).then(
        () => true,
        (error: unknown) => {
            if (isMissing(error)) {
                return false;
            }

            throw error;
        },
    );

/**
 * A {@link ByteStore} of plain files in `directory`, for a Node client. A write
 * goes to a temporary file and is renamed over the target, so a process killed
 * mid-write leaves the previous snapshot intact. `removeIfMarked` moves the snapshot to `<name>.erasing`, checks
 * the marker, then deletes it (or links it back when the marker is gone), so no writer publishes between the two.
 * @param directory Created when missing.
 * @experimental
 */
const fileByteStore = (directory: string): ByteStore => {
    const stagingDirectory = join(directory, STAGING_DIRECTORY);

    /** The staging files of `name`, whichever write left them: the erase must reach rows a killed write left behind. */
    const stagingOf = async (name: string): Promise<string[]> => {
        const entries = await readdir(stagingDirectory).catch((error: unknown) => {
            if (isMissing(error)) {
                return [];
            }

            throw error;
        });

        return entries
            .filter((entry) => entry.startsWith(`${name}.`) && STAGING_SUFFIX.test(entry.slice(name.length + 1)))
            .map((entry) => join(stagingDirectory, entry));
    };

    const removeStaging = async (name: string): Promise<void> => {
        const paths = await stagingOf(name);

        // `<name>.tmp` is where an earlier build staged every write of the name.
        await Promise.all([...paths, `${join(directory, name)}.tmp`].map(async (path) => rm(path, { force: true })));
    };

    return {
        async read(name) {
            try {
                return new Uint8Array(await readFile(join(directory, name)));
            } catch (error) {
                if (isMissing(error)) {
                    return undefined;
                }

                throw error;
            }
        },
        async remove(name) {
            const target = join(directory, name);

            // The staging file of a write that never finished holds rows too: erasing the snapshot erases both, and a
            // failure of either is reported, so a caller never takes a leftover copy for a deleted one.
            await Promise.all([rm(target, { force: true }), removeStaging(name), rm(`${target}.erasing`, { force: true })]);
        },
        async removeIfMarked(name, marker) {
            const target = join(directory, name);
            const aside = `${target}.erasing`;
            // The partition leaves its name in one rename, so no writer can publish a fresh file under it between the
            // marker check and the delete: a writer that does so meanwhile publishes next to the file held aside.
            const moved = await rename(target, aside).then(
                () => true,
                (error: unknown) => {
                    if (isMissing(error)) {
                        return false;
                    }

                    throw error;
                },
            );

            if (await exists(join(directory, marker))) {
                // The staging file of a write that never finished holds rows too, as in `remove`.
                await Promise.all([rm(aside, { force: true }), removeStaging(name)]);

                return true;
            }

            if (moved) {
                // The marker is gone, so another session finished the erase and the file is not this one's to delete: put it
                // back. `link` fails when a newer file was published meanwhile, which then stays.
                await link(aside, target).catch((error: unknown) => {
                    if ((error as { code?: unknown }).code !== "EEXIST") {
                        throw error;
                    }
                });
                await rm(aside, { force: true });
            }

            return false;
        },
        async write(name, bytes) {
            if (name === STAGING_DIRECTORY) {
                throw new Error(`@lunora/replica: '${STAGING_DIRECTORY}' is the file store's staging directory, and cannot name a blob`);
            }

            await mkdir(stagingDirectory, { recursive: true }).catch((error: unknown) => {
                // A blob published under the directory's name by a build that did not reserve it.
                if (["EEXIST", "ENOTDIR"].includes((error as { code?: string }).code ?? "")) {
                    throw new Error(`@lunora/replica: a file named '${STAGING_DIRECTORY}' is in the way of the file store's staging directory`, {
                        cause: error,
                    });
                }

                throw error;
            });

            const target = join(directory, name);
            const temporary = join(stagingDirectory, `${name}.${randomUUID()}`);

            try {
                await writeFile(temporary, bytes);
                await rename(temporary, target);
            } catch (error) {
                // The write's own failure is the one to report, whether or not the staging file could be removed.
                await Promise.allSettled([rm(temporary, { force: true })]);

                throw error;
            }
        },
    };
};

export { fileByteStore };
