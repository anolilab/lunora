/** Reading and proposing the `lunora/import-*.json` mapping files. */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

import { LunoraError } from "@lunora/errors";

import type { Logger } from "../../util/logger";
import resolveImportFile from "./schema-directory-file";

/**
 * Read a mapping file's JSON. Returns `undefined`, after logging `missingMessage`, only when the file does not exist; an
 * unreadable or non-JSON file throws.
 */
const readMappingJson = async (
    cwd: string,
    file: string,
    logger: Logger,
    missingMessage: (relative: string) => string,
): Promise<{ parsed: unknown; path: string } | undefined> => {
    const relative = await resolveImportFile(cwd, file, logger);
    const mappingPath = join(cwd, relative);
    let content: string;

    try {
        content = await readFile(mappingPath, "utf8");
    } catch (error: unknown) {
        if ((error as { code?: string }).code === "ENOENT") {
            logger.info(missingMessage(relative));

            return undefined;
        }

        throw error;
    }

    try {
        return { parsed: JSON.parse(content) as unknown, path: mappingPath };
    } catch (error: unknown) {
        throw new LunoraError("INTERNAL", `${mappingPath}: invalid JSON — ${error instanceof Error ? error.message : String(error)}`, { cause: error });
    }
};

/**
 * Write a candidate mapping. `wx` is the point: a re-scan must not replace a mapping the operator has reviewed with
 * fresh guesses.
 */
const writeCandidateMapping = async (mapping: unknown, cwd: string, file: string, logger: Logger, reviewHint: string): Promise<void> => {
    const mappingPath = join(cwd, await resolveImportFile(cwd, file, logger));
    const serialized = `${JSON.stringify(mapping, undefined, 4)}\n`;

    await mkdir(dirname(mappingPath), { recursive: true });

    try {
        await writeFile(mappingPath, serialized, { encoding: "utf8", flag: "wx" });
        logger.success(`wrote candidate mapping to ${mappingPath} — ${reviewHint}, then re-run without --scan`);
    } catch (error: unknown) {
        if ((error as { code?: string }).code !== "EEXIST") {
            throw error;
        }

        logger.warn(`${mappingPath} already exists — leaving it untouched. Candidate mapping:`);
        logger.info(serialized);
    }
};

export { readMappingJson, writeCandidateMapping };
