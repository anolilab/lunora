import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { isReservedReleaseAlias } from "@lunora/config/celld-names";
import type { ParseError } from "jsonc-parser";
import { parse } from "jsonc-parser";
import { describe, expect, it } from "vitest";

import { claimAlias } from "../lunora/deployment-aliases";
import { create as createDeployment } from "../lunora/deployments";
import { create as createProject } from "../lunora/projects";
import { productionAliasCandidates } from "../src/deploy/production-alias";
import type { Row } from "./_helpers/fake-ctx";
import { makeCtx, owner } from "./_helpers/fake-ctx";

/**
 * An alias is also the hostname `{alias}.{LUNORA_APP_DOMAIN}`, and the platform
 * serves its own names under that apex (the box zone, the staging cell). No
 * project may claim one of the reserved labels; one claimed before the label
 * was reserved keeps deploying, and nobody can take it once it is released.
 */

const org = "org_1" as never;

const projectWorld = (aliasOwnership: Row[] = []): Record<string, Row[]> => {
    return { aliasOwnership, deployments: [], members: [owner("org_1")], payment_subscriptions: [], projects: [] };
};

const createdAlias = async (slug: string): Promise<unknown> => {
    const { ctx, ops } = makeCtx(projectWorld());

    await createProject.handler(ctx, { name: slug, organizationId: org, slug });

    const patch = ops.find((op) => op.kind === "patch" && op.id === "projects_new");

    return patch?.kind === "patch" ? patch.patch["productionAlias"] : undefined;
};

const deployAs = async (scriptName: string, aliasOwnership: Row[] = []): Promise<unknown> => {
    const { ctx } = makeCtx({
        aliasOwnership,
        deployments: [],
        halts: [],
        members: [owner("org_1")],
        organizations: [{ _id: "org_1" }],
        projects: [{ _id: "proj_1", organizationId: "org_1", productionAlias: "acme-shop", slug: "acme-shop" }],
    });

    return await createDeployment.handler(ctx, { kind: "production", organizationId: "org_1", projectId: "proj_1", scriptName } as never);
};

describe("projects.create with a reserved slug", () => {
    it("takes an ordinary slug as the production alias", async () => {
        await expect(createdAlias("acme-shop")).resolves.toBe("acme-shop");
    });

    it.each(["boxes", "staging", "www"])("gives slug %s its organization-scoped alias instead", async (slug) => {
        await expect(createdAlias(slug)).resolves.toBe(`${slug}-org1`);
    });

    it("leaves the fallback alias of a slug with no usable character claimable", () => {
        expect(productionAliasCandidates("---", "org_1")[0]).toBe("app");
        expect(isReservedReleaseAlias("app")).toBe(false);
    });
});

describe("deployments.create onto a reserved alias", () => {
    it("records a release on an ordinary alias", async () => {
        await expect(deployAs("acme-shop")).resolves.toBeDefined();
    });

    it("names the project's own production alias to deploy as instead", async () => {
        await expect(deployAs("docs")).rejects.toMatchObject({
            code: "BAD_REQUEST",
            message: expect.stringContaining('this project\'s production alias is "acme-shop" — deploy as it: lunora cloud deploy --name acme-shop') as unknown,
        });
    });

    it.each(["boxes", "staging", "www"])("refuses alias %s and says it is reserved", async (alias) => {
        await expect(deployAs(alias)).rejects.toMatchObject({
            code: "BAD_REQUEST",
            message: expect.stringContaining(`deployment alias "${alias}" is reserved`) as unknown,
        });
    });
});

describe("a reserved alias claimed before it was reserved", () => {
    const claimed: Row = { _id: "ao_1", alias: "www", organizationId: "org_1", projectId: "proj_1" };

    it("still deploys for the project that holds it", async () => {
        const { ctx, ops } = makeCtx({ aliasOwnership: [claimed], deployments: [] });

        await expect(claimAlias(ctx as never, "www", org, "proj_1" as never)).resolves.toBeUndefined();
        expect(ops.filter((op) => op.kind === "insert")).toStrictEqual([]);
    });

    it("stays refused to another project while held", async () => {
        const { ctx } = makeCtx({ aliasOwnership: [claimed], deployments: [] });

        await expect(claimAlias(ctx as never, "www", org, "proj_2" as never)).rejects.toMatchObject({ code: "FORBIDDEN" });
    });

    it("cannot be claimed again by anyone once released", async () => {
        const { ctx, ops } = makeCtx({ aliasOwnership: [], deployments: [] });

        await expect(claimAlias(ctx as never, "www", org, "proj_1" as never)).rejects.toMatchObject({ code: "BAD_REQUEST" });
        expect(ops.filter((op) => op.kind === "insert")).toStrictEqual([]);
    });
});

interface WranglerConfig {
    env?: Record<string, { vars?: Partial<Record<string, string>> }>;
    vars?: Partial<Record<string, string>>;
}

const readVars = (file: string): Partial<Record<string, string>>[] => {
    const errors: ParseError[] = [];
    const config = parse(readFileSync(fileURLToPath(new URL(`../${file}`, import.meta.url)), "utf8"), errors, {
        allowTrailingComma: true,
    }) as WranglerConfig;

    expect(errors).toStrictEqual([]);

    return [config.vars ?? {}, ...Object.values(config.env ?? {}).map((environment) => environment.vars ?? {})];
};

describe("the platform's own hostnames", () => {
    it("reserves every label the deploy configs put directly under a tenant apex", () => {
        const vars = [...readVars("wrangler.jsonc"), ...readVars("dispatcher.wrangler.jsonc")];
        const apexes = new Set(vars.map((set) => set["LUNORA_APP_DOMAIN"]).filter((domain): domain is string => domain !== undefined));
        const platformHosts = vars.flatMap((set) => [set["LUNORA_APP_DOMAIN"], set["LUNORA_BOX_DOMAIN"]]).filter((host): host is string => host !== undefined);
        const labels = new Set<string>();

        for (const apex of apexes) {
            for (const host of platformHosts) {
                const label = host.endsWith(`.${apex}`) ? host.slice(0, -apex.length - 1) : undefined;

                if (label !== undefined && !label.includes(".")) {
                    labels.add(label);
                }
            }
        }

        // The configs must still put platform names under an apex, or this checks nothing.
        expect([...labels]).toStrictEqual(expect.arrayContaining(["boxes", "staging"]));

        for (const label of labels) {
            expect(isReservedReleaseAlias(label)).toBe(true);
        }
    });
});
