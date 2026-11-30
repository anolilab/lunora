/**
 * Keeps drizzle-orm's typings out of the declaration graph of the entries every app loads.
 *
 * drizzle-orm's `.d.ts` files are one interlinked block: a single `import type { SQL }`
 * from any declaration an app's program reaches pulls in about 400 files, and codegen keeps
 * that program alive in dev. An app that never uses drizzle should not pay for it, so the
 * root entries below must not reach a `drizzle-orm` specifier through their built
 * declarations. Drizzle-only surfaces live on their own subpaths (`@lunora/do/drizzle`,
 * `@lunora/shard-engine/sql`, `@lunora/server/drizzle`, `@lunora/d1/drizzle`, and the
 * `./dialect` entry of `@lunora/sql-store` that dialect authors build against), which are not
 * listed here. The `.global()` entries a generated `app.ts` imports are.
 *
 * Starting at each entry's `types` file, it follows `import` / `export ... from` /
 * `import("...")` specifiers through relative files and through other workspace packages'
 * `exports`. Third-party packages are not followed. It fails with the chain that reached
 * drizzle.
 *
 *   node scripts/check-dts-drizzle-free.js
 *
 * Root script: `pnpm run dts:check`. Run it AFTER building the listed packages.
 */

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import ts from "typescript";

const rootDir = join(dirname(fileURLToPath(import.meta.url)), "..");
const packagesDir = join(rootDir, "packages");

const ENTRIES = [
    ["@lunora/do", "."],
    ["@lunora/shard-engine", "."],
    ["@lunora/runtime", "."],
    ["@lunora/observability", "."],
    ["@lunora/server", "."],
    ["@lunora/sql-store", "."],
    ["@lunora/d1", "."],
    ["@lunora/hyperdrive", "."],
    ["@lunora/hyperdrive", "./global"],
];

/** lunorash entries that are drizzle by design: they re-export a drizzle-only subpath. */
const UMBRELLA_DRIZZLE_ENTRIES = new Set(["./do/drizzle", "./server/drizzle"]);

const isDrizzle = (specifier) => specifier === "drizzle-orm" || specifier.startsWith("drizzle-orm/");

const workspace = new Map();

for (const entry of readdirSync(packagesDir, { withFileTypes: true })) {
    const manifestPath = join(packagesDir, entry.name, "package.json");

    if (entry.isDirectory() && existsSync(manifestPath)) {
        const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));

        workspace.set(manifest.name, { dir: join(packagesDir, entry.name), manifest });
    }
}

const umbrella = workspace.get("lunorash");

for (const subpath of Object.keys(umbrella.manifest.exports)) {
    if (subpath !== "./package.json" && !UMBRELLA_DRIZZLE_ENTRIES.has(subpath)) {
        ENTRIES.push(["lunorash", subpath]);
    }
}

/** The declaration file a workspace package's export resolves to, or undefined when it has none. */
const typesOf = (name, subpath) => {
    const { dir, manifest } = workspace.get(name);
    const target = manifest.exports?.[subpath] ?? (subpath === "." ? { types: manifest.types } : undefined);
    const types = typeof target === "object" && target !== null ? target.types : undefined;

    return typeof types === "string" ? join(dir, types) : undefined;
};

/** Splits `@scope/name/sub` (or `name/sub`) into a workspace package name and an export subpath. */
const splitWorkspaceSpecifier = (specifier) => {
    const parts = specifier.split("/");
    const nameLength = specifier.startsWith("@") ? 2 : 1;
    const name = parts.slice(0, nameLength).join("/");

    return workspace.has(name) ? { name, subpath: parts.length > nameLength ? `./${parts.slice(nameLength).join("/")}` : "." } : undefined;
};

const DECLARATION_SUFFIXES = [".d.ts", ".d.mts", ".d.cts", "/index.d.ts", "/index.d.mts"];

const resolveRelative = (fromFile, specifier) => {
    const base = join(dirname(fromFile), specifier);
    const stem = base.replace(/\.(?:[cm]?js|d\.[cm]?ts)$/, "");

    if (/\.d\.[cm]?ts$/.test(base) && existsSync(base)) {
        return base;
    }

    return DECLARATION_SUFFIXES.map((suffix) => stem + suffix).find((candidate) => existsSync(candidate));
};

/** The first chain from `start` to a drizzle specifier, or undefined when there is none. */
const findDrizzleChain = (start, seen) => {
    const pending = [[start, [start]]];

    while (pending.length > 0) {
        const [file, chain] = pending.shift();

        if (seen.has(file)) {
            continue;
        }

        seen.add(file);

        const { importedFiles, referencedFiles, typeReferenceDirectives } = ts.preProcessFile(readFileSync(file, "utf8"), true, true);

        for (const { fileName: specifier } of [...importedFiles, ...typeReferenceDirectives]) {
            if (isDrizzle(specifier)) {
                return [...chain, specifier];
            }

            let next;

            if (specifier.startsWith(".")) {
                next = resolveRelative(file, specifier);

                if (next === undefined) {
                    throw new Error(`${relative(rootDir, file)}: cannot resolve "${specifier}"`);
                }
            } else {
                const target = splitWorkspaceSpecifier(specifier);

                if (target === undefined) {
                    continue;
                }

                next = typesOf(target.name, target.subpath);

                if (next === undefined || !existsSync(next)) {
                    throw new Error(`${relative(rootDir, file)}: "${specifier}" has no built declaration file; build it first`);
                }
            }

            pending.push([next, [...chain, next]]);
        }

        for (const { fileName } of referencedFiles) {
            pending.push([join(dirname(file), fileName), [...chain, join(dirname(file), fileName)]]);
        }
    }

    return undefined;
};

let failed = false;

for (const [name, subpath] of ENTRIES) {
    const label = subpath === "." ? name : `${name}/${subpath.slice(2)}`;
    const start = typesOf(name, subpath);

    if (start === undefined || !existsSync(start)) {
        failed = true;
        console.error(`❌ ${label}: no built declaration file (${start === undefined ? "no types export" : relative(rootDir, start)}); build it first`);
        continue;
    }

    const chain = findDrizzleChain(start, new Set());

    if (chain === undefined) {
        console.log(`✅ ${label}`);
        continue;
    }

    failed = true;
    console.error(`❌ ${label} reaches drizzle-orm:`);

    for (const step of chain) {
        console.error(`   → ${isDrizzle(step) ? step : relative(rootDir, step)}`);
    }
}

if (failed) {
    console.error("\nMove the drizzle-typed export to a drizzle-only subpath (see the header of this script).");
    process.exit(1);
}
