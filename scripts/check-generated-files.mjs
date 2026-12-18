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
 * It had. `apps/docs/src/data/packages.ts` listed 51 packages against the
 * generator's 52 — `@lunora/platform-node` was missing entirely — and the drift
 * was masked because `apps/docs`'s `build` runs the generator as its first step,
 * so every local build silently rewrote the file (unformatted, since the
 * generator did not run Prettier) and every developer learned to ignore it.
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
    // NOT `--skip-ci`. That flag is for the root `postinstall`, and
    // `generate-labeler-config.js` honours it by writing NOTHING when `CI` is
    // set — which GitHub Actions always sets. Passing it here ran 15 of the 16
    // generators in CI, satisfied the before/after comparison vacuously, and
    // still printed "All 16 generators reproduce their committed output": add a
    // package, let `labeler-config.yml` go stale, and only a local run noticed.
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

/** A generator as you would re-run it by hand, `cd`-prefixed when it runs inside a workspace. */
const describe = (command, args, cwd) => `${cwd === undefined ? "" : `cd ${cwd} && `}${command} ${args.join(" ")}`;

/**
 * `path -> status + content digest` for every file git considers dirty (modified,
 * added, untracked, …).
 *
 * The digest, not just the status code: a file already modified before the sweep
 * still reports the same two-character code after a generator rewrites it, so keying
 * on the code alone reported NO drift for exactly the outputs most likely to have
 * some — the ones you are mid-edit on. CI's tree is clean, so this only ever went
 * wrong locally, which is worse rather than better: local is where this check is
 * meant to be runnable mid-change.
 *
 * Digest rather than the bytes: some generated files run to megabytes and the two
 * snapshots are held simultaneously.
 *
 * `-z` rather than the default text format, for two reasons that both end in a
 * silently empty digest. A RENAME prints as `XY <old> -> <new>`, so the whole
 * arrow expression was taken as the path, nothing could be read at it, and both
 * snapshots stored the same empty digest — a renamed generated file that a
 * generator then rewrote reported NO drift, which is exactly the file most
 * likely to have some. And a path with a space or a non-ASCII byte is C-quoted
 * in the text format, which `readFileSync` cannot open either. `-z` NUL-separates
 * the records, never quotes, and puts a rename's new path first with the old one
 * as its own trailing field.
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

for (const [command, args, cwd] of GENERATORS) {
    try {
        execFileSync(command, args, { cwd: cwd === undefined ? rootDir : join(rootDir, cwd), stdio: "pipe" });
    } catch (error) {
        console.error(`❌ Generator failed: ${describe(command, args, cwd)}`);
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

    for (const [command, args, cwd] of GENERATORS) {
        console.error(`     ${describe(command, args, cwd)}`);
    }

    process.exit(1);
}

console.log(`✅ All ${GENERATORS.length} generators reproduce their committed output.`);
