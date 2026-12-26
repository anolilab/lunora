import { DatabaseSync } from "node:sqlite";

import { describe, expect, it } from "vitest";

import { authCanonicalEmailColumn, BACKFILL_PAGE_ROWS, backfillCanonicalEmailsSync } from "../src/canonical-email";
import { resolveAuthOptions } from "../src/create-auth";
import { authDoSchemaStatements } from "../src/do-schema";

const SECRET = "lunora-canonical-email-secret-lunora-xxxx";

describe("canonical email backfill statement plan", () => {
    it("looks the page's rows up by rowid, not through the canonical column's index", () => {
        expect.assertions(2);

        const options = resolveAuthOptions({ secret: SECRET });
        const database = new DatabaseSync(":memory:");

        for (const statement of authDoSchemaStatements(options)) {
            database.exec(statement);
        }

        const insert = database.prepare(
            `INSERT INTO "user" ("id", "name", "email", "emailVerified", "createdAt", "updatedAt") VALUES (?, 'x', ?, 0, 'x', 'x')`,
        );

        for (let index = 0; index < BACKFILL_PAGE_ROWS; index += 1) {
            insert.run(`u${String(index)}`, `User${String(index)}@Example.com`);
        }

        const column = authCanonicalEmailColumn(options);
        const updates: { params: unknown[]; sql: string }[] = [];

        backfillCanonicalEmailsSync((sql, params) => {
            if (sql.startsWith("UPDATE")) {
                updates.push({ params, sql });
            }

            return database.prepare(sql).all(...(params as never[]));
        }, column!);

        // Every row of the page is unfilled, so an `IS NULL` probe of the unique index on the canonical column lists them all for
        // each row of the page: the pass then costs the square of the page instead of its size.
        const [update] = updates;
        const plan = database
            .prepare(`EXPLAIN QUERY PLAN ${update?.sql ?? ""}`)
            .all(...((update?.params ?? []) as never[]))
            .map((step) => String(step["detail"]));

        expect(plan).toContain("SEARCH user USING INTEGER PRIMARY KEY (rowid=?)");
        expect(plan.filter((step) => step.startsWith("SEARCH user USING INDEX"))).toStrictEqual([]);
    });
});
