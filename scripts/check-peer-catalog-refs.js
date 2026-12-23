/**
 * Guards against a `catalog:` specifier appearing in `peerDependencies`.
 *
 * A `catalog:` reference is the right thing in `dependencies` /
 * `devDependencies` — it is how this repo pins one version of a shared
 * dependency in `pnpm-workspace.yaml` and references it everywhere (`CLAUDE.md`'s
 * "Dependency Catalog" rule). In `peerDependencies` it is a trap, because the
 * two fields mean opposite things:
 *
 * - a devDependency says "this is the version WE build and test against";
 * - a peerDependency says "this is the version range a CONSUMER must satisfy".
 *
 * pnpm resolves `catalog:` at publish time, so a catalogued peer ships the
 * catalog's current value as the consumer's hard requirement. Every routine
 * catalog bump then silently re-narrows what already-published consumers are
 * allowed to install, and an exact-pinned catalog entry publishes as an exact
 * peer — "you must use our dev version, to the patch".
 *
 * Why CI could never catch this on its own: pnpm only WARNS on an unmet peer, so
 * the whole workspace (and the template smoke matrix) stays green. npm 7+ errors
 * with ERESOLVE. The failure therefore lands exclusively on end users — the
 * people running `lunora init` and `npm install` — and never on us.
 *
 * That is not hypothetical. `@lunora/vite` peered `vite: "catalog:vite"`, which
 * published as `^8.1.5`, while the plugin's own `@cloudflare/vite-plugin`
 * dependency declares `^6.1.0 || ^7.0.0 || ^8.0.0` and its only vite value
 * import (`isRunnableDevEnvironment`) has existed since Vite 6. `templates/analog`
 * ran Vite 6 (Angular's `@angular/build` pinned it there), so a scaffolded analog
 * app could not `npm install` at all:
 *
 *     npm error ERESOLVE unable to resolve dependency tree
 *     npm error Found: vite@6.4.3
 *     npm error   peer vite@"^8.1.5" from @lunora/vite@1.0.0-alpha.137
 *
 * Nine more peers across `@lunora/ai`, `@lunora/auth`, `@lunora/flags`,
 * `@lunora/server` and `@lunora/testing` had the same shape; two of them
 * (`@ai-sdk/anthropic`, `better-auth`) published as exact versions.
 *
 * The fix is always the same: write the peer literally — floor at the lowest
 * version already published as a peer so no existing consumer is narrowed out,
 * cap at the major boundary — and leave the devDependency on `catalog:` so what
 * we develop against is unchanged.
 *
 * Neighbouring guards deliberately do not cover this:
 * `check-catalog-drift.js` walks only `dependencies` / `devDependencies`, and
 * `check-sibling-peer-ranges.js` only covers `@lunora/*` / `lunorash` siblings.
 *
 * A second rule guards the reverse mistake for {@link PEER_ONLY}: packages whose
 * types an app hands to ours. A regular dependency on one gives every app on
 * another release a second copy, and values from one copy do not typecheck
 * against the other (`Schema` is branded with a `unique symbol`). One package
 * pinning it is enough, because the pin reaches every package that depends on it.
 * Nothing else here can see it: the workspace resolves a single version, so the
 * second copy exists only in an app's install.
 *
 * A third rule keeps that peer requirement away from apps that do not use the
 * AI SDK. A published package that installs one requiring a {@link PEER_ONLY}
 * package hands the requirement to its own consumers, so it has to state the peer
 * itself. `@lunora/codegen` and `@lunora/seed` reach every app through the CLI, so
 * for them the fix is to drop the dependency, not to declare the peer.
 *
 * Run: node scripts/check-peer-catalog-refs.js
 */

import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { workspaceGroups } from "./workspace-config.js";

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/**
 * Every `<workspace-dir>/<name>/package.json` that exists, plus the repo root
 * manifest.
 *
 * The workspace directories come from `pnpm-workspace.yaml` rather than a
 * hardcoded list, and an unreadable one is fatal rather than skipped: this guard
 * reports success by finding nothing, so "walked no directories" and "found no
 * offenders" printed the same tick. (`templates/*` are standalone projects, not
 * workspace members, and are correctly absent for that reason.)
 */
const manifestPaths = () => {
    const found = [join(rootDir, "package.json")];

    for (const parent of workspaceGroups()) {
        const parentPath = join(rootDir, parent);

        let entries = [];

        try {
            entries = readdirSync(parentPath);
        } catch (error) {
            console.error(`❌ pnpm-workspace.yaml declares "${parent}/*" but ${parent}/ could not be read: ${error.message}`);
            process.exit(1);
        }

        let inGroup = 0;

        for (const entry of entries) {
            const manifest = join(parentPath, entry, "package.json");

            try {
                if (statSync(manifest).isFile()) {
                    found.push(manifest);
                    inGroup += 1;
                }
            } catch {
                // Not a package directory — skip.
            }
        }

        if (inGroup === 0) {
            console.error(`❌ pnpm-workspace.yaml declares "${parent}/*" but no ${parent}/*/package.json exists — nothing was checked for that group.`);
            process.exit(1);
        }
    }

    return found;
};

/** Packages a published manifest may only peer on (or develop against), never depend on. */
const PEER_ONLY = ["ai", "@ai-sdk/provider-utils"];

const offenders = [];
const hardDependencies = [];
const published = new Map();
const manifests = manifestPaths();

for (const manifest of manifests) {
    let pkg;

    try {
        pkg = JSON.parse(readFileSync(manifest, "utf8"));
    } catch {
        continue;
    }

    for (const [name, range] of Object.entries(pkg.peerDependencies ?? {})) {
        if (typeof range === "string" && range.startsWith("catalog:")) {
            offenders.push({ name, package: pkg.name ?? manifest, range, relative: manifest.slice(rootDir.length + 1) });
        }
    }

    // A private workspace is an app: it installs these packages like any other app does.
    if (pkg.private !== true) {
        published.set(pkg.name, { pkg, relative: manifest.slice(rootDir.length + 1) });

        for (const name of PEER_ONLY) {
            if (pkg.dependencies?.[name] !== undefined || pkg.optionalDependencies?.[name] !== undefined) {
                hardDependencies.push({ name, relative: manifest.slice(rootDir.length + 1) });
            }
        }
    }
}

const requiredPeers = (pkg) => Object.keys(pkg.peerDependencies ?? {}).filter((name) => pkg.peerDependenciesMeta?.[name]?.optional !== true);
const passedOn = [];

for (const { pkg, relative } of published.values()) {
    for (const via of [...Object.keys({ ...pkg.dependencies, ...pkg.optionalDependencies }), ...requiredPeers(pkg)]) {
        const dependency = published.get(via);

        for (const name of dependency === undefined ? [] : requiredPeers(dependency.pkg)) {
            if (PEER_ONLY.includes(name) && pkg.peerDependencies?.[name] === undefined) {
                passedOn.push({ name, relative, via });
            }
        }
    }
}

if (offenders.length > 0) {
    console.error(`❌ ${offenders.length} peerDependency${offenders.length === 1 ? "" : "s"} reference${offenders.length === 1 ? "s" : ""} a catalog:`);
    console.error("");

    for (const offender of offenders) {
        console.error(`   ${offender.relative}`);
        console.error(`     "${offender.name}": "${offender.range}"`);
    }

    console.error("");
    console.error("   A `catalog:` peer publishes OUR dev pin as the range consumers must satisfy, so every");
    console.error("   catalog bump silently re-narrows already-published consumers. pnpm only warns on an unmet");
    console.error("   peer, so this stays invisible here and lands on npm users as an ERESOLVE install failure.");
    console.error("");
    console.error("   Write the peer literally instead: floor at the lowest version already published as a peer,");
    console.error("   cap at the major boundary (e.g. `^6.1.0 || ^7.0.0 || ^8.0.0`). Keep the devDependency on");
    console.error("   `catalog:` so what we build and test against does not change.");
}

if (hardDependencies.length > 0) {
    console.error(`❌ ${hardDependencies.length} published dependenc${hardDependencies.length === 1 ? "y" : "ies"} on a peer-only package:`);
    console.error("");

    for (const { name, relative } of hardDependencies) {
        console.error(`   ${relative}`);
        console.error(`     "${name}"`);
    }

    console.error("");
    console.error("   An app passes values from its own copy of this package into ours. A regular dependency");
    console.error("   installs a second copy for every app on another release, and the two do not typecheck.");
    console.error("");
    console.error("   Move it to `peerDependencies` with a literal range, and keep `catalog:` in `devDependencies`.");
}

if (passedOn.length > 0) {
    console.error(`❌ ${passedOn.length} peer-only requirement${passedOn.length === 1 ? "" : "s"} passed on without being declared:`);
    console.error("");

    for (const { name, relative, via } of passedOn) {
        console.error(`   ${relative}`);
        console.error(`     "${via}" requires "${name}"`);
    }

    console.error("");
    console.error("   Every app that installs this package now has to install the peer too. Drop the dependency");
    console.error("   (or make it an optional peer), or declare the peer here if the package really needs it.");
}

if (offenders.length > 0 || hardDependencies.length > 0 || passedOn.length > 0) {
    process.exit(1);
}

console.log(`✅ No peerDependency references a catalog: specifier, and no published package depends on a peer-only one (${manifests.length} manifests read).`);
