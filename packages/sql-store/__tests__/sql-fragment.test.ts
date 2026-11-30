import { renderSql } from "@lunora/shard-engine/sql";
import type { SQL } from "drizzle-orm";
import { sql } from "drizzle-orm";
import { describe, expect, expectTypeOf, it } from "vitest";

import type { SqlDialect, SqlFragment } from "../src/dialect";
import { asSql } from "../src/dialect";

describe("sqlFragment", () => {
    it("takes a drizzle SQL value without a cast", () => {
        expect.assertions(0);

        expectTypeOf<SQL>().toExtend<SqlFragment>();
    });

    it("accepts a dialect whose members return drizzle sql templates, with no cast", () => {
        expect.assertions(1);

        const dialect: SqlDialect = {
            columnType: () => "TEXT",
            companionTypes: { autoincrementPrimaryKey: "INTEGER PRIMARY KEY AUTOINCREMENT", integer: "INTEGER", key: "TEXT", real: "REAL", text: "TEXT" },
            frameworkColumns: () => [{ name: "id", type: "TEXT PRIMARY KEY" }],
            isUniqueViolation: () => false,
            name: "sqlite",
            nativeTextSearch: {
                createCompanion: (companion, keyType) => sql`CREATE TABLE ${sql.identifier(companion)} (id ${sql.raw(keyType)})`,
                createIndexes: (companion) => [sql`CREATE INDEX i ON ${sql.identifier(companion)} (id)`],
                indexDocument: (companion, id, analyzed, guard) => sql`INSERT INTO ${sql.identifier(companion)} SELECT ${id}, ${analyzed} WHERE ${guard}`,
                matches: (companion, terms) => sql`${sql.identifier(companion)} MATCH ${terms.join(" ")}`,
                rank: (companion) => sql`${sql.identifier(companion)}.rank`,
            },
            render: (query) => renderSql("sqlite", asSql(query)),
            supportsFts5: false,
            supportsReturning: true,
            tableExists: (table) => sql`SELECT name FROM sqlite_master WHERE name = ${table}`,
        };

        expect(dialect.render(dialect.tableExists("posts"))).toStrictEqual({ params: ["posts"], sql: "SELECT name FROM sqlite_master WHERE name = ?" });
    });

    it("narrows a fragment back to a value drizzle composes into a template", () => {
        expect.assertions(2);

        const fragment: SqlFragment = sql`SELECT ${1}`;
        const narrowed = asSql(fragment);

        expectTypeOf(narrowed).toEqualTypeOf<SQL>();

        expect(narrowed).toBe(fragment);
        expect(renderSql("sqlite", sql`${narrowed} LIMIT ${2}`)).toStrictEqual({ params: [1, 2], sql: "SELECT ? LIMIT ?" });
    });
});
