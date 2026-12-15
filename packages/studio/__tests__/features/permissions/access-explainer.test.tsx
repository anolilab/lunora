import { LunoraProvider } from "@lunora/react";
import { act, fireEvent, render, screen } from "@testing-library/react";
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

    it("asks for the rows a write needs before calling the deployment", async () => {
        expect.assertions(4);

        const calls: unknown[] = [];

        render(
            <LunoraProvider client={explainClient(calls).asClient}>
                <AccessExplainer initial={{ functionPath: "documents:update", operation: "update", table: "documents" }} />
            </LunoraProvider>,
        );

        fireEvent.click(screen.getByTestId("ae-run"));

        expect(screen.getByTestId("ae-error").textContent).toContain("A write needs its row");

        fireEvent.change(screen.getByTestId("ae-row"), { target: { value: '{"ownerId":"ada"}' } });
        fireEvent.click(screen.getByTestId("ae-run"));

        expect(screen.getByTestId("ae-error").textContent).toContain("row after the update");
        expect(calls).toHaveLength(0);

        fireEvent.change(screen.getByTestId("ae-next-row"), { target: { value: '{"ownerId":"bob"}' } });
        fireEvent.click(screen.getByTestId("ae-run"));
        await screen.findByTestId("ae-result");

        expect(calls).toStrictEqual([
            { functionPath: "documents:update", nextRow: { ownerId: "bob" }, operation: "update", row: { ownerId: "ada" }, table: "documents" },
        ]);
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

    it("leaves a malformed post-update row out of a read", async () => {
        expect.assertions(1);

        const calls: unknown[] = [];

        render(
            <LunoraProvider client={explainClient(calls).asClient}>
                <AccessExplainer initial={{ functionPath: "documents:list", operation: "update", table: "documents" }} />
            </LunoraProvider>,
        );

        fireEvent.change(screen.getByTestId("ae-next-row"), { target: { value: "{not json" } });
        fireEvent.change(screen.getByTestId("ae-operation"), { target: { value: "read" } });
        fireEvent.click(screen.getByTestId("ae-run"));

        await screen.findByTestId("ae-result");

        expect(calls).toStrictEqual([{ functionPath: "documents:list", operation: "read", table: "documents" }]);
    });

    it("drops the verdict when an input changes, and ignores an answer to the inputs before the edit", async () => {
        expect.assertions(3);

        let release: ((value: AccessExplanationResult) => void) | undefined;
        const pending = new Promise<AccessExplanationResult>((resolve) => {
            release = resolve;
        });
        let first = true;

        render(
            <LunoraProvider
                client={
                    explainClient([], () => {
                        if (first) {
                            first = false;

                            return FILTERED;
                        }

                        return pending;
                    }).asClient
                }
            >
                <AccessExplainer initial={{ functionPath: "documents:list", operation: "read", table: "documents" }} />
            </LunoraProvider>,
        );

        fireEvent.click(screen.getByTestId("ae-run"));
        await screen.findByTestId("ae-result");
        fireEvent.change(screen.getByTestId("ae-user"), { target: { value: "ada" } });

        expect(screen.queryByTestId("ae-result")).toBeNull();

        fireEvent.click(screen.getByTestId("ae-run"));
        fireEvent.change(screen.getByTestId("ae-user"), { target: { value: "bob" } });
        await act(async () => {
            release?.(FILTERED);
            await pending;
        });

        expect(screen.queryByTestId("ae-result")).toBeNull();
        expect(screen.getByTestId<HTMLButtonElement>("ae-run").disabled).toBe(false);
    });

    it("announces the verdict through a live region mounted before the answer", async () => {
        expect.assertions(2);

        render(
            <LunoraProvider client={explainClient([]).asClient}>
                <AccessExplainer initial={{ functionPath: "documents:list", operation: "read", table: "documents" }} />
            </LunoraProvider>,
        );

        const region = screen.getByTestId("ae-announcement");

        fireEvent.click(screen.getByTestId("ae-run"));
        await screen.findByTestId("ae-result");

        expect(region.getAttribute("aria-live")).toBe("polite");
        expect(region.textContent).toBe("Filtered: reads are narrowed by the read policies");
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
