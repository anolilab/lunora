import { fingerprintError } from "@lunora/fingerprint";
import { describe, expect, it, vi } from "vitest";

import type { AppendRequestLogEntry } from "../src/request-log";
import { appendRequestLogRows, buildRequestLogRow, readErrorIssues } from "../src/request-log";
import createSqliteExec from "./_helpers/node-sqlite";

vi.mock(import("@lunora/fingerprint"), async (importOriginal) => {
    const actual = await importOriginal();

    return { ...actual, fingerprintError: vi.fn<typeof actual.fingerprintError>(actual.fingerprintError) };
});

const failure = (functionPath: string, errorMessage: string, ts: number): AppendRequestLogEntry => {
    return { durationMs: 5, errorMessage, functionPath, outcome: "error", redactedArgs: {}, ts };
};

describe("readErrorIssues fingerprinting", () => {
    it("computes a title once per Issue when every row carries its write-time fingerprint", () => {
        expect.assertions(3);

        const database = createSqliteExec();

        try {
            const entries = Array.from({ length: 30 }, (_, index) =>
                failure(`messages:${["list", "send", "edit"][index % 3] as string}`, "boom", 1000 + index),
            );

            appendRequestLogRows(
                database.sql,
                entries.map((entry) => buildRequestLogRow(entry)),
            );
            vi.mocked(fingerprintError).mockClear();

            const issues = readErrorIssues(database.sql);

            expect(issues.map((issue) => [issue.culprit, issue.count])).toStrictEqual([
                ["messages:edit", 10],
                ["messages:send", 10],
                ["messages:list", 10],
            ]);
            expect(issues.every((issue) => issue.title.length > 0)).toBe(true);
            expect(fingerprintError).toHaveBeenCalledTimes(3);
        } finally {
            database.close();
        }
    });

    it("takes the title from a later-written row that is newer than the current sample", () => {
        expect.assertions(3);

        const database = createSqliteExec();

        try {
            // Rows are read newest-written first: the ts 1000 row seeds the Issue, the ts 5000 row is newer and replaces
            // its sample, and the ts 3000 row is older than that sample, so it needs no title.
            appendRequestLogRows(database.sql, [buildRequestLogRow(failure("messages:list", "Timed out after 3 s", 3000))]);
            appendRequestLogRows(database.sql, [buildRequestLogRow(failure("messages:list", "Timed out after 5 s", 5000))]);
            appendRequestLogRows(database.sql, [buildRequestLogRow(failure("messages:list", "Timed out after 1 s", 1000))]);

            const { title } = fingerprintError({ functionPath: "messages:list", message: "Timed out after 5 s" });

            vi.mocked(fingerprintError).mockClear();

            const [issue] = readErrorIssues(database.sql);

            expect(issue).toMatchObject({ count: 3, firstSeen: 1000, lastSeen: 5000, sampleMessage: "Timed out after 5 s" });
            expect(issue?.title).toBe(title);
            expect(fingerprintError).toHaveBeenCalledTimes(2);
        } finally {
            database.close();
        }
    });
});
