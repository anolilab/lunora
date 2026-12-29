import { describe, expect, it } from "vitest";

import type { Id } from "../lunora/_generated/dataModel";
import { activate, cleanupExpiredPreviews, updateStatus } from "../lunora/deployments";
import type { Op, Row } from "./_helpers/fake-ctx";
import { makeCtx } from "./_helpers/fake-ctx";

interface FakeOptions {
    channels?: Row[];
    project?: Row;
}

/** The shared fake ctx over in-memory rows. The caller is an owner of the `org` organization. */
const notificationCtx = (rows: Row[], options: FakeOptions = {}) => {
    const { channels = [], project = { _id: "proj", name: "Acme" } } = options;

    return makeCtx(
        {
            alertRules: [],
            deployments: rows,
            members: [{ organizationId: "org", role: "owner", userId: "user_1" }],
            notificationChannels: channels,
            notificationDeliveries: [],
            projects: [project],
        },
        { now: Date.now(), userId: "user_1" },
    );
};

/** The outbox rows, apart from the audit rows the same handlers insert. */
const notifications = (ops: Op[]) => ops.flatMap((op) => (op.kind === "insert" && op.table === "notificationDeliveries" ? [op] : []));

const LIVE_CHANNEL = { _id: "chan", enabled: true, events: ["deployment.live", "deployment.failed"], kind: "slack", organizationId: "org" };

describe("deployment notifications", () => {
    it("previews that expire queue one preview.expired delivery per subscribed channel", async () => {
        const now = Date.now();
        const { ctx, ops } = notificationCtx(
            [
                {
                    _id: "live_expired",
                    expiresAt: now - 1000,
                    kind: "preview",
                    organizationId: "org",
                    projectId: "proj",
                    scriptName: "acme-preview-1",
                    status: "live",
                },
                { _id: "not_expired", expiresAt: now + 100_000, kind: "preview", organizationId: "org", projectId: "proj", status: "live" },
            ],
            {
                channels: [
                    { _id: "chan_on", enabled: true, events: ["preview.expired"], kind: "slack", organizationId: "org" },
                    { _id: "chan_off", enabled: true, events: ["deployment.live"], kind: "slack", organizationId: "org" },
                ],
            },
        );

        await cleanupExpiredPreviews.handler(ctx, {});

        expect(notifications(ops)).toHaveLength(1);
        expect(notifications(ops)[0]).toMatchObject({ document: { channelId: "chan_on", event: "preview.expired", status: "pending" } });
    });

    const release = {
        _id: "dep_2",
        kind: "production",
        organizationId: "org",
        projectId: "proj",
        scriptName: "acme-v2",
        status: "verifying",
        url: "https://acme-v2.example.app",
        version: 2,
    };

    it("announces deployment.live the first time a production activation moves the stable URL", async () => {
        const { ctx, ops } = notificationCtx([release], {
            channels: [LIVE_CHANNEL],
            project: { _id: "proj", activeDeploymentId: "dep_1", name: "Acme" },
        });

        await activate.handler(ctx, { id: "dep_2" as Id<"deployments"> });

        expect(notifications(ops)).toHaveLength(1);
        expect(notifications(ops)[0]?.document).toMatchObject({
            body: expect.stringContaining("Version 2 is live at https://acme-v2.example.app.") as unknown,
            channelId: "chan",
            event: "deployment.live",
            status: "pending",
        });
    });

    it("stays quiet when the stable URL already points at the release, so a retried activation does not re-announce", async () => {
        const { ctx, ops } = notificationCtx([release], {
            channels: [LIVE_CHANNEL],
            project: { _id: "proj", activeDeploymentId: "dep_2", name: "Acme" },
        });

        await activate.handler(ctx, { id: "dep_2" as Id<"deployments"> });

        expect(notifications(ops)).toHaveLength(0);
    });

    // The orchestrator's in-flight phase: the table allows `building` only into `destroyed`, and nothing writes it.
    const provisioning = {
        _id: "dep_3",
        kind: "production",
        organizationId: "org",
        projectId: "proj",
        scriptName: "acme-v3",
        status: "provisioning",
        version: 3,
    };

    it("announces a failure on the change into failed, without quoting an error", async () => {
        const { ctx, ops } = notificationCtx([provisioning], { channels: [LIVE_CHANNEL] });

        await updateStatus.handler(ctx, { id: "dep_3" as Id<"deployments">, status: "failed" });

        expect(notifications(ops)).toHaveLength(1);
        expect(notifications(ops)[0]?.document).toMatchObject({ event: "deployment.failed", status: "pending" });
        expect(notifications(ops)[0]?.document["body"]).toBe(
            'Deployment failed for "Acme" on Lunora Cloud.\nOpen the deployment in the dashboard for its log.',
        );
    });

    it("does not announce live from the orchestrator report, since activation is what releases it", async () => {
        const { ctx, ops } = notificationCtx([{ ...provisioning, status: "verifying" }], { channels: [LIVE_CHANNEL] });

        await updateStatus.handler(ctx, { id: "dep_3" as Id<"deployments">, status: "live", url: "https://acme-v3.example.app" });

        expect(notifications(ops)).toHaveLength(0);
    });

    it("does not re-announce a failure that is reported again", async () => {
        const { ctx, ops } = notificationCtx([{ ...provisioning, status: "failed" }], { channels: [LIVE_CHANNEL] });

        await updateStatus.handler(ctx, { id: "dep_3" as Id<"deployments">, status: "failed" });

        expect(notifications(ops)).toHaveLength(0);
    });
});
