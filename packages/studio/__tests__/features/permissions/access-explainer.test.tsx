import { LunoraProvider } from "@lunora/react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { AccessExplainer } from "../../../src/features/permissions/access-explainer";
import { PermissionsPanel } from "../../../src/features/permissions/permissions-panel";
import type { AccessExplanationResult, AdvisoriesResult, MaskPoliciesResult, RlsPoliciesResult } from "../../../src/lib/admin";
import { ADMIN_FUNCTIONS } from "../../../src/lib/admin";
import type { MockClientHooks } from "../../mock-client";
import { createMockClient } from "../../mock-client";

const FILTERED: AccessExplanationResult = {
    allowed: false,
    decision: "filter",
    filter: { ownerId: "ada" },
    reason: "reads are narrowed by the read policies",
    steps: [
        {
            decision: "filter",
            evaluated: [{ decision: { ownerId: "ada" }, index: 0, reason: "a predicate narrows the rows", verdict: "filter" }],
            reason: "reads are narrowed by the read policies",
        },
    ],
};

const RLS: RlsPoliciesResult = { policies: [{ file: "documents", on: "read", procedure: "list", table: "documents" }], roles: [] };

/** Records every explainAccess call and answers the matrix's own reads. */
const explainClient = (calls: unknown[], answer: () => unknown = () => FILTERED): MockClientHooks =>
    createMockClient({
        query: (reference, args): unknown => {
            if (reference === ADMIN_FUNCTIONS.explainAccess) {
                calls.push(args);

                return answer();
            }

            if (reference === ADMIN_FUNCTIONS.rlsPolicies) {
                return RLS;
            }

            if (reference === ADMIN_FUNCTIONS.maskPolicies) {
                return { columns: [] } satisfies MaskPoliciesResult;
            }

            if (reference === ADMIN_FUNCTIONS.getAdvisories) {
                return { advisories: [] } satisfies AdvisoriesResult;
            }

            return [];
        },
    });

describe("accessExplainer", () => {
    it("asks explainAccess for the caller it is given and shows the decision", async () => {
        expect.assertions(3);

        const calls: unknown[] = [];

        render(
            <LunoraProvider client={explainClient(calls).asClient}>
                <AccessExplainer />
            </LunoraProvider>,
        );

        fireEvent.change(screen.getByTestId("ae-function"), { target: { value: "documents:list" } });
        fireEvent.change(screen.getByTestId("ae-table"), { target: { value: "documents" } });
        fireEvent.change(screen.getByTestId("ae-user"), { target: { value: "ada" } });
        fireEvent.change(screen.getByTestId("ae-claims"), { target: { value: '{"roles":["editor"]}' } });
        fireEvent.click(screen.getByTestId("ae-run"));

        const filter = await screen.findByTestId("ae-filter");

        expect(filter.textContent).toContain('"ownerId": "ada"');
        expect(screen.getByTestId("ae-decision").textContent).toBe("Filtered");
        expect(calls).toStrictEqual([
            { functionPath: "documents:list", identity: { roles: ["editor"] }, operation: "read", table: "documents", userId: "ada" },
        ]);
    });

    it("refuses claims that are not a JSON object without calling the deployment", () => {
        expect.assertions(2);

        const calls: unknown[] = [];

        render(
            <LunoraProvider client={explainClient(calls).asClient}>
                <AccessExplainer initial={{ functionPath: "documents:list", operation: "read", table: "documents" }} />
            </LunoraProvider>,
        );

        fireEvent.change(screen.getByTestId("ae-claims"), { target: { value: "[1]" } });
        fireEvent.click(screen.getByTestId("ae-run"));

        expect(screen.getByTestId("ae-error").textContent).toContain("JSON object");
        expect(calls).toHaveLength(0);
    });

    it("shows the deployment's refusal as an error, not as a decision", async () => {
        expect.assertions(2);

        render(
            <LunoraProvider
                client={
                    explainClient([], () => {
                        throw new Error('"documents:list" has no .use(rls(...)) step');
                    }).asClient
                }
            >
                <AccessExplainer initial={{ functionPath: "documents:list", operation: "read", table: "documents" }} />
            </LunoraProvider>,
        );

        fireEvent.click(screen.getByTestId("ae-run"));

        const error = await screen.findByTestId("ae-error");

        expect(error.textContent).toContain("has no .use(rls(...)) step");
        expect(screen.queryByTestId("ae-result")).toBeNull();
    });

    it("starts from a matrix cell's registry path, table and operation on the Permissions page", async () => {
        expect.assertions(3);

        render(
            <LunoraProvider client={explainClient([]).asClient}>
                <PermissionsPanel functions={[]} />
            </LunoraProvider>,
        );

        fireEvent.click(await screen.findByTestId("pm-explain-documents-read"));

        expect(screen.getByTestId<HTMLInputElement>("ae-function").value).toBe("documents:list");
        expect(screen.getByTestId<HTMLInputElement>("ae-table").value).toBe("documents");
        expect(screen.getByTestId<HTMLSelectElement>("ae-operation").value).toBe("read");
    });
});
