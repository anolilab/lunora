import { describe, expect, it } from "vitest";

import { Route } from "../src/routes/login";

/**
 * `/login?redirect=` is reduced to a same-origin path and handed to
 * `location.assign` after sign-in. URL resolution collapses dot segments, so a
 * candidate can pass the origin check and still come back starting with `//`,
 * which the browser then reads as a different host.
 */

const validate = (redirect: string): string | undefined =>
    (Route.options.validateSearch as (search: Record<string, unknown>) => { redirect?: string })({ redirect }).redirect;

describe("login redirect", () => {
    it.each(["/orgs/abc/logs?traceId=1", "/", "/orgs/abc#members", "/a//b"])("keeps the same-origin path %s", (candidate) => {
        expect(validate(candidate)).toBe(candidate);
    });

    it.each(["//evil.example", String.raw`/\evil.example`, "https://evil.example/", "mailto:someone@evil.example"])("refuses %s", (candidate) => {
        expect(validate(candidate)).toBeUndefined();
    });

    it.each(["/.//evil.example", "/..//evil.example", "/x/..//evil.example", "/%2e//evil.example", String.raw`/./\evil.example`])(
        "refuses %s, whose dot segments collapse to a protocol-relative path",
        (candidate) => {
            expect(validate(candidate)).toBeUndefined();
        },
    );
});
