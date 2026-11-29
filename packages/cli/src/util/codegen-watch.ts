/**
 * Codegen watch loop for `lunora dev` — the non-Vite counterpart to the
 * `@lunora/vite` codegen plugin's `buildStart` + watcher. Runs `@lunora/codegen`
 * once on startup and again (debounced) whenever a file under `lunora/` changes,
 * so `_generated/*` stays in sync with the schema and functions while you edit.
 *
 * Each successful run chains the project's `postcodegen` hook, the same one
 * `prepare` and `deploy` run — without it `lunora dev` regenerated and then left
 * a project's post-step unapplied, so the dev server compiled output the same
 * project's build would have finished.
 *
 * Two things that follow from running arbitrary project code inside a file
 * watcher, both of which the hook-less version could not do: the loop can
 * retrigger itself (see {@link HOOK_SETTLE_MS}) and it can outlive `close()`
 * (see {@link CodegenWatcherHandle.close}).
 *
 * `lunora dev` serves Studio from this same process, and a Studio schema or
 * policy edit runs codegen in its own request. The watcher's event for that
 * write therefore runs only the hook, not codegen again.
 *
 * The Vite and framework-worker flavors don't reach here — their ongoing
 * regeneration is owned by `@lunora/vite`'s codegen plugin, which runs the same
 * hook from its own `buildStart` and watcher, with the same self-retrigger
 * guard. `runPostCodegenHook` moved to `@lunora/config` so both can call it;
 * `./post-codegen-hook` is now a re-export of that. So this file is the second
 * caller of one shared hook, not the only place it runs — running it again on
 * a Vite project's behalf would execute an arbitrary project script twice per
 * regeneration.
 */
import { createHash } from "node:crypto";
import type { FSWatcher } from "node:fs";
import { existsSync, readFileSync, statSync, watch } from "node:fs";
import { dirname, isAbsolute, join } from "node:path";

import type { CodegenFindings, CodegenInputRecord, CodegenOptions } from "@lunora/codegen";
import {
    clearCodegenInputRecord,
    createCodegenProject,
    findTsconfig,
    PROJECT_CONFIG_FILENAMES,
    projectConfigCandidatePaths,
    readServiceBindings,
    recordCodegenReads,
    refreshCodegenProject,
    runCodegen,
    unchangedCodegenInputs,
    writeCodegenInputRecord,
} from "@lunora/codegen";
import { hasPostCodegenScript, resolveLazyFunctions } from "@lunora/config";
import { reconcileStudioAssets, WRANGLER_FILES, wranglerCodegenInputs } from "@lunora/config/cloudflare";
import { consumeStudioWrite, STUDIO_WRITE_TEMP_SUFFIX } from "@lunora/config/studio-host";
import { LunoraError } from "@lunora/errors";
import type { Project } from "ts-morph";
import { ts } from "ts-morph";

import { renderCodegenFailure } from "./codegen-error";
import type { Logger } from "./logger";
import reportPlatformDiagnostics from "./platform-diagnostics";
import { runPostCodegenHook } from "./post-codegen-hook";
import type { Spawner } from "./spawn";

const DEFAULT_DEBOUNCE_MS = 100;

/** An input of an RPC service's declaration snapshot: a source (`.js` too, under `allowJs`) or a tsconfig. */
const SERVICE_SOURCE_RE = /(?:\.[cm]?[jt]sx?|(?:^|[/\\])tsconfig(?:\..+)?\.json)$/u;

/**
 * How long after a `postcodegen` run the watcher ignores changes under
 * `lunora/`.
 *
 * Without it the loop can drive itself forever. `runCodegen` only ever writes
 * into `_generated/`, which the watcher already filters out, so before the hook
 * existed self-triggering was structurally impossible. A `postcodegen` script is
 * arbitrary project code run at the project root, though — `prettier --write .`,
 * a codemod, anything that stamps a file under `lunora/` — and each of its
 * writes wakes the watcher, which regenerates, which runs the hook again. That
 * is a package-manager subprocess every ~100ms for as long as `lunora dev` is
 * up.
 *
 * This window covers only the writes that land as the hook EXITS; the writes it
 * makes while running are covered by the separate `hookRunning` flag, because a
 * window armed on resolve cannot filter an event that arrived before it.
 *
 * The known ceiling: a hook that writes from a detached background process, or
 * later than this window after exiting, still loops. Closing that properly means
 * watching only the files codegen actually reads rather than the whole subtree —
 * worth doing if anyone hits it, not worth pre-building.
 */
const HOOK_SETTLE_MS = 300;

/** Splits a watch filename into path segments to detect `_generated` writes. */
const PATH_SEGMENT_SEPARATOR = /[/\\]/u;

/** A file's contents, or `""` when it is absent or unreadable. */
const readFileOrEmpty = (path: string): string => {
    try {
        return readFileSync(path, "utf8");
    } catch {
        return "";
    }
};

/** A file's modification time and size, or `""` when it is absent. */
const statOrEmpty = (path: string): string => {
    try {
        const { mtimeMs, size } = statSync(path);

        return `${String(mtimeMs)}:${String(size)}`;
    } catch {
        return "";
    }
};

/**
 * Lockfiles and install markers. A dependency update rewrites one of these, and a cached Project keeps the declarations it read from
 * `node_modules`, which `refreshCodegenProject` never re-reads.
 */
const INSTALL_MARKERS = [
    "pnpm-lock.yaml",
    "package-lock.json",
    "yarn.lock",
    "bun.lock",
    "node_modules/.modules.yaml",
    "node_modules/.package-lock.json",
    "node_modules/.yarn-integrity",
];

/** `projectRoot` and every directory above it, nearest first: a workspace keeps its lockfile and `node_modules` above the project. */
const directoriesAbove = (projectRoot: string): string[] => {
    const parent = dirname(projectRoot);

    return parent === projectRoot ? [projectRoot] : [projectRoot, ...directoriesAbove(parent)];
};

/**
 * What a tsconfig resolves to once its `extends` chain is applied, without its file list. The `include` globs are the costly part of
 * the watch's input check, and a file they newly match is not seen until the project is next rebuilt. This is the trade for not
 * globbing the whole include tree on every save.
 */
const tsconfigSettings = (tsconfigPath: string): string => {
    const host: ts.ParseConfigFileHost = { ...ts.sys, onUnRecoverableConfigFileDiagnostic: () => undefined, readDirectory: () => [] };
    const parsed = ts.getParsedCommandLineOfConfigFile(tsconfigPath, {}, host);

    return parsed === undefined ? "" : JSON.stringify(parsed.options);
};

/**
 * The tsconfig and its settings, `lunora.config.*` contents and install state a cached Project was built from. `refreshCodegenProject`
 * only re-reads files the program already knows about, so a changed `paths`, `include` or `codegen.exclude`, and a dependency update, are
 * invisible to it and need a fresh Project.
 */
const readProjectInputs = (projectRoot: string, absoluteLunoraDirectory: string): string => {
    const tsconfigPath = findTsconfig(absoluteLunoraDirectory);
    const configPaths = new Set([...projectConfigCandidatePaths(absoluteLunoraDirectory), ...PROJECT_CONFIG_FILENAMES.map((name) => join(projectRoot, name))]);
    const configs = [...configPaths].map((path) => `${path}\n${readFileOrEmpty(path)}`);
    const installs = directoriesAbove(projectRoot).flatMap((directory) =>
        INSTALL_MARKERS.map((marker) => `${join(directory, marker)}\n${statOrEmpty(join(directory, marker))}`),
    );

    // The path matters too: a nearer tsconfig with identical bytes resolves paths against another directory. The bytes matter as well,
    // since `include` and `files` are not in the settings.
    const tsconfig = tsconfigPath === undefined ? "" : `${tsconfigPath}\n${readFileOrEmpty(tsconfigPath)}\n${tsconfigSettings(tsconfigPath)}`;

    return [tsconfig, ...configs, ...installs].join("\0");
};

interface ReusableProject {
    /** Forget the Project, so the next `get()` builds a fresh one. */
    drop: () => void;
    /** The cached Project refreshed from disk, or a new one on first use or after a project-input change. */
    get: () => Project;
}

/**
 * Holds the ts-morph Project across watch runs, as `@lunora/vite` and
 * `@lunora/rspack` do: built on first use, then refreshed from disk, so a save
 * costs a re-read of the changed files instead of a cold TypeScript program
 * build. A changed tsconfig or `lunora.config.*` (see
 * {@link readProjectInputs}) rebuilds it.
 */
const createReusableProject = (projectRoot: string, absoluteLunoraDirectory: string): ReusableProject => {
    let project: Project | undefined;
    let projectInputs: string | undefined;

    return {
        drop: (): void => {
            project = undefined;
        },
        get: (): Project => {
            const inputs = readProjectInputs(projectRoot, absoluteLunoraDirectory);

            if (project === undefined || inputs !== projectInputs) {
                projectInputs = inputs;
                project = createCodegenProject(absoluteLunoraDirectory);
            } else {
                refreshCodegenProject(project, absoluteLunoraDirectory);
            }

            return project;
        },
    };
};

/** The options a codegen run's output depends on that are not files it reads: the key its input record is read against. */
const codegenKeyOptions = (
    options: Pick<CodegenWatcherOptions, "apiSpec" | "lazyFunctions" | "target">,
    lunoraDirectory: string,
): Readonly<Record<string, unknown>> => {
    return { apiSpec: options.apiSpec, lazyFunctions: resolveLazyFunctions(options.lazyFunctions), lunoraDirectory, target: options.target };
};

/** A finished run: its outcome, and for a successful one what the input record needs. */
type RunOutcome = { outcome: "failed" | "failed-after-write" } | { findings: CodegenFindings; outcome: "ok"; project: Project; reads: ReadonlySet<string> };

/**
 * Run codegen once, logging success or surfacing a parse/emit error without
 * throwing.
 *
 * Takes an options object rather than positionals: four of its fields are
 * already `CodegenWatcherOptions` fields, and the positional form existed only
 * to feed `setTimeout`'s trailing-argument passing — which a closure does just
 * as well, without leaving an argument order for the next parameter to get
 * wrong.
 *
 * A run that throws drops the reused Project: it may be left half-mutated, so
 * the next run starts clean.
 *
 * `runCodegen` writes `_generated/*` only once it has generated all of it, so a
 * failure inside it leaves the previous output; one in a step after it (the
 * Studio assets, the diagnostics report) leaves new output whose run never
 * reaches `postcodegen`, which `"failed-after-write"` reports.
 */
const runOnce = (
    options: Pick<CodegenWatcherOptions, "apiSpec" | "lazyFunctions" | "logger" | "projectRoot" | "target">,
    lunoraDirectory: string,
    reason: string,
    project: ReusableProject,
): RunOutcome => {
    const { apiSpec, lazyFunctions, logger, projectRoot, target } = options;
    let wrote = false;

    try {
        // Codegen takes a built Project, so a missing schema is reported here, before one is constructed and seeded.
        const schemaPath = join(projectRoot, lunoraDirectory, "schema.ts");

        if (!existsSync(schemaPath)) {
            throw new LunoraError("INTERNAL", `schema.ts not found at ${schemaPath}`);
        }

        // Recorded from the project's build onward, wrangler config included: everything the output was made from.
        const { paths, result } = recordCodegenReads(() => {
            const runProject = project.get();

            return {
                codegen: runCodegen({
                    apiSpec,
                    lazyFunctions: resolveLazyFunctions(lazyFunctions),
                    lunoraDirectory,
                    project: runProject,
                    projectRoot,
                    target,
                    ...wranglerCodegenInputs(projectRoot, target),
                }),
                runProject,
            };
        });

        wrote = true;
        reconcileStudioAssets(projectRoot, target, logger);

        logger.success(`codegen: wrote ${lunoraDirectory}/_generated (${reason})`);

        // The watcher is a codegen path like any other: without this the dev
        // loop emits a gated surface and says nothing about it.
        reportPlatformDiagnostics(result.codegen.platformDiagnostics, logger);

        return { findings: result.codegen, outcome: "ok", project: result.runProject, reads: paths };
    } catch (error: unknown) {
        project.drop();
        logger.error(renderCodegenFailure(error, reason));

        return { outcome: wrote ? "failed-after-write" : "failed" };
    }
};

/**
 * Reuse `_generated/` at startup when the run that wrote it recorded its inputs and none has changed: on a large backend
 * that run is most of a dev start. Never with a `postcodegen` script, whose own inputs nothing records.
 * @returns The inputs the reused run recorded, for this session's later records to extend; `undefined` to run codegen.
 */
const reuseUnchangedOutput = (
    options: Pick<CodegenWatcherOptions, "apiSpec" | "lazyFunctions" | "logger" | "projectRoot" | "target">,
    lunoraDirectory: string,
): Set<string> | undefined => {
    if (hasPostCodegenScript(options.projectRoot)) {
        return undefined;
    }

    let record: CodegenInputRecord | undefined;

    try {
        record = unchangedCodegenInputs(options.projectRoot, lunoraDirectory, codegenKeyOptions(options, lunoraDirectory));
    } catch {
        // A file that vanished mid-check: run codegen, as for any other change.
        return undefined;
    }

    if (record === undefined) {
        return undefined;
    }

    reconcileStudioAssets(options.projectRoot, options.target, options.logger);
    options.logger.success(`codegen: inputs unchanged, reused ${lunoraDirectory}/_generated (startup) — \`lunora codegen\` regenerates it`);
    reportPlatformDiagnostics(record.findings.platformDiagnostics, options.logger);

    return new Set(record.entries.map(([path]) => (isAbsolute(path) ? path : join(options.projectRoot, path))));
};

/**
 * A digest of the config files codegen would read: the content a codegen run generated from. A config save that leaves this
 * unchanged, such as a `postcodegen` hook rewriting the same bytes, has nothing new for codegen to read.
 */
const configDigest = (candidates: ReadonlyArray<string>): string => {
    const hash = createHash("sha256");

    for (const candidate of candidates) {
        hash.update(candidate).update("\0");

        // Presence is hashed on its own, so an empty file and no file at all are different inputs.
        if (existsSync(candidate)) {
            hash.update("present\0");

            try {
                hash.update(readFileSync(candidate));
            } catch {
                // Removed between the check and the read: recorded as unreadable, which still differs from its content.
                hash.update("unreadable");
            }
        } else {
            hash.update("absent");
        }

        hash.update("\0");
    }

    return hash.digest("hex");
};

/** The message and stack of a watch failure, so the warning says where it came from. */
const watchFailureDetail = (error: unknown): string => (error instanceof Error ? (error.stack ?? error.message) : String(error));

/**
 * The watchers for the folders that can hold a `lunora.config` codegen reads, each reporting only the candidate files in it.
 * Best effort: a folder the platform will not watch is skipped, and the Lunora folder's watch still runs.
 */
const watchConfigFolders = (
    candidates: ReadonlySet<string>,
    onConfigChange: (filename: string | undefined) => void,
    warn: (message: string) => void,
): FSWatcher[] => {
    const watchers: FSWatcher[] = [];

    for (const folder of new Set([...candidates].map((candidate) => dirname(candidate)))) {
        if (existsSync(folder)) {
            try {
                const watcher = watch(folder, (_event, filename) => {
                    // Some platforms report no name; the save may still be to a config, so it is forwarded as unnamed rather than dropped.
                    if (typeof filename !== "string") {
                        onConfigChange(undefined);
                    } else if (candidates.has(join(folder, filename))) {
                        onConfigChange(filename);
                    }
                });

                watcher.on("error", (error) => {
                    warn(`codegen watch: stopped watching ${folder} for lunora.config changes\n${watchFailureDetail(error)}`);
                    watcher.close();
                });
                watchers.push(watcher);
            } catch (error: unknown) {
                warn(`codegen watch: could not watch ${folder} for lunora.config changes\n${watchFailureDetail(error)}`);
            }
        }
    }

    return watchers;
};

/**
 * Start the codegen watch loop and return a handle to stop it. Regenerates on
 * startup, then on debounced changes under `lunora/` (ignoring writes to the
 * `_generated/` output to avoid a feedback loop). If the platform can't do a
 * recursive watch, it logs once and falls back to startup-only codegen.
 */
export const startCodegenWatch = (options: CodegenWatcherOptions): CodegenWatcherHandle => {
    const lunoraDirectory = options.lunoraDirectory ?? "lunora";
    const watchDirectory = join(options.projectRoot, lunoraDirectory);
    const debounceMs = options.debounceMs ?? DEFAULT_DEBOUNCE_MS;

    // `runOnce` is async only because of the `postcodegen` hook, and two of them
    // overlapping would let a second hook read output the first is still
    // rewriting.
    //
    // One in flight, at most one queued — NOT a promise chain. Chaining appends
    // a link per debounce fire, so a `postcodegen` slower than the edit rate
    // (a `tsc`, a patch script) builds an unbounded backlog of full
    // regenerations that each recompute state the next one supersedes, and keeps
    // spawning subprocesses long after typing stops. A later run subsumes every
    // earlier queued one, so collapsing to a single pending reason is both
    // correct and bounded. The synchronous `runOnce` this replaced got that
    // coalescing for free from the event loop.
    let closed = false;
    let running = false;
    let hookRunning = false;
    // `codegen: false` is a burst made only of studio writes, whose handler already
    // ran codegen. A run queued behind it for anything else needs codegen again.
    let pending: undefined | { codegen: boolean; reason: string };
    let settledAt = 0;
    // The config content the last codegen run read; a replayed config save that leaves it unchanged regenerates nothing.
    let codegenDigest: string | undefined;
    // Codegen also reads the app's wrangler config (cron triggers, the companion Worker's name and observability), at the project root.
    const configPaths = [...projectConfigCandidatePaths(watchDirectory), ...WRANGLER_FILES.map((name) => join(options.projectRoot, name))];
    let idle: Promise<void> = Promise.resolve();
    // Runs started so far, and whether the last one that finished left `_generated/*` usable: output that was written but never
    // finished, by a step after codegen or by the `postcodegen` hook failing, is not. A codegen run that fails before writing
    // leaves the previous output, and this as it was.
    let sequence = 0;
    let usable = true;
    const project = createReusableProject(options.projectRoot, watchDirectory);
    // Every input this session's runs read. A run after the first reuses the parsed program, so what it reads anew can be
    // less than the program; the union keeps the record from failing its completeness check over a file read earlier.
    // The config files are named, not left to the recorder: a read through an `fs` reference taken before the patch goes
    // unseen, and unlike a program file nothing would notice it missing.
    const sessionReads = new Set<string>(configPaths);
    const keyOptions = codegenKeyOptions(options, lunoraDirectory);
    // A run that wrote and then failed leaves output nothing finished; one that failed before writing leaves the last good one.
    const recordFailedRun = (outcome: "failed" | "failed-after-write"): void => {
        clearCodegenInputRecord(options.projectRoot);

        if (outcome === "failed-after-write") {
            usable = false;
        }
    };
    // Codegen for one queued run, or at startup the output a recorded earlier run left when nothing it read has changed.
    // Returns whether the output is current; a failed run has already been reported and recorded.
    const regenerate = (reason: string): boolean => {
        const reused = reason === "startup" ? reuseUnchangedOutput(options, lunoraDirectory) : undefined;

        if (reused !== undefined) {
            for (const path of reused) {
                sessionReads.add(path);
            }

            return true;
        }

        const run = runOnce(options, lunoraDirectory, reason, project);

        if (run.outcome !== "ok") {
            recordFailedRun(run.outcome);

            return false;
        }

        for (const path of run.reads) {
            sessionReads.add(path);
        }

        try {
            // A `postcodegen` script finishes the output from inputs nothing records, so its project never reuses it.
            if (hasPostCodegenScript(options.projectRoot)) {
                clearCodegenInputRecord(options.projectRoot);
            } else {
                writeCodegenInputRecord(options.projectRoot, lunoraDirectory, keyOptions, sessionReads, run);
            }
        } catch (error: unknown) {
            // Only the next start's shortcut depends on the record; this session's output is already written.
            options.logger.warn(`codegen: could not record its inputs (${error instanceof Error ? error.message : String(error)})`);
        }

        return true;
    };
    const generation = (): CodegenGeneration => {
        return { busy: running || pending !== undefined, idle, sequence, usable };
    };

    // Resolves when the STARTUP run — codegen plus the project's `postcodegen` —
    // has finished, so a caller can hold off work that reads generated output.
    // `runCodegen` itself is synchronous and completes before `startCodegenWatch`
    // returns; the hook is not, and it is the step that FINISHES the output, so
    // without this a dev server can bundle the unfinished copy.
    let resolveReady: () => void;
    const ready = new Promise<void>((resolve) => {
        resolveReady = resolve;
    });

    const enqueue = (reason: string, codegen: boolean): void => {
        if (closed) {
            return;
        }

        pending = { codegen: codegen || pending?.codegen === true, reason };

        if (running) {
            return;
        }

        running = true;
        idle = (async () => {
            try {
                // `close()` stops this by clearing `pending`, so the condition
                // covers both "nothing queued" and "shut down" without a second
                // flag to keep in step.
                while (pending !== undefined) {
                    const next = pending;

                    pending = undefined;
                    sequence += 1;

                    const runSequence = sequence;

                    // No hook on a failed run: `postcodegen` exists to finish
                    // generated output, and running it over a tree codegen did
                    // not write is the one way to make a bad state worse.
                    if (next.codegen) {
                        codegenDigest = configDigest(configPaths);
                    }
                    if (next.codegen && !regenerate(next.reason)) {
                        continue;
                    }

                    // `hookRunning` covers the hook's whole lifetime, not just
                    // the window after it. The settle window alone is armed only
                    // once the hook RESOLVES, so a hook that writes early and
                    // runs longer than the window leaves its own event
                    // unfiltered — it queues a rerun, whose hook writes again,
                    // forever. Every realistic `postcodegen` (a `tsc`, a patch
                    // script) takes longer than the window, so that is the common
                    // case, not the exotic one. The window still covers the
                    // writes that land as the hook exits.
                    hookRunning = true;

                    let hookFailed = false;
                    let hookRan = false;

                    try {
                        // `stdoutToStderr` for the same reason `deploy` passes
                        // it: `lunora dev` turns on JSON logging whenever an AI
                        // agent is detected, not only under an explicit flag, and
                        // the hook's stdout is otherwise inherited onto the same
                        // fd the NDJSON stream writes to.
                        //
                        // A failure is reported by the hook itself and
                        // deliberately not acted on here: unlike
                        // `prepare`/`deploy` the dev loop must keep running,
                        // because the next edit is the chance to fix it.
                        // eslint-disable-next-line no-await-in-loop -- serializing runs IS the invariant; a parallel version would let one hook read output another is mid-write
                        const hook = await runPostCodegenHook({
                            cwd: options.projectRoot,
                            logger: options.logger,
                            spawner: options.spawner,
                            stdoutToStderr: options.jsonLogs,
                        });

                        // Armed only when a hook actually ran — otherwise every
                        // regeneration would deafen the watcher to real edits for
                        // no reason.
                        if (hook.ran) {
                            settledAt = Date.now();
                        }

                        hookFailed = hook.error !== undefined;
                        hookRan = hook.ran;
                    } finally {
                        hookRunning = false;
                    }

                    // After the hook, so a listener that reads generated output reads the finished copy. A failed
                    // codegen run `continue`s past this: nothing it would read has changed. A failed hook skips it too:
                    // the output it left may be half-written, and the running app keeps serving until the next edit.
                    usable = !hookFailed;

                    if (!hookFailed) {
                        options.onSettled?.({ hookRan, sequence: runSequence, startup: next.reason === "startup" });
                    }
                }
            } catch (error: unknown) {
                // `runOnce` reports rather than throws, so this is the
                // unforeseen path — logged, not swallowed. An empty catch here
                // would be the same silent-skip defect this change set exists to
                // remove from `warnAboutExportGaps`.
                options.logger.error(`codegen watch: ${error instanceof Error ? error.message : String(error)}`);
            } finally {
                running = false;
                resolveReady();
            }
        })();
    };

    enqueue("startup", true);

    const unavailable = (cause: string): CodegenWatcherHandle => {
        options.logger.warn(`codegen watch unavailable (${cause}) — schema edits will NOT auto-regenerate. Run \`lunora codegen\` manually after each edit.`);

        return {
            close: () => {
                closed = true;
                pending = undefined;

                return idle;
            },
            generation,
            ready,
            watchAvailable: false,
        };
    };

    let timer: NodeJS.Timeout | undefined;
    let watcher: FSWatcher | undefined;

    // `fs.watch` reports a missing directory inconsistently across platforms — some
    // throw ENOENT synchronously, others (recursive watch on Linux) only surface it
    // via an async `error` event that can't flip the synchronously-returned flag. Check
    // up front so the degraded state is deterministic regardless of platform.
    if (!existsSync(watchDirectory)) {
        return unavailable(`no such directory: ${watchDirectory}`);
    }

    // Files under `lunora/` changed in the current debounce burst, classified
    // once it fires. Classifying each event would treat the second event one
    // write raises (macOS reports a rename twice) as a developer save.
    const burst = new Set<string>();
    // Set by a change that cannot be a studio write: an unnamed event, or one
    // under an RPC service folder.
    let burstNeedsCodegen = false;

    const onEvent = (path: string | undefined, label: string): void => {
        // Skip anything a `postcodegen` run wrote, so a hook that touches a
        // watched file doesn't retrigger it: while it runs, and for a settle
        // window after it exits. See HOOK_SETTLE_MS. Studio writes are the
        // exception below.
        if (hookRunning || Date.now() - settledAt < HOOK_SETTLE_MS) {
            // Also drop a debounce an earlier event already scheduled —
            // otherwise the hook's first write still lands a queued rerun on
            // the way in.
            if (timer) {
                clearTimeout(timer);
                timer = undefined;
            }

            // A studio write is the one event here the hook cannot have made, and
            // its handler ran codegen but not the hook, so it still gets a
            // hook-only run once this one settles. Every record is spent, so a
            // second event for the same write cannot queue another.
            let studioWrite = false;

            for (const changed of [...burst, path]) {
                if (changed !== undefined && consumeStudioWrite(changed)) {
                    studioWrite = true;
                }
            }

            burst.clear();
            burstNeedsCodegen = false;

            if (studioWrite) {
                enqueue(`change: ${label}`, false);
            }

            return;
        }

        if (path === undefined) {
            burstNeedsCodegen = true;
        } else {
            burst.add(path);
        }

        if (timer) {
            clearTimeout(timer);
        }

        timer = setTimeout(() => {
            // A studio handler ran codegen from its own write before the event
            // arrived, so a burst of nothing but those needs only the hook.
            const echoes = [...burst].map((changed) => consumeStudioWrite(changed));
            const codegen = burstNeedsCodegen || echoes.includes(false);

            burst.clear();
            burstNeedsCodegen = false;
            enqueue(`change: ${label}`, codegen);
        }, debounceMs);
    };

    // An RPC service's folder too: `_generated/services/` snapshots its types.
    const serviceWatchers: FSWatcher[] = [];
    // The config files codegen reads (`codegen.exclude`, `codegen.lazyFunctions`, the wrangler config) sit beside the Lunora folder or
    // above it, outside the watched tree, so each folder that can hold one is watched for those files alone.
    const configWatchers: FSWatcher[] = [];
    const configCandidates = new Set(configPaths);
    // A config save that lands while a hook runs, or in its settle window, is replayed once the window is over. The hook's own
    // writes are dropped there; a save of the config is not one of them, so it must not be lost.
    let configReplay: ReturnType<typeof setTimeout> | undefined;
    const replayConfigEvent = (filename: string | undefined): void => {
        if (closed) {
            return;
        }

        if (!hookRunning && Date.now() - settledAt >= HOOK_SETTLE_MS) {
            clearTimeout(configReplay);
            // A hook rewriting identical content ends the cycle here: the bytes codegen last read are still the bytes there are.
            // An event that names no file cannot be checked, so it regenerates.
            if (filename === undefined || configDigest(configPaths) !== codegenDigest) {
                onEvent(undefined, filename ?? "?");
            }

            return;
        }

        clearTimeout(configReplay);
        configReplay = setTimeout(() => {
            replayConfigEvent(filename);
        }, HOOK_SETTLE_MS);
    };

    try {
        watcher = watch(watchDirectory, { recursive: true }, (_event, filename) => {
            if (typeof filename !== "string") {
                onEvent(undefined, "?");

                return;
            }

            // Skip writes to the generated output so regeneration doesn't retrigger itself, and the
            // temporary file a studio write renames into place: the rename raises its own event.
            if (filename.split(PATH_SEGMENT_SEPARATOR).includes("_generated") || filename.endsWith(STUDIO_WRITE_TEMP_SUFFIX)) {
                return;
            }

            onEvent(join(watchDirectory, filename), filename);
        });

        for (const service of readServiceBindings(options.projectRoot).services) {
            if (service.rpcEntrypoint !== undefined) {
                const serviceWatcher = watch(dirname(service.wranglerPath), { recursive: true }, (_event, filename) => {
                    if (typeof filename === "string" && SERVICE_SOURCE_RE.test(filename) && !filename.split(PATH_SEGMENT_SEPARATOR).includes("node_modules")) {
                        onEvent(undefined, filename);
                    }
                });

                // A watcher error arrives as an event (a removed service folder on
                // Windows), past the `try`; unhandled, it would end `lunora dev`.
                serviceWatcher.on("error", (error) => {
                    options.logger.warn(`codegen watch: stopped watching service "${service.name}" (${error.message})`);
                    serviceWatcher.close();
                });
                serviceWatchers.push(serviceWatcher);
            }
        }
        configWatchers.push(
            ...watchConfigFolders(
                configCandidates,
                (filename) => {
                    replayConfigEvent(filename);
                },
                (message) => {
                    options.logger.warn(message);
                },
            ),
        );
    } catch (error: unknown) {
        watcher?.close();

        for (const serviceWatcher of serviceWatchers) {
            serviceWatcher.close();
        }

        for (const configWatcher of configWatchers) {
            configWatcher.close();
        }

        return unavailable(error instanceof Error ? error.message : String(error));
    }

    // At this point the catch block has returned early, so `watcher` was
    // assigned by `fs.watch` and is guaranteed non-null.
    const liveWatcher = watcher;

    return {
        close: () => {
            closed = true;
            pending = undefined;

            if (timer) {
                clearTimeout(timer);
            }

            clearTimeout(configReplay);

            liveWatcher.close();

            for (const serviceWatcher of serviceWatchers) {
                serviceWatcher.close();
            }

            for (const configWatcher of configWatchers) {
                configWatcher.close();
            }

            // Clearing `pending` stops the loop before its next iteration, and
            // the returned promise settles once the current one finishes. Nothing
            // cancels a `postcodegen` child already spawned — a caller that
            // exits the process without awaiting this leaves it orphaned,
            // mid-write, on an inherited stdout.
            return idle;
        },
        generation,
        ready,
        watchAvailable: true,
    };
};

export interface CodegenWatcherOptions {
    /** Which API spec(s) to emit. Defaults to codegen's `"openapi"` when omitted. */
    apiSpec?: CodegenOptions["apiSpec"];
    /** Debounce window for coalescing rapid edits. Defaults to 100ms. */
    debounceMs?: number;

    /**
     * The caller's logs are NDJSON on stdout, so the `postcodegen` hook's own
     * stdout must be routed to stderr or it corrupts the stream. `lunora dev`
     * turns this on for `--json` AND for a detected AI agent.
     */
    jsonLogs?: boolean;

    /** Opt into per-module lazy function loading; omitted keeps the eager registry. */
    lazyFunctions?: CodegenOptions["lazyFunctions"];
    logger: Logger;
    /** Override the lunora subdirectory name. Defaults to `"lunora"`. */
    lunoraDirectory?: string;

    /**
     * Called after each run whose codegen and `postcodegen` both succeeded. `startup` marks the run the watcher starts with (an
     * edit queued behind it folds into it and clears the flag); its codegen writes before `startCodegenWatch` returns, so only a
     * `postcodegen` hook (`hookRan`) can change `_generated/*` after that. A dev server that loads `_generated/*` itself reloads
     * here rather than on the raw file event, which fires mid-write.
     */
    onSettled?: (run: { hookRan: boolean; sequence: number; startup: boolean }) => void;
    /** Project root containing the `lunora/` directory. */
    projectRoot: string;
    /** Process spawner for the `postcodegen` hook. Injectable so tests need no real subprocess. */
    spawner?: Spawner;
    /** Deploy target the emitted `ctx.*` surface is tailored to. Resolved by the caller; falls back to `"target"` in `lunora.config.*`, then `"cloudflare"`. */
    target?: string;
}

/** A snapshot of the watcher's runs; see {@link CodegenWatcherHandle.generation}. */
export interface CodegenGeneration {
    /** A run is in progress or queued. */
    busy: boolean;
    /** Settles when the runs in progress when this was read, and any queued behind them, have finished. */
    idle: Promise<void>;
    /** How many runs have started. */
    sequence: number;

    /**
     * `false` after a run that wrote output and then failed (a step after codegen, or its `postcodegen` hook), until a later run
     * succeeds: that output may be unfinished.
     */
    usable: boolean;
}

export interface CodegenWatcherHandle {
    /**
     * Stop watching, drop any queued regeneration, and resolve once the run
     * already in flight has finished.
     *
     * Awaiting the result is what keeps a `postcodegen` child from being
     * orphaned by the caller's `process.exit`; a caller that only needs the
     * watcher detached can ignore it.
     */
    close: () => Promise<void>;

    /**
     * Where generation stands now, for a reader of `_generated/*` that must not read a run mid-write: await `idle` while
     * `busy`, then compare `sequence` after reading to see whether a run started meanwhile.
     */
    generation: () => CodegenGeneration;

    /**
     * Resolves once the startup regeneration — codegen AND the project's
     * `postcodegen` — has finished.
     *
     * Await it before starting anything that reads generated output. `runCodegen`
     * is synchronous and has already run by the time `startCodegenWatch` returns,
     * but the hook is the step that FINISHES that output, so a worker spawned
     * without waiting can bundle the unfinished copy. Resolves (never rejects)
     * even when codegen or the hook failed — both report for themselves, and a
     * dev server still has to come up.
     */
    ready: Promise<void>;

    /**
     * `true` when the platform supports recursive watch and the loop is active.
     * `false` when `fs.watch({ recursive })` threw — startup-only codegen was run
     * but schema edits will NOT auto-regenerate. Callers can surface this in the
     * dev banner so the degraded state is visible beyond the single startup warning.
     */
    watchAvailable: boolean;
}

export { configDigest };
