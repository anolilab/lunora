import { isReleaseAlias } from "@lunora/config/celld-names";
import { describe, expect, it } from "vitest";

import { PREVIEW_TTL_MS, previewExpiry, previewScriptName } from "../src/deploy/preview";

describe(previewScriptName, () => {
    it("is deterministic and sanitized", () => {
        expect(previewScriptName("My App", "feat/Cool Thing")).toBe("my-app-pr-feat-cool-thing");
        expect(previewScriptName("My App", "feat/Cool Thing")).toBe(previewScriptName("My App", "feat/Cool Thing"));
    });

    it("strips leading/trailing separators", () => {
        expect(previewScriptName("proj", "/branch/")).toBe("proj-pr-branch");
    });

    it("names an alias a release accepts when the 40-character cap lands on a separator", () => {
        const name = previewScriptName("proj", `${"a".repeat(39)}/feature`);

        expect(name).toBe(`proj-pr-${"a".repeat(39)}`);
        expect(isReleaseAlias(name)).toBe(true);
    });

    it("keeps naming a long branch by its first 40 characters after a leading separator, as its preview is", () => {
        expect(previewScriptName("proj", `_${"a".repeat(60)}`)).toBe(`proj-pr-${"a".repeat(40)}`);
    });
});

describe(previewExpiry, () => {
    it("adds the default 5-day TTL", () => {
        expect(previewExpiry(1000)).toBe(1000 + PREVIEW_TTL_MS);
    });

    it("honors a custom TTL", () => {
        expect(previewExpiry(1000, 5000)).toBe(6000);
    });
});
