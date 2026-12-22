import { existsSync } from "node:fs";
import { join } from "node:path";

import type { Logger } from "./logger";

/** Where the CLI kept its files before it read `schemaDir`, whatever the project configured. */
const DEFAULT_SCHEMA_DIRECTORY = "lunora";

/**
 * The path, relative to the project, of a file or directory the CLI or its user keeps beside `schema.ts`. A project
 * with a custom `schemaDir` may still have it under `lunora/`: that one stays in use, with a warning, because reading
 * the new path as "none yet" would drop a migration snapshot, a confirmed mapping or a transfer checkpoint.
 */
const resolveSchemaDirectoryFile = (projectRoot: string, schemaDirectory: string, name: string, logger: Logger): string => {
    const current = join(schemaDirectory, name);
    const previous = join(DEFAULT_SCHEMA_DIRECTORY, name);

    if (current === previous || existsSync(join(projectRoot, current)) || !existsSync(join(projectRoot, previous))) {
        return current;
    }

    logger.warn(`using ${previous}, but this project's schemaDir is "${schemaDirectory}" — move it to ${current}`);

    return previous;
};

export default resolveSchemaDirectoryFile;
