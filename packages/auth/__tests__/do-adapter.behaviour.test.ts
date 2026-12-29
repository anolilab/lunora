import { DatabaseSync } from "node:sqlite";

import { beforeEach, describe, expect, it } from "vitest";

import { lunoraD1Adapter, lunoraDoAdapter } from "../src/adapter";
import { createAuth } from "../src/create-auth";
import { handleAuthRequest } from "../src/handler";
import { admin } from "../src/plugins";
import { scim } from "../src/plugins-scim";
import createDoStorage from "./helpers/do-storage";
import { materialiseAuthSchema } from "./helpers/sqlite-auth-db";

/**
 * The Durable-Object-backed adapter: **SCIM runs on a Durable Object's SQLite**, while the D1
 * adapter is still refused, because D1 has no interactive transactions. The `node:sqlite` storage
 * double proves the adapter contract, not workerd's dispatch isolation or concurrency.
 */

const SECRET = "lunora-do-adapter-secret-lunora-do-adapter-xx";

const SCIM_TOKEN = "do-scim-token"; // secret-scanner:allow

const scimOptions = {
    connections: [{ credentials: [{ id: "primary", token: SCIM_TOKEN, type: "bearer" as const }], id: "okta-acme" }],
};

let database: DatabaseSync;

const scimRequest = (path: string, method: string, body?: unknown): Request =>
    new Request(`http://localhost/api/auth/scim/v2${path}`, {
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        headers: { authorization: `Bearer ${SCIM_TOKEN}`, "content-type": "application/scim+json" },
        method,
    });

describe("lunoraDoAdapter", () => {
    beforeEach(() => {
        database = new DatabaseSync(":memory:");
    });

    it("satisfies the SCIM plugin's transaction requirement", async () => {
        expect.assertions(2);

        const options = { plugins: [scim(scimOptions), admin()], secret: SECRET };

        materialiseAuthSchema(database, options);

        const auth = createAuth({ ...options, database: lunoraDoAdapter(createDoStorage(database)) });
        const response = await handleAuthRequest(auth, scimRequest("/Users", "GET"));

        // The contrast with D1 is the whole point: the plugin serves rather than
        // rejecting the adapter, so we reach its credential check and get a real answer.
        expect(response?.status).toBe(200);
        await expect(response?.json()).resolves.toMatchObject({ schemas: ["urn:ietf:params:scim:api:messages:2.0:ListResponse"] });
    });

    it("provisions a user over SCIM into the object's own SQLite", async () => {
        expect.assertions(2);

        const options = { plugins: [scim(scimOptions), admin()], secret: SECRET };

        materialiseAuthSchema(database, options);

        const auth = createAuth({ ...options, database: lunoraDoAdapter(createDoStorage(database)) });
        const created = await handleAuthRequest(
            auth,
            scimRequest("/Users", "POST", {
                active: true,
                emails: [{ primary: true, value: "ada@acme.test" }],
                schemas: ["urn:ietf:params:scim:schemas:core:2.0:User"],
                userName: "ada@acme.test",
            }),
        );

        expect(created?.status).toBe(201);
        // Provisioning has to land in the DO's tables, not merely answer 201.
        expect(database.prepare('SELECT email FROM "user"').all()).toEqual([{ email: "ada@acme.test" }]);
    });

    it("rolls the whole transaction back when the closure throws", async () => {
        expect.assertions(2);

        materialiseAuthSchema(database, { secret: SECRET });

        const storage = createDoStorage(database);

        await expect(
            storage.transaction(async () => {
                storage.sql.exec('INSERT INTO "user" ("id", "email") VALUES (?, ?)', "u1", "rolled@back.test");

                throw new Error("provisioning failed halfway");
            }),
        ).rejects.toThrow(/failed halfway/u);

        // Atomicity is the property SCIM is actually asking for, so assert it directly
        // rather than trusting the plugin's own checks.
        expect(database.prepare('SELECT count(*) AS total FROM "user"').all()).toEqual([{ total: 0 }]);
    });

    it("keeps the D1 adapter transaction-free, so SCIM still refuses it", async () => {
        expect.assertions(1);

        // The DO adapter must not change the D1 path: SCIM's rejection there
        // is the documented behaviour the Hyperdrive guidance rests on.
        const d1Backed = createAuth({
            database: lunoraD1Adapter({ prepare: () => undefined } as never),
            plugins: [scim(scimOptions)],
            advanced: { database: { validateSchema: false } },
            rateLimit: { enabled: false },
            secret: SECRET,
        });

        const response = await handleAuthRequest(d1Backed, scimRequest("/Users", "GET"));

        expect({ body: await response?.text(), status: response?.status }).toStrictEqual({
            body: expect.stringMatching(/native transaction support/iu),
            status: 501,
        });
    });
});
