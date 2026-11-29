import { existsSync } from "node:fs";
import { join, resolve } from "node:path";

import type { CodegenFindings, CodegenInputRecord } from "@lunora/codegen";
import {
    clearCodegenInputRecord,
    createCodegenProject,
    recordCodegenReads,
    refreshCodegenProject,
    runCodegen,
    unchangedCodegenInputs,
    writeCodegenInputRecord,
} from "@lunora/codegen";
import type { FindingLogger } from "@lunora/config";
import { blockingFindingsMessage, hasPostCodegenScript, LUNORA_TAG, reportCodegenFindings, STRICT_ADVISORIES_ENV, writeApiSpecMarker } from "@lunora/config";
import { reconcileWranglerExtras, wranglerCodegenInputs } from "@lunora/config/cloudflare";
import type { Project } from "ts-morph";

import type { ResolvedLunoraRspackOptions } from "./types";

/** The three channels this module reports through — `console` satisfies it, as does Rspack's `Logger`. */
interface CodegenLogger extends FindingLogger {
    info: (message: string) => void;
}

/** {@link runCodegenPass}'s result: each field is set only when that step failed or escalates. */
interface CodegenPassResult {
    /** An ERROR-level advisory or platform diagnostic; the caller decides whether it stops a build. */
    blockingMessage?: string;
    /** `.lunora/api-spec.json` could not be written. Output exists anyway, so dev logs it and keeps going. */
    markerFailure?: string;
}

/** A watch session's record of what its codegen passes read, and whether this pass may reuse output that record vouches for. */
interface CodegenInputSession {
    /** Every input this session's passes read; a pass on the reused Project reads only part of the program anew. */
    reads: Set<string>;
    reuse: boolean;
}

/** The options a pass's output depends on that are not files it reads. */
const codegenKeyOptions = (options: ResolvedLunoraRspackOptions): Readonly<Record<string, unknown>> => {
    return { apiSpec: options.apiSpec, lazyFunctions: options.lazyFunctions, lunoraDirectory: options.schemaDir, target: options.target };
};

/** Everything a finished pass reports and decides from its findings, shared by a pass and a reused start. */
const settleCodegenPass = (options: ResolvedLunoraRspackOptions, findings: CodegenFindings, logger: CodegenLogger): CodegenPassResult => {
    reconcileWranglerExtras(options.projectRoot, findings.cronTriggers, logger);

    // Reported, not thrown: the output is already written, so a marker that cannot be recorded must not stop the
    // post-codegen hook from running. The caller decides whether it fails the build.
    let markerFailure: string | undefined;

    try {
        writeApiSpecMarker(options.projectRoot, options.apiSpec);
    } catch (error: unknown) {
        markerFailure = `${LUNORA_TAG} could not write the API spec marker: ${error instanceof Error ? error.message : String(error)}`;

        logger.error(markerFailure);
    }

    reportCodegenFindings(findings, logger);

    return {
        blockingMessage: blockingFindingsMessage(findings, { strictAdvisories: process.env[STRICT_ADVISORIES_ENV] !== "0" }),
        markerFailure,
    };
};

/**
 * The output the last recorded pass left, when nothing it read has changed: on a large backend that pass is most of a
 * dev start. Never with a `postcodegen` script, whose own inputs nothing records.
 */
const reuseUnchangedOutput = (options: ResolvedLunoraRspackOptions, logger: CodegenLogger, session: CodegenInputSession): CodegenPassResult | undefined => {
    if (hasPostCodegenScript(options.projectRoot)) {
        return undefined;
    }

    let record: CodegenInputRecord | undefined;

    try {
        record = unchangedCodegenInputs(options.projectRoot, options.schemaDir, codegenKeyOptions(options));
    } catch {
        // A file that vanished mid-check: run codegen, as for any other change.
        return undefined;
    }

    if (record === undefined) {
        return undefined;
    }

    for (const [path] of record.entries) {
        session.reads.add(resolve(options.projectRoot, path));
    }

    logger.info(`${LUNORA_TAG} codegen inputs unchanged, reused ${options.schemaDir}/_generated — \`lunora codegen\` regenerates it`);

    return settleCodegenPass(options, record.findings, logger);
};

/** Record what a successful pass read, for the next start to reuse; a failure to record costs only that shortcut. */
const recordCodegenInputs = (
    options: ResolvedLunoraRspackOptions,
    logger: CodegenLogger,
    session: CodegenInputSession,
    run: { findings: CodegenFindings; project: Project; reads: ReadonlySet<string> },
): void => {
    for (const path of run.reads) {
        session.reads.add(path);
    }

    try {
        if (hasPostCodegenScript(options.projectRoot)) {
            clearCodegenInputRecord(options.projectRoot);
        } else {
            writeCodegenInputRecord(options.projectRoot, options.schemaDir, codegenKeyOptions(options), session.reads, run);
        }
    } catch (error: unknown) {
        logger.warn(`${LUNORA_TAG} codegen could not record its inputs (${error instanceof Error ? error.message : String(error)})`);
    }
};

/**
 * Run `@lunora/codegen` once and report everything it found.
 *
 * Never throws for a *schema* problem — advisories and platform diagnostics are
 * logged and folded into the returned blocking message, so the caller decides
 * whether they stop a build. A codegen *crash* (an unparseable `lunora/`, a
 * non-static cron expression) does throw: that is broken input the developer must
 * see, and the caller turns it into a compilation error rather than letting it
 * reject a hook.
 *
 * A missing `schema.ts` is the normal state of an uninitialised project, so it
 * warns and returns `undefined` rather than failing — matching `lunora codegen`.
 *
 * Returns the blocking message, or `undefined` when nothing is ERROR-level.
 */
const runCodegenPass = (
    options: ResolvedLunoraRspackOptions,
    logger: CodegenLogger,
    getProject?: () => Project,
    session?: CodegenInputSession,
): CodegenPassResult => {
    const schemaPath = join(options.projectRoot, options.schemaDir, "schema.ts");

    if (!existsSync(schemaPath)) {
        logger.warn(`${LUNORA_TAG} no schema found at ${schemaPath} — run \`lunora init\` or create it, then rebuild.`);

        return {};
    }

    const reused = session?.reuse === true ? reuseUnchangedOutput(options, logger, session) : undefined;

    if (reused !== undefined) {
        return reused;
    }

    // Recorded from the Project's build onward, wrangler config included: everything the output was made from. Only a
    // watch pass has a session to record for; a build reads `node:fs` unpatched.
    const generate = () => {
        const project = getProject?.() ?? createCodegenProject(join(options.projectRoot, options.schemaDir));

        return {
            project,
            result: runCodegen({
                apiSpec: options.apiSpec,
                lazyFunctions: options.lazyFunctions,
                lunoraDirectory: options.schemaDir,
                project,
                projectRoot: options.projectRoot,
                target: options.target,
                ...wranglerCodegenInputs(options.projectRoot),
            }),
        };
    };
    let run: ReturnType<typeof generate>;

    try {
        if (session === undefined) {
            run = generate();
        } else {
            const recorded = recordCodegenReads(generate);

            run = recorded.result;

            // Before the cron reconcile below rewrites wrangler.jsonc: the record vouches for the config this pass read.
            recordCodegenInputs(options, logger, session, { findings: run.result, project: run.project, reads: recorded.paths });
        }
    } catch (error: unknown) {
        // The output a failed pass leaves is not one the next start may trust.
        if (session !== undefined) {
            clearCodegenInputRecord(options.projectRoot);
        }

        throw error;
    }

    return settleCodegenPass(options, run.result, logger);
};

/**
 * A ts-morph `Project` reused across rebuilds, refreshed from disk before each
 * pass. Re-parsing the user's whole TS program on every save is the difference
 * between a sub-second and a multi-second rebuild, which is the entire reason
 * codegen exposes `createCodegenProject` / `refreshCodegenProject`.
 *
 * A codegen run that threw does not drop it: the only files codegen writes into
 * the Project are generated ones, and the next refresh re-reads every file the
 * Project holds from disk. A refresh that throws does, since it may have left
 * the Project half-synced. `drop()` is for a `tsconfig.json` change (a new path
 * alias, a changed `include`), which `refreshCodegenProject` cannot see because
 * it only re-reads files the program already knows about.
 */
const createReusableProject = (lunoraDirectory: string): { drop: () => void; get: () => Project } => {
    let project: Project | undefined;

    return {
        drop: (): void => {
            project = undefined;
        },
        get: (): Project => {
            if (project === undefined) {
                project = createCodegenProject(lunoraDirectory);
            } else {
                try {
                    refreshCodegenProject(project, lunoraDirectory);
                } catch (error: unknown) {
                    project = undefined;

                    throw error;
                }
            }

            return project;
        },
    };
};

export type { CodegenInputSession, CodegenLogger };
export { createReusableProject, runCodegenPass };
