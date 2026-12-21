import { DatabaseSync } from "node:sqlite";

import { memoryAdapter } from "better-auth/adapters/memory";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AUTH_AUDIT_TABLE } from "../src/audit";
import { withAuthAudit } from "../src/audit-hooks";
import { createAuth } from "../src/create-auth";
import type { SqlExecutor } from "../src/sql-store";
import { executorFor, runInTransaction } from "./helpers/sqlite-auth-db";

const SECRET = "x".repeat(32);
const seedMemoryDatabase = (): Record<string, unknown[]> => {
    return { account: [], rateLimit: [], session: [], twoFactor: [], user: [], verification: [] };
};

describe("a failing audit write never fails the auth request", () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it("completes the sign-up and logs the failure to the console", async () => {
        expect.assertions(3);

        const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
        const failing: SqlExecutor = {
            all: () => Promise.reject(new Error("database unavailable")),
            run: () => Promise.reject(new Error("database unavailable")),
        };
        const auth = createAuth(
            withAuthAudit(
                { database: memoryAdapter(seedMemoryDatabase()), emailAndPassword: { enabled: true }, hooks: {}, secret: SECRET },
                { executor: failing },
            ),
        );

        const response = await auth.handler(
            new Request("http://localhost/api/auth/sign-up/email", {
                body: JSON.stringify({ email: "ada@example.com", name: "Ada", password: "correct horse battery staple" }),
                headers: { "content-type": "application/json" },
                method: "POST",
            }),
        );

        expect(response.status).toBe(200);
        await expect(response.json()).resolves.toMatchObject({ user: { email: "ada@example.com" } });
        expect(consoleError).toHaveBeenCalledWith("@lunora/auth: audit hook failed to record event", expect.any(Error));
    });

    it("completes the sign-in when the retention trim fails, and still keeps its audit row", async () => {
        expect.assertions(4);

        const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
        const sqlite = new DatabaseSync(":memory:");

        try {
            let batches = 0;
            // D1's batch is one transaction. The sign-up's batch lands; the sign-in's trim fails in SQL and rolls back.
            const executor: SqlExecutor = {
                ...executorFor(sqlite),
                batch: async (statements) => {
                    batches += 1;

                    return runInTransaction(
                        sqlite,
                        batches === 1 ? statements : [...statements.slice(0, -1), { params: [], sql: `DELETE FROM "no_such_table"` }],
                    );
                },
            };
            const auth = createAuth(
                withAuthAudit(
                    { database: memoryAdapter(seedMemoryDatabase()), emailAndPassword: { enabled: true }, hooks: {}, secret: SECRET },
                    { executor, retention: 10 },
                ),
            );
            const post = async (path: string, body: Record<string, string>): Promise<Response> =>
                auth.handler(
                    new Request(`http://localhost/api/auth/${path}`, {
                        body: JSON.stringify(body),
                        headers: { "content-type": "application/json" },
                        method: "POST",
                    }),
                );

            await post("sign-up/email", { email: "ada@example.com", name: "Ada", password: "correct horse battery staple" });

            const response = await post("sign-in/email", { email: "ada@example.com", password: "correct horse battery staple" });

            expect(response.status).toBe(200);
            await expect(response.json()).resolves.toMatchObject({ user: { email: "ada@example.com" } });
            expect(consoleError).toHaveBeenCalledExactlyOnceWith(
                "@lunora/auth: audit hook failed to record event",
                expect.objectContaining({ message: expect.stringContaining("no such table") }),
            );
            expect(
                sqlite
                    .prepare(`SELECT event FROM "${AUTH_AUDIT_TABLE}"`)
                    .all()
                    .map((row) => row.event),
            ).toStrictEqual(["sign-up", "sign-in"]);
        } finally {
            sqlite.close();
        }
    });
});

describe("a recorded event is handed to the export tap", () => {
    it("passes the persisted sign-up to onRecord", async () => {
        expect.assertions(1);

        const sqlite = new DatabaseSync(":memory:");

        try {
            const executor: SqlExecutor = {
                all: (sql, parameters) => Promise.resolve(sqlite.prepare(sql).all(...(parameters as never[])) as Record<string, unknown>[]),
                run: (sql, parameters) => {
                    sqlite.prepare(sql).run(...(parameters as never[]));

                    return Promise.resolve();
                },
            };
            const onRecord = vi.fn<(entry: { event: string }) => void>();
            const auth = createAuth(
                withAuthAudit(
                    { database: memoryAdapter(seedMemoryDatabase()), emailAndPassword: { enabled: true }, hooks: {}, secret: SECRET },
                    { executor, onRecord },
                ),
            );

            await auth.handler(
                new Request("http://localhost/api/auth/sign-up/email", {
                    body: JSON.stringify({ email: "grace@example.com", name: "Grace", password: "correct horse battery staple" }),
                    headers: { "content-type": "application/json" },
                    method: "POST",
                }),
            );

            expect(onRecord).toHaveBeenCalledWith(expect.objectContaining({ event: "sign-up" }));
        } finally {
            sqlite.close();
        }
    });
});
