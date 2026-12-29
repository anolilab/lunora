/**
 * Shared core behind the per-kind `*-info.ts` discovery modules (agents,
 * workflows, containers, queues, flags): probe for the declaring file under
 * `lunora/`, run the `@lunora/codegen` discovery call in a fresh ts-morph
 * project, and fold a parse failure into an error message. A missing file is
 * not an error (`{}`); callers decide whether a parse error is a warning
 * (validator) or ignorable (inference).
 */
import { existsSync } from "node:fs";
import { join } from "node:path";

import type { ProjectOptions } from "ts-morph";
import { Project } from "ts-morph";

interface DiscoverIrResult<T> {
    /** Parse error message, when the file exists but could not be analyzed. */
    error?: string;
    /** The discovery result; absent when the file is missing or parsing failed. */
    value?: T;
}

/**
 * Project options for a discoverer that only reads the declaring file and the import bindings written in it, so the
 * program need not load the import graph or the lib files behind it (100 to 300 files for a scaffolded app) to answer a
 * syntax question. Not for a discoverer that follows an import into another module: it would lose what that module holds.
 */
const LOCAL_FILE_PROJECT = { compilerOptions: { noResolve: true }, skipFileDependencyResolution: true, skipLoadingLibFiles: true } satisfies ProjectOptions;

/**
 * `filename` is the declaring file to probe for; `undefined` probes only the
 * schema directory, for a kind declared in more than one file (queues: the root
 * `queues.ts` plus each module's), whose discovery finds the files itself.
 */
const discoverIr = <T>(
    projectRoot: string,
    schemaDirectory: string,
    filename: string | undefined,
    discover: (project: Project, directory: string) => T,
    projectOptions: ConstructorParameters<typeof Project>[0] = {},
): DiscoverIrResult<T> => {
    if (!existsSync(join(projectRoot, schemaDirectory, filename ?? ""))) {
        return {};
    }

    try {
        const project = new Project({ skipAddingFilesFromTsConfig: true, useInMemoryFileSystem: false, ...projectOptions });

        return { value: discover(project, join(projectRoot, schemaDirectory)) };
    } catch (error: unknown) {
        return { error: error instanceof Error ? error.message : String(error) };
    }
};

export type { DiscoverIrResult };
export { discoverIr, LOCAL_FILE_PROJECT };
