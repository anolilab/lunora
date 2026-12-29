/**
 * Make the scaffold in the working directory install this tree's packages: every `@lunora/*` and `lunorash` through an override to
 * its packed tarball, plus what the self-hosted deploy asks a project to add. Bun reads `overrides` as npm does.
 */
import { readFileSync, writeFileSync } from "node:fs";

const tarballs = JSON.parse(readFileSync(process.argv[2], "utf8"));
const manifest = JSON.parse(readFileSync("package.json", "utf8"));
const overrides = Object.fromEntries(Object.entries(tarballs).map(([name, path]) => [name, `file:${path}`]));

for (const group of ["dependencies", "devDependencies"]) {
    for (const name of Object.keys(manifest[group] ?? {})) {
        manifest[group][name] = overrides[name] ?? manifest[group][name];
    }
}

manifest.devDependencies["@lunora/client"] = overrides["@lunora/client"];
manifest.devDependencies["@lunora/platform-node"] = overrides["@lunora/platform-node"];
manifest.devDependencies["@lunora/testing"] = overrides["@lunora/testing"];
manifest.devDependencies.esbuild = "^0.28.0";
manifest.overrides = overrides;
writeFileSync("package.json", `${JSON.stringify(manifest, undefined, 4)}\n`);
