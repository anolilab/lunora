/**
 * Applying an item's non-file resources into the project: npm deps /
 * devDependencies + wrangler.jsonc bindings (structural jsonc edits) and
 * `.dev.vars` env-var scaffolding, plus the package.json mutation confirmation.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";

import { projectUsesUmbrella } from "@lunora/config";
import { DEV_VARS_FILE, parseDevVariableEntries, writeDevVariablesFileAtomically } from "@lunora/config/cli";
import { LunoraError } from "@lunora/errors";
import { dirname, join } from "@visulima/path";
import { applyEdits, modify, parse } from "jsonc-parser";
// eslint-disable-next-line e18e/ban-dependencies, import/no-extraneous-dependencies -- semver.satisfies is the range semantics package managers use for the installed-version check; the CLI bundles it, like features.ts and tunnel.ts do.
import { gt, intersects, lt, minVersion, Range, satisfies, valid, validRange } from "semver";
import { isMap, isScalar, parseDocument } from "yaml";

import { detectPackageManager } from "../../util/detect-package-manager";
import type { Logger } from "../../util/logger";
import { resolveDistTag, resolveTagVersions } from "../../util/source-ref";
import { tuiConfirm } from "../../util/tui-prompts";
import type { AddCommandOptions, RegistryBinding, RegistryEnvVariable, RegistryManifest } from "./types";

/**
 * True when a manifest range is a bare `workspace:` alias — the forms that
 * carry no version of their own and therefore have to be resolved against the
 * CLI's release channel. See {@link resolveDepRange}.
 */
const isBareWorkspaceRange = (range: string): boolean => {
    if (!range.startsWith("workspace:")) {
        return false;
    }

    const rest = range.slice("workspace:".length);

    return rest === "" || rest === "*" || rest === "^" || rest === "~";
};

/**
 * Translate a pnpm `workspace:` protocol range into a publishable one.
 *
 * Registry manifests live inside the monorepo and pin sibling `@lunora/*`
 * packages with `workspace:*` so development resolves to the local checkout.
 * But `add` writes these ranges into a *consumer's* package.json, where the
 * workspace protocol is meaningless — pnpm aborts with
 * `ERR_PNPM_WORKSPACE_PKG_NOT_FOUND`. So when the range carries an explicit
 * version (`workspace:^1.2.3` → `^1.2.3`) we strip the prefix.
 *
 * The bare alias forms (`workspace:*` / `^` / `~`) have no version to recover.
 * `pinned` carries the CONCRETE version the CLI's release-channel dist-tag
 * currently resolves to (looked up once per invocation by
 * {@link resolvePinnedDepVersions}); a scaffolded package.json must pin that
 * rather than the floating tag, because a tag lets a stale lockfile or pnpm
 * metadata cache silently keep an older release — the specifier still
 * "matches", so the lockfile is never re-resolved. This is the same reason
 * `init` pins. When the lookup failed (offline, registry unreachable) the name
 * is absent from `pinned` and we fall back to the channel tag, which still
 * resolves to installable code — unlike `latest` on a pre-release channel.
 * See {@link resolveDistTag} and {@link resolveTagVersions}.
 */
const resolveDepRange = (range: string, pinned?: ReadonlyMap<string, string>, name?: string): string => {
    if (!range.startsWith("workspace:")) {
        return range;
    }

    const rest = range.slice("workspace:".length);

    if (rest === "" || rest === "*" || rest === "^" || rest === "~") {
        return (name === undefined ? undefined : pinned?.get(name)) ?? resolveDistTag();
    }

    return rest;
};

/**
 * Resolve every bare `workspace:` dependency across a whole plan to the
 * CONCRETE version the CLI's release-channel dist-tag points at — one batched
 * registry lookup per invocation, so the plan preview and the package.json it
 * writes cannot disagree. Names whose lookup fails are simply absent (the
 * offline-safe fallback lives in {@link resolveDepRange}).
 */
const resolvePinnedDepVersions = async (manifests: ReadonlyArray<RegistryManifest>): Promise<ReadonlyMap<string, string>> => {
    const names = new Set<string>();

    for (const manifest of manifests) {
        for (const section of [manifest.deps, manifest.devDependencies]) {
            for (const [name, range] of Object.entries(section ?? {})) {
                if (isBareWorkspaceRange(range)) {
                    names.add(name);
                }
            }
        }
    }

    return names.size === 0 ? new Map() : resolveTagVersions([...names], resolveDistTag());
};

/**
 * The base `@lunora/*` packages the unscoped `lunorash` umbrella re-exports
 * through subpaths (`lunorash/server`, `lunorash/values`, …). A project that
 * depends on `lunorash` already has these — so a registry item must NOT add them
 * as separate deps (it would reintroduce a parallel `@lunora/server` next to the
 * umbrella's, and once the floating channel tag drifts past the version
 * `lunorash` pins, two copies → two module instances → schema/builder identity
 * breakage). Add-ons the umbrella does not re-export (`@lunora/auth`,
 * `@lunora/mail`, framework adapters, …) stay granular `@lunora/*` installs.
 */
const UMBRELLA_REEXPORTED_DEPS = new Set(["@lunora/client", "@lunora/do", "@lunora/ratelimit", "@lunora/runtime", "@lunora/server", "@lunora/values"]);

/** Quoted module specifier for an umbrella-re-exported base package (with optional subpath). */
const UMBRELLA_IMPORT_RE = /(['"])@lunora\/(client|do|ratelimit|runtime|server|values)(\/[^'"]*)?\1/gu;

/**
 * Rewrite a registry item's `@lunora/{server,values,runtime,do,client}` import
 * specifiers to the matching `lunorash/*` umbrella subpath, preserving any
 * subpath (`@lunora/server/types` → `lunorash/server/types`) and quote style.
 * Add-on scopes are left untouched. Applied to a copied file only when the
 * target project depends on the umbrella so the shipped code imports the base
 * surface from the same package the rest of the app does (one instance).
 */
const rewriteUmbrellaImports = (source: string): string =>
    source.replaceAll(UMBRELLA_IMPORT_RE, (_match, quote: string, base: string, subpath?: string) => `${quote}lunorash/${base}${subpath ?? ""}${quote}`);

/** File pnpm reads its settings, `allowBuilds` and the dependency catalogs among them, from. */
const PNPM_WORKSPACE_FILE = "pnpm-workspace.yaml";

/**
 * A `better-auth` specifier a package manager resolves the same way for a plugin: an exact version, a range
 * (`^1.7.28`, `>=1.7.16 <2`, `1.x`), or a `v`-prefixed one. A `workspace:`, a dist-tag, a URL and
 * `file:` are none of these.
 */
const SHAREABLE_SPECIFIER = /^(?:v?\d|[\^~<>=*]|[xX](?=$|[.\s]))[\w^~<>=* .|+-]*$/u;

/** `@better-auth/*` packages with a release line of their own, which the lockstep rule must not touch. */
const INDEPENDENT_PACKAGES = new Set(["@better-auth/utils"]);

const isFamilyPackage = (name: string): boolean => name.startsWith("@better-auth/") && !INDEPENDENT_PACKAGES.has(name);

/** A pnpm catalog reference: `catalog:` (the default catalog) or `catalog:<name>`. */
const CATALOG_REFERENCE = /^catalog:(?<name>[\w.-]*)$/u;

/** Whether `directory` is a workspace root: it has a `pnpm-workspace.yaml`, a package.json with `workspaces`, or a `.git` entry. */
const isWorkspaceBoundary = (directory: string): boolean => {
    if (existsSync(join(directory, PNPM_WORKSPACE_FILE)) || existsSync(join(directory, ".git"))) {
        return true;
    }

    try {
        return (JSON.parse(readFileSync(join(directory, "package.json"), "utf8")) as { workspaces?: unknown }).workspaces !== undefined;
    } catch {
        return false;
    }
};

/** The catalogs of a Bun root package.json (`workspaces.catalog(s)` or top-level `catalog(s)`), or `undefined`. */
const readBunCatalogs = (directory: string): Record<string, unknown> | undefined => {
    try {
        const manifest = JSON.parse(readFileSync(join(directory, "package.json"), "utf8")) as Record<string, unknown>;
        const workspaces = typeof manifest.workspaces === "object" && manifest.workspaces !== null ? (manifest.workspaces as Record<string, unknown>) : {};
        const catalog = workspaces.catalog ?? manifest.catalog;
        const catalogs = workspaces.catalogs ?? manifest.catalogs;

        return catalog === undefined && catalogs === undefined ? undefined : { catalog, catalogs };
    } catch {
        return undefined;
    }
};

/**
 * The dependency catalogs the project declares: the nearest `pnpm-workspace.yaml` (`catalog` / `catalogs`), else a Bun
 * root package.json (`workspaces.catalog(s)` or top-level `catalog(s)`). `undefined` when there is none, which includes
 * Yarn's `.yarnrc.yml`, which is not read. The search stops at the workspace root.
 */
const readCatalogWorkspace = (directory: string): Record<string, unknown> | undefined => {
    for (let current = directory; ; current = dirname(current)) {
        const path = join(current, PNPM_WORKSPACE_FILE);

        if (existsSync(path)) {
            const parsed: unknown = parseDocument(readFileSync(path, "utf8")).toJS();

            return typeof parsed === "object" && parsed !== null ? (parsed as Record<string, unknown>) : undefined;
        }

        const bun = readBunCatalogs(current);

        if (bun !== undefined) {
            return bun;
        }

        if (isWorkspaceBoundary(current) || dirname(current) === current) {
            return undefined;
        }
    }
};

/** The entries of catalog `name` (`""` or `default` is the default catalog), or `undefined` when the workspace declares no such catalog. */
const catalogEntries = (workspace: Record<string, unknown>, name: string): Record<string, string> | undefined => {
    const catalogs = (workspace.catalogs ?? {}) as Record<string, Record<string, string> | undefined>;
    const entries = name === "" || name === "default" ? { ...catalogs.default, ...(workspace.catalog as Record<string, string> | undefined) } : catalogs[name];

    return entries !== undefined && Object.keys(entries).length > 0 ? entries : undefined;
};

type PackageManifest = Record<string, Record<string, string> | undefined>;

// Order of precedence when a package is listed in several sections: npm lets `optionalDependencies` override `dependencies`.
const DEPENDENCY_SECTIONS = ["optionalDependencies", "dependencies", "devDependencies"] as const;

/** The specifier `name` is declared with in any dependency section, or `undefined`. */
const declaredSpecifier = (parsed: PackageManifest, name: string): string | undefined => {
    for (const section of DEPENDENCY_SECTIONS) {
        const specifier = parsed[section]?.[name];

        if (specifier !== undefined) {
            return specifier;
        }
    }

    return undefined;
};

/** An exact version, with an optional `v`: `1.7.28`, `v1.7.28`, `1.7.28-rc.2`. */
const EXACT_VERSION = /^v?\d+\.\d+\.\d+(?:[-+][\w.+-]+)?$/u;

const LEADING_V = /^v/u;

/** The parsed version of an exact specifier (build metadata dropped), or `undefined` for a range, tag or anything else. */
const exactVersion = (specifier: string): string | undefined =>
    EXACT_VERSION.test(specifier) ? (valid(specifier.replace(LEADING_V, "")) ?? undefined) : undefined;

/**
 * The version of `name` installed for the project (for a `workspace:` link, the linked package's), or `undefined` when
 * there is no install. Found by walking up from the project to its workspace root, so a copy hoisted to a parent directory
 * (an npm, yarn or bun workspace) is found. Under Yarn Plug'n'Play there is no `node_modules`, so the version cannot be read.
 */
const installedVersion = (projectRoot: string, name: string): string | undefined => {
    // Walk up the `node_modules` directories rather than resolving `<name>/package.json`: an `exports` map (better-auth's)
    // need not expose `./package.json`, so a Node resolution of that subpath fails for every installed copy.
    for (let directory = projectRoot; ; directory = dirname(directory)) {
        const manifest = join(directory, "node_modules", name, "package.json");

        if (existsSync(manifest)) {
            try {
                const { version } = JSON.parse(readFileSync(manifest, "utf8")) as { version?: unknown };

                return typeof version === "string" ? version : undefined;
            } catch {
                return undefined;
            }
        }

        // A `node_modules` above the workspace root belongs to something else.
        if (isWorkspaceBoundary(directory) || dirname(directory) === directory) {
            return undefined;
        }
    }
};

/** Separates the comparators of a range. */
const COMPARATOR_SEPARATOR = /[\s|]+/u;

/** A comparator that names `-0` as a lower bound: `>=1.8.0-0`, `>1.8.0-0`, `=1.8.0-0`, `1.8.0-0`. */
const EXPLICIT_ZERO_FLOOR = /^(?:>=?|=)?v?\d+\.\d+\.\d+-0$/u;

/**
 * Whether a range opts into prereleases: some comparator names a prerelease other than the bare `-0` that `<2.0.0-0`,
 * `^` and `~` expand to.
 */
const rangeOptionsIntoPrereleases = (range: string): boolean => {
    // An explicit `-0` floor (`>=1.8.0-0`) is a deliberate opt-in; the `-0` that `^`, `~` and `<2.0.0-0` carry is not.
    if (range.split(COMPARATOR_SEPARATOR).some((token) => EXPLICIT_ZERO_FLOOR.test(token))) {
        return true;
    }

    try {
        return new Range(range).set.some((comparators) =>
            comparators.some((comparator) => {
                const tag = comparator.semver.prerelease;

                return tag.length > 0 && !(tag.length === 1 && tag[0] === 0);
            }),
        );
    } catch {
        return false;
    }
};

/** The lowest better-auth `@lunora/auth` peers on, and so the lowest a plugin is ever pinned to. */
const BETTER_AUTH_FLOOR = "1.7.16";

/** A range that states a minimum: `>=1.2.0`, `>1.2.0`, `^1.2.0`, `~1.2.0`. */
const MINIMUM_RANGE = /^\s*(?:>=?|\^|~)/u;

/** An exact version as it is; a range as the lowest version it admits; `undefined` for anything else. */
const lowestVersion = (specifier: string): string | undefined => {
    const exact = exactVersion(specifier);

    if (exact !== undefined) {
        return exact;
    }

    try {
        return validRange(specifier) === null ? undefined : (minVersion(specifier)?.version ?? undefined);
    } catch {
        return undefined;
    }
};

/**
 * Whether `version` is below the lowest version `range` admits. Only the minimum counts: `^23.0.0` is a floor the item needs,
 * and a newer major than that is the app's own choice, not something to refuse.
 */
const isBelowMinimum = (version: string, range: string): boolean => {
    const minimum = lowestVersion(range);

    return minimum !== undefined && lt(version, minimum);
};

/**
 * What a plugin is written as for a `better-auth` specifier that is not a catalog reference. An exact version is
 * reused as the version. A range gives, in order: the installed version when it satisfies the range (so a new
 * plugin never resolves above the locked `better-auth`: a plugin NEWER than `@better-auth/core` fails to link,
 * an older one works); else the range's minimum when that is a real floor (`>=`, `>`, `^` or `~` at or above
 * 1.7.16); else the range as declared. `source` names where the specifier was declared, for the refusal text.
 */
const sharedSpecifier = (declared: string, projectRoot: string, logger?: Logger, source = "package.json"): string => {
    if (!SHAREABLE_SPECIFIER.test(declared) || validRange(declared) === null) {
        throw new LunoraError(
            "BAD_REQUEST",
            `${source} declares better-auth as "${declared}", which the @better-auth/* packages this item needs cannot share. Declare better-auth with a version or a range (for example "^1.7.28") and run the command again.`,
        );
    }

    const exact = exactVersion(declared);

    if (exact !== undefined) {
        return exact;
    }

    const installed = installedVersion(projectRoot, "better-auth");

    if (installed !== undefined && satisfies(installed, declared, { includePrerelease: rangeOptionsIntoPrereleases(declared) })) {
        return installed;
    }

    // The range alone could let a new plugin resolve above an older locked core, so take its minimum: a plugin at or
    // below the core is safe, since plugins peer on core `^<their own version>`.
    const minimum = lowestVersion(declared);

    // Only a real floor counts: `*`, `x`, `>=0` and `1.x` have a minimum no plugin was ever published at, so they stay as written.
    if (minimum === undefined || !MINIMUM_RANGE.test(declared) || lt(minimum, BETTER_AUTH_FLOOR)) {
        return declared;
    }

    logger?.info(
        installed === undefined
            ? `better-auth "${declared}" has no readable install, so the @better-auth/* packages are pinned to its minimum, ${minimum}.`
            : `installed better-auth ${installed} does not satisfy "${declared}"; pinning @better-auth/* to ${minimum}. Run your install first.`,
    );

    return minimum;
};

/**
 * Whether a plugin's exact catalog entry may be reused as the catalog reference. Against an exact `better-auth` entry it must
 * equal the resolved version. Against a range it must be that version, or, with an install to bound it, sit within the range
 * without being above the installed core. With nothing installed a range never reuses the reference: the plugin could resolve
 * above the locked core, so it is pinned to the range's minimum like the non-catalog path.
 */
const catalogEntryUsable = (entryVersion: string, shared: string, catalogSpecifier: string, exactCatalog: boolean, installed: string | undefined): boolean =>
    entryVersion === shared ||
    (!exactCatalog &&
        installed !== undefined &&
        satisfies(entryVersion, catalogSpecifier, { includePrerelease: rangeOptionsIntoPrereleases(catalogSpecifier) }) &&
        !gt(entryVersion, installed));

/** Resolve the family specifiers for a `catalog:` / `catalog:<name>` declaration, by the rules of {@link resolveFamilySpecifiers}. */
const resolveCatalogSpecifiers = (
    names: ReadonlyArray<string>,
    declared: string,
    catalogName: string,
    projectRoot: string,
    logger?: Logger,
): ReadonlyMap<string, string> => {
    const specifiers = new Map<string, string>();
    const entries = catalogEntries(readCatalogWorkspace(projectRoot) ?? {}, catalogName);
    const catalogSpecifier = entries?.["better-auth"];

    if (entries === undefined || catalogSpecifier === undefined) {
        // Bun and Yarn keep catalogs elsewhere, and Yarn's are not read: fall back to the registry's version.
        for (const name of names) {
            logger?.warn(
                `${name}: better-auth is declared as "${declared}", but no pnpm or Bun catalog entry for it was found, so the registry's version is written. Align ${name} with better-auth manually.`,
            );
        }

        return specifiers;
    }

    // A catalog reference is reused for a plugin only while the catalog pins better-auth exactly: with a
    // range, the plugin could resolve above the locked core on the next update.
    const candidate = sharedSpecifier(catalogSpecifier, projectRoot, logger, `the "${catalogName === "" ? "default" : catalogName}" catalog`);
    const exactCatalog = exactVersion(catalogSpecifier) !== undefined;
    const installed = installedVersion(projectRoot, "better-auth");

    const shared = candidate;

    for (const name of names) {
        const entry = entries[name];
        const entryVersion = entry === undefined ? undefined : exactVersion(entry);

        if (entry === undefined || entryVersion === undefined) {
            // No entry, or a floating one that could resolve above the locked core: write the version itself.
            specifiers.set(name, shared);
        } else if (catalogEntryUsable(entryVersion, shared, catalogSpecifier, exactCatalog, installed)) {
            specifiers.set(name, declared);
        } else if (exactCatalog) {
            throw new LunoraError(
                "BAD_REQUEST",
                `The catalog lists better-auth as "${catalogSpecifier}" but ${name} as "${entry}", so "${declared}" would give ${name} another version than better-auth. Make the two entries agree and run the command again.`,
            );
        } else {
            // A range catalog: an entry that cannot be reused is not a conflict, the plugin just takes the resolved version.
            specifiers.set(name, shared);
        }
    }

    return specifiers;
};

/**
 * The specifier each `@better-auth/*` package in `names` is written with. The family versions in
 * lockstep (a plugin built for a newer `@better-auth/core` fails to link against an older one), so the
 * registry's version must not win over the app's, and a new plugin must not resolve above the app's
 * locked `better-auth`: see {@link sharedSpecifier}.
 *
 * For `catalog:` / `catalog:<name>` the catalog's `better-auth` entry is resolved the same way, and a
 * plugin reuses the catalog reference only when the catalog's entry for it agrees with the `better-auth`
 * one. A divergent entry refuses, since the reference would hand the plugin another version. An app with
 * no `better-auth` keeps the registry's version.
 *
 * Throws when the specifier cannot be shared, so nothing is written.
 */
const resolveFamilySpecifiers = (names: ReadonlyArray<string>, projectRoot: string, logger?: Logger): ReadonlyMap<string, string> => {
    const specifiers = new Map<string, string>();
    const packageJsonPath = join(projectRoot, "package.json");

    if (names.length === 0 || !existsSync(packageJsonPath)) {
        return specifiers;
    }

    const parsed = JSON.parse(readFileSync(packageJsonPath, "utf8")) as PackageManifest;
    const declared = declaredSpecifier(parsed, "better-auth");

    if (declared === undefined) {
        return specifiers;
    }

    const catalogName = CATALOG_REFERENCE.exec(declared)?.groups?.name;

    if (catalogName === undefined) {
        const shared = sharedSpecifier(declared, projectRoot, logger);

        for (const name of names) {
            specifiers.set(name, shared);
        }

        return specifiers;
    }

    return resolveCatalogSpecifiers(names, declared, catalogName, projectRoot, logger);
};

/**
 * The minimum an item states for a dependency (`>=1.0.0-alpha.287`, `^1.2.0`), or `undefined`. An exact
 * version in a manifest is the default for a new install, not a requirement, and a tag, a catalog reference
 * or a bare `workspace:` alias names no version at all.
 */
const requiredRange = (range: string): string | undefined => {
    const effective = range.startsWith("workspace:") ? range.slice("workspace:".length) : range;

    return MINIMUM_RANGE.test(effective) ? (validRange(effective) ?? undefined) : undefined;
};

/**
 * What a planned specifier resolves to for a minimum check: a catalog reference becomes the catalog's entry for the
 * package, and a `workspace:` specifier that carries a version (`workspace:1.2.3`) becomes that version. A bare
 * `workspace:` alias names no version and stays as it is.
 */
const effectiveSpecifier = (planned: string, name: string, projectRoot: string): string | undefined => {
    const catalogName = CATALOG_REFERENCE.exec(planned)?.groups?.name;
    const specifier = catalogName === undefined ? planned : catalogEntries(readCatalogWorkspace(projectRoot) ?? {}, catalogName)?.[name];

    return specifier?.startsWith("workspace:") && !isBareWorkspaceRange(specifier) ? specifier.slice("workspace:".length) : specifier;
};

/**
 * Whether `written` (a range) admits some version at or above the item's `required` minimum; an unparseable one is let
 * through. Only the minimum counts, as for an exact pin in {@link isBelowMinimum}: `^24.0.0` reaches an item's `^23.0.0`.
 */
const rangeReachesMinimum = (written: string, required: string): boolean => {
    const minimum = lowestVersion(required);

    try {
        return (
            validRange(written) === null ||
            intersects(written, minimum === undefined ? required : `>=${minimum}`, { includePrerelease: rangeOptionsIntoPrereleases(required) })
        );
    } catch {
        return true;
    }
};

/** Where a declared version comes from, for a refusal: package.json, or the catalog a reference names. */
const pinSource = (declared: string): string => {
    const catalogName = CATALOG_REFERENCE.exec(declared)?.groups?.name;

    if (catalogName === undefined) {
        return "package.json";
    }

    return `the "${catalogName === "" ? "default" : catalogName}" catalog`;
};

/** `npm:<package>@<range>`, as package managers write an alias. */
const NPM_ALIAS = /^npm:(?<target>(?:@[^/]+\/)?[^@]+)@(?<range>.+)$/u;

const LOCAL_PATH = /^(?:file|link|portal):/u;

/** Whether `version` is in the `required` range an item states. */
const satisfiesItem = (version: string, required: string): boolean =>
    satisfies(version, required, { includePrerelease: rangeOptionsIntoPrereleases(required) });

/** Whether the declared range `written` admits some version the item's `required` range admits; an unparseable one is let through. */
const rangeMeetsItem = (written: string, required: string): boolean => {
    try {
        return validRange(written) === null || intersects(written, required, { includePrerelease: rangeOptionsIntoPrereleases(required) });
    } catch {
        return true;
    }
};

/**
 * Refuse a declared specifier that cannot satisfy the `required` range `item` states for `name`. The whole range counts,
 * not only its floor: the packages behind these items peer on it (`@lunora/payment` on stripe `^23.0.0`), so a newer
 * major fails the install. A declared range is also checked through the version installed for it: the lockfile, or a
 * `workspace:` link, keeps that version while the range would admit a newer one.
 */
const assertDeclarationReaches = (item: string, name: string, declared: string, required: string, projectRoot: string): void => {
    const specifier = effectiveSpecifier(declared, name, projectRoot);

    if (specifier === undefined) {
        return;
    }

    // An `npm:` alias is checked through the version it names, unless it names another package, whose versions say
    // nothing about this one's. A path (`file:`, `link:`, `portal:`) names no version, and every install keeps the
    // package it points at, so only that package's installed version can be checked.
    const alias = NPM_ALIAS.exec(specifier)?.groups;

    if (alias !== undefined && alias["target"] !== name) {
        return;
    }

    const effective = alias?.["range"] ?? specifier;
    const linked = isBareWorkspaceRange(effective) || LOCAL_PATH.test(effective);

    const refuse = (found: string): never => {
        throw new LunoraError(
            "BAD_REQUEST",
            `${item} needs ${name} ${required}, but ${found}. Install a ${name} version in that range first and run the command again.`,
        );
    };
    const version = exactVersion(effective);

    if (version !== undefined) {
        if (!satisfiesItem(version, required)) {
            refuse(`${pinSource(declared)} pins ${name} to ${version}`);
        }

        return;
    }

    if (!rangeMeetsItem(effective, required)) {
        refuse(`${pinSource(declared)} pins ${name} to ${effective}`);
    }

    const installed = installedVersion(projectRoot, name);
    // An installed version outside the declared range is replaced by the next install, so only one the range keeps counts.
    const kept =
        installed !== undefined &&
        (linked || (validRange(effective) !== null && satisfies(installed, effective, { includePrerelease: rangeOptionsIntoPrereleases(effective) })));

    if (kept && !satisfiesItem(installed, required)) {
        refuse(`${pinSource(declared)} declares ${name} as ${effective}, which keeps the installed ${installed}`);
    }
};

/**
 * Refuse, before any write, an item whose dependency the app already declares outside the range the
 * item needs: `applyDeps` keeps a declared dependency as it is, so the item's files would import
 * something that version does not ship. An exact version is compared with the item's floor, a range
 * only has to be able to reach it, and a catalog reference is checked through the catalog's entry. A
 * tag names no version and is left to the package manager.
 */
const assertDeclaredVersionsSatisfy = (manifests: ReadonlyArray<RegistryManifest>, parsed: PackageManifest, projectRoot: string): void => {
    const useUmbrella = projectUsesUmbrella(projectRoot);

    for (const manifest of manifests) {
        for (const [name, range] of [...Object.entries(manifest.deps ?? {}), ...Object.entries(manifest.devDependencies ?? {})]) {
            // A package the umbrella supplies is not what the item imports; missing family packages are planned by
            // `resolveFamilySpecifiers` (an existing exact pin is checked here like any other).
            const skipped = useUmbrella && UMBRELLA_REEXPORTED_DEPS.has(name);
            const required = skipped ? undefined : requiredRange(range);
            const declared = declaredSpecifier(parsed, name);

            if (required !== undefined && declared !== undefined) {
                assertDeclarationReaches(manifest.name, name, declared, required, projectRoot);
            }
        }
    }
};

/** Refuse a planned plugin version below the minimum an item states for it, naming the item. */
const assertFamilyVersionsSatisfy = (manifests: ReadonlyArray<RegistryManifest>, specifiers: ReadonlyMap<string, string>, projectRoot: string): void => {
    for (const manifest of manifests) {
        for (const [name, range] of [...Object.entries(manifest.deps ?? {}), ...Object.entries(manifest.devDependencies ?? {})]) {
            const planned = specifiers.get(name);
            const effective = planned === undefined ? undefined : effectiveSpecifier(planned, name, projectRoot);
            const required = requiredRange(range);

            if (effective === undefined || required === undefined) {
                continue;
            }

            // An exact version is compared with the item's floor; a range only has to be able to reach it.
            const exact = exactVersion(effective);
            const refused = exact === undefined ? !rangeReachesMinimum(effective, required) : isBelowMinimum(exact, required);

            if (refused) {
                throw new LunoraError(
                    "BAD_REQUEST",
                    `${manifest.name} needs ${name} ${required}, but the app's better-auth would give it ${exact ?? effective}. Upgrade better-auth (and its @better-auth/* packages) to at least ${lowestVersion(required) ?? required} first and run the command again.`,
                );
            }
        }
    }
};

/**
 * The family specifiers a whole plan needs, resolved BEFORE anything is written so a refusal leaves the
 * project unchanged. Lazy: empty unless some `@better-auth/*` package is in a manifest and missing from
 * package.json's dependencies and devDependencies, so re-adding an item whose plugins are declared, or
 * adding one with no family package, never reads the app's `better-auth`.
 */
const planFamilySpecifiers = (manifests: ReadonlyArray<RegistryManifest>, projectRoot: string, logger?: Logger): ReadonlyMap<string, string> => {
    const packageJsonPath = join(projectRoot, "package.json");

    if (!existsSync(packageJsonPath)) {
        return new Map();
    }

    const parsed = JSON.parse(readFileSync(packageJsonPath, "utf8")) as PackageManifest;

    assertDeclaredVersionsSatisfy(manifests, parsed, projectRoot);

    const missing = new Set<string>();

    for (const manifest of manifests) {
        for (const name of [...Object.keys(manifest.deps ?? {}), ...Object.keys(manifest.devDependencies ?? {})]) {
            if (isFamilyPackage(name) && declaredSpecifier(parsed, name) === undefined) {
                missing.add(name);
            }
        }
    }

    const specifiers = resolveFamilySpecifiers([...missing], projectRoot, logger);

    // A package with no resolved specifier is written at the registry's version, the first item that lists it winning.
    const planned = new Map(specifiers);

    for (const name of missing) {
        if (!planned.has(name)) {
            const range = manifests.map((manifest) => manifest.deps?.[name] ?? manifest.devDependencies?.[name]).find((candidate) => candidate !== undefined);

            if (range !== undefined) {
                planned.set(name, resolveDepRange(range));
            }
        }
    }

    assertFamilyVersionsSatisfy(manifests, planned, projectRoot);

    // The registry fallbacks are part of the plan, so a consumer of it sees every version that will be written.
    return planned;
};

/** The specifier `name` is declared with in the project's package.json, or `undefined`. */
const declaredDependency = (projectRoot: string, name: string): string | undefined => {
    const packageJsonPath = join(projectRoot, "package.json");

    return existsSync(packageJsonPath) ? declaredSpecifier(JSON.parse(readFileSync(packageJsonPath, "utf8")) as PackageManifest, name) : undefined;
};

/**
 * Add deps to a `package.json` section (`dependencies` or `devDependencies`),
 * structurally so formatting/comments are preserved. Returns the added names.
 * When `useUmbrella` is set, base packages the `lunorash` umbrella re-exports
 * ({@link UMBRELLA_REEXPORTED_DEPS}) are skipped — the umbrella already provides
 * them, and adding a parallel copy risks a second instance.
 *
 * `pinned` is the plan's resolved dist-tag → concrete version map
 * ({@link resolvePinnedDepVersions}); omitting it writes the floating channel
 * tag, which is only correct when no registry is reachable.
 */
const applyDeps = (
    deps: Readonly<Record<string, string>>,
    projectRoot: string,
    logger: Logger,
    section: "dependencies" | "devDependencies" = "dependencies",
    useUmbrella = false,
    pinned?: ReadonlyMap<string, string>,
    familySpecifiers?: ReadonlyMap<string, string>,
): ReadonlyArray<string> => {
    const entries = Object.entries(deps);

    if (entries.length === 0) {
        return [];
    }

    const packageJsonPath = join(projectRoot, "package.json");

    if (!existsSync(packageJsonPath)) {
        logger.warn(`package.json not found at ${packageJsonPath} — skipping dependency updates`);

        return [];
    }

    let text = readFileSync(packageJsonPath, "utf8");
    const parsed = JSON.parse(text) as Record<string, Record<string, string> | undefined>;
    const added: string[] = [];
    const missingFamily = entries.map(([name]) => name).filter((name) => isFamilyPackage(name) && declaredSpecifier(parsed, name) === undefined);
    const family = familySpecifiers ?? resolveFamilySpecifiers(missingFamily, projectRoot);

    for (const [name, range] of entries) {
        // The umbrella already re-exports this base package via a `lunorash/*`
        // subpath — adding it granularly would duplicate the install.
        if (useUmbrella && UMBRELLA_REEXPORTED_DEPS.has(name)) {
            logger.info(`dep provided by the lunorash umbrella, skipping: ${name}`);

            continue;
        }

        // A dep already pinned in either section is left as the project has it.
        if (declaredSpecifier(parsed, name) !== undefined) {
            logger.info(`dep already present: ${name}`);

            continue;
        }

        const version = family.get(name) ?? resolveDepRange(range, pinned, name);
        const edits = modify(text, [section, name], version, {
            formattingOptions: { insertSpaces: true, tabSize: 4 },
        });

        text = applyEdits(text, edits);
        added.push(name);
    }

    if (added.length > 0) {
        writeFileSync(packageJsonPath, text, "utf8");
        logger.success(
            `added ${String(added.length)} ${section === "devDependencies" ? "devDependency(ies)" : "dependency(ies)"} to package.json: ${added.join(", ")}`,
        );
    }

    return added;
};

/**
 * Scaffold an item's environment variables into `.dev.vars` (Workers' local
 * secrets file), idempotently — existing keys are left as the project has them.
 * Non-secret vars get their declared `value`; secrets get an empty placeholder
 * and a reminder to set them (locally and via `wrangler secret put` for prod).
 * Returns the variable names newly written.
 */
const applyEnvVariables = (envVariables: ReadonlyArray<RegistryEnvVariable>, projectRoot: string, logger: Logger): ReadonlyArray<string> => {
    if (envVariables.length === 0) {
        return [];
    }

    const devVariablesPath = join(projectRoot, DEV_VARS_FILE);
    const existing = existsSync(devVariablesPath) ? readFileSync(devVariablesPath, "utf8") : "";
    // Keys already present (the shared grammar ignores comments/blank lines).
    const present = new Set(parseDevVariableEntries(existing).map((entry) => entry.key));

    const appended: string[] = [];
    const secretsToSet: string[] = [];
    const lines: string[] = [];

    for (const variable of envVariables) {
        if (variable.secret) {
            secretsToSet.push(variable.name);
        }

        if (present.has(variable.name)) {
            continue;
        }

        if (variable.description) {
            lines.push(`# ${variable.description}`);
        }

        lines.push(`${variable.name}=${variable.secret ? "" : (variable.value ?? "")}`);
        appended.push(variable.name);
    }

    if (appended.length > 0) {
        const prefix = existing === "" || existing.endsWith("\n") ? existing : `${existing}\n`;

        writeDevVariablesFileAtomically(devVariablesPath, `${prefix}${lines.join("\n")}\n`);
        logger.success(`scaffolded ${String(appended.length)} env var(s) into .dev.vars: ${appended.join(", ")}`);
    }

    if (secretsToSet.length > 0) {
        logger.info(`set secret value(s) locally in .dev.vars, then for production: ${secretsToSet.map((name) => `wrangler secret put ${name}`).join("; ")}`);
    }

    return appended;
};

/**
 * The wrangler.jsonc top-level keys a registry binding is allowed to write. These
 * are pure resource/config bindings — none of them runs code on `wrangler dev`/
 * `deploy`. Exec-or-entrypoint keys (`build`, `main`, `node_compat`, …) are NOT
 * here, so a hostile manifest can't repoint the worker entry or smuggle a
 * `build.command` that runs arbitrary code on the next dev/deploy.
 */
const ALLOWED_BINDING_ROOTS = new Set([
    "ai",
    "analytics_engine_datasets",
    "browser",
    "d1_databases",
    "durable_objects",
    "hyperdrive",
    "kv_namespaces",
    "mtls_certificates",
    "queues",
    "r2_buckets",
    "send_email",
    "services",
    "vars",
    "vectorize",
    "version_metadata",
    "workflows",
]);

/**
 * The `binding` name a wrangler resource entry claims, when it has one. Every
 * array-shaped wrangler binding (`d1_databases`, `r2_buckets`, `kv_namespaces`,
 * …) keys on this field, and two entries sharing it is always a
 * misconfiguration.
 */
const BINDING_KEY_FIELDS = ["binding", "name", "queue", "pattern"] as const;

const bindingNameOf = (entry: unknown): string | undefined => {
    if (typeof entry !== "object" || entry === null) {
        return undefined;
    }

    // Not every array-shaped wrangler binding keys on `binding`: a queue
    // consumer keys on `queue`, a migration on `tag`-adjacent `name`, a route on
    // `pattern`. Keying only on `binding` let those collide silently, which is
    // the same failure this guard exists to stop.
    for (const field of BINDING_KEY_FIELDS) {
        const value = (entry as Record<string, unknown>)[field];

        if (typeof value === "string" && value.length > 0) {
            return `${field}:${value}`;
        }
    }

    return undefined;
};

/**
 * The incoming array entries that should actually be appended to `existing`.
 *
 * Drops structural duplicates (so a re-run is idempotent) and — the part that
 * matters — drops any entry whose `binding` name the project already claims.
 * Structural dedupe alone let a manifest's placeholder sit ALONGSIDE a real
 * entry under the same name: two `DB` bindings, one pointing at
 * `replace-me-db`. Wrangler then picks one and the app can deploy against a
 * database that does not exist. The project's entry wins,
 * and the skip is reported rather than silent.
 */
const freshArrayEntries = (existing: ReadonlyArray<unknown>, incoming: ReadonlyArray<unknown>, path: string, logger: Logger): unknown[] => {
    const seen = new Set(existing.map((entry) => JSON.stringify(entry)));
    const claimed = new Set(existing.map((entry) => bindingNameOf(entry)).filter((name): name is string => name !== undefined));
    const fresh: unknown[] = [];

    for (const entry of incoming) {
        if (seen.has(JSON.stringify(entry))) {
            continue;
        }

        const name = bindingNameOf(entry);

        if (name !== undefined && claimed.has(name)) {
            logger.warn(
                `${name.replace(":", " ")} already exists in ${path} — keeping the project's entry and skipping the registry item's. Reconcile by hand if the item needs different settings.`,
            );

            continue;
        }

        if (name !== undefined) {
            claimed.add(name);
        }

        fresh.push(entry);
    }

    return fresh;
};

/**
 * The names a binding adds under its key path: each entry's claimed name for an
 * array, the keys for an object, none for a scalar.
 */
const bindingNames = (value: unknown): string[] => {
    if (Array.isArray(value)) {
        return value.map((entry) => bindingNameOf(entry)).filter((name): name is string => name !== undefined);
    }

    return typeof value === "object" && value !== null ? Object.keys(value) : [];
};

/** Narrowing guard that yields `unknown[]` (not `any[]`) from `Array.isArray`. */
const isUnknownArray = (value: unknown): value is unknown[] => Array.isArray(value);

const isPlainObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * The object analogue of {@link freshArrayEntries}: the incoming keys that are
 * not already set on `existing`.
 *
 * A key the project already sets is KEPT and the item's value skipped, with the
 * same warning shape an array collision produces. The project's `wrangler.jsonc`
 * is the authority — a registry item (which can come from an arbitrary
 * `--source`) must not silently repoint an existing `ai` / `browser` binding, and
 * writing the incoming object wholesale would drop every sibling key the project
 * had under that root (`vars` being the worst case).
 */
const freshObjectEntries = (existing: Record<string, unknown>, incoming: Record<string, unknown>, path: string, logger: Logger): Record<string, unknown> => {
    const fresh: Record<string, unknown> = {};

    for (const [key, value] of Object.entries(incoming)) {
        if (!Object.hasOwn(existing, key)) {
            fresh[key] = value;

            continue;
        }

        if (JSON.stringify(existing[key]) === JSON.stringify(value)) {
            continue;
        }

        logger.warn(
            `${key} already exists in ${path} — keeping the project's value and skipping the registry item's. Reconcile by hand if the item needs different settings.`,
        );
    }

    return fresh;
};

/** Read the current value at a jsonc key path in `text` (comments tolerated). */
const readAt = (text: string, path: ReadonlyArray<string>): unknown => {
    let node: unknown = parse(text);

    for (const segment of path) {
        if (typeof node !== "object" || node === null) {
            return undefined;
        }

        node = (node as Record<string, unknown>)[segment];
    }

    return node;
};

/**
 * Whether a binding's key path may be written.
 *
 * Refuses anything outside the resource-binding allowlist: a
 * remote/attacker-influenceable manifest could otherwise set
 * `build.command`/`main`/`node_compat` and run code on the next dev/deploy.
 */
const isWritableBindingPath = (path: ReadonlyArray<string>, logger: Logger): boolean => {
    const root = path[0];

    if (root !== undefined && ALLOWED_BINDING_ROOTS.has(root)) {
        return true;
    }

    logger.warn(
        `skipping binding "${path.join(".")}" — only resource bindings (${[...ALLOWED_BINDING_ROOTS].join(", ")}) may be written, not exec/entrypoint keys`,
    );

    return false;
};

/** Sentinel distinguishing "nothing to write" from a legitimate `undefined` binding value. */
const SKIP_BINDING = Symbol("skip-binding");

/**
 * The value to write for one binding, or {@link SKIP_BINDING} when there is
 * nothing new.
 *
 * Array bindings (e.g. `r2_buckets`) MERGE into any existing array rather than
 * replacing it — otherwise adding `storage` then `backup` (or adding into a
 * project that already has buckets) would silently drop the earlier entries.
 * Object bindings (`ai`, `browser`, `vars`) merge key-wise for the same reason:
 * writing the item's object verbatim would replace the whole root, so a `vars`
 * binding from a custom `--source` could wipe every variable the project set.
 */
// Returns `unknown` because a union with the sentinel collapses to `unknown`
// anyway (`typeof SKIP_BINDING | unknown` is just `unknown`), so the caller
// compares against SKIP_BINDING by identity rather than narrowing.
const mergedBindingValue = (text: string, binding: RegistryBinding, logger: Logger): unknown => {
    const { value } = binding;
    const path = binding.path.join(".");
    const existing = readAt(text, binding.path);

    if (isUnknownArray(value)) {
        if (!isUnknownArray(existing)) {
            return value;
        }

        const fresh = freshArrayEntries(existing, value, path, logger);

        return fresh.length === 0 ? SKIP_BINDING : [...existing, ...fresh];
    }

    if (isPlainObject(value)) {
        if (!isPlainObject(existing)) {
            return value;
        }

        const fresh = freshObjectEntries(existing, value, path, logger);

        return Object.keys(fresh).length === 0 ? SKIP_BINDING : { ...existing, ...fresh };
    }

    return value;
};

/** The wrangler config registry bindings are written to, or `undefined` when the project has none. */
const findBindingFile = (projectRoot: string): string | undefined =>
    ["wrangler.jsonc", "wrangler.json"].map((candidate) => join(projectRoot, candidate)).find((candidate) => existsSync(candidate));

/** Apply wrangler.jsonc bindings (structural jsonc edits preserving comments). Returns applied paths. */
const applyBindings = (bindings: ReadonlyArray<RegistryBinding>, projectRoot: string, logger: Logger): ReadonlyArray<string> => {
    if (bindings.length === 0) {
        return [];
    }

    const wranglerPath = findBindingFile(projectRoot);

    if (!wranglerPath) {
        logger.warn("wrangler.jsonc not found — skipping binding updates");

        return [];
    }

    let text = readFileSync(wranglerPath, "utf8");
    const applied: string[] = [];

    for (const binding of bindings) {
        if (!isWritableBindingPath(binding.path, logger)) {
            continue;
        }

        const value = mergedBindingValue(text, binding, logger);

        // `undefined` means "nothing new to write" — every incoming array entry
        // was already present, or its `binding` name is already claimed.
        if (value === SKIP_BINDING) {
            continue;
        }

        const edits = modify(text, [...binding.path], value, {
            formattingOptions: { insertSpaces: true, tabSize: 4 },
        });

        if (edits.length === 0) {
            continue;
        }

        text = applyEdits(text, edits);
        applied.push(binding.path.join("."));
    }

    if (applied.length > 0) {
        writeFileSync(wranglerPath, text, "utf8");
        logger.success(`applied ${String(applied.length)} binding(s) to ${wranglerPath}: ${applied.join(", ")}`);
    }

    return applied;
};

/** Whether a directory above `cwd` holds a `pnpm-workspace.yaml`, making `cwd` a member of that workspace. */
const hasAncestorPnpmWorkspace = (cwd: string): boolean => {
    for (let directory = dirname(cwd); ; directory = dirname(directory)) {
        if (existsSync(join(directory, PNPM_WORKSPACE_FILE))) {
            return true;
        }

        if (dirname(directory) === directory) {
            return false;
        }
    }
};

/** Whether `cwd`'s project is managed by pnpm; `false` when no manager can be detected. */
const isPnpmProject = (cwd: string): boolean => {
    try {
        return detectPackageManager(cwd) === "pnpm";
    } catch {
        return false;
    }
};

/** An `allowBuilds` key pinned to a version or range: `name@<spec>`, the name keeping a leading `@scope/`. */
const VERSION_QUALIFIED_KEY = /^(?<name>@?[^@]+)@.+$/u;

/**
 * Package name → the version-qualified `allowBuilds` key that already decides it.
 * pnpm applies such a key like a plain one, so adding `name: false` beside
 * `name@3.47.0: true` would override the user's decision.
 */
const versionQualifiedKeys = (keys: ReadonlyArray<unknown>): Map<string, string> => {
    const qualified = new Map<string, string>();

    for (const key of keys) {
        const name = typeof key === "string" ? VERSION_QUALIFIED_KEY.exec(key)?.groups?.name : undefined;

        if (name !== undefined && !qualified.has(name)) {
            qualified.set(name, key as string);
        }
    }

    return qualified;
};

/** The first indented line of a YAML file. */
const FIRST_INDENT = /^( +)\S/mu;

/** The indentation the file already uses for nested keys, so the rewrite does not reindent it. */
const indentOf = (text: string): number => FIRST_INDENT.exec(text)?.[1]?.length ?? 4;

/**
 * Deny `names`' install scripts in the project's own `pnpm-workspace.yaml`, so the
 * next `pnpm install` does not stop with `ERR_PNPM_IGNORED_BUILDS` on a script pnpm
 * 11 refuses until the project decides on it.
 *
 * Only the file in `cwd`, and only for a pnpm project: a parent workspace's file
 * belongs to the user, and creating one in a workspace member would make it a
 * workspace root of its own, so a member gets a warning instead. Edited as a
 * YAML document, which keeps comments, quoting and order; a key already present
 * (however it is quoted) keeps the user's value. Only ever writes `false`, so a
 * registry item cannot use this to run a script.
 * @returns the names newly denied.
 */
const applyPnpmDeniedBuilds = (names: ReadonlyArray<string>, itemName: string, cwd: string, logger: Logger): string[] => {
    const path = join(cwd, PNPM_WORKSPACE_FILE);
    const exists = existsSync(path);
    const manual = `add ${names.map((name) => `${name}: false`).join(", ")} under allowBuilds yourself`;

    if (!isPnpmProject(cwd)) {
        return [];
    }

    if (!exists && hasAncestorPnpmWorkspace(cwd)) {
        logger.warn(`${itemName}: this project is a member of a pnpm workspace; in the workspace root's ${PNPM_WORKSPACE_FILE}, ${manual}`);

        return [];
    }

    const text = exists ? readFileSync(path, "utf8") : "";
    const document = parseDocument(text);
    const current = document.get("allowBuilds", true);

    if (document.errors.length > 0 || (current !== undefined && (!isMap(current) || current.flow === true))) {
        logger.warn(`${itemName}: ${PNPM_WORKSPACE_FILE} has no editable allowBuilds block, so it was left alone; ${manual}`);

        return [];
    }

    const allowBuilds = current ?? document.createNode({});
    const qualified = versionQualifiedKeys(allowBuilds.items.map((pair) => (isScalar(pair.key) ? pair.key.value : pair.key)));
    const fresh = names.filter((name, index) => {
        if (names.indexOf(name) !== index || allowBuilds.has(name)) {
            return false;
        }

        const decided = qualified.get(name);

        if (decided !== undefined) {
            logger.warn(`${itemName}: ${PNPM_WORKSPACE_FILE} already decides ${name}'s install script as "${decided}", so it was left alone`);

            return false;
        }

        return true;
    });

    if (fresh.length === 0) {
        return [];
    }

    for (const name of fresh) {
        allowBuilds.set(name, false);
    }

    if (current === undefined) {
        document.set("allowBuilds", allowBuilds);
    }

    writeFileSync(path, document.toString({ indent: indentOf(text), lineWidth: 0 }), "utf8");
    logger.success(`denied the install script of ${fresh.join(", ")} in ${PNPM_WORKSPACE_FILE}`);

    return fresh;
};

/**
 * Apply one item's non-file resources (deps, devDeps, bindings, env vars).
 * Returns the deps + bindings added. `useUmbrella` routes base-package deps
 * through the `lunorash` umbrella (skipping the granular duplicates).
 */
const applyItemResources = (
    manifest: RegistryManifest,
    cwd: string,
    logger: Logger,
    useUmbrella = false,
    pinned?: ReadonlyMap<string, string>,
    familySpecifiers?: ReadonlyMap<string, string>,
): { bindings: string[]; deps: string[] } => {
    const deps: string[] = [];
    const bindings: string[] = [];

    if (manifest.deps) {
        deps.push(...applyDeps(manifest.deps, cwd, logger, "dependencies", useUmbrella, pinned, familySpecifiers));
    }

    if (manifest.devDependencies) {
        deps.push(...applyDeps(manifest.devDependencies, cwd, logger, "devDependencies", useUmbrella, pinned, familySpecifiers));
    }

    if (manifest.bindings) {
        bindings.push(...applyBindings(manifest.bindings, cwd, logger));
    }

    if (manifest.envVars) {
        applyEnvVariables(manifest.envVars, cwd, logger);
    }

    if (manifest.pnpmDeniedBuilds) {
        applyPnpmDeniedBuilds(manifest.pnpmDeniedBuilds, manifest.name, cwd, logger);
    }

    return { bindings, deps };
};

/**
 * True when the items come from a registry the user pointed at rather than the
 * pinned first-party one — a remote `--source` OR a local `--from` root. Both
 * are attacker-influenceable (a checked-out repo, a downloaded directory, a
 * hostile fetch base) and both ship the same file/dep/binding writes, so they
 * carry one rule and one predicate. Two copies of this check had already
 * drifted: `--source` was refused while `--from` applied silently.
 */
const isCustomRegistrySource = (options: { from?: string; source?: string }): boolean =>
    (options.source !== undefined && options.source.length > 0) || (options.from !== undefined && options.from.length > 0);

/**
 * Gate the privileged project mutations behind a confirmation when any item adds
 * dependencies OR wrangler.jsonc bindings, or when the items came from a
 * custom registry source (an attacker-influenceable origin can ship binding/file
 * writes that fire on `wrangler dev`/`deploy` without the victim importing
 * anything). Returns `true` to proceed, `false` to abort (after logging).
 */

/**
 * Why a confirmation did not happen — the two cases a bare `false` conflated.
 *
 * A non-TTY run without `--yes` is the INVOCATION being wrong (nothing could
 * have asked), while a declined prompt is the operator deliberately saying no.
 * They deserve different exit codes, and callers cannot tell them apart from a
 * boolean.
 */
type ConfirmOutcome = { ok: true } | { ok: false; reason: "declined" | "non-interactive" };

const confirmDepMutation = async (items: ReadonlyArray<{ manifest: RegistryManifest }>, options: AddCommandOptions): Promise<ConfirmOutcome> => {
    const hasDeps = items.some(({ manifest }) => Object.keys(manifest.deps ?? {}).length > 0 || Object.keys(manifest.devDependencies ?? {}).length > 0);
    const hasBindings = items.some(({ manifest }) => (manifest.bindings ?? []).length > 0);
    // A custom `--source`/`--from` registry is untrusted: require a conscious
    // confirmation even for a files-only item, so attacker-controlled source
    // files aren't written silently.
    const nonDefaultSource = isCustomRegistrySource(options);

    if ((!hasDeps && !hasBindings && !nonDefaultSource) || options.yes) {
        return { ok: true };
    }

    const reasons: string[] = [];

    if (hasDeps) {
        reasons.push("add dependencies to package.json");
    }

    if (hasBindings) {
        reasons.push("write wrangler.jsonc bindings");
    }

    if (nonDefaultSource) {
        // `from` first, matching `resolveRegistryRoot`: when both are given the
        // resolver reads the local root and ignores `--source`, so naming
        // `source` here asked the operator to confirm a place nothing read from.
        reasons.push(`come from a custom registry source (${String(options.from ?? options.source)})`);
    }

    const reasonText = reasons.join(", ");

    if (!process.stdin.isTTY && options.confirm === undefined) {
        options.logger.error(`add: stdin is not a TTY and the requested items ${reasonText} — re-run with --yes to confirm`);

        return { ok: false, reason: "non-interactive" };
    }

    const confirmer = options.confirm ?? tuiConfirm;
    const confirmed = await confirmer(`The requested items ${reasonText}. Continue?`);

    if (!confirmed) {
        options.logger.info("add: aborted");

        return { ok: false, reason: "declined" };
    }

    return { ok: true };
};

export {
    ALLOWED_BINDING_ROOTS,
    applyDeps,
    applyItemResources,
    bindingNameOf,
    bindingNames,
    confirmDepMutation,
    declaredDependency,
    findBindingFile,
    isCustomRegistrySource,
    planFamilySpecifiers,
    PNPM_WORKSPACE_FILE,
    readAt,
    resolveDepRange,
    resolvePinnedDepVersions,
    rewriteUmbrellaImports,
};
