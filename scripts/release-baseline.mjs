/**
 * Resolves the commit `vis release ci release --generate-from` starts from, for
 * `.github/workflows/semantic-release.yml`.
 *
 * Three cases, in this order:
 *
 * 1. `BASE` (the `base` dispatch input) wins when set.
 * 2. `FIRST_RELEASE=true` (the `first_release` dispatch input) opens a channel that has
 *    no release yet. Commits alone cannot do that: from a recent base only the packages
 *    with commits release, so `lunorash@next` would not exist, and from the root of the
 *    history the changelog lists every commit and the success walk comments on every PR.
 *    So the baseline is the nearest release tag of ANY channel, and one change file bumps
 *    every published package.
 * 3. Otherwise the channel's own last release tag.
 *
 * It also refuses to release a prerelease channel whose version line a later channel has
 * already reached. `1.0.0-next.0` outranks every `1.0.0-alpha.N` and satisfies the same
 * sibling ranges, so from that moment an `alpha` install resolves its siblings to the
 * `next` build and never sees another alpha fix. `scripts/start-release-line.mjs` moves
 * the branch to its next line.
 */
import { execFileSync } from "node:child_process";
import { appendFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import semver from "semver";

/** Code-unit order: `localeCompare` follows the machine's locale and ICU data, so a generated file would differ between machines. */
const compareCodeUnits = (left, right) => (left === right ? 0 : left < right ? -1 : 1);

/** Prerelease channels, lowest precedence first. SemVer compares the identifiers as text, which gives this order. */
const PRERELEASE_CHANNELS = ["alpha", "beta", "next"];

const git = (cwd, ...args) => execFileSync("git", args, { cwd, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] }).trim();

const tryGit = (cwd, ...args) => {
    try {
        return git(cwd, ...args);
    } catch {
        return undefined;
    }
};

/** The manifest and its path of every published package under `packages/`, sorted by name. */
const publishedPackages = (cwd) =>
    readdirSync(join(cwd, "packages"), { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .flatMap((entry) => {
            const path = join(cwd, "packages", entry.name, "package.json");

            try {
                return [{ manifest: JSON.parse(readFileSync(path, "utf8")), path }];
            } catch (error) {
                if (error.code === "ENOENT") {
                    return [];
                }

                throw error;
            }
        })
        .filter(({ manifest }) => manifest.private !== true)
        .sort((a, b) => compareCodeUnits(a.manifest.name, b.manifest.name));

const lastTag = (cwd, branch) => {
    const patterns = PRERELEASE_CHANNELS.includes(branch)
        ? ["--match", `*@*-${branch}.*`]
        : ["--match", "*@*", ...PRERELEASE_CHANNELS.flatMap((channel) => ["--exclude", `*-${channel}.*`])];

    return tryGit(cwd, "describe", "--tags", "--abbrev=0", ...patterns, "HEAD");
};

/** Packages whose current version line a later channel (or a stable release) has already published. */
const overtakenPackages = (cwd, branch) => {
    const own = PRERELEASE_CHANNELS.indexOf(branch);

    if (own === -1) {
        return [];
    }

    // `@lunora/cli@1.0.0-next.4` → `@lunora/cli@1.0.0-next`; a stable tag stays as it is.
    const released = new Set(
        git(cwd, "tag", "--list", "*@*")
            .split("\n")
            .map((tag) => tag.replace(/(-[a-z]+)\.\d+$/, "$1")),
    );
    const laterChannels = PRERELEASE_CHANNELS.slice(own + 1);

    return publishedPackages(cwd).filter(({ manifest: { name, version } }) => {
        const { major, minor, patch } = semver.parse(version);
        const line = `${name}@${major}.${minor}.${patch}`;

        return released.has(line) || laterChannels.some((channel) => released.has(`${line}-${channel}`));
    });
};

const writeFirstReleaseFile = (cwd, branch) => {
    const directory = join(cwd, ".vis", "release");
    const file = join(directory, `first-${branch}-release.md`);
    const bumps = publishedPackages(cwd).map(({ manifest }) => `"${manifest.name}": patch`);

    mkdirSync(directory, { recursive: true });
    writeFileSync(file, `---\n${bumps.join("\n")}\n---\nfirst release on the ${branch} channel\n`);
    // vis runs `git add` on the change files it consumed, which fails for one git never knew.
    git(cwd, "add", "--", file);
};

/** @returns {{ from: string, origin: string }} the baseline commit and where it came from. */
const resolveBaseline = ({ base = "", branch, cwd, firstRelease = false }) => {
    const overtaken = overtakenPackages(cwd, branch);

    if (overtaken.length > 0) {
        throw new Error(
            `${overtaken.length} package(s) on ${branch} are on a version line that a later channel has already released, for example ` +
                `${overtaken[0].manifest.name}@${overtaken[0].manifest.version}. Installs would resolve to that later release. ` +
                "Run `node scripts/start-release-line.mjs <minor|major>` on this branch and commit the result.",
        );
    }

    const own = lastTag(cwd, branch);
    let ref = base;
    let origin = "the 'base' input";

    if (firstRelease) {
        if (own !== undefined) {
            throw new Error(`${branch} already has releases (${own}); 'first_release' is only for a channel without one.`);
        }

        if (ref === "") {
            ref = tryGit(cwd, "describe", "--tags", "--abbrev=0", "--match", "*@*", "HEAD") ?? "";
            origin = "the nearest release tag of any channel";
        }
    } else if (ref === "") {
        ref = own ?? "";
        origin = `the last ${branch} release tag`;
    }

    const from = ref === "" ? undefined : tryGit(cwd, "rev-parse", "--verify", "--quiet", `${ref}^{commit}`);

    if (from === undefined) {
        throw new Error(
            `No release baseline: ${origin} is '${ref || "unset"}', which this checkout cannot resolve to a commit. ` +
                "For the first release on this channel, run this workflow from the Actions tab with 'first_release' checked. " +
                "Otherwise set 'base' to the last released commit-ish on this branch.",
        );
    }

    if (tryGit(cwd, "merge-base", "--is-ancestor", from, "HEAD") === undefined) {
        throw new Error(`No release baseline: ${origin} (${from}) is not an ancestor of this branch. Re-run with 'base' set to a commit on this branch.`);
    }

    if (firstRelease) {
        writeFirstReleaseFile(cwd, branch);
    }

    return { from, origin: `${origin}: ${ref}` };
};

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
    try {
        const { from, origin } = resolveBaseline({
            base: process.env.BASE,
            branch: process.env.BRANCH,
            cwd: process.cwd(),
            firstRelease: process.env.FIRST_RELEASE === "true",
        });

        console.log(`Releasing ${from}..HEAD (baseline from ${origin}).`);

        if (process.env.GITHUB_OUTPUT) {
            appendFileSync(process.env.GITHUB_OUTPUT, `from=${from}\n`);
        }
    } catch (error) {
        console.error(`::error::${error.message}`);
        process.exit(1);
    }
}

export { publishedPackages, resolveBaseline };
