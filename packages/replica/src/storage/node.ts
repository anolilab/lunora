import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

import type { ByteStore } from "./types";

const isMissing = (error: unknown): boolean => typeof error === "object" && error !== null && (error as { code?: unknown }).code === "ENOENT";

/**
 * A {@link ByteStore} of plain files in `directory`, for a Node client. A write
 * goes to a temporary file and is renamed over the target, so a process killed
 * mid-write leaves the previous snapshot intact.
 * @param directory Created when missing.
 * @experimental
 */
const fileByteStore = (directory: string): ByteStore => {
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
            await Promise.all([rm(target, { force: true }), rm(`${target}.tmp`, { force: true })]);
        },
        async write(name, bytes) {
            await mkdir(directory, { recursive: true });

            const target = join(directory, name);
            const temporary = `${target}.tmp`;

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
