import { describe, expect, it } from "vitest";

import { fakeS3 } from "./_helpers/fake-object-store";

describe(fakeS3, () => {
    it("lists keys in R2's binary order, not the locale's", async () => {
        const uploaded = new Date(0);
        const { fetch } = fakeS3({
            accessKeyId: "key",
            bucket: "backups",
            objects: new Map(["a", "B", "_", "A"].map((key) => [key, { body: new Uint8Array(), uploaded }])),
        });
        const response = await fetch("https://acc.r2.test/backups?list-type=2", {
            headers: { authorization: "AWS4-HMAC-SHA256 Credential=key/", "x-amz-content-sha256": "UNSIGNED-PAYLOAD" },
        });
        const listing = await response.text();
        const keys = [...listing.matchAll(/<Key>([^<]*)<\/Key>/gu)].map(([, key]) => key);

        expect(keys).toStrictEqual(["A", "B", "_", "a"]);
    });
});
