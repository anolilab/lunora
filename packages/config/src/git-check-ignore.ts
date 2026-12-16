import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { basename, dirname, join } from "node:path";

/** Git's answer for one path: `unknown` outside a repository or without git, `timed-out` when git did not answer in time. */
type GitIgnoreStatus = "ignored" | "not-ignored" | "timed-out" | "unknown";

/**
 * Git's answer for a file a secret is about to be written to. `outside-repository` means no `.git` sits in its folder or
 * above, so nothing can stage it; `unverified` means there is one, but git could not answer (not installed, a
 * `safe.directory` refusal), so whether the file would be staged is not known.
 */
type GitSecretFileStatus = "ignored" | "not-ignored" | "outside-repository" | "timed-out" | "tracked" | "unverified";

const GIT_TIMEOUT_MS = 5000;

/**
 * Variables that point git at another repository, work tree or index than the one owning the file. A dev server started
 * from a git hook or wrapper inherits them, and an alternate index that lacks a tracked `.dev.vars` would read as untracked.
 */
const CHECKOUT_REDIRECTS: ReadonlySet<string> = new Set(["GIT_DIR", "GIT_INDEX_FILE", "GIT_WORK_TREE"]);

/** Run git in `path`'s folder on its base name: its exit status (`null` when it never ran), and whether it timed out. */
const runGit = (path: string, gitArguments: string[]): { status: number | null; timedOut: boolean } => {
    const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !CHECKOUT_REDIRECTS.has(key)));
    // eslint-disable-next-line sonarjs/no-os-command-from-path -- `git` must resolve from PATH (install location varies); args are fixed and no shell is involved
    const { error, status } = spawnSync("git", [...gitArguments, "--", basename(path)], { cwd: dirname(path), env, stdio: "ignore", timeout: GIT_TIMEOUT_MS });

    return { status, timedOut: error !== undefined && "code" in error && error.code === "ETIMEDOUT" };
};

/**
 * Ask git whether `path` is ignored, counting every ignore source it reads (each
 * `.gitignore` up the tree, `.git/info/exclude`, the global excludes file).
 *
 * `noIndex` decides what a TRACKED file reads as. Without it git reports a tracked
 * file as not ignored whatever the patterns say, which is the right answer before
 * writing a secret into it. With it the patterns alone decide, which is the right
 * answer for a temp file that is about to be created.
 * @param path The file to ask about; git runs in its folder.
 * @param options How git is asked.
 * @param options.noIndex Pass `--no-index`, so a tracked file reads by its patterns alone.
 */
const gitCheckIgnore = (path: string, options: { noIndex: boolean }): GitIgnoreStatus => {
    const { status, timedOut } = runGit(path, ["check-ignore", "-q", ...(options.noIndex ? ["--no-index"] : [])]);

    if (timedOut) {
        return "timed-out";
    }

    if (status === 0) {
        return "ignored";
    }

    return status === 1 ? "not-ignored" : "unknown";
};

/** Whether a `.git` (a directory, or the file a worktree or submodule has) sits in `directory` or above it. */
const insideRepository = (directory: string): boolean => {
    for (let current = directory; ; current = dirname(current)) {
        if (existsSync(join(current, ".git"))) {
            return true;
        }

        if (dirname(current) === current) {
            return false;
        }
    }
};

/**
 * Git's answer for a file a secret is about to be written to. The index is asked first: a tracked file is `tracked`
 * whether or not any pattern ignores it, since a pattern does not untrack a committed file.
 * @param path The file to ask about; git runs in its folder.
 */
const gitSecretFileStatus = (path: string): GitSecretFileStatus => {
    const listed = runGit(path, ["ls-files", "--error-unmatch"]);

    if (listed.timedOut) {
        return "timed-out";
    }

    if (listed.status === 0) {
        return "tracked";
    }

    const status = gitCheckIgnore(path, { noIndex: false });

    if (status !== "unknown") {
        return status;
    }

    return insideRepository(dirname(path)) ? "unverified" : "outside-repository";
};

export type { GitIgnoreStatus, GitSecretFileStatus };
export { gitCheckIgnore, gitSecretFileStatus };
