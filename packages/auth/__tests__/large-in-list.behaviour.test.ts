import { DatabaseSync } from "node:sqlite";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { lunoraAuthAdapter } from "../src/adapter";
import type { LunoraAuthOptions } from "../src/create-auth";
import { createAuth } from "../src/create-auth";
import { organization } from "../src/plugins";
import type { SqlExecutor } from "../src/sql-store";
import { createSqlAuthStore } from "../src/sql-store";
import CookieJar from "./helpers/cookie-jar";
import { executorFor, materialiseAuthSchema } from "./helpers/sqlite-auth-db";

/** workerd's bound-parameter limit per statement, on D1 and in a Durable Object. `node:sqlite` allows far more. */
const MAX_BOUND_PARAMETERS = 100;

const assertBindable = (parameters: ReadonlyArray<unknown>): void => {
    if (parameters.length > MAX_BOUND_PARAMETERS) {
        throw new Error(`too many SQL variables: ${String(parameters.length)}`);
    }
};

/** A `node:sqlite` executor that refuses the statements workerd refuses. */
const workerdLimitedExecutor = (database: DatabaseSync): SqlExecutor => {
    const inner = executorFor(database);

    return {
        all: async (sql, parameters) => {
            assertBindable(parameters);

            return inner.all(sql, parameters);
        },
        run: async (sql, parameters) => {
            assertBindable(parameters);

            await inner.run(sql, parameters);
        },
    };
};

describe("a list longer than workerd's bound-parameter limit", () => {
    let database: DatabaseSync;

    beforeEach(() => {
        database = new DatabaseSync(":memory:");
    });

    afterEach(() => {
        database.close();
    });

    it.each([
        ["in", "sensitive", 150],
        ["in", "insensitive", 150],
        ["not_in", "sensitive", 1],
        ["not_in", "insensitive", 1],
    ] as const)("reads with %s (%s)", async (operator, mode, expected) => {
        expect.assertions(1);

        database.exec(`CREATE TABLE "user" ("id" TEXT PRIMARY KEY)`);

        const ids = Array.from({ length: 150 }, (_, index) => `User${String(index)}`);
        const store = createSqlAuthStore(workerdLimitedExecutor(database));

        for (const id of [...ids, "Outsider"]) {
            // eslint-disable-next-line no-await-in-loop -- seeds one shared in-memory database
            await store.create("user", { id });
        }

        const value = mode === "insensitive" ? ids.map((id) => id.toUpperCase()) : ids;
        const rows = await store.read("user", { limit: 200, where: [{ connector: "AND", field: "id", mode, operator, value }] });

        expect(rows).toHaveLength(expected);
    });

    it("loads an organization with 100 members", async () => {
        expect.assertions(1);

        const options: LunoraAuthOptions = {
            baseURL: "http://localhost",
            emailAndPassword: { enabled: true },
            plugins: [organization()],
            rateLimit: { enabled: false },
            secret: "x".repeat(32),
        };

        materialiseAuthSchema(database, options);

        const executor = workerdLimitedExecutor(database);
        // `any` to reach plugin-contributed endpoints without re-deriving the generic chain.
        const auth: any = createAuth({ ...options, database: lunoraAuthAdapter(createSqlAuthStore(executor)) });
        const jar = new CookieJar();
        const signUp = await auth.api.signUpEmail({
            body: { email: "owner@example.com", name: "Owner", password: "correct horse battery staple" },
            returnHeaders: true,
        });

        jar.absorb(signUp.headers);

        const org = await auth.api.createOrganization({ body: { name: "Acme", slug: "acme" }, headers: jar.headers() });
        const { adapter } = await auth.$context;

        for (let index = 1; index < 100; index += 1) {
            const now = new Date();
            // eslint-disable-next-line no-await-in-loop -- seeds one shared in-memory database
            const user = await adapter.create({
                data: { createdAt: now, email: `m${String(index)}@example.com`, emailVerified: true, name: "M", updatedAt: now },
                model: "user",
            });

            // eslint-disable-next-line no-await-in-loop -- as above
            await adapter.create({ data: { createdAt: now, organizationId: org.id, role: "member", userId: user.id }, model: "member" });
        }

        const full = await auth.api.getFullOrganization({ headers: jar.headers(), query: { organizationId: org.id } });

        expect(full.members).toHaveLength(100);
    });
});
