import { describe, expect, it } from "vitest";

import { parseRepo, repoNameOf } from "../src/client/repo-path";

describe(parseRepo, () => {
    it.each([
        "acme/web",
        "github.com/acme/web",
        "https://github.com/acme/web",
        "https://github.com/acme/web/",
        "https://github.com/acme/web.git",
        "https://github.com/acme/web/tree/main",
        "https://github.com/acme/web/issues?q=is%3Aopen",
        "https://github.com/acme/web#readme",
        "git@github.com:acme/web.git",
        "ssh://git@github.com/acme/web.git",
    ])("reads acme/web out of the GitHub input %s", (input) => {
        expect(parseRepo(input, "github")).toBe("acme/web");
    });

    it.each([
        "group/sub/proj",
        "gitlab.com/group/sub/proj",
        "https://gitlab.com/group/sub/proj.git",
        "https://gitlab.example.com/group/sub/proj/-/tree/main",
        "https://gitlab.com/group/sub/proj/tree/main",
        "git@gitlab.com:group/sub/proj.git",
    ])("keeps the subgroups of the GitLab input %s", (input) => {
        expect(parseRepo(input, "gitlab")).toBe("group/sub/proj");
    });

    it.each(["", "web", "https://github.com/acme"])("refuses %j, which names no repository", (input) => {
        expect(parseRepo(input, "github")).toBeNull();
        expect(parseRepo(input, "gitlab")).toBeNull();
    });
});

describe(repoNameOf, () => {
    it("is the last segment, below any subgroups", () => {
        expect(repoNameOf("group/sub/proj")).toBe("proj");
        expect(repoNameOf(null)).toBe("");
    });
});
