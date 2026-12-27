import { memoryAdapter } from "better-auth/adapters/memory";
import { describe, expect, it } from "vitest";

import type { AuthAdmin } from "../src/admin";
import { createAuthAdmin } from "../src/admin";
import type { LunoraAuthOptions } from "../src/create-auth";
import { createAuth } from "../src/create-auth";
import { jwt } from "../src/plugins";
import { mcp } from "../src/plugins-mcp";
import { oauthProvider } from "../src/plugins-oauth-provider";

/**
 * `createAuthAdmin`'s connected apps, against the real provider plugin on an in-memory adapter. The
 * rows are seeded: making one takes a browser sign-in, and this is about what the plane does with it.
 */

type Row = Record<string, unknown>;

const PROVIDER = [jwt(), oauthProvider({ consentPage: "/consent", loginPage: "/login" })];
const AT = new Date("2026-01-01T00:00:00Z");

const buildAdmin = (database: Record<string, Row[]>, plugins: LunoraAuthOptions["plugins"] = PROVIDER): AuthAdmin =>
    createAuthAdmin(createAuth({ baseURL: "http://localhost", database: memoryAdapter(database), plugins, secret: "x".repeat(32) }));

const grant = (id: string, clientId: string, userId: string, referenceId: null | string = null): Row => {
    return { clientId, createdAt: AT, id, referenceId, scopes: ["read"], updatedAt: AT, userId };
};

const token = (id: string, clientId: string, userId: string, referenceId: null | string = null, createdAt: Date = AT): Row => {
    return { clientId, createdAt, expiresAt: AT, id, referenceId, scopes: ["read"], token: `secret-${id}`, userId };
};

/** Ada connected one client for two organizations and once for none, and Bob connected it too. */
const seed = (): Record<string, Row[]> => {
    return {
        account: [],
        jwks: [],
        oauthAccessToken: [token("a1", "c1", "ada", "org1"), token("a2", "c1", "ada", "org2"), token("a3", "c1", "ada")],
        oauthClient: [{ clientId: "c1", clientSecret: "client-secret", id: "row1", name: "Assistant", redirectUris: ["https://assistant.example/cb"] }],
        oauthConsent: [grant("g1", "c1", "ada", "org1"), grant("g2", "c1", "ada", "org2"), grant("g3", "c1", "ada"), grant("g4", "c1", "bob", "org1")],
        oauthRefreshToken: [
            token("r1", "c1", "ada", "org1"),
            token("r2", "c1", "ada", "org1", new Date("2026-02-01T00:00:00Z")),
            token("r3", "c1", "ada", "org2"),
            token("r4", "c1", "bob", "org1"),
            token("r5", "c1", "ada"),
        ],
        session: [],
        user: [
            { createdAt: AT, email: "ada@example.com", emailVerified: true, id: "ada", name: "Ada", updatedAt: AT },
            { createdAt: AT, email: "bob@example.com", emailVerified: true, id: "bob", name: "Bob", updatedAt: AT },
        ],
        verification: [],
    };
};

/** A code the client has not exchanged yet, as the provider stores one. */
const code = (id: string, clientId: string, userId: string, referenceId?: string): Row => {
    return {
        createdAt: AT,
        expiresAt: new Date("2100-01-01T00:00:00Z"),
        id,
        identifier: `hash-${id}`,
        updatedAt: AT,
        value: JSON.stringify({ query: { client_id: clientId }, referenceId, type: "authorization_code", userId }),
    };
};

const ids = (rows: Row[] | undefined): unknown[] => (rows ?? []).map((row) => row["id"]);

describe("createAuthAdmin connected apps", () => {
    it("reports the capability for either provider plugin, and not without one", async () => {
        expect.assertions(3);

        const withMcp = buildAdmin(seed(), [jwt(), mcp({ consentPage: "/consent", loginPage: "/login", resource: "http://localhost/mcp" })]);

        await expect(buildAdmin(seed()).capabilities()).resolves.toMatchObject({ oauthProvider: true });
        await expect(withMcp.capabilities()).resolves.toMatchObject({ oauthProvider: true });
        await expect(buildAdmin(seed(), []).capabilities()).resolves.toMatchObject({ oauthProvider: false });
    });

    it("joins a consent with its client, its person and its own last token, and returns no secret", async () => {
        expect.assertions(3);

        const { rows, total } = await buildAdmin(seed()).listOAuthConsents({});

        expect(total).toBe(4);
        expect(rows.find((row) => row.id === "g1")).toStrictEqual({
            clientId: "c1",
            clientName: "Assistant",
            createdAt: AT.getTime(),
            id: "g1",
            lastTokenAt: Date.parse("2026-02-01T00:00:00Z"),
            redirectUris: ["https://assistant.example/cb"],
            referenceId: "org1",
            scopes: ["read"],
            userEmail: "ada@example.com",
            userId: "ada",
        });
        expect(JSON.stringify(rows)).not.toContain("secret");
    });

    it.each([
        ["for one organization", "g1", ["a2", "a3"], ["r3", "r4", "r5"], ["g2", "g3", "g4"]],
        ["for no organization", "g3", ["a1", "a2"], ["r1", "r2", "r3", "r4"], ["g1", "g2", "g4"]],
    ])("revokes a consent %s with its tokens and no other grant", async (_name, consentId, accessTokens, refreshTokens, consents) => {
        expect.assertions(3);

        const database = seed();

        await buildAdmin(database).revokeOAuthConsent({ consentId });

        expect(ids(database["oauthAccessToken"])).toStrictEqual(accessTokens);
        expect(ids(database["oauthRefreshToken"])).toStrictEqual(refreshTokens);
        expect(ids(database["oauthConsent"])).toStrictEqual(consents);
    });

    it("revokes the codes the client has not exchanged yet, and no other verification value", async () => {
        expect.assertions(1);

        const other = { ...code("v5", "c1", "ada", "org1"), value: JSON.stringify({ type: "authorization_code_note" }) };
        const plain = { ...code("v6", "c1", "ada", "org1"), value: 'not json "type":"authorization_code"' };
        const database = {
            ...seed(),
            verification: [
                code("v1", "c1", "ada", "org1"),
                code("v2", "c1", "ada", "org2"),
                code("v3", "c1", "bob", "org1"),
                code("v4", "c2", "ada", "org1"),
                other,
                plain,
            ],
        };

        await buildAdmin(database).revokeOAuthConsent({ consentId: "g1" });

        expect(ids(database["verification"])).toStrictEqual(["v2", "v3", "v4", "v5", "v6"]);
    });

    it("takes an empty reference for none, as the provider does", async () => {
        expect.assertions(2);

        const database: Record<string, Row[]> = { ...seed(), oauthConsent: [grant("g5", "c1", "ada", "")] };

        await buildAdmin(database).revokeOAuthConsent({ consentId: "g5" });

        expect(ids(database["oauthAccessToken"])).toStrictEqual(["a1", "a2"]);
        expect(ids(database["oauthRefreshToken"])).toStrictEqual(["r1", "r2", "r3", "r4"]);
    });

    it("revokes a token the client got while the consent was being deleted", async () => {
        expect.assertions(2);

        const database = seed();
        const memory = memoryAdapter(database);
        const racing: typeof memory = (options) => {
            const adapter = memory(options);

            return {
                ...adapter,
                deleteMany: async (query) => {
                    if (query.model === "oauthConsent") {
                        database["oauthRefreshToken"]?.push(token("late", "c1", "ada", "org1"));
                    }

                    return adapter.deleteMany(query);
                },
            };
        };
        const admin = createAuthAdmin(createAuth({ baseURL: "http://localhost", database: racing, plugins: PROVIDER, secret: "x".repeat(32) }));

        await admin.revokeOAuthConsent({ consentId: "g1" });

        expect(ids(database["oauthRefreshToken"])).toStrictEqual(["r3", "r4", "r5"]);
        expect(ids(database["oauthConsent"])).toStrictEqual(["g2", "g3", "g4"]);
    });

    it("refuses an unknown consent and deletes nothing", async () => {
        expect.assertions(2);

        const database = seed();

        await expect(buildAdmin(database).revokeOAuthConsent({ consentId: "nope" })).rejects.toMatchObject({ code: "OAUTH_CONSENT_NOT_FOUND" });
        expect(ids(database["oauthRefreshToken"])).toHaveLength(5);
    });
});
