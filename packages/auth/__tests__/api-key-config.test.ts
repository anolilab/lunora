import { apiKey as betterAuthApiKey } from "@better-auth/api-key";
import { describe, expect, it } from "vitest";

import { apiKeyConfigs, apiKeyCredentialHeaders } from "../src/api-key-config";
import { apiKey } from "../src/plugins-api-key";

describe(apiKeyCredentialHeaders, () => {
    it("is x-api-key alone without an api-key plugin", () => {
        expect.assertions(2);

        expect(apiKeyCredentialHeaders({})).toStrictEqual(["x-api-key"]);
        expect(apiKeyCredentialHeaders({ plugins: [{ id: "admin" }] })).toStrictEqual(["x-api-key"]);
    });

    it("is x-api-key for the wrapper's default configuration", () => {
        expect.assertions(1);

        expect(apiKeyCredentialHeaders({ plugins: [apiKey()] })).toStrictEqual(["x-api-key"]);
    });

    it("adds every configured header, lower-cased, from each configuration", () => {
        expect.assertions(2);

        expect(apiKeyCredentialHeaders({ plugins: [apiKey({ apiKeyHeaders: "X-Service-Key" })] })).toStrictEqual(["x-api-key", "x-service-key"]);
        expect(
            apiKeyCredentialHeaders({
                plugins: [
                    apiKey([
                        { apiKeyHeaders: ["x-first-key", "x-second-key"], configId: "a" },
                        { apiKeyHeaders: "x-third-key", configId: "b" },
                    ]),
                ],
            }),
        ).toStrictEqual(["x-api-key", "x-first-key", "x-second-key", "x-third-key"]);
    });

    it("is unknown when a configuration reads the key with a custom getter", () => {
        expect.assertions(1);

        expect(
            apiKeyCredentialHeaders({
                plugins: [apiKey([{ configId: "a" }, { configId: "b", customAPIKeyGetter: () => null }])],
            }),
        ).toBeUndefined();
    });

    it("is unknown for an api-key plugin not built by the wrapper", () => {
        expect.assertions(1);

        expect(apiKeyCredentialHeaders({ plugins: [betterAuthApiKey({ apiKeyHeaders: "x-service-key" })] })).toBeUndefined();
    });
});

describe(apiKeyConfigs, () => {
    it("still records each configuration's storage beside its headers", () => {
        expect.assertions(1);

        expect(apiKeyConfigs([apiKey({ apiKeyHeaders: ["x-a"], storage: "secondary-storage" })])).toStrictEqual([
            { configId: undefined, customKeyGetter: false, headers: ["x-a"], storage: "secondary-storage" },
        ]);
    });
});
