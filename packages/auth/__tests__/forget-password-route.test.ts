import { DatabaseSync } from "node:sqlite";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { lunoraAuthAdapter } from "../src/adapter";
import { createAuth } from "../src/create-auth";
import { handleAuthRequest } from "../src/handler";
import { createSqlAuthStore } from "../src/sql-store";
import { executorFor, materialiseAuthSchema } from "./helpers/sqlite-auth-db";

/**
 * The E2E `mail-reset.spec.ts` flow at the worker/auth boundary (no browser): the real better-auth handler behind
 * `handleAuthRequest`, over the SQL store on in-memory SQLite.
 */

const SECRET = "lunora-forget-pw-secret-lunora-forget-pw-xxxxxx";
const EMAIL = "ada@example.com";
const PASSWORD = "correct-horse-battery-staple"; // secret-scanner:allow

let database: DatabaseSync;

const jsonRequest = (path: string, body: unknown): Request =>
    new Request(`http://localhost:3000${path}`, {
        body: JSON.stringify(body),
        headers: { "content-type": "application/json", origin: "http://localhost:3000" },
        method: "POST",
    });

describe("auth — /api/auth/forget-password HTTP route", () => {
    const baseOptions = {
        baseURL: "http://localhost:3000",
        emailAndPassword: {
            enabled: true,
            // The presence of `sendResetPassword` is what enables the
            // forget-password endpoint in better-auth.
            sendResetPassword: async () => {},
        },
        secret: SECRET,
    } as const;

    const buildAuth = () =>
        createAuth({
            ...baseOptions,
            database: lunoraAuthAdapter(createSqlAuthStore(executorFor(database))),
        });

    beforeEach(() => {
        database = new DatabaseSync(":memory:");
        materialiseAuthSchema(database, baseOptions);
    });

    afterEach(() => {
        database.close();
    });

    it("sign-up succeeds and the password-reset request returns 200", async () => {
        expect.assertions(2);

        const auth = buildAuth();

        const signup = await handleAuthRequest(auth, jsonRequest("/api/auth/sign-up/email", { email: EMAIL, name: EMAIL, password: PASSWORD }));

        expect(signup?.status).toBe(200);

        // better-auth serves this at `/request-password-reset`, not `/forget-password`.
        const reset = await handleAuthRequest(
            auth,
            jsonRequest("/api/auth/request-password-reset", { email: EMAIL, redirectTo: "http://localhost:3000/reset" }),
        );

        expect(reset?.status).toBe(200);
    });
});
