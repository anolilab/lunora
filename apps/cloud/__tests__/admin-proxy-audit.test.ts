import { afterEach, describe, expect, it, vi } from "vitest";

import { recordAdminRequest } from "../lunora/audit-log";
import { adminTarget } from "../lunora/deployments";
import { createDeployRouter } from "../src/deploy/router";
import type { Row } from "./_helpers/fake-ctx";
import { makeCtx } from "./_helpers/fake-ctx";

/**
 * `POST /v1/admin` end to end: the route's internal calls run the real handlers
 * on the fake store, so the role checks in `deployments.adminTarget` and the
 * audit write are the ones production runs. The tenant is a stubbed `fetch`.
 */

type Handler = { handler: (ctx: unknown, args: Record<string, unknown>) => Promise<unknown> };

const MODULES: Record<string, Record<string, unknown>> = { audit_log: { recordAdminRequest }, deployments: { adminTarget } };

const bridge = (ctx: unknown) => {
    const run = async (reference: unknown, args: Record<string, unknown> = {}): Promise<unknown> => {
        const [module, name] = (reference as { __lunoraRef: string }).__lunoraRef.split(":");
        const target = MODULES[module ?? ""]?.[name ?? ""] as Handler | undefined;

        if (!target) {
            throw new Error(`no handler for ${module ?? ""}:${name ?? ""}`);
        }

        return target.handler(ctx, args);
    };

    return { runAction: run, runMutation: run, runQuery: run };
};

const seed = (role: string): Record<string, Row[]> => {
    return {
        auditLog: [],
        deployments: [
            {
                _id: "dep_1",
                adminToken: "tenant-admin-token",
                createdAt: 1,
                kind: "production",
                organizationId: "org_1",
                projectId: "proj_1",
                scriptName: "acme",
                status: "live",
                updatedAt: 1,
                url: "https://acme.lunora.run",
            },
        ],
        members: [{ _id: "mem_1", organizationId: "org_1", role, userId: "usr_1" }],
        organizations: [{ _id: "org_1", name: "acme" }],
        projects: [{ _id: "proj_1", name: "acme", organizationId: "org_1", slug: "acme" }],
    };
};

const adminRequest = (method: string, path: string): Request =>
    new Request("https://lunora.cloud/v1/admin", {
        body: JSON.stringify({ deploymentId: "dep_1", method, organizationId: "org_1", path }),
        headers: { "cf-connecting-ip": "198.51.100.7", "content-type": "application/json" },
        method: "POST",
    });

const stubTenant = () => {
    const tenant = vi.fn<typeof fetch>(() => Promise.resolve(Response.json({ functions: [] })));

    vi.stubGlobal("fetch", tenant);

    return tenant;
};

const send = async (role: string, method: string, path: string) => {
    const { ctx, ops } = makeCtx(seed(role));
    const tenant = stubTenant();
    const response = await createDeployRouter().fetch(adminRequest(method, path), { __lunoraCtx: bridge(ctx) });
    const audited = ops.flatMap((op) =>
        op.kind === "insert" && op.table === "auditLog" ? [{ action: op.document["action"], actor: op.document["actorUserId"] }] : [],
    );

    return { audited, response, tenant };
};

describe("the /v1/admin audit row", () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it.each(["owner", "admin"])("forwards and audits an %s's admin read", async (role) => {
        const { audited, response, tenant } = await send(role, "GET", "functions");

        expect(response.status).toBe(200);
        expect(tenant).toHaveBeenCalledTimes(1);
        expect(audited).toStrictEqual([{ action: "admin.functions", actor: "usr_1" }]);
    });

    it("forwards and audits a member's allowlisted read", async () => {
        const { audited, response, tenant } = await send("member", "GET", "functions");

        expect(response.status).toBe(200);
        expect(tenant).toHaveBeenCalledTimes(1);
        expect(audited).toStrictEqual([{ action: "admin.functions", actor: "usr_1" }]);
    });

    it.each([
        ["member", "POST", "functions"],
        ["member", "GET", "export"],
        ["viewer", "GET", "functions"],
    ])("refuses a %s's %s %s without contacting the tenant or writing an audit row", async (role, method, path) => {
        const { audited, response, tenant } = await send(role, method, path);

        expect(response.status).toBe(403);
        expect(tenant).not.toHaveBeenCalled();
        expect(audited).toStrictEqual([]);
    });

    it("audits an owner's write on the longest admin path the proxy accepts", async () => {
        const path = `functions/${"a".repeat(190)}`;
        const { audited, response, tenant } = await send("owner", "POST", path);

        expect(response.status).toBe(200);
        expect(tenant).toHaveBeenCalledTimes(1);
        expect(audited).toStrictEqual([{ action: `admin.${path}`, actor: "usr_1" }]);
    });
});

describe("audit_log.recordAdminRequest", () => {
    const call = async (role: string, method: string, path: string) => {
        const { ctx, ops } = makeCtx(seed(role));
        const result = recordAdminRequest.handler(ctx, { method, organizationId: "org_1", path } as never);
        const inserted = (): number => ops.filter((op) => op.kind === "insert" && op.table === "auditLog").length;

        return { inserted, result };
    };

    it.each([
        ["owner", "POST", "functions"],
        ["admin", "GET", "export"],
        ["member", "GET", "functions"],
    ])("records a %s's %s %s", async (role, method, path) => {
        const { inserted, result } = await call(role, method, path);

        await expect(result).resolves.toBeDefined();
        expect(inserted()).toBe(1);
    });

    it.each([
        ["member", "POST", "functions"],
        ["member", "GET", "export"],
        ["viewer", "GET", "functions"],
    ])("refuses a %s's %s %s and records nothing", async (role, method, path) => {
        const { inserted, result } = await call(role, method, path);

        await expect(result).rejects.toMatchObject({ code: "FORBIDDEN" });
        expect(inserted()).toBe(0);
    });
});
