import { LunoraProvider } from "@lunora/react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactElement } from "react";
import { describe, expect, it } from "vitest";

import { PermissionsMatrix } from "../../../src/features/permissions/permissions-matrix";
import type { AdvisoriesResult, MaskPoliciesResult, RlsOperation, RlsPoliciesResult } from "../../../src/lib/admin";
import { ADMIN_FUNCTIONS } from "../../../src/lib/admin";
import type { MockClientHooks } from "../../mock-client";
import { createMockClient } from "../../mock-client";

const RLS: RlsPoliciesResult = {
    policies: [
        { file: "documents", on: "read", procedure: "listDocuments", table: "documents" },
        { file: "documents", on: "update", procedure: "patchDocument", table: "documents" },
    ],
    roles: [],
};

const MASKS: MaskPoliciesResult = {
    columns: [{ column: "ssn", strategy: "redact", table: "documents" }],
};

const ADVISORIES: AdvisoriesResult = {
    advisories: [
        {
            cacheKey: "rls_uncovered_table:notes:listNotes:notes",
            categories: ["SECURITY"],
            description: "uncovered",
            detail: "notes is reachable without a policy",
            facing: "EXTERNAL",
            level: "WARN",
            metadata: { table: "notes" },
            name: "rls_uncovered_table",
            remediation: "add rls",
            title: "uncovered",
        },
    ],
};

/** A client whose three admin queries return the fixtures above. */
const createMatrixClient = (rls: RlsPoliciesResult = RLS): MockClientHooks =>
    createMockClient({
        query: (reference): unknown => {
            if (reference === ADMIN_FUNCTIONS.rlsPolicies) {
                return rls;
            }

            if (reference === ADMIN_FUNCTIONS.maskPolicies) {
                return MASKS;
            }

            if (reference === ADMIN_FUNCTIONS.getAdvisories) {
                return ADVISORIES;
            }

            throw new Error(`unexpected query: ${reference}`);
        },
    });

const renderMatrix = (mock: MockClientHooks, onProbe?: (table: string, operation: RlsOperation, procedure: string) => void): ReactElement => (
    <LunoraProvider client={mock.asClient}>
        <PermissionsMatrix onProbe={onProbe} />
    </LunoraProvider>
);

describe("permissionsMatrix", () => {
    it("renders a covered cell with the procedure and masked columns", async () => {
        expect.assertions(3);

        render(renderMatrix(createMatrixClient()));

        const readCell = await screen.findByTestId("pm-cell-documents-read");

        // The read operation is covered by listDocuments.
        expect(readCell.textContent).toContain("listDocuments");

        const updateCell = screen.getByTestId("pm-cell-documents-update");

        expect(updateCell.textContent).toContain("patchDocument");

        // The masked SSN column is overlaid on the documents row.
        const row = screen.getByTestId("pm-row-documents");

        expect(within(row).getByText("ssn")).toBeDefined();
    });

    it("shows a grant and a forbid on the same cell apart, each probing its own procedure", async () => {
        expect.assertions(3);

        const probes: string[] = [];
        const withForbid: RlsPoliciesResult = {
            policies: [
                { file: "documents", on: "read", procedure: "listDocuments", table: "documents" },
                { effect: "forbid", file: "moderation", on: "read", procedure: "hideFlagged", table: "documents" },
            ],
            roles: [],
        };

        render(
            renderMatrix(createMatrixClient(withForbid), (_table, _operation, procedure) => {
                probes.push(procedure);
            }),
        );

        const readCell = await screen.findByTestId("pm-cell-documents-read");

        expect(readCell.textContent).toContain("Covered by listDocuments");
        expect(readCell.textContent).toContain("Forbidden by hideFlagged");

        fireEvent.click(screen.getByTestId("pm-probe-documents-read"));
        fireEvent.click(screen.getByTestId("pm-probe-forbid-documents-read"));

        expect(probes).toStrictEqual(["documents:listDocuments", "moderation:hideFlagged"]);
    });

    it("seeds Explain on a refusal-only cell from the forbid's procedure", async () => {
        expect.assertions(1);

        const explained: string[] = [];
        const forbidOnly: RlsPoliciesResult = {
            policies: [{ effect: "forbid", file: "moderation", on: "read", procedure: "hideFlagged", table: "documents" }],
            roles: [],
        };

        render(
            <LunoraProvider client={createMatrixClient(forbidOnly).asClient}>
                <PermissionsMatrix
                    onExplain={(_table, _operation, functionPath) => {
                        explained.push(functionPath);
                    }}
                />
            </LunoraProvider>,
        );

        fireEvent.click(await screen.findByTestId("pm-explain-documents-read"));

        expect(explained).toStrictEqual(["moderation:hideFlagged"]);
    });

    it("marks an uncovered table flagged by the advisor", async () => {
        expect.assertions(2);

        render(renderMatrix(createMatrixClient()));

        // The advisor flags `notes` as reachable without a policy.
        const marker = await screen.findByTestId("pm-uncovered-notes");

        expect(marker.textContent).toContain("Uncovered");

        // An uncovered cell shows "No policy".
        const cell = screen.getByTestId("pm-cell-notes-read");

        expect(cell.textContent).toContain("No policy");
    });

    it("shows the empty state when no tables are configured", async () => {
        expect.hasAssertions();

        const mock = createMockClient({
            query: (reference): unknown => {
                if (reference === ADMIN_FUNCTIONS.rlsPolicies) {
                    return { policies: [], roles: [] } satisfies RlsPoliciesResult;
                }

                return { advisories: [], columns: [] };
            },
        });

        render(renderMatrix(mock));

        await waitFor(() => {
            expect(screen.getByTestId("pm-empty")).toBeDefined();
        });
    });

    it('warns when the schema is not .rls("required"), naming the tables public procedures reach without rls()', async () => {
        expect.assertions(2);

        const notRequired: AdvisoriesResult = {
            advisories: [
                {
                    cacheKey: "rls_not_required",
                    categories: ["SECURITY"],
                    description: "not required",
                    detail: "not required",
                    facing: "EXTERNAL",
                    level: "WARN",
                    metadata: { procedures: {}, tables: ["messages", "notes"] },
                    name: "rls_not_required",
                    remediation: "require rls",
                    title: "not required",
                },
            ],
        };
        const mock = createMockClient({
            query: (reference): unknown => {
                if (reference === ADMIN_FUNCTIONS.rlsPolicies) {
                    return RLS;
                }

                return reference === ADMIN_FUNCTIONS.getAdvisories ? notRequired : MASKS;
            },
        });

        render(renderMatrix(mock));

        const banner = await screen.findByTestId("pm-rls-not-required");

        expect(banner.textContent).toContain("messages, notes");
        expect(banner.textContent).toContain('.rls("required")');
    });

    it("shows no schema warning when the advisor reports none", async () => {
        expect.assertions(1);

        render(renderMatrix(createMatrixClient()));

        await screen.findByTestId("pm-uncovered-notes");

        expect(screen.queryByTestId("pm-rls-not-required")).toBeNull();
    });
});
