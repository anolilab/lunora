import { describe, expect, it } from "vitest";

import { cloudflareGraphql } from "../src/cloudflare/graphql";

describe(cloudflareGraphql, () => {
    it.each(["https://api.test/client/v4", "https://api.test/client/v4/"])("posts to one /graphql path under %s", async (baseUrl) => {
        const urls: string[] = [];

        await cloudflareGraphql(
            {
                accountId: "acc",
                apiToken: "token",
                baseUrl,
                fetch: (input) => {
                    urls.push(input instanceof Request ? input.url : input.toString());

                    return Promise.resolve(Response.json({ data: {} }));
                },
            },
            "{ viewer { __typename } }",
        );

        expect(urls).toStrictEqual(["https://api.test/client/v4/graphql"]);
    });
});
