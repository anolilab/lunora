import { describe, test } from "vitest";

import { LunoraError } from "../src/base";
import { findSolutionByMessage, flattenHint, resolveHint } from "../src/hints";
import { toErrorBody } from "../src/to-error-body";

/*
 * `toErrorBody` is the single builder every transport edge (HTTP, DO RPC,
 * WS/SSE frames, shape subscriptions) runs to turn a throw into a wire
 * envelope. One call per failed request — cheap individually, but it sits on
 * the error path of every surface, and an error storm is exactly when the
 * runtime can least afford extra work.
 *
 * The branch that actually costs something is the message-matched hint
 * fallback: the solution lookup linearly scans `MESSAGE_SOLUTIONS`, running
 * each rule's `test` until one matches. That scan only runs for an error with
 * neither a carried `hint` nor a catalog hint for its `code` — so the
 * "unmatched message" bench (a full scan that finds nothing) is the worst case
 * and the number to watch as the rule list grows.
 *
 * Every bench runs its call {@link CALLS} times per sample, and the value is for
 * the whole batch. CodSpeed's Simulation mode measures ONE sample, straight after
 * a forced full GC; a call this small then costs 10-20x its warm price, and that
 * recovery cost depends on heap layout rather than on the code here. Batched,
 * the per-call work outweighs the one-off recovery.
 *
 * `getCatalogEntry`, `isInternalCode` and `isLunoraError` are deliberately NOT
 * benched on their own. Each is a property read plus a guard — a handful of
 * instructions that CodSpeed's instrumentation dwarfs, so a standalone bench
 * would emit noise-driven regression alerts without guarding anything. They sit
 * on the `toErrorBody` path above, where a real regression would surface.
 */

const CALLS = 1000;

const batched =
    (call: () => unknown): (() => void) =>
    () => {
        for (let index = 0; index < CALLS; index += 1) {
            call();
        }
    };

// ---- Fixtures ------------------------------------------------------------

const publicError = new LunoraError("NOT_FOUND", "Document not found in table 'messages'");

const internalError = new LunoraError("INTERNAL", "SQLITE_ERROR: no such column: internal_col at /srv/app/db.ts:412");

const errorWithData = new LunoraError("VALIDATION_ERROR", "Validation failed", {
    data: { field: "email", received: "not-an-email" },
});

const errorWithHint = new LunoraError("TOO_MANY_REQUESTS", "Rate limit exceeded", {
    hint: ["Retry with backoff.", "Consider `.shardBy()` to spread load."],
});

const foreignError = new TypeError("fetch failed");

/** A message no `MESSAGE_SOLUTIONS` rule recognizes — the full-scan worst case. */
const unmatchedMessage = "something went sideways in a way nobody has a canned answer for";

const encodeData = (data: unknown): unknown => structuredClone(data);

// ---- Benches -------------------------------------------------------------

describe("toErrorBody — per failed request", () => {
    test(`public LunoraError (echoed) ×${String(CALLS)}`, async ({ bench }) => {
        await bench(
            `public LunoraError (echoed) ×${String(CALLS)}`,
            batched(() => toErrorBody(publicError)),
        ).run();
    });

    test(`internal-coded LunoraError (redacted) ×${String(CALLS)}`, async ({ bench }) => {
        await bench(
            `internal-coded LunoraError (redacted) ×${String(CALLS)}`,
            batched(() => toErrorBody(internalError)),
        ).run();
    });

    test(`LunoraError with encoded data ×${String(CALLS)}`, async ({ bench }) => {
        await bench(
            `LunoraError with encoded data ×${String(CALLS)}`,
            batched(() => toErrorBody(errorWithData, { encodeData })),
        ).run();
    });

    test(`LunoraError carrying its own hint ×${String(CALLS)}`, async ({ bench }) => {
        await bench(
            `LunoraError carrying its own hint ×${String(CALLS)}`,
            batched(() => toErrorBody(errorWithHint)),
        ).run();
    });

    test(`foreign error (generic 500) ×${String(CALLS)}`, async ({ bench }) => {
        await bench(
            `foreign error (generic 500) ×${String(CALLS)}`,
            batched(() => toErrorBody(foreignError)),
        ).run();
    });
});

describe("resolveHint — hint resolution order", () => {
    test(`carried hint (short-circuits) ×${String(CALLS)}`, async ({ bench }) => {
        await bench(
            `carried hint (short-circuits) ×${String(CALLS)}`,
            batched(() => resolveHint({ code: "TOO_MANY_REQUESTS", hint: ["retry"], message: "x" })),
        ).run();
    });

    test(`catalog hint by code ×${String(CALLS)}`, async ({ bench }) => {
        await bench(
            `catalog hint by code ×${String(CALLS)}`,
            batched(() => resolveHint({ code: "NOT_FOUND", message: "x" })),
        ).run();
    });

    test(`message fallback — unmatched (full rule scan) ×${String(CALLS)}`, async ({ bench }) => {
        await bench(
            `message fallback — unmatched (full rule scan) ×${String(CALLS)}`,
            batched(() => resolveHint({ message: unmatchedMessage })),
        ).run();
    });
});

describe("findSolutionByMessage — linear rule scan", () => {
    test(`unmatched message (worst case) ×${String(CALLS)}`, async ({ bench }) => {
        await bench(
            `unmatched message (worst case) ×${String(CALLS)}`,
            batched(() => findSolutionByMessage(unmatchedMessage)),
        ).run();
    });
});

describe("flattenHint — terminal rendering", () => {
    test(`multi-line hint with code fences and emphasis ×${String(CALLS)}`, async ({ bench }) => {
        await bench(
            `multi-line hint with code fences and emphasis ×${String(CALLS)}`,
            batched(() => flattenHint(["Run **`lunora dev`** first.", "```ts", "const x = 1;", "```", "Then retry the `query`."])),
        ).run();
    });
});
