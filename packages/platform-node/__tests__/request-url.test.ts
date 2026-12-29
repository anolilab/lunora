import { describe, expect, it } from "vitest";

import { requestUrl } from "../src/drivers/http-shared";

const ORIGIN = "https://app.example:8443";

/** The path and query of `target` alone, resolved as a browser would and put on the server's own origin. */
const onOrigin = (target: string): string => {
    const { pathname, search } = new URL(target, ORIGIN);

    return ORIGIN + pathname + search;
};

describe(requestUrl, () => {
    it.each([
        "/",
        "/users/42?name=ada&x=%20y",
        "/a?next=//evil.example/x",
        "/a/../../b/./c",
        "/%2e%2e/secret",
        String.raw`/a\b`,
        "/zoë?q=ü",
        "/a?q=http://evil.example",
        "/a:b@evil.example/c",
        "/a#fragment",
        "/a?b#c",
        "//evil.example/x",
        String.raw`/\evil.example/x`,
        String.raw`\\evil.example/x`,
        "http://evil.example/x?y=1",
        "*",
        "",
    ])("reads the target %j on the server's own origin", (target) => {
        expect.assertions(2);

        const { url } = new Request(requestUrl(target, ORIGIN));

        expect(url).toBe(new URL(onOrigin(target)).href);
        expect(new URL(url).origin).toBe(ORIGIN);
    });

    it("takes a missing target as the root", () => {
        expect.assertions(1);

        expect(requestUrl(undefined, ORIGIN)).toBe(`${ORIGIN}/`);
    });
});
