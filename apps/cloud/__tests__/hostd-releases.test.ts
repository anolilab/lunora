import { generateKeyPairSync } from "node:crypto";

import { describe, expect, it } from "vitest";

import { list, setDesiredRelease } from "../lunora/boxes";
import { store } from "../lunora/hostd-releases";
import { randomBase64Url } from "../src/boxes/encoding";
import { compareHostdVersions, versionKey, versionsOf } from "../src/boxes/hostd-releases";
import type { RolloutTarget } from "../src/boxes/rollout";
import { desiresRelease, planHostdRollout, resumeHostdRollouts, runHostdRollout, withdrawDesiredRelease } from "../src/boxes/rollout";
import { createDeployRouter } from "../src/deploy/router";
import { handleHostdManifestRoute, handleHostdRolloutRoute } from "../src/deploy/routes/hostd";
import type { RouterEnv } from "../src/deploy/routes/shared";
import type { HostdReleaseManifest } from "../src/hostd/release";
import { makeCtx, owner } from "./_helpers/fake-ctx";
import { boxKey, boxRow, fakeSessionNamespace, fakeState, handshake, namespaceOver, signedHeaders, TestBoxSession } from "./support/box-session-fakes";
import { memoryStore } from "./support/memory-store";
import { signReleaseManifest } from "./support/release-verify";

const artifact = (platform: "linux-arm64" | "linux-x64", component: string) => {
    return { platform, sha256: "a".repeat(64), size: 1024, url: `https://example.com/${component}-${platform}` };
};

const manifest = (overrides: Partial<HostdReleaseManifest> = {}): HostdReleaseManifest => {
    return {
        caddy: { artifacts: [artifact("linux-x64", "caddy")], modules: ["github.com/mholt/caddy-ratelimit"], version: "v2.11.6" },
        celld: { artifacts: [{ ...artifact("linux-x64", "celld"), compression: "gzip" }], version: "v0.7.0" },
        createdAt: "2026-10-02T12:00:00.000Z",
        hostd: { artifacts: [artifact("linux-x64", "hostd")], version: "1.1.0" },
        releaseId: "hostd-v1_1_0",
        schema: 1,
        ...overrides,
    };
};

/** A release signed by a fresh key. */
const signedRelease = (overrides: Partial<HostdReleaseManifest> = {}) => {
    const { privateKey } = generateKeyPairSync("ed25519");

    return { envelope: signReleaseManifest(manifest(overrides), privateKey) };
};

describe("the hostd release store", () => {
    const args = { envelope: "{}", keyId: "ed25519-x", releaseId: "hostd-v1_1_0", versions: { caddy: "v2", celld: "v0.7.0", hostd: "1.1.0" } };

    it("stores a release once, and refuses different bytes under the same id", async () => {
        const fresh = makeCtx({ hostdReleases: [] });

        await expect(store.handler(fresh.ctx, args)).resolves.toStrictEqual({ created: true });

        const stored = makeCtx({ hostdReleases: [{ _id: "rel_1", createdAt: 1, ...args }] });

        await expect(store.handler(stored.ctx, args)).resolves.toStrictEqual({ created: false });
        await expect(store.handler(stored.ctx, { ...args, envelope: '{"other":1}' })).rejects.toMatchObject({ code: "CONFLICT" });
    });
});

describe("the release routes", () => {
    it("refuses to store a release without the admin token, and refuses the placeholder key with it", async () => {
        const { envelope } = signedRelease();
        // Through the router: the admin-token gate is its admin table's, not the handler's.
        const post = (headers: Record<string, string>) =>
            createDeployRouter().fetch(
                new Request("https://cloud.test/v1/hostd/releases", {
                    body: JSON.stringify({ envelope: { ...envelope, keyId: "ed25519-placeholder" } }),
                    headers,
                    method: "POST",
                }),
                {
                    __lunoraCtx: makeCtx({}).ctx as never,
                    LUNORA_ADMIN_TOKEN: "admin",
                },
            );

        await expect(post({})).resolves.toMatchObject({ status: 401 });

        const response = await post({ authorization: "Bearer admin" });

        expect(response.status).toBe(422);
        await expect(response.json()).resolves.toMatchObject({ error: expect.stringContaining("placeholder") as string });
    });

    it("answers 400 to a release body that is not a JSON object, before verifying anything", async () => {
        const post = (body: string) =>
            createDeployRouter().fetch(
                new Request("https://cloud.test/v1/hostd/releases", { body, headers: { authorization: "Bearer admin" }, method: "POST" }),
                {
                    __lunoraCtx: makeCtx({}).ctx as never,
                    LUNORA_ADMIN_TOKEN: "admin",
                },
            );

        for (const body of ["not json", "[]", "42", "null"]) {
            // eslint-disable-next-line no-await-in-loop -- one request per malformed body; order does not matter
            await expect(post(body)).resolves.toMatchObject({ status: 400 });
        }
    });

    it("serves the stored envelope to a box that signed its request, and nothing to one that did not", async () => {
        const key = await boxKey();
        const session = new TestBoxSession(fakeState(), memoryStore());
        const path = "/v1/hostd/releases/hostd-v1_1_0/manifest";
        const envelopes = new Map([["hostd-v1_1_0", '{"signed":true}']]);
        const environment: RouterEnv & { BOX_SESSION: ReturnType<typeof namespaceOver> } = {
            __lunoraCtx: {
                runAction: () => Promise.reject(new Error("unused")),
                runMutation: () => Promise.reject(new Error("unused")),
                runQuery: <R>(_reference: unknown, args: Record<string, unknown> = {}) =>
                    Promise.resolve(
                        ("releaseId" in args
                            ? (envelopes.get(args["releaseId"] as string) ?? null)
                            : { organizationId: "org_1", publicKey: key.publicKey, revoked: false, slug: "b" }) as R,
                    ),
            },
            BOX_SESSION: namespaceOver(session),
        };
        const signed = async () =>
            new Request(`https://cloud.test${path}`, {
                headers: await signedHeaders(key, { boxId: "box_1", method: "GET", nonce: randomBase64Url(), path, timestamp: Date.now() }),
            });

        const response = await handleHostdManifestRoute(await signed(), environment, { releaseId: "hostd-v1_1_0" });

        expect(response.status).toBe(200);
        await expect(response.text()).resolves.toBe('{"signed":true}');
        await expect(handleHostdManifestRoute(new Request(`https://cloud.test${path}`), environment, { releaseId: "hostd-v1_1_0" })).resolves.toMatchObject({
            status: 401,
        });
    });
});

describe("rolling a release out", () => {
    const release = { releaseId: "hostd-v1_1_0", versions: { caddy: "v2.11.6", celld: "v0.7.0", hostd: "1.1.0" } };
    const old = { caddy: "v2.11.6", celld: "v0.6.0", hostd: "1.0.0" };

    const manifestUrl = "https://cloud.test/v1/hostd/releases/hostd-v1_1_0/manifest";
    const noWithdraw = (): Promise<void> => Promise.resolve();
    const desired = (): Promise<boolean> => Promise.resolve(true);
    const rollout = (boxes: RolloutTarget[]) => planHostdRollout({ boxes, manifestUrl, release });

    it("upgrades online boxes canary first, skips current ones, and defers offline ones to their reconnect", async () => {
        const dispatched: string[] = [];
        const planned = rollout([
            { boxId: "box_a", status: "online", versions: old },
            { boxId: "box_b", status: "online", versions: old },
            { boxId: "box_c", status: "online", versions: release.versions },
            { boxId: "box_d", status: "offline", versions: old },
        ]);

        expect(planned).toMatchObject({ batches: [["box_a"], ["box_b"]], deferred: 1, skipped: 1 });

        const result = await runHostdRollout(planned, {
            desires: desired,
            dispatch: (boxId, job) => {
                dispatched.push(`${boxId} ${job.kind} ${job.releaseId} ${job.manifestUrl}`);

                return Promise.resolve({ ok: true });
            },
            withdraw: noWithdraw,
        });

        expect(result).toStrictEqual({ failed: 0, halted: false, released: 2, remaining: 0, withdrawn: 0 });
        expect(dispatched).toStrictEqual([`box_a upgrade hostd-v1_1_0 ${manifestUrl}`, `box_b upgrade hostd-v1_1_0 ${manifestUrl}`]);
    });

    it("lets only a rollback's upgrade jobs install an older lunora-hostd", () => {
        const boxes: RolloutTarget[] = [{ boxId: "box_a", status: "online", versions: { caddy: "v2.11.6", celld: "v0.8.0", hostd: "1.2.0" } }];

        expect(rollout(boxes).job).toStrictEqual({ kind: "upgrade", manifestUrl, releaseId: "hostd-v1_1_0" });
        expect(planHostdRollout({ allowDowngrade: false, boxes, manifestUrl, release }).job).not.toHaveProperty("allowDowngrade");
        expect(planHostdRollout({ allowDowngrade: true, boxes, manifestUrl, release }).job).toStrictEqual({
            allowDowngrade: true,
            kind: "upgrade",
            manifestUrl,
            releaseId: "hostd-v1_1_0",
        });
    });

    it("halts when the canary fails, and withdraws the intent from every box it did not upgrade", async () => {
        const withdrawn: string[][] = [];
        const result = await runHostdRollout(
            rollout([
                { boxId: "box_a", status: "online", versions: old },
                { boxId: "box_b", status: "online", versions: old },
                { boxId: "box_c", status: "online", versions: release.versions },
                { boxId: "box_d", status: "offline", versions: old },
            ]),
            {
                desires: desired,
                dispatch: () => Promise.resolve({ error: { code: "CHECKSUM", message: "bad" }, ok: false }),
                withdraw: (boxIds) => {
                    withdrawn.push(boxIds);

                    return Promise.resolve();
                },
            },
        );

        expect(result).toMatchObject({ failed: 1, halted: true, released: 0, remaining: 1, withdrawn: 3 });
        // box_c already runs the release: its intent is met, not withdrawn.
        expect(withdrawn).toStrictEqual([["box_a", "box_b", "box_d"]]);
    });

    // Organization A's online box fails its upgrade; every other box would succeed.
    const organizations = (operator: string[] = []) => {
        const dispatched: string[] = [];
        const withdrawn: string[][] = [];
        const planned = planHostdRollout({
            boxes: [
                { boxId: "box_a", organizationId: "org_a", status: "online", versions: old },
                { boxId: "box_a_away", organizationId: "org_a", status: "offline", versions: old },
                { boxId: "box_b", organizationId: "org_b", status: "online", versions: old },
                { boxId: "box_c", organizationId: "org_c", status: "online", versions: old },
                { boxId: "box_d_away", organizationId: "org_d", status: "offline", versions: old },
                { boxId: "box_op", organizationId: "org_op", status: "online", versions: old },
            ],
            manifestUrl,
            operatorOrganizationIds: new Set(operator),
            release,
        });
        const run = runHostdRollout(planned, {
            desires: desired,
            dispatch: (boxId) => {
                dispatched.push(boxId);

                return Promise.resolve(boxId === "box_a" ? { error: { code: "CHECKSUM", message: "bad" }, ok: false } : { ok: true });
            },
            withdraw: (boxIds) => {
                withdrawn.push(boxIds);

                return Promise.resolve();
            },
        });

        return { dispatched, planned, run, withdrawn };
    };

    it("counts a failed upgrade against its organization alone, and withdraws only that organization's intent", async () => {
        const { dispatched, planned, run, withdrawn } = organizations();

        // No operator organization is configured: the lowest box id leads, and gates only its own organization.
        expect(planned.batches[0]).toStrictEqual(["box_a"]);
        await expect(run).resolves.toStrictEqual({ failed: 1, halted: false, released: 3, remaining: 0, withdrawn: 2 });
        expect(dispatched.toSorted((a, b) => a.localeCompare(b))).toStrictEqual(["box_a", "box_b", "box_c", "box_op"]);
        expect(withdrawn).toStrictEqual([["box_a", "box_a_away"]]);
    });

    it("canaries an operator organization's box first, and halts every organization when it fails", async () => {
        const { dispatched, planned, run, withdrawn } = organizations(["org_a"]);

        expect(planned.batches[0]).toStrictEqual(["box_a"]);
        await expect(run).resolves.toMatchObject({ failed: 1, halted: true, released: 0, withdrawn: 6 });
        expect(dispatched).toStrictEqual(["box_a"]);
        expect(withdrawn).toStrictEqual([["box_a", "box_a_away", "box_b", "box_c", "box_d_away", "box_op"]]);
    });

    it("canaries an operator organization's box ahead of a lower box id", async () => {
        const { dispatched, planned, run } = organizations(["org_op"]);

        expect(planned.batches[0]).toStrictEqual(["box_op"]);
        await expect(run).resolves.toMatchObject({ failed: 1, halted: false, withdrawn: 2 });
        expect(dispatched[0]).toBe("box_op");
    });

    it("keeps other organizations' intent when a resumed run halts one organization", async () => {
        const records = memoryStore({
            boxes: [
                { _id: "box_a", desiredReleaseId: "hostd-v1_1_0", organizationId: "org_a", status: "online", versions: old },
                { _id: "box_b", desiredReleaseId: "hostd-v1_1_0", organizationId: "org_b", status: "online", versions: old },
                { _id: "box_c_away", desiredReleaseId: "hostd-v1_1_0", organizationId: "org_c", status: "offline", versions: old },
            ],
            hostdReleases: [{ _id: "rel_1", releaseId: "hostd-v1_1_0", versions: release.versions }],
        });
        const dispatched: string[] = [];

        await resumeHostdRollouts({
            database: records,
            dispatch: (boxId) => {
                dispatched.push(boxId);

                return Promise.resolve(boxId === "box_a" ? { error: { code: "CHECKSUM", message: "bad" }, ok: false } : { ok: true });
            },
            manifestUrlFor: () => manifestUrl,
            operatorOrganizationIds: new Set(),
        });

        expect(dispatched).toStrictEqual(["box_a", "box_b"]);
        expect(Object.fromEntries((records.tables["boxes"] ?? []).map((row) => [row["_id"], row["desiredReleaseId"] ?? null]))).toStrictEqual({
            box_a: null,
            box_b: "hostd-v1_1_0",
            box_c_away: "hostd-v1_1_0",
        });
    });

    it("withdraws every organization's intent when a resumed run's operator canary fails", async () => {
        const records = memoryStore({
            boxes: [
                { _id: "box_a", desiredReleaseId: "hostd-v1_1_0", organizationId: "org_a", status: "online", versions: old },
                { _id: "box_b", desiredReleaseId: "hostd-v1_1_0", organizationId: "org_b", status: "online", versions: old },
                { _id: "box_op", desiredReleaseId: "hostd-v1_1_0", organizationId: "org_op", status: "online", versions: old },
            ],
            hostdReleases: [{ _id: "rel_1", releaseId: "hostd-v1_1_0", versions: release.versions }],
        });
        const dispatched: string[] = [];

        await resumeHostdRollouts({
            database: records,
            dispatch: (boxId) => {
                dispatched.push(boxId);

                return Promise.resolve({ error: { code: "CHECKSUM", message: "bad" }, ok: false });
            },
            manifestUrlFor: () => manifestUrl,
            operatorOrganizationIds: new Set(["org_op"]),
        });

        expect(dispatched).toStrictEqual(["box_op"]);
        expect((records.tables["boxes"] ?? []).map((row) => row["desiredReleaseId"] ?? null)).toStrictEqual([null, null, null]);
    });

    it("resumes every desired release from the store, skipping boxes already on it, and withdraws on a halt", async () => {
        const records = memoryStore({
            boxes: [
                { _id: "box_done", desiredReleaseId: "hostd-v1_1_0", status: "online", versions: release.versions },
                { _id: "box_todo", desiredReleaseId: "hostd-v1_1_0", status: "online", versions: old },
                { _id: "box_away", desiredReleaseId: "hostd-v1_1_0", status: "offline", versions: old },
                { _id: "box_revoked", desiredReleaseId: "hostd-v1_1_0", status: "revoked", versions: old },
                { _id: "box_revoked_overtaken", desiredReleaseId: "hostd-v1_1_0", revokedAt: 1, status: "online", versions: old },
                { _id: "box_free", status: "online", versions: old },
                { _id: "box_lost", desiredReleaseId: "hostd-gone", status: "online", versions: old },
            ],
            hostdReleases: [{ _id: "rel_1", releaseId: "hostd-v1_1_0", versions: release.versions }],
        });
        const dispatched: string[] = [];
        const results = await resumeHostdRollouts({
            database: records,
            dispatch: (boxId, job) => {
                dispatched.push(`${boxId} ${job.manifestUrl}`);

                return Promise.resolve({ error: { code: "CHECKSUM", message: "bad" }, ok: false });
            },
            manifestUrlFor: (releaseId) => `https://cloud.test/m/${releaseId}`,
            operatorOrganizationIds: new Set(),
        });

        expect(dispatched).toStrictEqual(["box_todo https://cloud.test/m/hostd-v1_1_0"]);
        expect(results).toStrictEqual({ "hostd-v1_1_0": { failed: 1, halted: true, released: 0, remaining: 0, withdrawn: 2 } });
        expect(Object.fromEntries((records.tables["boxes"] ?? []).map((row) => [row["_id"], row["desiredReleaseId"] ?? null]))).toStrictEqual({
            box_away: null,
            box_done: "hostd-v1_1_0",
            box_free: null,
            box_lost: "hostd-gone",
            box_revoked: "hostd-v1_1_0",
            box_revoked_overtaken: "hostd-v1_1_0",
            box_todo: null,
        });
    });

    it("carries a rollback on from the store with allowDowngrade, apart from boxes rolled forward onto the same release", async () => {
        const newer = { caddy: "v2.11.6", celld: "v0.8.0", hostd: "1.2.0" };
        const records = memoryStore({
            boxes: [
                { _id: "box_back", allowDowngrade: true, desiredReleaseId: "hostd-v1_1_0", status: "online", versions: newer },
                { _id: "box_fwd", allowDowngrade: false, desiredReleaseId: "hostd-v1_1_0", status: "online", versions: old },
            ],
            hostdReleases: [{ _id: "rel_1", releaseId: "hostd-v1_1_0", versions: release.versions }],
        });
        const jobs: Record<string, unknown> = {};
        const results = await resumeHostdRollouts({
            database: records,
            dispatch: (boxId, job) => {
                jobs[boxId] = job;

                return Promise.resolve({ ok: true });
            },
            manifestUrlFor: () => manifestUrl,
            operatorOrganizationIds: new Set(),
        });

        expect(jobs).toStrictEqual({
            box_back: { allowDowngrade: true, kind: "upgrade", manifestUrl, releaseId: "hostd-v1_1_0" },
            box_fwd: { kind: "upgrade", manifestUrl, releaseId: "hostd-v1_1_0" },
        });
        expect(Object.keys(results).toSorted((a, b) => a.localeCompare(b))).toStrictEqual(["hostd-v1_1_0", "hostd-v1_1_0 (rollback)"]);
    });

    it("sends no upgrade to a box a newer rollout re-pointed while the run waited on an earlier batch", async () => {
        const records = memoryStore({
            boxes: [
                { _id: "box_a", desiredReleaseId: "hostd-v1_1_0", status: "online", versions: old },
                { _id: "box_b", desiredReleaseId: "hostd-v1_1_0", status: "online", versions: old },
            ],
        });
        const planned = rollout([
            { boxId: "box_a", status: "online", versions: old },
            { boxId: "box_b", status: "online", versions: old },
        ]);
        const dispatched: string[] = [];
        const result = await runHostdRollout(planned, {
            desires: desiresRelease(records, planned.job),
            dispatch: async (boxId) => {
                dispatched.push(boxId);
                // The canary's upgrade is in flight when an operator rolls box_b back onto another release.
                await records.patch("boxes", "box_b", { allowDowngrade: true, desiredReleaseId: "hostd-v1_0_0" });

                return { ok: true };
            },
            withdraw: noWithdraw,
        });

        expect(dispatched).toStrictEqual(["box_a"]);
        expect(result).toMatchObject({ halted: false });
    });

    it("withdraws a halted rollback's flag with its intent", async () => {
        const records = memoryStore({ boxes: [{ _id: "box_1", allowDowngrade: true, desiredReleaseId: "hostd-v1_1_0", status: "offline" }] });

        await withdrawDesiredRelease(records, { allowDowngrade: true, kind: "upgrade", manifestUrl: "https://cloud.test/m", releaseId: "hostd-v1_1_0" })([
            "box_1",
        ]);

        expect(records.tables["boxes"]?.[0]).toMatchObject({ allowDowngrade: false, desiredReleaseId: null });
    });

    it("leaves a rollback onto the same release alone when a rollout halts", async () => {
        const records = memoryStore({ boxes: [{ _id: "box_1", allowDowngrade: true, desiredReleaseId: "hostd-v1_1_0", status: "offline" }] });

        await withdrawDesiredRelease(records, { kind: "upgrade", manifestUrl: "https://cloud.test/m", releaseId: "hostd-v1_1_0" })(["box_1"]);

        expect(records.tables["boxes"]?.[0]).toMatchObject({ allowDowngrade: true, desiredReleaseId: "hostd-v1_1_0" });
    });

    it("keeps a rollout started after the halted run last read the box", async () => {
        const records = memoryStore({ boxes: [{ _id: "box_1", desiredReleaseId: "hostd-v1_1_0", status: "offline" }] });
        const { get, patchIf } = records;
        let rolledBack = false;
        // An operator rolls the box back once the halted run has started on it: after its first read
        // returns, or just before its first write lands.
        const rollBack = async (): Promise<void> => {
            if (!rolledBack) {
                rolledBack = true;
                await records.patch("boxes", "box_1", { allowDowngrade: true, desiredReleaseId: "hostd-v1_0_0" });
            }
        };

        records.get = async (table, id) => {
            const row = (await get(table, id)) as null | Record<string, unknown>;
            // The row as read: the rollback below mutates the stored object in place.
            const snapshot = row === null ? null : { ...row };

            await rollBack();

            return snapshot;
        };
        records.patchIf = async (table, id, args) => {
            await rollBack();

            return patchIf(table, id, args);
        };

        await withdrawDesiredRelease(records, { kind: "upgrade", manifestUrl: "https://cloud.test/m", releaseId: "hostd-v1_1_0" })(["box_1"]);

        expect(records.tables["boxes"]?.[0]).toMatchObject({ allowDowngrade: true, desiredReleaseId: "hostd-v1_0_0" });
    });

    it("points boxes at a stored release, never a revoked one", async () => {
        const { ctx, ops } = makeCtx({
            boxes: [
                boxRow({ publicKey: "" } as never, { _id: "box_1", status: "online" }),
                boxRow({ publicKey: "" } as never, { _id: "box_2", status: "revoked" }),
            ],
            hostdReleases: [{ _id: "rel_1", releaseId: "hostd-v1_1_0" }],
        });

        await expect(setDesiredRelease.handler(ctx, { releaseId: "hostd-v1_1_0" })).resolves.toStrictEqual({
            boxes: [{ boxId: "box_1", organizationId: "org_1", status: "online" }],
            held: [],
        });
        // A normal rollout clears a rollback's flag and audits nothing.
        expect(ops).toStrictEqual([{ id: "box_1", kind: "patch", patch: { allowDowngrade: false, desiredReleaseId: "hostd-v1_1_0" } }]);
        await expect(setDesiredRelease.handler(ctx, { releaseId: "nope" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    });

    it.each([
        ["1.2.0", "1.10.0", -1],
        ["v1.2.0", "1.2.0", 0],
        ["1.2.0-rc.1", "1.2.0", -1],
        ["1.2.0-rc.2", "1.2.0-rc.10", -1],
        ["1.2.0-alpha", "1.2.0-1", 1],
        ["1.2.0-rc", "1.2.0-rc.1", -1],
        ["1.2.0+build.5", "1.2.0", 0],
        ["01.2.0", "1.2.0", undefined],
        ["nightly", "1.2.0", undefined],
    ])("orders hostd %s against %s as lunora-hostd does", (left, right, order) => {
        expect(compareHostdVersions(left, right)).toBe(order);
    });

    it("refuses to point a box at an older release unless the rollout is a rollback", async () => {
        const running = { caddy: "2.8.4", celld: "0.6.0", hostd: "1.2.0" };
        const older = { caddy: "2.8.4", celld: "0.6.0", hostd: "1.1.0" };
        const world = () =>
            makeCtx({
                boxes: [boxRow({ publicKey: "" } as never, { _id: "box_1", slug: "bslug000001", status: "online", versions: running })],
                hostdReleases: [{ _id: "rel_1", releaseId: "hostd-v1_1_0", versions: older }],
            });
        const plain = world();

        await expect(setDesiredRelease.handler(plain.ctx, { releaseId: "hostd-v1_1_0" })).rejects.toMatchObject({ code: "CONFLICT" });
        expect(plain.ops).toStrictEqual([]);

        const rollback = world();

        await expect(setDesiredRelease.handler(rollback.ctx, { allowDowngrade: true, releaseId: "hostd-v1_1_0" })).resolves.toMatchObject({
            boxes: [{ boxId: "box_1" }],
            held: [],
        });
    });

    const mixedFleet = () =>
        makeCtx({
            boxes: [
                boxRow({ publicKey: "" } as never, {
                    _id: "box_new",
                    organizationId: "org_1",
                    slug: "bslug000001",
                    status: "online",
                    versions: { ...old, hostd: "9999.0.0" },
                }),
                boxRow({ publicKey: "" } as never, {
                    _id: "box_odd",
                    organizationId: "org_2",
                    slug: "bslug000002",
                    status: "online",
                    versions: { ...old, hostd: "nightly" },
                }),
                boxRow({ publicKey: "" } as never, { _id: "box_old", organizationId: "org_3", slug: "bslug000003", status: "online", versions: old }),
            ],
            hostdReleases: [{ _id: "rel_1", releaseId: "hostd-v1_1_0", versions: release.versions }],
        });

    it("holds back a box reporting a newer or unordered hostd on a fleet-wide rollout, and points every other box", async () => {
        const { ctx, ops } = mixedFleet();

        await expect(setDesiredRelease.handler(ctx, { releaseId: "hostd-v1_1_0" })).resolves.toStrictEqual({
            boxes: [{ boxId: "box_old", organizationId: "org_3", status: "online", versions: old }],
            held: [
                { boxId: "box_new", hostd: "9999.0.0", slug: "bslug000001" },
                { boxId: "box_odd", hostd: "nightly", slug: "bslug000002" },
            ],
        });
        expect(ops).toStrictEqual([{ id: "box_old", kind: "patch", patch: { allowDowngrade: false, desiredReleaseId: "hostd-v1_1_0" } }]);
    });

    it("still refuses a rollout naming a box that reports a newer hostd", async () => {
        const { ctx, ops } = mixedFleet();

        await expect(setDesiredRelease.handler(ctx, { boxIds: ["box_new", "box_old"] as never, releaseId: "hostd-v1_1_0" })).rejects.toMatchObject({
            code: "CONFLICT",
        });
        expect(ops).toStrictEqual([]);
    });

    it("refuses a release whose hostd version cannot be ordered against a box's", async () => {
        const { ctx } = makeCtx({
            boxes: [boxRow({ publicKey: "" } as never, { _id: "box_1", status: "online", versions: { caddy: "2.8.4", celld: "0.6.0", hostd: "1.2.0" } })],
            hostdReleases: [{ _id: "rel_1", releaseId: "hostd-nightly", versions: { caddy: "2.8.4", celld: "0.6.0", hostd: "nightly" } }],
        });

        await expect(setDesiredRelease.handler(ctx, { releaseId: "hostd-nightly" })).rejects.toMatchObject({ code: "CONFLICT" });
    });

    it("marks a rollback on each box it points, and audits it in the box's organization", async () => {
        const { ctx, ops } = makeCtx({
            boxes: [
                boxRow({ publicKey: "" } as never, { _id: "box_1", organizationId: "org_1", slug: "bslug000001", status: "online" }),
                boxRow({ publicKey: "" } as never, { _id: "box_2", organizationId: "org_2", slug: "bslug000002", status: "offline" }),
            ],
            hostdReleases: [{ _id: "rel_1", releaseId: "hostd-v1_1_0" }],
        });

        await setDesiredRelease.handler(ctx, { allowDowngrade: true, releaseId: "hostd-v1_1_0" });

        expect(ops.filter((op) => op.kind === "patch")).toStrictEqual([
            { id: "box_1", kind: "patch", patch: { allowDowngrade: true, desiredReleaseId: "hostd-v1_1_0" } },
            { id: "box_2", kind: "patch", patch: { allowDowngrade: true, desiredReleaseId: "hostd-v1_1_0" } },
        ]);
        expect(ops.filter((op) => op.kind === "insert")).toStrictEqual([
            {
                document: expect.objectContaining({
                    action: "box.rollback",
                    actorUserId: "system:admin-token",
                    organizationId: "org_1",
                    target: "bslug000001 → hostd-v1_1_0",
                }) as unknown,
                kind: "insert",
                table: "auditLog",
            },
            {
                document: expect.objectContaining({ action: "box.rollback", organizationId: "org_2", target: "bslug000002 → hostd-v1_1_0" }) as unknown,
                kind: "insert",
                table: "auditLog",
            },
        ]);
    });

    it("hands a reconnecting box the upgrade it missed", async () => {
        const key = await boxKey();
        const { envelope } = signedRelease();
        const records = memoryStore({
            boxes: [boxRow(key, { desiredReleaseId: "hostd-v1_1_0" })],
            hostdReleases: [{ _id: "rel_1", envelope: JSON.stringify(envelope), releaseId: "hostd-v1_1_0", versions: versionsOf(envelope) }],
            projects: [],
        });
        const state = fakeState();
        const socket = await handshake(new TestBoxSession(state, records, { LUNORA_ORIGIN_URL: "https://cloud.test/" }), state, key, "box_1");

        expect(socket.received().at(-1)).toStrictEqual({
            job: { kind: "upgrade", manifestUrl: "https://cloud.test/v1/hostd/releases/hostd-v1_1_0/manifest", releaseId: "hostd-v1_1_0" },
            jobId: expect.any(String) as unknown,
            type: "job",
        });
        expect(versionKey(versionsOf(envelope))).toBe("hostd 1.1.0 / celld v0.7.0 / caddy v2.11.6");
    });

    it("sends no upgrade to a box revoked while its release was looked up", async () => {
        const key = await boxKey();
        const { envelope } = signedRelease();
        const records = memoryStore({
            boxes: [boxRow(key, { desiredReleaseId: "hostd-v1_1_0" })],
            hostdReleases: [{ _id: "rel_1", envelope: JSON.stringify(envelope), releaseId: "hostd-v1_1_0", versions: versionsOf(envelope) }],
            projects: [],
        });
        const { findMany } = records;

        // The revoke lands in D1 while the session waits on the release row; its `close` has not reached the session yet.
        Object.assign(records, {
            findMany: async (table: string, options: Parameters<typeof findMany>[1]): ReturnType<typeof findMany> => {
                const result = await findMany(table, options);

                if (table === "hostdReleases") {
                    await records.patch("boxes", "box_1", { revokedAt: 1, status: "revoked" });
                }

                return result;
            },
        });

        const state = fakeState();
        const socket = await handshake(new TestBoxSession(state, records, { LUNORA_ORIGIN_URL: "https://cloud.test/" }), state, key, "box_1");

        expect(socket.received().some((frame) => frame.type === "job")).toBe(false);
    });

    it("hands a reconnecting box a rollback it missed with allowDowngrade", async () => {
        const key = await boxKey();
        const { envelope } = signedRelease();
        const records = memoryStore({
            boxes: [boxRow(key, { allowDowngrade: true, desiredReleaseId: "hostd-v1_1_0" })],
            hostdReleases: [{ _id: "rel_1", envelope: JSON.stringify(envelope), releaseId: "hostd-v1_1_0", versions: versionsOf(envelope) }],
            projects: [],
        });
        const state = fakeState();
        const socket = await handshake(new TestBoxSession(state, records, { LUNORA_ORIGIN_URL: "https://cloud.test/" }), state, key, "box_1", {
            hello: { versions: { caddy: "v2.11.6", celld: "v0.8.0", hostd: "1.2.0" } },
        });

        expect(socket.received().at(-1)).toMatchObject({ job: { allowDowngrade: true, kind: "upgrade", releaseId: "hostd-v1_1_0" }, type: "job" });
    });
});

/** A D1 binding over raw rows: each statement is answered with the rows whose `id` it binds. */
const d1Over = (rows: () => Record<string, unknown>[]) => {
    const statement = (...parameters: unknown[]) => {
        return {
            all: () => Promise.resolve({ results: rows().filter((row) => parameters.includes(row["id"])) }),
            run: () => Promise.resolve({}),
        };
    };

    return {
        prepare: () => {
            return { bind: statement };
        },
    };
};

describe("the rollout route, POST /v1/hostd/rollout", () => {
    const release = { channel: "stable", createdAt: 1, keyId: "k", releaseId: "hostd-v1_1_0", versions: { caddy: "v2", celld: "v0.7.0", hostd: "1.1.0" } };
    const old = { caddy: "v2", celld: "v0.6.0", hostd: "1.0.0" };
    const DEFAULT_BOXES = [
        { boxId: "box_a", status: "online", versions: old },
        { boxId: "box_b", status: "online", versions: old },
        { boxId: "box_c", status: "offline", versions: old },
    ];

    const environmentWith = (
        scheduled: Promise<unknown>[],
        dispatched: string[],
        boxes: unknown[] = DEFAULT_BOXES,
        seen?: { jobs: unknown[]; mutations: unknown[] },
    ): Record<string, unknown> & RouterEnv => {
        // The rows `setDesiredRelease` leaves, as the D1 binding answers them: the run re-reads each box's intent.
        let intents: Record<string, unknown>[] = [];

        return {
            __executionCtx: {
                waitUntil: (promise: Promise<unknown>) => {
                    scheduled.push(promise);
                },
            },
            __lunoraCtx: {
                runAction: () => Promise.reject(new Error("unused")),
                runMutation: <R>(_reference: unknown, args: unknown) => {
                    seen?.mutations.push(args);
                    const { allowDowngrade, releaseId } = args as { allowDowngrade: boolean; releaseId: string };

                    intents = (boxes as { boxId: string }[]).map(({ boxId }) => {
                        return { allowDowngrade: allowDowngrade ? 1 : 0, desiredReleaseId: releaseId, id: boxId };
                    });

                    return Promise.resolve({ boxes, held: [] } as R);
                },
                runQuery: <R>() => Promise.resolve(release as R),
            },
            BOX_SESSION: fakeSessionNamespace((boxId) => {
                return {
                    dispatch: (job) => {
                        dispatched.push(`${boxId} ${job.kind}`);
                        seen?.jobs.push(job);

                        return Promise.resolve({ ok: true });
                    },
                };
            }),
            DB: d1Over(() => intents),
            LUNORA_ADMIN_TOKEN: "admin",
            LUNORA_ORIGIN_URL: "https://cloud.test",
        };
    };

    const rolloutRequest = (body: unknown): Request =>
        new Request("https://cloud.test/v1/hostd/rollout", { body: JSON.stringify(body), headers: { authorization: "Bearer admin" }, method: "POST" });

    it("answers 202 with the planned batches and runs them after the response", async () => {
        const scheduled: Promise<unknown>[] = [];
        const dispatched: string[] = [];
        const response = await handleHostdRolloutRoute(rolloutRequest({ releaseId: "hostd-v1_1_0" }), environmentWith(scheduled, dispatched));

        expect(response.status).toBe(202);
        await expect(response.json()).resolves.toStrictEqual({
            allowDowngrade: false,
            batches: [["box_a"], ["box_b"]],
            deferred: 1,
            held: [],
            releaseId: "hostd-v1_1_0",
            skipped: 0,
            started: true,
        });
        expect(scheduled).toHaveLength(1);

        await Promise.all(scheduled);

        expect(dispatched).toStrictEqual(["box_a upgrade", "box_b upgrade"]);
    });

    it("schedules nothing when no box is online to upgrade — the reconnects and the hourly sweep carry it", async () => {
        const scheduled: Promise<unknown>[] = [];
        const response = await handleHostdRolloutRoute(
            rolloutRequest({ batchSize: 5, boxIds: ["box_c"], releaseId: "hostd-v1_1_0" }),
            environmentWith(scheduled, [], [{ boxId: "box_c", status: "offline", versions: old }]),
        );

        expect(response.status).toBe(202);
        await expect(response.json()).resolves.toMatchObject({ batches: [], deferred: 1, started: false });
        expect(scheduled).toHaveLength(0);
    });

    it("rolls back only when asked: allowDowngrade reaches the intent and every upgrade job", async () => {
        const scheduled: Promise<unknown>[] = [];
        const seen = { jobs: [] as unknown[], mutations: [] as unknown[] };
        const response = await handleHostdRolloutRoute(
            rolloutRequest({ allowDowngrade: true, releaseId: "hostd-v1_1_0" }),
            environmentWith(scheduled, [], DEFAULT_BOXES, seen),
        );

        await expect(response.json()).resolves.toMatchObject({ allowDowngrade: true, started: true });

        await Promise.all(scheduled);

        expect(seen.mutations).toStrictEqual([{ allowDowngrade: true, releaseId: "hostd-v1_1_0" }]);
        expect(seen.jobs).toHaveLength(2);
        expect(seen.jobs).toStrictEqual(seen.jobs.map(() => expect.objectContaining({ allowDowngrade: true, kind: "upgrade" }) as unknown));

        const normal = { jobs: [] as unknown[], mutations: [] as unknown[] };
        const forward: Promise<unknown>[] = [];

        await handleHostdRolloutRoute(rolloutRequest({ releaseId: "hostd-v1_1_0" }), environmentWith(forward, [], DEFAULT_BOXES, normal));
        await Promise.all(forward);

        expect(normal.mutations).toStrictEqual([{ allowDowngrade: false, releaseId: "hostd-v1_1_0" }]);
        expect(normal.jobs.filter((job) => Object.hasOwn(job as object, "allowDowngrade"))).toStrictEqual([]);
    });

    it("canaries a box of an operator organization named in LUNORA_OPERATOR_ORGANIZATION_IDS", async () => {
        const boxes = [
            { boxId: "box_a", organizationId: "org_tenant", status: "online", versions: old },
            { boxId: "box_z", organizationId: "org_op", status: "online", versions: old },
        ];
        const plain = await handleHostdRolloutRoute(rolloutRequest({ releaseId: "hostd-v1_1_0" }), environmentWith([], [], boxes));
        const operated = await handleHostdRolloutRoute(rolloutRequest({ releaseId: "hostd-v1_1_0" }), {
            ...environmentWith([], [], boxes),
            LUNORA_OPERATOR_ORGANIZATION_IDS: "org_other, org_op",
        });

        await expect(plain.json()).resolves.toMatchObject({ batches: [["box_a"], ["box_z"]] });
        await expect(operated.json()).resolves.toMatchObject({ batches: [["box_z"], ["box_a"]] });
    });

    it("refuses an allowDowngrade that is not a boolean", async () => {
        const seen = { jobs: [] as unknown[], mutations: [] as unknown[] };
        const response = await handleHostdRolloutRoute(
            rolloutRequest({ allowDowngrade: "yes", releaseId: "hostd-v1_1_0" }),
            environmentWith([], [], DEFAULT_BOXES, seen),
        );

        expect(response.status).toBe(400);
        expect(seen.mutations).toStrictEqual([]);
    });

    it("refuses without the admin token, and without the box bindings", async () => {
        const environment = environmentWith([], []);

        // The admin-token gate is the router's admin table, so the unauthenticated half goes through it.
        await expect(createDeployRouter().fetch(new Request("https://cloud.test/v1/hostd/rollout", { method: "POST" }), environment)).resolves.toMatchObject({
            status: 401,
        });
        await expect(handleHostdRolloutRoute(rolloutRequest({ releaseId: "x" }), { ...environment, DB: undefined })).resolves.toMatchObject({ status: 503 });
    });
});

describe("outdated boxes", () => {
    it("flags a box whose celld is not the newest stable release's", async () => {
        const key = await boxKey();
        const { ctx } = makeCtx({
            boxes: [
                boxRow(key, { _id: "box_old", versions: { caddy: "v2", celld: "v0.6.0", hostd: "1.0.0" } }),
                boxRow(key, { _id: "box_new", versions: { caddy: "v2", celld: "v0.7.0", hostd: "1.1.0" } }),
                boxRow(key, { _id: "box_unknown" }),
            ],
            hostdReleases: [
                { _id: "r1", channel: null, createdAt: 1, releaseId: "a", versions: { caddy: "v2", celld: "v0.6.0", hostd: "1.0.0" } },
                { _id: "r2", channel: "stable", createdAt: 2, releaseId: "b", versions: { caddy: "v2", celld: "v0.7.0", hostd: "1.1.0" } },
                { _id: "r3", channel: "canary", createdAt: 3, releaseId: "c", versions: { caddy: "v2", celld: "v0.8.0", hostd: "1.2.0" } },
            ],
            members: [owner("org_1")],
        });

        const boxes = await list.handler(ctx, { organizationId: "org_1" as never });

        expect(Object.fromEntries(boxes.map((box) => [box._id, box.outdated]))).toStrictEqual({ box_new: false, box_old: true, box_unknown: false });
    });
});
