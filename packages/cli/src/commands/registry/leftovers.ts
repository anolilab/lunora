/**
 * What `registry remove` leaves behind in files it does not edit: package.json,
 * wrangler.jsonc, `.dev.vars`, pnpm-workspace.yaml, the worker entry and
 * `lunora/schema.ts`. `add` shares those with the project and with other items,
 * so undoing an entry would be a guess; each one still present is named instead.
 */
import { existsSync, readFileSync } from "node:fs";

import { DEV_VARS_FILE, parseDevVariableEntries } from "@lunora/config/cli";
import { findWranglerFile } from "@lunora/config/cloudflare";
import { join, relative } from "@visulima/path";
import { parseDocument } from "yaml";

import { startMarker } from "../../util/insert-schema-extension";
import type { LockBinding, LockManifest } from "../../util/registry-lock";
import { bindingNames, declaredDependency, PNPM_WORKSPACE_FILE, readAt } from "./apply";
import { hasReexport, workerEntryFiles } from "./reconcile";

const readIfPresent = (path: string): string => (existsSync(path) ? readFileSync(path, "utf8") : "");

const bindingLeftovers = (bindings: ReadonlyArray<LockBinding>, projectRoot: string): string[] => {
    const file = findWranglerFile(projectRoot);

    if (file === undefined) {
        return [];
    }

    const text = readFileSync(file, "utf8");
    const label = relative(projectRoot, file);

    return bindings.flatMap(({ names, path }) => {
        const current = readAt(text, path);
        const key = path.join(".");

        if (current === undefined) {
            return [];
        }

        if (names.length === 0) {
            return [`${label}: ${key}`];
        }

        const present = new Set(bindingNames(current));

        return names.filter((name) => present.has(name)).map((name) => `${label}: ${key} ${name.replace(":", " ")}`);
    });
};

const variableLeftovers = (names: ReadonlyArray<string>, projectRoot: string): string[] => {
    const present = new Set(parseDevVariableEntries(readIfPresent(join(projectRoot, DEV_VARS_FILE))).map((entry) => entry.key));

    return names.filter((name) => present.has(name)).map((name) => `${DEV_VARS_FILE}: ${name} (and the production secret, if you set one)`);
};

const deniedBuildLeftovers = (names: ReadonlyArray<string>, projectRoot: string): string[] => {
    const workspace = parseDocument(readIfPresent(join(projectRoot, PNPM_WORKSPACE_FILE))).toJS() as { allowBuilds?: Record<string, unknown> } | null;

    return names.filter((name) => workspace?.allowBuilds?.[name] === false).map((name) => `${PNPM_WORKSPACE_FILE}: allowBuilds "${name}: false"`);
};

const reexportLeftovers = (modules: ReadonlyArray<string>, projectRoot: string): string[] =>
    workerEntryFiles(projectRoot).flatMap((entry) => {
        const path = join(projectRoot, entry);
        const source = readFileSync(path, "utf8");

        return modules
            .filter((moduleName) => hasReexport(source, path, projectRoot, moduleName))
            .map((moduleName) => `${entry}: re-export of lunora/${moduleName}`);
    });

/** Everything `itemName` asked for in shared files that is still there. */
const leftoversOf = (projectRoot: string, itemName: string, manifest: LockManifest): string[] => [
    ...manifest.deps.filter((name) => declaredDependency(projectRoot, name) !== undefined).map((name) => `package.json: dependency "${name}"`),
    ...bindingLeftovers(manifest.bindings, projectRoot),
    ...variableLeftovers(manifest.envVars, projectRoot),
    ...deniedBuildLeftovers(manifest.pnpmDeniedBuilds, projectRoot),
    ...reexportLeftovers(manifest.entrypointReexports, projectRoot),
    ...(readIfPresent(join(projectRoot, "lunora", "schema.ts")).includes(startMarker(itemName))
        ? [`lunora/schema.ts: the import and .extend() between the lunora:add:${itemName} markers`]
        : []),
];

export default leftoversOf;
