import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";

import { lunoraD1Adapter } from "../../src/adapter";
import { createAuthAdmin } from "../../src/admin";
import type { LunoraAuthOptions } from "../../src/create-auth";
import { createAuth, resolveAuthOptions } from "../../src/create-auth";
import { authDoSchemaStatements } from "../../src/do-schema";
import { jwt } from "../../src/plugins";
import { oauthProvider } from "../../src/plugins-oauth-provider";

/**
 * Revoking a consent on a real D1: what it deletes is chosen by a nullable reference and by the text of a
 * verification value, and the in-memory adapter of the Node suite compares both in JavaScript.
 */

const options: LunoraAuthOptions = {
    baseURL: "http://localhost",
    database: lunoraD1Adapter(env.TEST_DB),
    plugins: [jwt(), oauthProvider({ consentPage: "/consent", loginPage: "/login" })],
    secret: "lunora-workerd-consent-revoke-secret-xx",
};

/** One value of a column, in the order the rows were made. */
const column = async (table: string, name: string): Promise<unknown[]> => {
    const { results } = await env.TEST_DB.prepare(`SELECT "${name}" AS "value" FROM "${table}" ORDER BY rowid`).all<{ value: unknown }>();

    return results.map(({ value }) => value);
};

describe("revokeOAuthConsent on D1", () => {
    it("deletes the codes and tokens of the one grant", async () => {
        expect.assertions(6);

        for (const statement of authDoSchemaStatements(resolveAuthOptions(options))) {
            // eslint-disable-next-line no-await-in-loop -- in order: an index needs its table
            await env.TEST_DB.prepare(statement).run();
        }

        const auth = createAuth(options);
        const { adapter, internalAdapter } = await auth.$context;
        const now = new Date();
        const expiresAt = new Date(now.getTime() + 600_000);
        const user = await adapter.create<Record<string, unknown>, { id: string }>({
            data: { createdAt: now, email: "ada@example.com", emailVerified: true, name: "Ada", updatedAt: now },
            model: "user",
        });

        await adapter.create({
            data: { clientId: "c1", createdAt: now, redirectUris: ["https://assistant.example/cb"], updatedAt: now },
            model: "oauthClient",
        });

        const consents: string[] = [];

        for (const referenceId of ["org1", null]) {
            const row = { clientId: "c1", createdAt: now, referenceId, scopes: ["read"], userId: user.id };
            const name = referenceId ?? "none";

            /* eslint-disable no-await-in-loop -- in order: an access token references its refresh token */
            const consent = await adapter.create<Record<string, unknown>, { id: string }>({ data: { ...row, updatedAt: now }, model: "oauthConsent" });
            const refresh = await adapter.create<Record<string, unknown>, { id: string }>({
                data: { ...row, expiresAt, token: name },
                model: "oauthRefreshToken",
            });

            await adapter.create({ data: { ...row, expiresAt, refreshId: refresh.id, token: name }, model: "oauthAccessToken" });
            await internalAdapter.createVerificationValue({
                expiresAt,
                identifier: name,
                value: JSON.stringify({ query: { client_id: "c1" }, referenceId: referenceId ?? undefined, type: "authorization_code", userId: user.id }),
            });
            /* eslint-enable no-await-in-loop */

            consents.push(consent.id);
        }

        const [forOrganization = "", forNone = ""] = consents;

        await createAuthAdmin(auth).revokeOAuthConsent({ consentId: forNone });

        await expect(column("oauthAccessToken", "token")).resolves.toStrictEqual(["org1"]);
        await expect(column("oauthRefreshToken", "token")).resolves.toStrictEqual(["org1"]);
        await expect(column("verification", "identifier")).resolves.toStrictEqual(["org1"]);

        await createAuthAdmin(auth).revokeOAuthConsent({ consentId: forOrganization });

        await expect(column("oauthAccessToken", "token")).resolves.toStrictEqual([]);
        await expect(column("oauthRefreshToken", "token")).resolves.toStrictEqual([]);
        await expect(column("verification", "identifier")).resolves.toStrictEqual([]);
    });
});
