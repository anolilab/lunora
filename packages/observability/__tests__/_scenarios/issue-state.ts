import { describe, expect, it } from "vitest";

import { ensureIssueStateTable, ISSUE_STATE_TABLE, readIssueStates, upsertIssueState } from "../../src/issue-state";
import type { SqlHarness } from "../_helpers/sql-harness";

/** The harness factory of the project running this scenario — see {@link runIssueStateScenarios}. */
let createHarness: () => SqlHarness;

/**
 * The `issue-state` suite, over whichever SQLite the caller's harness opens:
 * `node:sqlite` from `../issue-state.test.ts`, a Durable Object's `state.storage.sql`
 * from `../workerd/issue-state.workerd.test.ts`.
 */
const runIssueStateScenarios = (factory: () => SqlHarness): void => {
    createHarness = factory;

    describe("issue-state module", () => {
        it("creates the reserved table idempotently", () => {
            expect.assertions(1);

            const database = createHarness();

            try {
                ensureIssueStateTable(database.sql);
                // Second call must not throw (CREATE TABLE IF NOT EXISTS).
                ensureIssueStateTable(database.sql);

                const rows = database.raw(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?`, ISSUE_STATE_TABLE);

                expect(rows).toHaveLength(1);
            } finally {
                database.close();
            }
        });

        it("upserts a status and reads it back keyed by hash", () => {
            expect.assertions(3);

            const database = createHarness();

            try {
                const state = upsertIssueState(database.sql, "abc123", { status: "resolved" }, 1000, "alice");

                expect(state.status).toBe("resolved");
                expect(state.updatedBy).toBe("alice");

                const map = readIssueStates(database.sql, ["abc123"]);

                expect(map.get("abc123")?.status).toBe("resolved");
            } finally {
                database.close();
            }
        });

        it("keeps unnamed fields on a partial patch and updates only what is named", () => {
            expect.assertions(4);

            const database = createHarness();

            try {
                upsertIssueState(database.sql, "h", { assignee: "bob", severity: "high", status: "resolved" }, 1000);
                // A status-only patch must leave assignee + severity intact.
                const next = upsertIssueState(database.sql, "h", { status: "ignored" }, 2000);

                expect(next.status).toBe("ignored");
                expect(next.assignee).toBe("bob");
                expect(next.severity).toBe("high");
                expect(next.updatedAt).toBe(2000);
            } finally {
                database.close();
            }
        });

        it("moves updatedAt only when the status changes, so a metadata edit cannot hide a regression", () => {
            expect.assertions(3);

            const database = createHarness();

            try {
                upsertIssueState(database.sql, "h", { status: "resolved" }, 1000, "alice");

                // `updatedAt` is when the Issue was resolved: an error logged after it is a regression, so an edit that
                // leaves the status alone must not move it past that error.
                const tagged = upsertIssueState(database.sql, "h", { severity: "high" }, 2000, "bob");
                const assigned = upsertIssueState(database.sql, "h", { assignee: "carol" }, 3000, "bob");

                expect(tagged.updatedAt).toBe(1000);
                expect(assigned.updatedAt).toBe(1000);
                expect(assigned.updatedBy).toBe("bob");
            } finally {
                database.close();
            }
        });

        it("keeps the resolve time through an assign's reopen, and drops it on an ignore or an explicit forget", () => {
            expect.assertions(5);

            const database = createHarness();

            try {
                upsertIssueState(database.sql, "h", { status: "resolved" }, 1000, "alice");

                // Assigning writes `open` (a reopen), and later edits are metadata: neither dates the resolve again.
                const assigned = upsertIssueState(database.sql, "h", { assignee: "carol", status: "open" }, 3000, "bob");
                const tagged = upsertIssueState(database.sql, "h", { severity: "high" }, 4000, "bob");

                expect(assigned.status).toBe("open");
                expect(assigned.updatedAt).toBe(3000);
                expect(tagged.resolvedAt).toBe(1000);
                expect(upsertIssueState(database.sql, "h", { status: "ignored" }, 5000).resolvedAt).toBeUndefined();

                upsertIssueState(database.sql, "h", { status: "resolved" }, 6000);

                expect(upsertIssueState(database.sql, "h", { forgetResolve: true, status: "open" }, 7000).resolvedAt).toBeUndefined();
            } finally {
                database.close();
            }
        });

        it("clears a field on an explicit null while leaving the rest", () => {
            expect.assertions(2);

            const database = createHarness();

            try {
                upsertIssueState(database.sql, "h", { assignee: "bob", severity: "high" }, 1000);
                const next = upsertIssueState(database.sql, "h", { assignee: null }, 2000);

                expect(next.assignee).toBeUndefined();
                // Severity was not named in the clearing patch, so it survives.
                expect(next.severity).toBe("high");
            } finally {
                database.close();
            }
        });

        it("reads nothing for an empty hash set without touching the table", () => {
            expect.assertions(1);

            const database = createHarness();

            try {
                const map = readIssueStates(database.sql, []);

                expect(map.size).toBe(0);
            } finally {
                database.close();
            }
        });

        it("reads more than 100 hashes without exceeding the bound-parameter cap", () => {
            expect.assertions(3);

            const database = createHarness();

            try {
                // 250 distinct fingerprints → 3 chunks of ≤100 params each. A single
                // `WHERE hash IN (?×250)` would blow Durable Objects' 100-param limit.
                const hashes = Array.from({ length: 250 }, (_, index) => `hash-${String(index)}`);

                for (const hash of hashes) {
                    upsertIssueState(database.sql, hash, { status: "resolved" }, 1000);
                }

                const map = readIssueStates(database.sql, hashes);

                expect(map.size).toBe(250);
                expect(map.get("hash-0")?.status).toBe("resolved");
                expect(map.get("hash-249")?.status).toBe("resolved");
            } finally {
                database.close();
            }
        });

        it("batch-reads a subset, omitting hashes with no row", () => {
            expect.assertions(2);

            const database = createHarness();

            try {
                upsertIssueState(database.sql, "a", { status: "resolved" }, 1000);
                upsertIssueState(database.sql, "b", { status: "ignored" }, 1000);

                const map = readIssueStates(database.sql, ["a", "c"]);

                expect(map.get("a")?.status).toBe("resolved");
                // "c" was never written; "b" was not requested.
                expect(map.has("c")).toBe(false);
            } finally {
                database.close();
            }
        });
    });
};

export default runIssueStateScenarios;
