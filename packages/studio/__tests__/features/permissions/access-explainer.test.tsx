import { LunoraProvider } from "@lunora/react";
import { encodeWire } from "@lunora/wire";
import { act, fireEvent, render, screen } from "@testing-library/react";
import type { ReactElement } from "react";
import { useLayoutEffect, useState } from "react";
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
            step: 1,
        },
    ],
};

const RLS: RlsPoliciesResult = { policies: [{ file: "documents", on: "read", procedure: "list", table: "documents" }], roles: [] };

/** Records every explainAccess call and answers the matrix's own reads. */
const explainClient = (calls: unknown[], answer: () => unknown = () => FILTERED, rls: RlsPoliciesResult = RLS): MockClientHooks =>
    createMockClient({
        query: (reference, args): unknown => {
            if (reference === ADMIN_FUNCTIONS.explainAccess) {
                calls.push(args);

                return answer();
            }

            if (reference === ADMIN_FUNCTIONS.rlsPolicies) {
                return rls;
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
    it("answers an Explain clicked as a new client commits, before passive effects run", async () => {
        expect.assertions(2);

        const first = explainClient([]);
        const second = explainClient([]);
        let switchClient: (() => void) | undefined;

        // Clicks Explain from its own layout effect, which runs in the commit of the new client.
        const Host = (): ReactElement => {
            const [client, setClient] = useState(first);

            switchClient = () => {
                setClient(second);
            };

            useLayoutEffect(() => {
                if (client === second) {
                    fireEvent.click(screen.getByTestId("ae-run"));
                }
            }, [client]);

            return (
                <LunoraProvider client={client.asClient}>
                    <AccessExplainer initial={{ functionPath: "documents:list", operation: "read", table: "documents" }} />
                </LunoraProvider>
            );
        };

        render(<Host />);

        await act(async () => {
            switchClient?.();
        });

        const decision = await screen.findByTestId("ae-decision");

        expect(decision.textContent).toBe("Filtered");
        expect(screen.getByTestId("ae-run").textContent).toBe("Explain");
    });

    it("labels each step by its place in the chain, not by its place in the answer", async () => {
        expect.assertions(2);

        const partial: AccessExplanationResult = {
            allowed: false,
            decision: "deny",
            reason: "rls() step 3 of 3: returned false",
            steps: [
                { decision: "allow", evaluated: [], reason: "no policy", step: 1 },
                { decision: "deny", evaluated: [{ decision: false, index: 0, reason: "returned false", verdict: "deny" }], reason: "returned false", step: 3 },
            ],
        };

        render(
            <LunoraProvider client={explainClient([], () => partial).asClient}>
                <AccessExplainer initial={{ functionPath: "documents:remove", operation: "read", table: "documents" }} />
            </LunoraProvider>,
        );

        fireEvent.click(screen.getByTestId("ae-run"));

        const step = await screen.findByTestId("ae-step-3");

        expect(step.textContent).toContain("rls() step 3");
        expect(screen.queryByTestId("ae-step-2")).toBeNull();
    });

    it("focuses the refused field of its own form when two forms share a page", () => {
        expect.assertions(2);

        render(
            <LunoraProvider client={explainClient([]).asClient}>
                <AccessExplainer initial={{ functionPath: "documents:list", operation: "read", table: "documents" }} />
                <AccessExplainer initial={{ functionPath: "documents:list", operation: "read", table: "documents" }} />
            </LunoraProvider>,
        );

        const second = screen.getAllByTestId("ae-claims")[1] as HTMLElement;

        fireEvent.change(second, { target: { value: "not json" } });
        fireEvent.click(screen.getAllByTestId("ae-run")[1] as HTMLElement);

        expect(second.matches(":focus")).toBe(true);
        expect(second.getAttribute("aria-describedby")).toBe(screen.getByTestId("ae-error").id);
    });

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

    it("marks a refused field invalid before focusing it, so a screen reader reads the error with it", () => {
        expect.assertions(2);

        render(
            <LunoraProvider client={explainClient([]).asClient}>
                <AccessExplainer initial={{ functionPath: "documents:list", operation: "read", table: "documents" }} />
            </LunoraProvider>,
        );

        const claims = screen.getByTestId("ae-claims");
        let atFocus: { describedBy: null | string; invalid: null | string } | undefined;

        claims.addEventListener("focus", () => {
            atFocus = { describedBy: claims.getAttribute("aria-describedby"), invalid: claims.getAttribute("aria-invalid") };
        });
        fireEvent.change(claims, { target: { value: "[1]" } });
        fireEvent.click(screen.getByTestId("ae-run"));

        expect(atFocus?.invalid).toBe("true");
        expect(atFocus?.describedBy).toBe(screen.getByTestId("ae-error").id);
    });

    it("wraps a long filter instead of scrolling it, so keyboard users can read all of it", async () => {
        expect.assertions(1);

        render(
            <LunoraProvider client={explainClient([]).asClient}>
                <AccessExplainer initial={{ functionPath: "documents:list", operation: "read", table: "documents" }} />
            </LunoraProvider>,
        );

        fireEvent.click(screen.getByTestId("ae-run"));

        const filter = await screen.findByTestId("ae-filter");

        expect(filter.className.split(" ")).toStrictEqual(expect.arrayContaining(["break-all", "whitespace-pre-wrap"]));
    });

    it("refuses claims that are not a JSON object without calling the deployment, and points at the field", () => {
        expect.assertions(5);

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

        const claims = screen.getByTestId("ae-claims");

        expect(claims.getAttribute("aria-invalid")).toBe("true");
        expect(claims.getAttribute("aria-describedby")).toBe(screen.getByTestId("ae-error").id);
        expect(claims.matches(":focus")).toBe(true);
    });

    it("refuses claims without a user id before calling the deployment, and points at the user id", () => {
        expect.assertions(5);

        const calls: unknown[] = [];

        render(
            <LunoraProvider client={explainClient(calls).asClient}>
                <AccessExplainer initial={{ functionPath: "documents:list", operation: "read", table: "documents" }} />
            </LunoraProvider>,
        );

        fireEvent.change(screen.getByTestId("ae-claims"), { target: { value: '{"roles":["admin"]}' } });
        fireEvent.click(screen.getByTestId("ae-run"));

        const user = screen.getByTestId("ae-user");

        expect(screen.getByTestId("ae-error").textContent).toContain("Identity claims need a user id");
        expect(calls).toHaveLength(0);
        expect(user.getAttribute("aria-invalid")).toBe("true");
        expect(user.getAttribute("aria-describedby")).toBe(screen.getByTestId("ae-error").id);
        expect(user.matches(":focus")).toBe(true);
    });

    it("marks the rows a write requires", () => {
        expect.assertions(4);

        render(
            <LunoraProvider client={explainClient([]).asClient}>
                <AccessExplainer initial={{ functionPath: "documents:list", operation: "read", table: "documents" }} />
            </LunoraProvider>,
        );

        expect(screen.getByTestId<HTMLTextAreaElement>("ae-row").required).toBe(false);

        fireEvent.change(screen.getByTestId("ae-operation"), { target: { value: "update" } });

        expect(screen.getByTestId<HTMLTextAreaElement>("ae-row").required).toBe(true);
        expect(screen.getByTestId<HTMLTextAreaElement>("ae-next-row").required).toBe(true);
        expect(screen.getByLabelText("Row after the update (JSON, required)")).toBe(screen.getByTestId("ae-next-row"));
    });

    it("explains a restore on the current row alone", async () => {
        expect.assertions(1);

        const calls: unknown[] = [];

        render(
            <LunoraProvider client={explainClient(calls).asClient}>
                <AccessExplainer initial={{ functionPath: "documents:restore", operation: "read", table: "documents" }} />
            </LunoraProvider>,
        );

        fireEvent.change(screen.getByTestId("ae-operation"), { target: { value: "restore" } });
        fireEvent.change(screen.getByTestId("ae-row"), { target: { value: '{"ownerId":"ada"}' } });
        fireEvent.click(screen.getByTestId("ae-run"));
        await screen.findByTestId("ae-result");

        expect(calls).toStrictEqual([{ functionPath: "documents:restore", operation: "restore", row: { ownerId: "ada" }, table: "documents" }]);
    });

    it("shows a filter's byte values wire-tagged, so two of one length differ", async () => {
        expect.assertions(1);

        const withBytes = { ...FILTERED, filter: { key: new Uint8Array([1, 2]).buffer } } as unknown as AccessExplanationResult;

        render(
            <LunoraProvider client={explainClient([], () => withBytes).asClient}>
                <AccessExplainer initial={{ functionPath: "documents:list", operation: "read", table: "documents" }} />
            </LunoraProvider>,
        );

        fireEvent.click(screen.getByTestId("ae-run"));

        const filter = await screen.findByTestId("ae-filter");

        expect(filter.textContent).toContain('"$lunora.wire$"');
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

    it("marks and focuses the row a write is missing, then the row after the update", () => {
        expect.assertions(6);

        render(
            <LunoraProvider client={explainClient([]).asClient}>
                <AccessExplainer initial={{ functionPath: "documents:update", operation: "update", table: "documents" }} />
            </LunoraProvider>,
        );

        fireEvent.click(screen.getByTestId("ae-run"));

        const row = screen.getByTestId("ae-row");

        expect(row.getAttribute("aria-invalid")).toBe("true");
        expect(row.getAttribute("aria-describedby")).toBe(screen.getByTestId("ae-error").id);
        expect(row.matches(":focus")).toBe(true);

        fireEvent.change(row, { target: { value: '{"ownerId":"ada"}' } });
        fireEvent.click(screen.getByTestId("ae-run"));

        const nextRow = screen.getByTestId("ae-next-row");

        expect(nextRow.getAttribute("aria-invalid")).toBe("true");
        expect(nextRow.getAttribute("aria-describedby")).toBe(screen.getByTestId("ae-error").id);
        expect(nextRow.matches(":focus")).toBe(true);
    });

    it("drops a refusal once the inputs it was about change", () => {
        expect.assertions(3);

        render(
            <LunoraProvider client={explainClient([]).asClient}>
                <AccessExplainer initial={{ functionPath: "documents:update", operation: "update", table: "documents" }} />
            </LunoraProvider>,
        );

        fireEvent.change(screen.getByTestId("ae-row"), { target: { value: '{"ownerId":"ada"}' } });
        fireEvent.click(screen.getByTestId("ae-run"));

        expect(screen.getByTestId("ae-error").textContent).toContain("row after the update");

        fireEvent.change(screen.getByTestId("ae-operation"), { target: { value: "read" } });

        expect(screen.queryByTestId("ae-error")).toBeNull();

        fireEvent.change(screen.getByTestId("ae-claims"), { target: { value: "[1]" } });
        fireEvent.click(screen.getByTestId("ae-run"));
        fireEvent.change(screen.getByTestId("ae-claims"), { target: { value: "{}" } });

        expect(screen.queryByTestId("ae-error")).toBeNull();
    });

    it("refuses claims whose tag decodes to a value that is no object, without calling the deployment", () => {
        expect.assertions(2);

        const calls: unknown[] = [];

        render(
            <LunoraProvider client={explainClient(calls).asClient}>
                <AccessExplainer initial={{ functionPath: "documents:list", operation: "read", table: "documents" }} />
            </LunoraProvider>,
        );

        fireEvent.change(screen.getByTestId("ae-claims"), { target: { value: JSON.stringify(encodeWire(new Date(0))) } });
        fireEvent.click(screen.getByTestId("ae-run"));

        expect(screen.getByTestId("ae-error").textContent).toContain("JSON object");
        expect(calls).toHaveLength(0);
    });

    it("drops a verdict when the Studio switches to another deployment's client", async () => {
        expect.assertions(2);

        const form = <AccessExplainer initial={{ functionPath: "documents:list", operation: "read", table: "documents" }} />;
        const { rerender } = render(<LunoraProvider client={explainClient([]).asClient}>{form}</LunoraProvider>);

        fireEvent.click(screen.getByTestId("ae-run"));

        await expect(screen.findByTestId("ae-result")).resolves.toBeDefined();

        rerender(<LunoraProvider client={explainClient([]).asClient}>{form}</LunoraProvider>);

        expect(screen.queryByTestId("ae-result")).toBeNull();
    });

    it("brings back neither a verdict nor a pending answer when the Studio switches away and back", async () => {
        expect.assertions(2);

        let release: ((value: AccessExplanationResult) => void) | undefined;
        const pending = new Promise<AccessExplanationResult>((resolve) => {
            release = resolve;
        });
        let first = true;
        const deploymentA = explainClient([], () => {
            if (first) {
                first = false;

                return FILTERED;
            }

            return pending;
        }).asClient;
        const deploymentB = explainClient([]).asClient;
        const form = <AccessExplainer initial={{ functionPath: "documents:list", operation: "read", table: "documents" }} />;
        const { rerender } = render(<LunoraProvider client={deploymentA}>{form}</LunoraProvider>);

        fireEvent.click(screen.getByTestId("ae-run"));
        await screen.findByTestId("ae-result");
        rerender(<LunoraProvider client={deploymentB}>{form}</LunoraProvider>);
        rerender(<LunoraProvider client={deploymentA}>{form}</LunoraProvider>);

        expect(screen.queryByTestId("ae-result")).toBeNull();

        fireEvent.click(screen.getByTestId("ae-run"));
        rerender(<LunoraProvider client={deploymentB}>{form}</LunoraProvider>);
        rerender(<LunoraProvider client={deploymentA}>{form}</LunoraProvider>);
        await act(async () => {
            release?.(FILTERED);
            await pending;
        });

        expect(screen.queryByTestId("ae-result")).toBeNull();
    });

    it("keeps the Explain button focusable while its request is pending, so keyboard focus stays on it", async () => {
        expect.assertions(4);

        let release: ((value: AccessExplanationResult) => void) | undefined;
        const pending = new Promise<AccessExplanationResult>((resolve) => {
            release = resolve;
        });

        render(
            <LunoraProvider client={explainClient([], () => pending).asClient}>
                <AccessExplainer initial={{ functionPath: "documents:list", operation: "read", table: "documents" }} />
            </LunoraProvider>,
        );

        const run = screen.getByTestId("ae-run");

        run.focus();
        fireEvent.click(run);

        expect(run.textContent).toBe("Explaining…");
        expect([run.hasAttribute("disabled"), run.getAttribute("aria-disabled")]).toStrictEqual([false, "true"]);

        await act(async () => {
            release?.(FILTERED);
            await pending;
        });

        expect(screen.getByTestId("ae-run").textContent).toBe("Explain");
        expect(screen.getByTestId("ae-run").matches(":focus")).toBe(true);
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

    it("marks and focuses the table or procedure the deployment does not have", async () => {
        expect.assertions(4);

        const refusing = (code: string) =>
            explainClient([], () => {
                throw Object.assign(new Error("explainAccess: not found"), { code });
            }).asClient;
        const { unmount } = render(
            <LunoraProvider client={refusing("UNKNOWN_TABLE")}>
                <AccessExplainer initial={{ functionPath: "documents:list", operation: "read", table: "dcos" }} />
            </LunoraProvider>,
        );

        fireEvent.click(screen.getByTestId("ae-run"));

        const error = await screen.findByTestId("ae-error");
        const table = screen.getByTestId("ae-table");

        expect(table.getAttribute("aria-describedby")).toBe(error.id);
        expect(table.matches(":focus")).toBe(true);

        unmount();
        render(
            <LunoraProvider client={refusing("FUNCTION_NOT_FOUND")}>
                <AccessExplainer initial={{ functionPath: "documents:lst", operation: "read", table: "documents" }} />
            </LunoraProvider>,
        );
        fireEvent.click(screen.getByTestId("ae-run"));
        await screen.findByTestId("ae-error");

        expect(screen.getByTestId("ae-function").getAttribute("aria-invalid")).toBe("true");
        expect(screen.getByTestId("ae-function").matches(":focus")).toBe(true);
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

    it("empties the live region while a repeat request is out, so the same verdict is announced again", async () => {
        expect.assertions(2);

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

        const region = screen.getByTestId("ae-announcement");

        fireEvent.click(screen.getByTestId("ae-run"));
        await screen.findByTestId("ae-result");
        fireEvent.click(screen.getByTestId("ae-run"));

        // Says the request went out, which also changes the region before the same verdict returns.
        expect(region.textContent).toBe("Explaining…");

        await act(async () => {
            release?.(FILTERED);
            await pending;
        });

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

    it("announces each matrix prefill, a repeat of the same cell included", async () => {
        expect.assertions(3);

        render(
            <LunoraProvider client={explainClient([]).asClient}>
                <PermissionsPanel functions={[]} />
            </LunoraProvider>,
        );

        const region = screen.getByTestId("pp-explain-announcement");

        const loaded = "Loaded documents:list, table documents, operation read into the Explain form.";

        fireEvent.click(await screen.findByTestId("pm-explain-documents-read"));

        const first = screen.getByText(loaded);

        expect(region.getAttribute("aria-live")).toBe("polite");
        expect(region.textContent).toBe(loaded);

        fireEvent.click(screen.getByTestId("pm-explain-documents-read"));

        expect(screen.getByText(loaded)).not.toBe(first);
    });

    it("keeps the caller across matrix clicks", async () => {
        expect.assertions(2);

        const calls: unknown[] = [];

        render(
            <LunoraProvider client={explainClient(calls).asClient}>
                <PermissionsPanel functions={[]} />
            </LunoraProvider>,
        );

        fireEvent.click(await screen.findByTestId("pm-explain-documents-read"));
        fireEvent.change(screen.getByTestId("ae-user"), { target: { value: "ada" } });
        fireEvent.change(screen.getByTestId("ae-claims"), { target: { value: '{"roles":["editor"]}' } });
        fireEvent.click(screen.getByTestId("pm-explain-documents-read"));

        expect(screen.getByTestId<HTMLInputElement>("ae-user").value).toBe("ada");

        fireEvent.click(screen.getByTestId("ae-run"));
        await screen.findByTestId("ae-result");

        expect(calls).toStrictEqual([
            { functionPath: "documents:list", identity: { roles: ["editor"] }, operation: "read", table: "documents", userId: "ada" },
        ]);
    });

    it("keeps both rows when the same update cell is clicked again, and drops them for another cell", async () => {
        expect.assertions(4);

        const rls: RlsPoliciesResult = {
            policies: [
                { file: "documents", on: "read", procedure: "list", table: "documents" },
                { file: "documents", on: "update", procedure: "list", table: "documents" },
            ],
            roles: [],
        };

        render(
            <LunoraProvider client={explainClient([], () => FILTERED, rls).asClient}>
                <PermissionsPanel functions={[]} />
            </LunoraProvider>,
        );

        fireEvent.click(await screen.findByTestId("pm-explain-documents-update"));
        fireEvent.change(screen.getByTestId("ae-row"), { target: { value: '{"ownerId":"ada"}' } });
        fireEvent.change(screen.getByTestId("ae-next-row"), { target: { value: '{"ownerId":"bob"}' } });
        fireEvent.click(screen.getByTestId("pm-explain-documents-update"));

        expect(screen.getByTestId<HTMLTextAreaElement>("ae-row").value).toBe('{"ownerId":"ada"}');
        expect(screen.getByTestId<HTMLTextAreaElement>("ae-next-row").value).toBe('{"ownerId":"bob"}');

        fireEvent.click(screen.getByTestId("pm-explain-documents-read"));

        expect(screen.getByTestId<HTMLTextAreaElement>("ae-row").value).toBe("");

        fireEvent.click(screen.getByTestId("pm-explain-documents-update"));

        expect(screen.getByTestId<HTMLTextAreaElement>("ae-row").value).toBe("");
    });

    it("explains a nested file's procedure under the path the registry dispatches", async () => {
        expect.assertions(1);

        const nested: RlsPoliciesResult = { policies: [{ file: "billing/invoices", on: "read", procedure: "list", table: "invoices" }], roles: [] };
        const client = createMockClient({
            query: (reference): unknown => {
                if (reference === ADMIN_FUNCTIONS.rlsPolicies) {
                    return nested;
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

        render(
            <LunoraProvider client={client.asClient}>
                <PermissionsPanel functions={[]} />
            </LunoraProvider>,
        );

        fireEvent.click(await screen.findByTestId("pm-explain-invoices-read"));

        expect(screen.getByTestId<HTMLInputElement>("ae-function").value).toBe("billing_invoices:list");
    });

    it("says the explainer runs mask() bypass checks beside the policies", () => {
        expect.assertions(1);

        render(
            <LunoraProvider client={explainClient([]).asClient}>
                <PermissionsPanel functions={[]} />
            </LunoraProvider>,
        );

        expect(screen.getByText(/Only the policies and any mask\(\) bypass check run/u)).toBeDefined();
    });

    it("titles the explainer with a heading", () => {
        expect.assertions(1);

        render(
            <LunoraProvider client={explainClient([]).asClient}>
                <PermissionsPanel functions={[]} />
            </LunoraProvider>,
        );

        expect(screen.getByRole("heading", { name: "Explain a decision" })).toBeDefined();
    });

    it("names each matrix Explain action by its table and operation", async () => {
        expect.assertions(2);

        render(
            <LunoraProvider
                client={
                    explainClient([], () => FILTERED, {
                        policies: [...RLS.policies, { file: "documents", on: "insert", procedure: "create", table: "documents" }],
                        roles: [],
                    }).asClient
                }
            >
                <PermissionsPanel functions={[]} />
            </LunoraProvider>,
        );

        const read = await screen.findByTestId("pm-explain-documents-read");

        expect(screen.getByRole("button", { name: "Explain this: read on documents" })).toBe(read);
        expect(screen.getByRole("button", { name: "Explain this: insert on documents" })).toBe(screen.getByTestId("pm-explain-documents-insert"));
    });

    it("gives the matrix's Explain action the shared 24px button height", async () => {
        expect.assertions(1);

        render(
            <LunoraProvider client={explainClient([]).asClient}>
                <PermissionsPanel functions={[]} />
            </LunoraProvider>,
        );

        const explainAction = await screen.findByTestId("pm-explain-documents-read");

        expect(explainAction.className).not.toMatch(/(^|\s)(h-auto|p-0)(\s|$)/u);
    });
});
