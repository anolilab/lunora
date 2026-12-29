import { describe, expect, it, vi } from "vitest";

import { ingest as ingestTelemetry } from "../lunora/telemetry";
import { hashDeployKey } from "../src/deploy/keys";
import { makeCtx } from "./_helpers/fake-ctx";

/**
 * `telemetry.ingest` answers any ingest key, and the platform injects one into
 * every tenant Worker. A rule's destination (a Slack or webhook URL, a PagerDuty
 * routing key, an address) is for owners and admins, so the ingest returns only
 * the ids of the alerts it fired; the router reads the rest through `alerts.firingDeliveries`.
 */

const SLACK_HOOK = "https://hooks.slack.test/services/T000/B000/hook-token";
const INGEST_KEY = "ingest:org_1|tenant-held";

const store = async () =>
    makeCtx({
        alertRules: [
            {
                _id: "rule_slack",
                channel: "slack",
                createdAt: 1,
                destination: SLACK_HOOK,
                enabled: true,
                name: "Errors",
                organizationId: "org_1",
                target: "issue",
                threshold: 1,
                updatedAt: 1,
            },
        ],
        alerts: [],
        aliasOwnership: [],
        deployKeys: [
            { _id: "dk_ingest", capability: "ingest", hashedKey: await hashDeployKey(INGEST_KEY), name: "otlp", organizationId: "org_1", projectId: "proj_a" },
        ],
        deployments: [],
        incidents: [],
        issues: [],
        observations: [],
    });

const errorEvent = { functionPath: "messages:list", kind: "error", message: "boom", ts: 1 };

describe("telemetry.ingest result", () => {
    it("returns the fired alerts' ids and counts, not their destinations", async () => {
        const { ctx } = await store();

        const result = await ingestTelemetry.handler(ctx, { deployKey: INGEST_KEY, events: [errorEvent], organizationId: "org_1" } as never);

        expect(result).toStrictEqual({ alerts: [expect.any(String)], incidents: 0, issues: 1 });
    });

    it("still fires the alert, stored firing with its destination for the router to send", async () => {
        const { ctx, ops } = await store();

        await ingestTelemetry.handler(ctx, { deployKey: INGEST_KEY, events: [errorEvent], organizationId: "org_1" } as never);

        expect(ops.filter((op) => op.kind === "insert" && op.table === "alerts")).toMatchObject([
            { document: { channel: "slack", destination: SLACK_HOOK, organizationId: "org_1", status: "firing" } },
        ]);
    });

    it("keeps the rest of the batch when one span cannot be stored", async () => {
        const { ctx, ops } = await store();
        const insert = ctx.db.insert.bind(ctx.db);
        const logged = vi.spyOn(ctx.log, "error");
        const span = (spanId: string) => {
            return { durationMs: 1, endedAt: 2, kind: "worker", level: "info", name: "messages:list", spanId, startedAt: 1, traceId: "t1" };
        };

        vi.spyOn(ctx.db, "insert").mockImplementation((table: string, document: Record<string, unknown>) =>
            document["spanId"] === "bad" ? Promise.reject(new Error("row too large")) : insert(table as never, document as never),
        );

        const result = await ingestTelemetry.handler(ctx, {
            deployKey: INGEST_KEY,
            events: [errorEvent],
            observations: [span("s1"), span("bad"), span("s2")],
            organizationId: "org_1",
        } as never);

        expect(result).toMatchObject({ issues: 1 });
        expect(ops.flatMap((op) => (op.kind === "insert" && op.table === "observations" ? [op.document["spanId"]] : []))).toStrictEqual(["s1", "s2"]);
        expect(logged).toHaveBeenCalledWith(expect.any(String), { error: "row too large", organizationId: "org_1", spanId: "bad" });
    });
});
