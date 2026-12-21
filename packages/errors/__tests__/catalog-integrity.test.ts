import { describe, expect, it } from "vitest";

import type { ErrorCatalogEntry } from "../src";
import { ERROR_CATALOG, ERROR_HINTS, flattenHint, HTTP_STREAM_NO_BODY_HINT, isInternalCode, MESSAGE_SOLUTIONS, OFFLINE_NOT_QUEUED_HINT } from "../src";

const codes = Object.keys(ERROR_CATALOG) as (keyof typeof ERROR_CATALOG)[];

// The catalog is the single source of truth every transport edge, the client
// SDK, the CLI renderer, and the Studio consume. These tests pin its structural
// invariants so a new entry can't silently ship a bad status, an empty title,
// or an inconsistent redaction posture.
describe("error catalog integrity", () => {
    it("has at least the core transport codes", () => {
        expect.assertions(7);

        expect(codes).toContain("BAD_REQUEST");
        expect(codes).toContain("UNAUTHORIZED");
        expect(codes).toContain("FORBIDDEN");
        expect(codes).toContain("NOT_FOUND");
        expect(codes).toContain("CONFLICT");
        expect(codes).toContain("VALIDATION_ERROR");
        expect(codes).toContain("INTERNAL");
    });

    it("names the app's own rate limit TOO_MANY_REQUESTS (429) and has no RATE_LIMITED", () => {
        expect.assertions(2);

        expect(codes).not.toContain("RATE_LIMITED");
        expect(ERROR_CATALOG.TOO_MANY_REQUESTS.status).toBe(429);
    });

    it("keeps the shard's per-socket frame refusal apart from the app's own rate limit", () => {
        expect.assertions(3);

        // A client re-sends the first after its hint (the frame never ran) and reports the second at once.
        expect(ERROR_CATALOG.TOO_MANY_FRAMES.status).toBe(429);
        expect(codes).toContain("TOO_MANY_REQUESTS");
        expect(ERROR_CATALOG.TOO_MANY_FRAMES.title).not.toBe(ERROR_CATALOG.TOO_MANY_REQUESTS.title);
    });

    it.each(codes)("%s maps to a real HTTP status and a non-empty title", (code) => {
        expect.assertions(4);

        const entry = ERROR_CATALOG[code];

        expect(Number.isInteger(entry.status)).toBe(true);
        expect(entry.status).toBeGreaterThanOrEqual(400);
        expect(entry.status).toBeLessThanOrEqual(599);
        expect(entry.title.trim().length).toBeGreaterThan(0);
    });

    it.each(codes)("%s is a SCREAMING_SNAKE_CASE machine code", (code) => {
        expect.assertions(1);

        expect(code).toMatch(/^[A-Z][A-Z0-9_]*$/);
    });

    it("every internal-flagged code maps to a 5xx status", () => {
        expect.hasAssertions();

        // A redacted code is an internal failure by definition — a 4xx internal
        // code would tell the client "your fault" while hiding why.
        const internalCodes = codes.filter((code) => (ERROR_CATALOG[code] as ErrorCatalogEntry).internal === true);

        expect(internalCodes.length).toBeGreaterThan(0);

        for (const code of internalCodes) {
            expect(ERROR_CATALOG[code].status, `${code} is internal but has status ${String(ERROR_CATALOG[code].status)}`).toBeGreaterThanOrEqual(500);
        }
    });

    it.each(codes)("isInternalCode(%s) agrees with the catalog's internal flag", (code) => {
        expect.assertions(1);

        const entry: ErrorCatalogEntry = ERROR_CATALOG[code];

        expect(isInternalCode(code)).toBe(entry.internal === true);
    });

    it("keeps INTERNAL, its alias, and RPC_FAILED aligned on status + title", () => {
        expect.assertions(4);

        // INTERNAL_SERVER_ERROR is documented as an alias of INTERNAL; RPC_FAILED
        // presents the same generic face. If they drift, the same failure renders
        // differently depending on which edge mapped it.
        expect(ERROR_CATALOG.INTERNAL_SERVER_ERROR.status).toBe(ERROR_CATALOG.INTERNAL.status);
        expect(ERROR_CATALOG.INTERNAL_SERVER_ERROR.title).toBe(ERROR_CATALOG.INTERNAL.title);
        expect(ERROR_CATALOG.RPC_FAILED.status).toBe(ERROR_CATALOG.INTERNAL.status);
        expect(ERROR_CATALOG.RPC_FAILED.title).toBe(ERROR_CATALOG.INTERNAL.title);
    });

    it("every authored hint flattens to non-empty terminal text", () => {
        expect.hasAssertions();

        const hinted = Object.entries(ERROR_HINTS);

        expect(hinted.length).toBeGreaterThan(0);

        for (const [code, hint] of hinted) {
            // A hint keyed by a code the catalog does not register would never be resolved.
            expect(Object.hasOwn(ERROR_CATALOG, code), `${code} is not a catalog code`).toBe(true);
            expect(flattenHint(hint).trim().length, `${code} has an empty hint`).toBeGreaterThan(0);
        }
    });

    it("sends a --remote-data session to restart without it before any lunora pull, which that session refuses", () => {
        expect.assertions(2);

        for (const code of ["REMOTE_DATA_READ_ONLY", "REMOTE_DATA_UNAVAILABLE"] as const) {
            const pulls = [ERROR_HINTS[code] ?? []].flat().filter((line) => line.includes("lunora pull"));

            expect(
                pulls.every((line) => /without \W?--remote-data\W?[^.]*then[^.]*lunora pull/u.test(line)),
                code,
            ).toBe(true);
        }
    });

    it("keeps hint text out of the catalog, so browser bundles do not ship it", () => {
        // A hint left on a catalog entry is also invisible to resolveHint and the docs generator, which read ERROR_HINTS.
        expect.assertions(1);
        expect(codes.filter((code) => Object.hasOwn(ERROR_CATALOG[code], "hint"))).toStrictEqual([]);
    });

    it("keeps the client-raised hints identical to their ERROR_HINTS entries", () => {
        // The client attaches these itself; a copy that drifted would show the browser a different fix than the docs.
        expect.assertions(2);
        expect(ERROR_HINTS.OFFLINE_NOT_QUEUED).toStrictEqual(OFFLINE_NOT_QUEUED_HINT);
        expect(ERROR_HINTS.HTTP_STREAM_NO_BODY).toStrictEqual(HTTP_STREAM_NO_BODY_HINT);
    });

    it("does not tell the reader a dropped persisted write was never sent", () => {
        // A persisted write may already have committed: a direct send whose response was lost is queued again under the same id.
        expect.assertions(1);

        // A code with no hint at all fails too, so dropping the hint cannot make the claim check pass by omission.
        const claims = ["OFFLINE_DECRYPT_FAILED", "OFFLINE_VERSION_STALE"].filter((code) => {
            const hint = ERROR_HINTS[code as keyof typeof ERROR_HINTS];

            return hint === undefined || /never sent/iu.test(flattenHint(hint));
        });

        expect(claims).toStrictEqual([]);
    });

    it("isInternalCode treats unknown codes as client-safe (author's vouch)", () => {
        expect.assertions(2);

        expect(isInternalCode("SOME_FUTURE_PACKAGE_CODE")).toBe(false);
        expect(isInternalCode("")).toBe(false);
    });
});

describe("message solutions integrity", () => {
    it("has unique, stable ids", () => {
        expect.assertions(1);

        const ids = MESSAGE_SOLUTIONS.map((rule) => rule.id);

        expect(new Set(ids).size).toBe(ids.length);
    });

    it("every rule carries a header, body, and a working matcher", () => {
        expect.hasAssertions();

        for (const rule of MESSAGE_SOLUTIONS) {
            expect(rule.header.trim().length, `${rule.id} has an empty header`).toBeGreaterThan(0);
            expect(rule.body.trim().length, `${rule.id} has an empty body`).toBeGreaterThan(0);
            // A matcher must be a total function over arbitrary messages.
            expect(rule.test("totally unrelated message")).toBe(false);
        }
    });

    it("the duplicate-table rule does not false-positive on unrelated 'already exists' messages", () => {
        expect.assertions(2);

        const rule = MESSAGE_SOLUTIONS.find((r) => r.id === "lunora-table-duplicate");

        // Anchored on `.extend(` by design — a plain filesystem error with an
        // "extension" word must not match.
        expect(rule?.test('file "foo.png" already exists — pick another extension')).toBe(false);
        expect(rule?.test('defineSchema(...).extend(...): table "users" already exists in the base schema')).toBe(true);
    });
});
