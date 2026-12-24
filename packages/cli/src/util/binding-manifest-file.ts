/**
 * The declarative description of what this Worker needs, for whoever is going to
 * provide it.
 *
 * Three entry points, one derivation. `lunora info --bindings` answers the question
 * without running anything, for a supervisor planning its graph before it starts
 * a single process. `lunora build --emit-bindings` hands a deployer — Terraform,
 * Pulumi, Alchemy — the requirements it must provision. `lunora dev` writes the
 * same document plus where the running server is, so a task runner can proxy to
 * it and reserve its port instead of restating both in a config that drifts.
 *
 * One derivation on purpose: the requirements a deployer provisions cannot
 * disagree with the ones a dev graph proxies, and a supervisor that has learned
 * to read one of these has learned to read all of them.
 */
import { mkdirSync, writeFileSync } from "node:fs";

import type { BindingManifest, ManifestConfigShape } from "@lunora/config/cloudflare";
import { buildBindingManifest, findWranglerFile, readWranglerJsonc } from "@lunora/config/cloudflare";
import { dirname, isAbsolute, resolve } from "@visulima/path";

import { displaySafe } from "../../../../shared/display-safe";
import { resolveRequiredSecretKeys } from "../commands/deploy/secrets";
import type { Logger } from "./logger";

/** Where a running dev server can be reached, added by `lunora dev`. */
interface DevManifestSection {
    /**
     * The origin the worker serves on — what a sibling worker or proxy points at.
     *
     * Absent on the Vite flavors, where the CLI does not own the port: Vite
     * resolves its own, possibly after this file is written, so the value the
     * plan carries there is a pre-listen guess. Publishing the guess would point
     * a supervisor's proxy at a port nothing is listening on, which is worse than
     * making it read {@link DevManifestSection.statusFile} — the record Vite
     * writes with its real URL once it is up.
     */
    origin?: string;

    /**
     * The file carrying live status, including the `readyAt` stamp.
     *
     * Named rather than inlined because this manifest is written once at startup
     * and readiness is not yet true then. Pointing at the record keeps the
     * document honest instead of shipping a `ready: false` that never updates.
     */
    statusFile: string;
}

/** The emitted document: the deploy-time requirements, plus dev-time reachability when `lunora dev` wrote it. */
interface EmittedBindingManifest extends BindingManifest {
    dev?: DevManifestSection;

    /**
     * Names of the secrets the deployed Worker needs, sorted. Names only, never values. The set `lunora deploy` asks for before it
     * ships (the packages' secrets and the config's `secrets.required`), without a name the config already sets in `vars`. A secret that
     * only a local `.dev.vars` mentions is not in it: CI has no such file, and a document that changed with one would not be stable.
     */
    secrets: ReadonlyArray<string>;
}

/** What the Worker deploys as: its wrangler environment (the top level when absent) and its target (the project's own when absent). */
interface ManifestScope {
    environment?: string;
    target?: string;
}

/**
 * The declared names the deploy gate requires for `scope` (not the ones only a local `.dev.vars` adds), so the manifest and the
 * gate agree on what a Worker needs. The environment is the one wrangler deploys: its `secrets.required` and `vars` are the ones read.
 */
const requiredSecretNames = async (projectRoot: string, scope: ManifestScope): Promise<string[]> => {
    const { fromApp, fromPackages, suppliedByVars } = await resolveRequiredSecretKeys(projectRoot, { ...scope, strict: true });

    return [...new Set([...fromPackages, ...fromApp])].filter((key) => !suppliedByVars.has(key)).toSorted((a, b) => a.localeCompare(b));
};

/** The manifest's secret names, or why they could not be worked out. A scan that failed is an error, never a shorter list. */
type ManifestSecrets = { error: string } | { secrets: string[] };

/**
 * Worked out apart from writing the file for a caller that has to scan before it releases the scan, and writes later.
 * The default write `lunora dev` makes unasked skips on an error, so a project it cannot scan never stops the dev server.
 */
const resolveManifestSecrets = async (projectRoot: string, scope: ManifestScope = {}): Promise<ManifestSecrets> => {
    try {
        return { secrets: await requiredSecretNames(projectRoot, scope) };
    } catch (error) {
        return { error: `could not work out which secrets the app needs: ${error instanceof Error ? error.message : String(error)}` };
    }
};

/**
 * Derive the manifest from the project's wrangler config alone.
 *
 * No readable `wrangler.jsonc` is an ERROR rather than an empty manifest: an
 * empty requirements document reads as "this Worker needs nothing", which a
 * deployer acts on by provisioning nothing. Callers decide whether that is fatal
 * — it is when someone asked for the file, and it is not when we are writing one
 * unasked.
 */
const deriveWranglerManifest = (projectRoot: string): { error?: string; manifest?: BindingManifest } => {
    const wranglerPath = findWranglerFile(projectRoot);
    const parsed = wranglerPath === undefined ? undefined : readWranglerJsonc<ManifestConfigShape>(wranglerPath).parsed;

    if (parsed === undefined) {
        return {
            error: `no readable wrangler config in ${projectRoot}. The binding manifest is derived from it, and an empty one would tell a deployer this Worker needs nothing.`,
        };
    }

    return { manifest: buildBindingManifest(parsed) };
};

/** The manifest every writer and `lunora info --bindings` emit: the wrangler config's requirements plus the secrets the code needs. */
const deriveBindingManifest = async (
    projectRoot: string,
    known?: ManifestSecrets,
    scope: ManifestScope = {},
): Promise<{ error?: string; manifest?: EmittedBindingManifest }> => {
    const { error, manifest } = deriveWranglerManifest(projectRoot);

    if (manifest === undefined) {
        return { error };
    }

    const resolved = known ?? (await resolveManifestSecrets(projectRoot, scope));

    return "error" in resolved ? { error: resolved.error } : { manifest: { ...manifest, secrets: resolved.secrets } };
};

/**
 * Derive the manifest and write it to `destination` (relative paths resolve
 * against `projectRoot`).
 */
const writeBindingManifestFile = async (options: {
    destination: string;
    /** Dev-time reachability, when `lunora dev` is the writer. */
    dev?: DevManifestSection;

    /** The wrangler environment the Worker deploys as, whose secrets the document lists. Absent for the top level. */
    environment?: string;
    logger: Logger;
    projectRoot: string;

    /**
     * Skip the success line and the unmodelled-sections warning, for a write
     * nobody asked for. A malformed section is still reported: it is a mistake
     * in the user's config, not a gap in the manifest.
     */
    quiet?: boolean;

    /** The secret names, when the caller worked them out ahead of the write. Otherwise they are worked out here. */
    secrets?: ManifestSecrets;

    /** The deploy target of the run, when a `--target` flag overrides the project's own. */
    target?: string;
}): Promise<{ error?: string }> => {
    const { destination, dev, environment, logger, projectRoot, quiet = false, secrets, target } = options;
    const derived = await deriveBindingManifest(projectRoot, secrets, { environment, target });

    if (derived.manifest === undefined) {
        return { error: derived.error };
    }

    const manifest: EmittedBindingManifest = { ...derived.manifest, ...(dev === undefined ? {} : { dev }) };
    const path = isAbsolute(destination) ? destination : resolve(projectRoot, destination);

    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, `${JSON.stringify(manifest, undefined, 2)}\n`, "utf8");

    if (manifest.malformed.length > 0) {
        logger.warn(
            `wrangler config: ${displaySafe(manifest.malformed.join(", "))} ${manifest.malformed.length === 1 ? "is" : "are"} not the shape wrangler expects, ` +
                `so the binding manifest leaves ${manifest.malformed.length === 1 ? "it" : "them"} out. Wrangler reports the exact error when it loads the config.`,
        );
    }

    if (quiet) {
        return {};
    }

    logger.success(`binding manifest written to ${path} (${manifest.bindings.length.toString()} bindings, ${manifest.crons.length.toString()} crons)`);

    // Not an error: the manifest is still usable. But a consumer acting on it
    // would silently under-provision, so say which section was not carried
    // rather than leaving them to find out at runtime.
    if (manifest.unknown.length > 0) {
        logger.warn(
            `binding manifest does not model these wrangler sections: ${displaySafe(manifest.unknown.join(", "))}. ` +
                `Anything they bind must be provisioned by hand — please report them so the manifest can cover them.`,
        );
    }

    return {};
};

export type { EmittedBindingManifest, ManifestSecrets };
export { deriveBindingManifest, deriveWranglerManifest, resolveManifestSecrets, writeBindingManifestFile };
