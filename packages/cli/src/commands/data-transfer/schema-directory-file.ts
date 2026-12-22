import type { Logger } from "../../util/logger";
import resolveSchemaDirectoryFile from "../../util/schema-directory-file";

/** Loaded on use: `@lunora/config` brings `ts-morph`, which a plain NDJSON import never needs. */
const resolveImportFile = async (cwd: string, name: string, logger: Logger): Promise<string> => {
    const { resolveSchemaDirectory } = await import("@lunora/config");

    return resolveSchemaDirectoryFile(cwd, resolveSchemaDirectory(cwd), name, logger);
};

export default resolveImportFile;
