import type { EdgeRuleRow } from "../../src/edge/rules";

export const NOW = 1_700_000_000_000;

export const edgeRow = (overrides: Partial<EdgeRuleRow> = {}): EdgeRuleRow => {
    return {
        _id: "edge1",
        applied: false,
        attempts: 0,
        targets: [],
        kind: "ddos_l7",
        organizationId: "org1",
        sensitivity: "low",
        status: "pending",
        updatedAt: NOW - 1000,
        ...overrides,
    };
};

/** The target the default org's one live deployment gives it. */
export const SHOP = { hostname: "shop.lunora.app", projectId: "p1", rowId: "dep1", source: "deployment" as const };

/** One organization with one live deployment, holding `row`. */
export const orgTables = (row: EdgeRuleRow, organization?: Record<string, unknown>): Record<string, unknown[]> => {
    return {
        deployments: [{ _id: "dep1", alias: "shop", organizationId: "org1", projectId: "p1", scriptName: "shop", status: "live" }],
        domains: [],
        edgeRules: [row],
        organizations: [organization ?? { _id: "org1" }],
        projects: [{ _id: "p1", name: "Shop", organizationId: "org1" }],
    };
};
