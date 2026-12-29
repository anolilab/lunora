export type GitProvider = "github" | "gitlab";

const REPO_SCHEME_HOST = /^[a-z][a-z+]*:\/\/[^/]+\//i;
/** A host pasted without its scheme. Only the public ones: a GitLab group's own name may hold a dot. */
const REPO_BARE_HOST = /^(?:www\.)?git(?:hub|lab)\.com\//i;
const REPO_SSH_PREFIX = /^git@[^:]+:/i;
const REPO_QUERY_OR_HASH = /[?#]/;
const REPO_GIT_SUFFIX = /\.git$/i;

/** The routes GitLab served without its `/-/` separator, which old links still carry. */
const GITLAB_LEGACY_ROUTES: ReadonlySet<string> = new Set(["blob", "commits", "issues", "merge_requests", "tree"]);

/** Where a GitLab project's path ends and the page browsed inside it begins; a project sits at least one group deep. */
const gitlabPathEnd = (parts: string[]): number => {
    const end = parts.findIndex((part, index) => part === "-" || (index >= 2 && GITLAB_LEGACY_ROUTES.has(part)));

    return end === -1 ? parts.length : end;
};

/**
 * The repository's path out of a path or URL (`https://github.com/owner/name/tree/main`,
 * `git@gitlab.com:group/subgroup/name.git`, or a bare `owner/name`). A GitHub repository is
 * always `owner/name`; a GitLab project may sit in subgroups, so its whole path is kept.
 * Returns `null` when the input doesn't carry at least an owner and a name.
 */
export const parseRepo = (input: string, provider: GitProvider): null | string => {
    const [location = ""] = input.trim().split(REPO_QUERY_OR_HASH);
    const parts = location.replace(REPO_SCHEME_HOST, "").replace(REPO_BARE_HOST, "").replace(REPO_SSH_PREFIX, "").split("/").filter(Boolean);
    const path = parts.slice(0, provider === "github" ? 2 : gitlabPathEnd(parts));

    return path.length < 2 ? null : path.join("/").replace(REPO_GIT_SUFFIX, "");
};

/** The repository's own name, the last segment of its path; empty when there is none yet. */
export const repoNameOf = (path: null | string): string => path?.split("/").at(-1) ?? "";
