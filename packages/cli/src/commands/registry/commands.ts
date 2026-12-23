/**
 * The four registry command orchestrators — thin shells over the manifest /
 * resolve / reconcile / apply / catalog modules: `add`, `list`, `view`, and
 * `build`. Plus the small plan/report renderers they share.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";

import { resolveSchemaDirectory } from "@lunora/config";
import { join } from "@visulima/path";

import { displaySafe } from "../../../../../shared/display-safe";
import { detectPackageManager, installArgsFor } from "../../util/detect-package-manager";
import { EXIT_CODE } from "../../util/exit-code";
import type { Logger } from "../../util/logger";
import { confirmDepMutation, declaredDependency, planFamilySpecifiers, resolveDepRange, resolvePinnedDepVersions } from "./apply";
import { buildRegistryIndex, collectCatalog } from "./catalog";
import { readItemFile, reconcileItems } from "./reconcile";
import { readManifest, resolveItemDirectory, resolvePlan, resolveRegistryRoot, sourceGateError } from "./resolve";
import type { AddCommandOptions, AddCommandResult, RegistryManifest, RegistryPlanItem } from "./types";
import { emptyResult } from "./types";

/**
 * Render the human-readable plan for one item. `pinned` is the plan's resolved
 * dependency-name → concrete-version map, so the printed range is the one that
 * will actually be written.
 */
const printPlan = (
    logger: Logger,
    manifest: RegistryManifest,
    pinned?: ReadonlyMap<string, string>,
    family?: ReadonlyMap<string, string>,
    cwd?: string,
): void => {
    // A dependency the app already declares is left as it is, so the plan shows that, not a write.
    const line = (kind: string, dep: string, range: string): string => {
        const existing = cwd === undefined ? undefined : declaredDependency(cwd, dep);

        return existing === undefined
            ? `  ${kind} ${displaySafe(dep)}@${displaySafe(family?.get(dep) ?? resolveDepRange(range, pinned, dep))}`
            : `  ${kind} ${displaySafe(dep)}@${displaySafe(existing)} (unchanged)`;
    };

    const label = manifest.title ?? manifest.description;

    logger.info(`plan: ${displaySafe(manifest.name)}${label ? ` — ${displaySafe(label)}` : ""}`);

    for (const file of manifest.files) {
        logger.info(`  file  ${displaySafe(file.to)}  (${displaySafe(file.merge)})`);
    }

    // Show the range that will actually be WRITTEN, not the manifest's internal
    // one. Registry manifests pin siblings with `workspace:*` so development
    // resolves to the local checkout, but that protocol is meaningless in a
    // consumer's package.json — printing it raw made the plan look like it was
    // about to break `pnpm install`.
    // `resolveDepRange` resolves the CLI's dist-tag to the concrete version in
    // `pinned` for every bare `workspace:` specifier — the same resolution the
    // write path uses, so preview and package.json cannot disagree.
    for (const [dep, range] of Object.entries(manifest.deps ?? {})) {
        logger.info(line("dep  ", dep, range));
    }

    for (const [dep, range] of Object.entries(manifest.devDependencies ?? {})) {
        logger.info(line("dev  ", dep, range));
    }

    for (const binding of manifest.bindings ?? []) {
        // Render the concrete value so a reviewer can audit what gets written into
        // wrangler.jsonc (e.g. an attempt to set an exec/entrypoint key) before it
        // is applied — a bare key path hides the payload.
        // `JSON.stringify` escapes control bytes but NOT the BIDI overrides that
        // reorder the rendered line, so the serialized value is sanitized too.
        logger.info(`  bind  ${displaySafe(binding.path.join("."))} = ${displaySafe(JSON.stringify(binding.value))}`);
    }

    for (const variable of manifest.envVars ?? []) {
        // Show non-secret values; secrets are scaffolded as empty placeholders so
        // there is nothing to leak.
        const valueSuffix = variable.secret ? " (secret)" : ` = ${displaySafe(JSON.stringify(variable.value ?? ""))}`;

        logger.info(`  env   ${displaySafe(variable.name)}${valueSuffix}`);
    }

    for (const reexport of manifest.entrypointReexports ?? []) {
        const specifier = `./lunora/${displaySafe(reexport.module)}`;
        const suffix = reexport.comment ? `  // ${displaySafe(reexport.comment)}` : "";

        logger.info(`  entry ${specifier}${suffix}`);
    }
};

/** Build the `--format json` plan snapshot for the resolved items. */
const buildPlanSnapshot = (items: ReadonlyArray<{ manifest: RegistryManifest }>, family: ReadonlyMap<string, string> = new Map()): RegistryPlanItem[] =>
    items.map(({ manifest }) => {
        return {
            // Include the concrete value so a JSON-plan consumer can audit the
            // mutation (not just the key path) before it is applied.
            bindings: (manifest.bindings ?? []).map((binding) => {
                return { path: binding.path.join("."), value: binding.value };
            }),
            deps: Object.keys(manifest.deps ?? {}),
            devDependencies: Object.keys(manifest.devDependencies ?? {}),
            entrypointReexports: (manifest.entrypointReexports ?? []).map((reexport) => {
                return { module: reexport.module, ...(reexport.comment ? { comment: reexport.comment } : {}) };
            }),
            envVars: (manifest.envVars ?? []).map((variable) => {
                return { name: variable.name, ...(variable.secret ? { secret: true } : { value: variable.value ?? "" }) };
            }),
            files: manifest.files.map((file) => {
                return { merge: file.merge, to: file.to };
            }),
            name: manifest.name,
            requires: manifest.requires ?? [],
            // The `@better-auth/*` versions this run will write, for a consumer auditing the plan.
            resolvedDependencies: Object.fromEntries(
                [...Object.keys(manifest.deps ?? {}), ...Object.keys(manifest.devDependencies ?? {})]
                    .filter((name) => family.has(name))
                    .map((name) => [name, family.get(name) as string]),
            ),
            title: manifest.title,
        };
    });

/**
 * The copy-pastable "install what was just added" command for `cwd`'s project.
 * `deps` are already written into package.json by `reconcileItems` — this is a
 * plain re-install, not an add, so it goes through `installArgsFor`, not
 * `addArgsFor`. Falls back to a manager-neutral placeholder when
 * `detectPackageManager` itself can't resolve one.
 */
const installHint = (cwd: string): string => {
    try {
        const { args, command } = installArgsFor(detectPackageManager(cwd));

        return `${command} ${args.join(" ")}`;
    } catch {
        return "<your-package-manager> install";
    }
};

/** Print the post-reconcile report: summary, next steps, and per-item `docs` guidance. */
const reportAddResult = (
    items: ReadonlyArray<{ manifest: RegistryManifest }>,
    deps: ReadonlyArray<string>,
    written: number,
    skipped: number,
    logger: Logger,
    cwd: string,
): void => {
    logger.success(`add complete: ${String(written)} written, ${String(skipped)} skipped`);
    logger.info("next steps:");
    logger.info("  lunora codegen   # regenerate _generated/ so the new tables/functions appear");

    if (deps.length > 0) {
        logger.info(`  ${installHint(cwd)}  # install newly-added dependencies`);
    }

    for (const { manifest } of items) {
        if (manifest.docs) {
            logger.info(`${displaySafe(manifest.name)}: ${displaySafe(manifest.docs)}`);
        }
    }
};

/** `lunora registry list`: enumerate available registry items (local `--from` or remote). */
const runListCommand = async (options: AddCommandOptions): Promise<AddCommandResult> => {
    const empty = emptyResult();
    const gate = sourceGateError("list", options);

    if (gate) {
        options.logger.error(gate);

        return { ...empty, code: EXIT_CODE.USAGE, error: gate };
    }

    const { logger } = options;

    let cleanup: () => void = () => {};

    try {
        const resolved = await resolveRegistryRoot(options);

        cleanup = resolved.cleanup;

        const items = collectCatalog(resolved.root);

        if (options.format === "json") {
            return { ...empty, data: { items } };
        }

        logger.info(`available registry items (${String(items.length)}):`);

        for (const item of items) {
            logger.info(`  ${item.name}${item.description ? ` — ${item.description}` : ""}`);
        }

        return empty;
    } catch (error) {
        // The message can quote the untrusted manifest back (a rejected env-var
        // name, a bad path), so it is sanitized like every other render site.
        const message = displaySafe(`list failed: ${error instanceof Error ? error.message : String(error)}`);

        logger.error(message);

        return { ...empty, code: 1, error: message };
    } finally {
        cleanup();
    }
};

/** `lunora registry add` (one or more item names): scaffold items into the project. */
const runAddCommand = async (options: AddCommandOptions): Promise<AddCommandResult> => {
    const cwd = options.cwd ?? process.cwd();
    const empty = emptyResult();
    if (options.list) {
        return runListCommand(options);
    }

    // In `--format json` mode every human line — the plan, the diff preview, the
    // "add complete" report — moves to stderr so stdout carries only the document.
    const { logger } = options;

    if (options.names.length === 0) {
        const message = "add requires at least one item name. Usage: lunora registry add <name> [...names]";

        logger.error(message);

        return { ...empty, code: EXIT_CODE.USAGE, error: message };
    }

    const gate = sourceGateError("add", options);

    if (gate) {
        logger.error(gate);

        return { ...empty, code: EXIT_CODE.USAGE, error: gate };
    }

    let cleanups: (() => void)[] = [];

    try {
        const { cleanups: planCleanups, items: resolvedItems } = await resolvePlan(options.names, options);

        cleanups = planCleanups;

        // Let the caller inject user-chosen values into the static manifests (e.g.
        // the R2 bucket_name the init storage prompt asks for) before anything is
        // printed or written, so the plan preview and the wrangler edits agree.
        const { transformManifest } = options;
        const items = transformManifest
            ? resolvedItems.map((item) => {
                  return { ...item, manifest: transformManifest(item.manifest) };
              })
            : resolvedItems;

        // --- Plan ---
        // One batched registry lookup for the whole plan: every bare
        // `workspace:` range resolves to the CONCRETE version the CLI's channel
        // dist-tag points at. Written into package.json rather than the floating
        // tag, because a tag lets a stale lockfile keep an older release — the
        // same reason `init` pins. Offline, the map is empty and the tag stands.
        const pinnedVersions = await resolvePinnedDepVersions(items.map((item) => item.manifest));

        // The app's `better-auth` specifier decides every `@better-auth/*` version this
        // plan adds. Resolved before the preview (a dry run included), so the plan shows what
        // is written, and before any write, so a refusal changes nothing.
        const familySpecifiers = planFamilySpecifiers(
            items.map((item) => item.manifest),
            cwd,
            logger,
        );

        for (const { manifest } of items) {
            printPlan(logger, manifest, pinnedVersions, familySpecifiers, cwd);
        }

        // The plan IS the document: it says what this invocation resolved, and it
        // is the whole answer under `--dry-run`.
        const data = { items: buildPlanSnapshot(items, familySpecifiers) };

        if (options.dryRun) {
            logger.info("dry-run: stopping before any files are written");

            return { ...empty, data };
        }

        // --- Diff preview: show file-level changes, mutate nothing ---
        if (options.diff) {
            reconcileItems(items, cwd, logger, { diff: true });
            logger.info("diff: preview only — re-run without --diff to apply");

            return { ...empty, data };
        }

        // --- Confirm package.json mutation (if any item adds deps) ---
        const confirmation = await confirmDepMutation(items, options);

        if (!confirmation.ok) {
            // The two cases differ: a non-TTY run without `--yes` is a wrong
            // invocation (USAGE), a declined prompt is a deliberate abort
            // (CANCELLED). Collapsing them told automation a user said no when
            // nobody was ever asked.
            return confirmation.reason === "declined"
                ? { ...empty, code: EXIT_CODE.CANCELLED, data, error: "registry add: the package.json change was declined" }
                : { ...empty, code: EXIT_CODE.USAGE, data, error: "registry add: stdin is not a TTY — re-run with --yes to confirm" };
        }

        // Items name their files, and the lock and schema merge follow, as `lunora/…`, which codegen does not read here.
        const schemaDirectory = resolveSchemaDirectory(cwd);

        if (join(schemaDirectory) !== "lunora") {
            logger.warn(
                `registry items install under lunora/, but this project's schemaDir is "${schemaDirectory}": move the new files there, and copy what is merged into lunora/schema.ts to ${schemaDirectory}/schema.ts`,
            );
        }

        // --- Reconcile ---
        const applied = reconcileItems(items, cwd, logger, { overwrite: options.overwrite, pinnedVersions });
        const { bindings, deps, skipped, written } = applied;

        reportAddResult(items, deps, written.length, skipped.length, logger, cwd);

        // The plan made after confirmation is the one that was written.
        return { bindings, code: 0, data: { items: buildPlanSnapshot(items, applied.familySpecifiers) }, deps, skipped, written };
    } catch (error) {
        // The message can quote the untrusted manifest back (a rejected env-var
        // name, a bad path), so it is sanitized like every other render site.
        const message = displaySafe(`add failed: ${error instanceof Error ? error.message : String(error)}`);

        logger.error(message);

        return { ...empty, code: 1, error: message };
    } finally {
        for (const cleanup of cleanups) {
            cleanup();
        }
    }
};

/**
 * `lunora registry view` — inspect a registry item without installing it:
 * print its plan (files / deps / env vars) followed by the full contents of each
 * file it would scaffold. Resolves only the named item — no `requires` expansion.
 */
const runRegistryViewCommand = async (options: AddCommandOptions): Promise<AddCommandResult> => {
    const empty = emptyResult();

    if (options.names.length === 0) {
        const message = "view requires an item name. Usage: lunora registry view <name>";

        options.logger.error(message);

        return { ...empty, code: EXIT_CODE.USAGE, error: message };
    }

    const gate = sourceGateError("view", options);

    if (gate) {
        options.logger.error(gate);

        return { ...empty, code: EXIT_CODE.USAGE, error: gate };
    }

    const cleanups: (() => void)[] = [];

    try {
        for (const name of options.names) {
            // eslint-disable-next-line no-await-in-loop -- each item is fetched + printed before the next; cleanup ordering depends on it
            const { cleanup, directory } = await resolveItemDirectory(name, options);

            cleanups.push(cleanup);

            const manifest = readManifest(directory, name);

            // eslint-disable-next-line no-await-in-loop -- one lookup per viewed item; the loop is already sequential by design
            printPlan(options.logger, manifest, await resolvePinnedDepVersions([manifest]));

            for (const file of manifest.files) {
                options.logger.info(`--- ${displaySafe(file.to)} (${displaySafe(file.merge)}) ---`);

                // Shared with `add` so both read paths carry the same symlink
                // refusal. `useUmbrella: false` — `view` shows the item's source
                // verbatim, not the per-project umbrella rewrite `add` writes.
                const content = readItemFile(directory, file, false, name);

                for (const line of content.split("\n")) {
                    options.logger.info(displaySafe(line));
                }
            }
        }

        return empty;
    } catch (error) {
        // The message can quote the untrusted manifest back (a rejected env-var
        // name, a bad path), so it is sanitized like every other render site.
        options.logger.error(displaySafe(`view failed: ${error instanceof Error ? error.message : String(error)}`));

        return { ...empty, code: 1 };
    } finally {
        for (const cleanup of cleanups) {
            cleanup();
        }
    }
};

/**
 * `lunora registry build` — regenerate `index.json` from the item directories
 * (the catalog `list` reads). With `--check`, verify the committed index matches
 * instead of rewriting it (exits non-zero on drift) — a CI guard.
 */
// eslint-disable-next-line @typescript-eslint/require-await -- uniform async command contract; the body (buildRegistryIndex) is synchronous
const runBuildIndexCommand = async (options: AddCommandOptions): Promise<AddCommandResult> => {
    const empty = emptyResult();
    const root = options.from;

    if (root === undefined) {
        const error = "registry build requires --from <registry root>";

        options.logger.error(error);

        return { ...empty, code: EXIT_CODE.USAGE, error };
    }

    if (!existsSync(root)) {
        const error = `registry root not found: ${root}`;

        options.logger.error(error);

        return { ...empty, code: EXIT_CODE.NOT_FOUND, error };
    }

    const index = buildRegistryIndex(root);
    const outputPath = options.out ?? join(root, "index.json");

    if (options.check) {
        const current = existsSync(outputPath) ? (JSON.parse(readFileSync(outputPath, "utf8")) as { items?: unknown }) : { items: [] };
        // Compare normalized item arrays so formatting/comment differences don't matter.
        const drift = JSON.stringify(current.items ?? []) !== JSON.stringify(index.items);

        if (drift) {
            const error = `registry: ${outputPath} is stale — run \`lunora registry build\` to regenerate it`;

            options.logger.error(error);

            return { ...empty, code: EXIT_CODE.USAGE, error };
        }

        options.logger.success(`registry: ${outputPath} is up to date (${String(index.items.length)} items)`);

        return empty;
    }

    writeFileSync(outputPath, `${JSON.stringify({ $schema: "./schema/registry.schema.json", ...index }, undefined, 4)}\n`, "utf8");
    options.logger.success(`registry: wrote ${outputPath} (${String(index.items.length)} items)`);

    return empty;
};

export { runAddCommand, runBuildIndexCommand, runRegistryViewCommand };
