import { randomUUID } from "node:crypto";
import { link, mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";

import type { ByteStore } from "./types";

/**
 * Where the staging files live: directories of their own, so no name a caller publishes can be taken for one. A published
 * blob is a file in `directory` itself, so these names are the store's own and are not written as blobs. The second is for
 * a store whose first name an earlier build already used for a blob: staging moves there, and a blob in the way costs nothing else.
 */
const STAGING_DIRECTORIES = [".lunora-staging", ".lunora-staging.d"] as const;

/** A path component that is a file where a directory was wanted, or the other way round. */
const isOccupied = (error: unknown): boolean => ["EEXIST", "ENOTDIR"].includes((error as { code?: string } | null)?.code ?? "");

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
    /**
     * The directory a write of `name` stages in: one per blob, so the file system resolves a spelling of the name the way it
     * resolves the blob's own (on one that folds case, an erase under another spelling reaches the same staging files), and
     * no prefix of a name has to be told from another's. Created in the first of the store's staging roots that is not a file.
     */
    const stagingFor = async (name: string): Promise<string> => {
        for (const root of STAGING_DIRECTORIES) {
            const staging = join(directory, root, name);

            try {
                // eslint-disable-next-line no-await-in-loop -- the next root is tried only when this one is a file
                await mkdir(staging, { recursive: true });

                return staging;
            } catch (error) {
                if (!isOccupied(error)) {
                    throw error;
                }
            }
        }

        throw new Error(`@lunora/replica: files named '${STAGING_DIRECTORIES.join("' and '")}' are in the way of the file store's staging directory`);
    };

    /** The staging files of `name`, whichever write left them: the erase must reach rows a killed write left behind. */
    const removeStaging = async (name: string): Promise<void> => {
        await Promise.all([
            ...STAGING_DIRECTORIES.map(async (root) =>
                // A root that is a file holds nothing: there is no directory under it to remove.
                rm(join(directory, root, name), { force: true, recursive: true }).catch((error: unknown) => {
                    if (!isOccupied(error)) {
                        throw error;
                    }
                }),
            ),
            // `<name>.tmp` is where an earlier build staged every write of the name.
            rm(`${join(directory, name)}.tmp`, { force: true }),
        ]);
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
            if ((STAGING_DIRECTORIES as ReadonlyArray<string>).includes(name)) {
                throw new Error(`@lunora/replica: '${name}' is one of the file store's staging directories, and cannot name a blob`);
            }

            const stagingDirectory = await stagingFor(name);

            const target = join(directory, name);
            const temporary = join(stagingDirectory, randomUUID());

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
