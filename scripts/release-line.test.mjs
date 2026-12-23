/**
 * The two scripts a release line is cut with, against throwaway git repositories.
 *
 * Run: node --test scripts/release-line.test.mjs
 */

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { resolveBaseline } from "./release-baseline.mjs";
import { startReleaseLine } from "./start-release-line.mjs";

const manifestPath = (cwd, directory) => join(cwd, "packages", directory, "package.json");
const read = (cwd, directory) => JSON.parse(readFileSync(manifestPath(cwd, directory), "utf8"));

/** A repo with one stable-tier, one experimental and one private package, and the tags of their last alpha release. */
const createRepo = (t) => {
    const cwd = mkdtempSync(join(tmpdir(), "release-line-"));

    t.after(() => rmSync(cwd, { force: true, recursive: true }));

    const git = (...args) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
    const commit = (message) => {
        git("add", "-A");
        git("commit", "--quiet", "--allow-empty", "-m", message);

        return git("rev-parse", "HEAD");
    };
    const tag = (name) => git("tag", "-a", name, "-m", name);

    git("init", "--quiet", "--initial-branch=alpha");

    for (const [key, value] of Object.entries({
        "commit.gpgsign": "false",
        "core.hooksPath": "/dev/null",
        "tag.gpgsign": "false",
        "user.email": "test@example.com",
        "user.name": "test",
    })) {
        git("config", key, value);
    }

    const manifests = {
        agent: { name: "@lunora/agent", version: "0.1.0-alpha.3" },
        cli: {
            name: "@lunora/cli",
            version: "1.0.0-alpha.9",
            dependencies: { "@lunora/agent": "^0.1.0-alpha.3", semver: "^7.0.0" },
            peerDependencies: { "@lunora/agent": ">=0.1.0-alpha.0 <1.0.0-0" },
        },
        internal: { name: "@lunora/internal", version: "1.0.0-alpha.0", private: true, dependencies: { "@lunora/cli": "workspace:*" } },
    };

    for (const [directory, manifest] of Object.entries(manifests)) {
        mkdirSync(join(cwd, "packages", directory), { recursive: true });
        writeFileSync(manifestPath(cwd, directory), `${JSON.stringify(manifest, undefined, 4)}\n`);
    }

    const released = commit("release");

    tag("@lunora/cli@1.0.0-alpha.9");
    tag("@lunora/agent@0.1.0-alpha.3");
    commit("fix: later");

    return { changeFile: (branch) => join(cwd, ".vis", "release", `first-${branch}-release.md`), commit, cwd, git, released, tag };
};

test("a channel with releases starts from its own last tag", (t) => {
    const { changeFile, cwd, released } = createRepo(t);

    assert.equal(resolveBaseline({ branch: "alpha", cwd }).from, released);
    assert.equal(existsSync(changeFile("alpha")), false);
});

test("a channel without a release fails until its first release is asked for", (t) => {
    const { changeFile, cwd } = createRepo(t);

    for (const branch of ["beta", "next", "main"]) {
        assert.throws(() => resolveBaseline({ branch, cwd }), /first_release/);
        assert.equal(existsSync(changeFile(branch)), false);
    }
});

test("the first release bumps every published package from the nearest tag of any channel", (t) => {
    const { changeFile, cwd, git, released } = createRepo(t);

    for (const branch of ["next", "main"]) {
        assert.equal(resolveBaseline({ branch, cwd, firstRelease: true }).from, released);
        assert.equal(
            readFileSync(changeFile(branch), "utf8"),
            `---\n"@lunora/agent": patch\n"@lunora/cli": patch\n---\nfirst release on the ${branch} channel\n`,
        );
        assert.match(git("diff", "--cached", "--name-only"), new RegExp(`first-${branch}-release\\.md`), "vis can only consume a change file git knows");
    }
});

test("a second first release on a channel is refused", (t) => {
    const { commit, cwd, tag } = createRepo(t);

    commit("release");
    tag("@lunora/cli@1.0.0-next.0");

    assert.throws(() => resolveBaseline({ branch: "next", cwd, firstRelease: true }), /already has releases/);
});

test("main ignores prerelease tags and finds its own", (t) => {
    const { commit, cwd, tag } = createRepo(t);
    const stable = commit("release");

    tag("@lunora/cli@1.0.0");
    commit("release");
    tag("@lunora/cli@1.1.0-next.0");

    assert.equal(resolveBaseline({ branch: "main", cwd }).from, stable);
});

test("the base input wins, and has to be on the branch", (t) => {
    const { commit, cwd, git, released } = createRepo(t);

    assert.equal(resolveBaseline({ base: "HEAD~1", branch: "next", cwd }).from, released);
    assert.throws(() => resolveBaseline({ base: "nope", branch: "alpha", cwd }), /cannot resolve/);

    git("checkout", "--quiet", "-b", "other");

    const elsewhere = commit("elsewhere");

    git("checkout", "--quiet", "alpha");
    commit("diverge");
    assert.throws(() => resolveBaseline({ base: elsewhere, branch: "alpha", cwd }), /not an ancestor/);
});

test("alpha stops releasing on a line a later channel has reached, until it moves to the next one", (t) => {
    for (const overtaking of ["@lunora/cli@1.0.0-next.4", "@lunora/cli@1.0.0", "@lunora/agent@0.1.0-beta.0"]) {
        const { commit, cwd, git, tag } = createRepo(t);

        // On another branch, as a real cut is: the tag is not reachable from alpha.
        git("checkout", "--quiet", "-b", "cut");
        commit("release");
        tag(overtaking);
        git("checkout", "--quiet", "alpha");

        assert.throws(() => resolveBaseline({ branch: "alpha", cwd }), /start-release-line/);

        startReleaseLine(cwd, "minor");
        commit("feat: start the next release line");

        assert.doesNotThrow(() => resolveBaseline({ branch: "alpha", cwd }));
    }
});

test("a new line moves versions and sibling ranges, and nothing else", (t) => {
    const { cwd } = createRepo(t);
    const internal = readFileSync(manifestPath(cwd, "internal"), "utf8");

    startReleaseLine(cwd, "minor");

    assert.equal(read(cwd, "agent").version, "0.2.0-alpha.0");
    assert.deepEqual(read(cwd, "cli"), {
        name: "@lunora/cli",
        version: "1.1.0-alpha.0",
        dependencies: { "@lunora/agent": "^0.2.0-alpha.0", semver: "^7.0.0" },
        peerDependencies: { "@lunora/agent": ">=0.2.0-alpha.0 <1.0.0-0" },
    });
    assert.equal(readFileSync(manifestPath(cwd, "internal"), "utf8"), internal);
});

test("a major line raises the ceilings too, and keeps 0.x packages below 1.0", (t) => {
    const { cwd } = createRepo(t);
    const agent = read(cwd, "agent");

    agent.dependencies = { "@lunora/cli": ">=1.0.0-alpha.2 <2.0.0-0" };
    writeFileSync(manifestPath(cwd, "agent"), JSON.stringify(agent));

    startReleaseLine(cwd, "major");

    assert.equal(read(cwd, "cli").version, "2.0.0-alpha.0");
    assert.equal(read(cwd, "agent").version, "0.2.0-alpha.0");
    assert.equal(read(cwd, "agent").dependencies["@lunora/cli"], ">=2.0.0-alpha.0 <3.0.0-0");
    assert.equal(read(cwd, "cli").peerDependencies["@lunora/agent"], ">=0.2.0-alpha.0 <1.0.0-0");
});

test("the line has to be named", (t) => {
    const { cwd } = createRepo(t);

    assert.throws(() => startReleaseLine(cwd), /minor/);
    assert.equal(read(cwd, "cli").version, "1.0.0-alpha.9");
});

test("a range it cannot move stops the script before anything is written", (t) => {
    const { cwd } = createRepo(t);
    const cli = read(cwd, "cli");

    cli.peerDependencies["@lunora/agent"] = "~0.1.0 || ~0.2.0";
    writeFileSync(manifestPath(cwd, "cli"), JSON.stringify(cli));

    assert.throws(() => startReleaseLine(cwd, "minor"), /edit it by hand/);
    assert.equal(read(cwd, "agent").version, "0.1.0-alpha.3");
});
