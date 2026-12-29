/**
 * Pack every published workspace package into `<directory>` and print a `{ name: tarball }` map as JSON, for a scaffold that has
 * to install this tree's packages rather than the registry's. Build the packages first.
 */
import { execFile } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const packages = join(dirname(fileURLToPath(import.meta.url)), "..", "packages");
const target = resolve(process.argv[2] ?? "");
const run = promisify(execFile);
const queue = readdirSync(packages).flatMap((directory) => {
    const manifest = join(packages, directory, "package.json");

    if (!existsSync(manifest)) {
        return [];
    }

    const { name, private: internal } = JSON.parse(readFileSync(manifest, "utf8"));

    return internal === true ? [] : [{ cwd: join(packages, directory), name }];
});
const tarballs = {};

await Promise.all(
    Array.from({ length: Math.min(8, availableParallelism()) }, async () => {
        for (let next = queue.shift(); next !== undefined; next = queue.shift()) {
            // eslint-disable-next-line no-await-in-loop -- each worker packs one package at a time
            const { stdout } = await run("pnpm", ["pack", "--pack-destination", target], { cwd: next.cwd, maxBuffer: 16 * 1024 * 1024 });

            // The path of the tarball is the last line `pnpm pack` prints.
            tarballs[next.name] = join(target, basename(stdout.trim().split("\n").at(-1)));
        }
    }),
);

process.stdout.write(`${JSON.stringify(tarballs, undefined, 4)}\n`);
