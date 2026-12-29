/**
 * Guards against a committed generator output going stale, and against a generated tree being
 * committed that should not be.
 *
 * Several files in this repo are written by a script and committed:
 * `labeler-config.yml`, each package's `__assets__/package-og.svg` + README block,
 * `apps/docs/src/data/packages.ts`, `shared/ai-knowledge-data.ts`, the error-code
 * reference in `apps/docs/src/content/docs/errors.mdx`, and the capability tables on the
 * Lunora Cloud bring-your-own pages. Nothing re-ran the generators in CI and compared, so a
 * committed output could drift from what the generator produces and no gate noticed.
 *
 * Rather than `git diff --exit-code` over the whole tree — which is right in CI
 * but fails locally on any unrelated edit you happen to have — this snapshots the
 * working tree's dirty set BEFORE running the generators and compares it AFTER.
 * Only paths the generators actually touched are reported, so the check is
 * runnable mid-change and stays correct without a hand-maintained list of output
 * paths (a generator added later is covered automatically). The snapshot pairs each
 * dirty path with a digest of its CONTENT — the status code alone cannot tell an
 * already-modified output that a generator then rewrote from one it left alone.
 *
 * `lunora codegen` is not one of the generators. The `lunora/_generated` tree of every app and
 * example is gitignored and rebuilt by the `codegen` target (`vis run codegen`), which `lint`,
 * `test` and `lint:types` depend on, so there is no committed copy to go stale and a type error
 * in the emitted code shows up in those targets instead. The one thing left to guard is that
 * such a tree is not committed again: a tracked copy would drift between branches and conflict
 * on every merge, which is what ignoring it removed.
 *
 * Run: node scripts/check-generated-files.mjs
 */

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/**
 * Tracked files under the apps' and examples' `lunora/_generated`. The emitter's golden fixtures
 * under `packages/codegen/__tests__` are expected output, not a workspace's tree, and are not
 * matched here.
 */
const trackedWorkspaceTrees = () =>
    execFileSync("git", ["ls-files", "--", "apps/*/lunora/_generated/*", "examples/*/lunora/_generated/*"], { cwd: rootDir, encoding: "utf8" })
        .split("\n")
        .filter(Boolean);

const tracked = trackedWorkspaceTrees();

if (tracked.length > 0) {
    const workspaces = [...new Set(tracked.map((path) => path.split("/").slice(0, 2).join("/")))].sort();

    console.error(`❌ ${tracked.length} file(s) of a workspace's \`lunora/_generated\` tree are committed:`);
    console.error("");

    for (const workspace of workspaces) {
        console.error(`   ${workspace}/lunora/_generated`);
    }

    console.error("");
    console.error("   Those trees are gitignored and rebuilt by `vis run codegen`. A committed copy goes stale");
    console.error("   and conflicts on every merge. Untrack it (it was probably added with `git add -f`):");
    console.error("");

    for (const workspace of workspaces) {
        console.error(`     git rm -r --cached ${workspace}/lunora/_generated`);
    }

    process.exit(1);
}

/** The generators that own a committed file, in the order postinstall/build run them. */
const GENERATORS = [
    // NOT `--skip-ci`: with `CI` set, that flag makes `generate-labeler-config.js` write nothing,
    // so the before/after comparison would pass vacuously.
    ["node", ["scripts/generate-labeler-config.js"]],
    ["node", ["scripts/generate-package-og-images.js"]],
    ["node", ["apps/docs/scripts/generate-packages.js"]],
    ["node", ["scripts/build-ai-knowledge.js"]],
    // `--experimental-strip-types` because it imports `packages/errors/src/catalog.ts`
    // directly; the flag is still required on the 22.15 this job pins.
    ["node", ["--experimental-strip-types", "apps/docs/scripts/generate-error-reference.js"]],
    // Reads `apps/cloud/src/provision-contract.ts` as source (an AST, not an import),
    // so it needs neither the flag nor a build.
    ["node", ["apps/docs/scripts/generate-target-capabilities.js"]],
];

/** A generator as you would re-run it by hand. */
const describe = (command, args) => `${command} ${args.join(" ")}`;

/**
 * `path -> status + content digest` for every file git considers dirty (modified,
 * added, untracked, …).
 *
 * The digest, not just the status code: a file already dirty keeps the same code after a generator
 * rewrites it. A digest rather than the bytes, because some outputs run to megabytes.
 *
 * `-z` because the text format prints a rename as `<old> -> <new>` and C-quotes paths with spaces or
 * non-ASCII bytes; neither can be opened, so both snapshots would hold the same empty digest.
 */
const dirtySet = () => {
    const raw = execFileSync("git", ["status", "--porcelain=v1", "-z"], { cwd: rootDir, encoding: "utf8" });
    const records = raw.split("\0");
    const entries = new Map();

    for (let index = 0; index < records.length; index += 1) {
        const record = records[index];

        if (record === "") {
            continue;
        }

        // `XY <path>` — the status code is the first two columns, then one space.
        const status = record.slice(0, 2);
        const path = record.slice(3);

        // A rename/copy carries its SOURCE path as the next field. Skip it: the
        // file that exists — and that a generator would rewrite — is this one.
        if (status.startsWith("R") || status.startsWith("C")) {
            index += 1;
        }

        let digest = "";

        try {
            digest = createHash("sha256")
                .update(readFileSync(join(rootDir, path)))
                .digest("hex");
        } catch {
            // A deletion has no file to read; the status code alone carries the
            // change for those.
            digest = "";
        }

        entries.set(path, `${status}:${digest}`);
    }

    return entries;
};

const before = dirtySet();

for (const [command, args] of GENERATORS) {
    try {
        execFileSync(command, args, { cwd: rootDir, stdio: "pipe" });
    } catch (error) {
        console.error(`❌ Generator failed: ${describe(command, args)}`);
        console.error(String(error.stderr ?? error.message));

        process.exit(1);
    }
}

const after = dirtySet();
const changed = [...after].filter(([path, status]) => before.get(path) !== status).map(([path]) => path);

if (changed.length > 0) {
    console.error(`❌ ${changed.length} committed file(s) do not match their generator's output:`);
    console.error("");

    for (const path of changed) {
        console.error(`   ${path}`);
    }

    console.error("");
    console.error("   Re-run the generators and commit the result:");

    for (const [command, args] of GENERATORS) {
        console.error(`     ${describe(command, args)}`);
    }

    process.exit(1);
}

console.log(`✅ All ${GENERATORS.length} generators reproduce their committed output.`);
