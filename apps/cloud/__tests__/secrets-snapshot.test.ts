import { describe, expect, it } from "vitest";

import { snapshotRows } from "../lunora/secrets";
import type { Row } from "./_helpers/fake-ctx";
import { makeCtx } from "./_helpers/fake-ctx";

/** D1 answers a read with at most one page of this many rows. */
const PAGE = 1000;

const secretRow = (name: string, environment = "production"): Row => {
    return { ciphertext: `c-${name}`, environment, iv: `iv-${name}`, name, organizationId: "org_1", projectId: "proj_1" };
};

describe("secrets.snapshotRows", () => {
    /** A row the snapshot misses is one the catalog's rollback deletes instead of restoring. */
    it("snapshots a named secret that sits past the project's first page", async () => {
        const filler = Array.from({ length: PAGE }, (_, index) => secretRow(`FILLER_${String(index)}`));
        const { ctx } = makeCtx({ secrets: [...filler, secretRow("API_KEY"), secretRow("API_KEY", "all")] }, { pageSize: PAGE });

        const rows = await snapshotRows.handler(ctx, { names: ["API_KEY"], organizationId: "org_1", projectId: "proj_1" } as never);

        expect(rows.map((row) => `${row.environment}:${row.name}`).toSorted((a, b) => a.localeCompare(b))).toStrictEqual(["all:API_KEY", "production:API_KEY"]);
    });
});
