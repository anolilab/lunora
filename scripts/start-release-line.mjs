/**
 * Moves every published package on the current branch to its next alpha line, with the
 * sibling ranges that name them: `1.0.0-alpha.344` → `1.1.0-alpha.0` with `minor`,
 * `2.0.0-alpha.0` with `major`. A `0.x` package goes to its next minor either way.
 *
 * The choice has no default. On a minor line a breaking commit takes its package to
 * `2.0.0-alpha.0`, which the `<2.0.0-0` sibling ranges refuse, so the release stops. A
 * major line takes breaking changes, and can no longer produce a `1.1.0`.
 *
 * Run it on `alpha`, once, right after a release line is cut to `beta` or `next`. Until
 * then both channels publish the same `1.0.0`, where `1.0.0-next.0` outranks every
 * `1.0.0-alpha.N` and satisfies the same ranges. A prerelease only matches a range whose
 * bound has the same major.minor.patch, so on separate lines neither channel's ranges
 * admit the other's builds. `scripts/release-baseline.mjs` refuses to release `alpha`
 * until this has run.
 *
 *   node scripts/start-release-line.mjs <minor|major>
 *
 * The release bumps from the versions this writes (`currentVersionResolver: "disk"`).
 */
import { writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

import semver from "semver";

import { publishedPackages } from "./release-baseline.mjs";

const DEPENDENCY_FIELDS = ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"];

const nextLine = (version, bump) => {
    const { major, minor } = semver.parse(version);

    return bump === "major" && major > 0 ? `${major + 1}.0.0-alpha.0` : `${major}.${minor + 1}.0-alpha.0`;
};

/** Moves `^<floor>` or `>=<floor> <<major>.0.0-0` to the new line; any other shape is refused, not guessed. */
const moveRange = (range, version, where) => {
    const match = /^(\^|>=)\d+\.\d+\.\d+(?:-[\w.-]+)?( <\d+\.0\.0-0)?$/.exec(range);
    const raised = match ? `${match[1]}${version}${match[2] ? ` <${semver.major(version) + 1}.0.0-0` : ""}` : undefined;

    if (raised === undefined || !semver.satisfies(version, raised)) {
        throw new Error(`${where}: cannot move the range "${range}" to ${version}; edit it by hand first.`);
    }

    return raised;
};

const startReleaseLine = (cwd, bump) => {
    if (bump !== "minor" && bump !== "major") {
        throw new Error("Say which line to start: `node scripts/start-release-line.mjs minor`, or `major` if this branch will take breaking changes.");
    }

    const manifests = publishedPackages(cwd);
    const versions = new Map(manifests.map(({ manifest }) => [manifest.name, nextLine(manifest.version, bump)]));

    for (const { manifest } of manifests) {
        manifest.version = versions.get(manifest.name);

        for (const field of DEPENDENCY_FIELDS) {
            for (const [name, range] of Object.entries(manifest[field] ?? {})) {
                if (versions.has(name) && !range.startsWith("workspace:")) {
                    manifest[field][name] = moveRange(range, versions.get(name), `${manifest.name} ${field} ${name}`);
                }
            }
        }
    }

    // Written only after every range moved, so a refused range leaves the tree untouched.
    for (const { manifest, path } of manifests) {
        writeFileSync(path, `${JSON.stringify(manifest, undefined, 4)}\n`);
    }

    return versions;
};

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
    const versions = startReleaseLine(process.cwd(), process.argv[2]);

    console.log(`Moved ${versions.size} packages to their next alpha line. Commit as "feat: start the next release line".`);
}

export { startReleaseLine };
