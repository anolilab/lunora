import { describe, expect, it } from "vitest";

import { expireStale, PENDING_EXPIRY_MS } from "../lunora/builds";
import type { Row } from "./_helpers/fake-ctx";
import { makeCtx } from "./_helpers/fake-ctx";

const NOW = 1_700_000_000_000;
const DAY_MS = 24 * 60 * 60 * 1000;

describe("builds.expireStale", () => {
    it("fails the stale builds behind a full page of finished ones, and no others", async () => {
        const finished = Array.from({ length: 5 }, (_, index): Row => {
            return { _id: `done_${String(index)}`, createdAt: index, processingStartedAt: 1, status: "succeeded" };
        });
        const { ctx, ops } = makeCtx(
            {
                builds: [
                    ...finished,
                    { _id: "pending_old", createdAt: NOW - PENDING_EXPIRY_MS - 1, status: "pending" },
                    { _id: "pending_new", createdAt: NOW - 1, status: "pending" },
                    { _id: "building_old", createdAt: 1, processingStartedAt: NOW - DAY_MS, status: "building" },
                    { _id: "building_new", createdAt: 1, processingStartedAt: NOW - 1, status: "building" },
                    { _id: "building_unleased", createdAt: 1, status: "building" },
                ],
            },
            { now: NOW, pageSize: 5 },
        );

        await expect(expireStale.handler(ctx, {})).resolves.toStrictEqual({ expired: 2 });
        expect(ops).toMatchObject([
            { id: "pending_old", patch: { error: "no build runner picked this up within 24h", status: "failed" } },
            { id: "building_old", patch: { error: "build lease expired without completion", status: "failed" } },
        ]);
    });
});
