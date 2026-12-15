import { encodeWire } from "@lunora/wire";
import type { ChangeEvent, ReactElement } from "react";
import { useId, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { Label } from "../../components/ui/label";
import { Textarea } from "../../components/ui/textarea";
import useStudioClient from "../../hooks/use-studio-client";
import { useT } from "../../i18n/i18n-context";
import type { AccessExplanationResult, RlsOperation } from "../../lib/admin";
import { ADMIN_FUNCTIONS } from "../../lib/admin";
import { adminRef, errorCode, errorMessage, fireAndForget } from "../../lib/internal";
import type { ExplainField, ExplainOperation } from "./access-explainer-input";
import { prepareExplain, verdictVariant } from "./access-explainer-input";

const OPERATIONS: ReadonlyArray<ExplainOperation> = ["read", "insert", "update", "delete", "restore"];

const EXPLAIN_ACCESS = adminRef(ADMIN_FUNCTIONS.explainAccess);

/** What the form holds, kept by the Permissions page across matrix clicks. */
interface ExplainDraft {
    claims: string;
    functionPath: string;
    nextRow: string;
    operation: string;
    row: string;
    table: string;
    userId: string;
}

interface AccessExplainerProps {
    /** The procedure, table and operation a matrix "Explain this" click starts from, and the caller and rows so far. */
    readonly initial?: Partial<Pick<ExplainDraft, "claims" | "nextRow" | "row" | "userId">> & { functionPath: string; operation: RlsOperation; table: string };
    /** Called on each edit, with every field as the edit leaves it. */
    readonly onDraftChange?: (draft: ExplainDraft) => void;
}

/** The field a deployment's refusal is about, by the refusal's code. */
const REFUSED_FIELDS: Readonly<Record<string, ExplainField>> = { FUNCTION_NOT_FOUND: "function", UNKNOWN_TABLE: "table" };

/** The form's fields as a matrix click or the page's kept draft starts them. */
const draftOf = (initial: AccessExplainerProps["initial"]): ExplainDraft => {
    return {
        claims: initial?.claims ?? "",
        functionPath: initial?.functionPath ?? "",
        nextRow: initial?.nextRow ?? "",
        operation: initial?.operation ?? "read",
        row: initial?.row ?? "",
        table: initial?.table ?? "",
        userId: initial?.userId ?? "",
    };
};

/** What the form shows while its state belongs to a client it no longer has. */
const NOTHING_SHOWN = { explanation: null, failure: null, invalid: [] as ReadonlyArray<ExplainField>, running: false };

const ExplanationView = ({ explanation }: { readonly explanation: AccessExplanationResult }): ReactElement => {
    const t = useT();
    const label = { allow: t("Allowed"), deny: t("Denied"), filter: t("Filtered") }[explanation.decision];
    // A write that stops early leaves out the steps it never ran, so each step carries its own place in the chain.
    const numberedSteps = explanation.steps.map((step) => {
        return { number: String(step.step), step };
    });

    return (
        <div className="flex flex-col gap-2" data-testid="ae-result">
            <div className="flex items-center gap-2">
                <Badge data-testid="ae-decision" variant={verdictVariant(explanation.decision)}>
                    {label}
                </Badge>
                <span className="text-sm" data-testid="ae-reason">
                    {explanation.reason}
                </span>
            </div>
            {explanation.decision === "filter" && (
                // Wrapped, not scrolled: a scroll box is not focusable, so a keyboard user could not reach a long value.
                <pre className="rounded-md border border-border bg-muted/50 p-3 font-mono text-xs break-all whitespace-pre-wrap" data-testid="ae-filter">
                    {/* Wire-tagged, so two byte values of one length still read differently. */}
                    {JSON.stringify(encodeWire(explanation.filter), undefined, 2)}
                </pre>
            )}
            {numberedSteps.map(({ number, step }) => (
                <div className="flex flex-col gap-1" data-testid={`ae-step-${number}`} key={number}>
                    {explanation.steps.length > 1 && (
                        <span className="font-mono text-[11px] text-muted-foreground uppercase">{t("rls() step {step}", { step: number })}</span>
                    )}
                    {step.evaluated.length === 0 ? (
                        <span className="text-xs text-muted-foreground">{t("No policy for this table and operation ran.")}</span>
                    ) : (
                        step.evaluated.map((evaluation) => (
                            <span className="flex items-center gap-2 text-xs" key={evaluation.index}>
                                <span className="font-mono">{t("policy #{index}", { index: String(evaluation.index) })}</span>
                                <Badge variant={verdictVariant(evaluation.verdict)}>{evaluation.verdict}</Badge>
                                <span className="text-muted-foreground">{evaluation.reason}</span>
                            </span>
                        ))
                    )}
                </div>
            ))}
        </div>
    );
};

/** The live region: says a request is out, then its verdict. Mounted before the first answer, so each is announced. */
const Announcement = ({ explanation, running }: { readonly explanation: AccessExplanationResult | null; readonly running: boolean }): ReactElement => {
    const t = useT();
    let text = running ? t("Explaining…") : "";

    if (explanation !== null) {
        text = `${{ allow: t("Allowed"), deny: t("Denied"), filter: t("Filtered") }[explanation.decision]}: ${explanation.reason}`;
    }

    return (
        <p aria-live="polite" className="sr-only" data-testid="ae-announcement">
            {text}
        </p>
    );
};

/**
 * Explain an RLS decision: what a procedure's policies decide for a caller, an
 * operation and a row (optional for a read). It calls the admin-gated `explainAccess` op,
 * which the worker answers with `@lunora/server`'s `explainProcedureAccess` — the
 * same answer `lunora rls explain` and the MCP `lunora_explain_access` tool give.
 * Unlike the probe beside it, nothing runs as the caller: only the policies and any
 * mask() bypass are evaluated, so it needs no loopback-dev gate.
 */
export const AccessExplainer = ({ initial, onDraftChange }: AccessExplainerProps = {}): ReactElement => {
    const client = useStudioClient();
    const t = useT();
    const [draft, setDraft] = useState(() => draftOf(initial));
    const { functionPath, table, userId } = draft;
    // The select offers only these.
    const operation = draft.operation as ExplainOperation;
    const [running, setRunning] = useState(false);
    const [explanation, setExplanation] = useState<AccessExplanationResult | null>(null);
    const [failure, setFailure] = useState<null | string>(null);
    // The ids of the fields the last Explain refused.
    const [invalid, setInvalid] = useState<ReadonlyArray<ExplainField>>([]);
    // The client the shown verdict, error and pending request belong to: an embedding Studio can swap
    // the client without remounting this form, and another deployment's verdict must not stay up.
    const [answeredBy, setAnsweredBy] = useState(client);
    const shown = answeredBy === client ? { explanation, failure, invalid, running } : NOTHING_SHOWN;
    // A slower earlier request must not paint its answer over a later one.
    const requestSeq = useRef(0);
    const [seenClient, setSeenClient] = useState(client);
    // Per instance, so two forms on one page never share a label, an alert or the field a refusal focuses.
    const formId = useId();
    const fieldId = (field: string): string => `${formId}-${field}`;

    // Back on a client it showed before, the form must not bring that client's old answer back.
    if (seenClient !== client) {
        setSeenClient(client);
        setExplanation(null);
        setFailure(null);
        setInvalid([]);
        setRunning(false);
    }

    // An answer still in flight belongs to the client it was asked of. Bumped as the new client commits,
    // so an Explain clicked before passive effects run cannot take a number the bump then outdates.
    useLayoutEffect(() => {
        requestSeq.current += 1;
    }, [client]);

    // Marks the fields, points them at the alert and focuses the first, so the operator lands on it.
    const refuse = (fields: ReadonlyArray<ExplainField>, message: string): void => {
        // Committed before the focus moves, so the field is announced invalid and with its error.
        flushSync(() => {
            setInvalid(fields);
            setAnsweredBy(client);
            setExplanation(null);
            setFailure(message);
            setRunning(false);
        });
        // eslint-disable-next-line unicorn/prefer-query-selector -- a useId id holds characters a CSS selector would need escaped
        document.getElementById(fieldId(fields[0] ?? ""))?.focus();
    };

    const explain = async (): Promise<void> => {
        const prepared = prepareExplain(
            { claimsText: draft.claims, functionPath, nextRowText: draft.nextRow, operation, rowText: draft.row, table, userId },
            t,
        );

        if ("fields" in prepared) {
            refuse(prepared.fields, prepared.message);

            return;
        }

        requestSeq.current += 1;
        const seq = requestSeq.current;

        setInvalid([]);
        setAnsweredBy(client);
        setRunning(true);
        setFailure(null);
        // Emptied while the answer is out, so an identical verdict still changes the live region.
        setExplanation(null);

        // No `finally`: React Compiler cannot memoize a component holding one.
        try {
            const result = (await client.query(EXPLAIN_ACCESS, prepared.args)) as AccessExplanationResult;

            if (seq === requestSeq.current) {
                setExplanation(result);
                setRunning(false);
            }
        } catch (error) {
            if (seq === requestSeq.current) {
                // A procedure or table the deployment lacks is the field's error, as a malformed one is.
                const field = REFUSED_FIELDS[errorCode(error) ?? ""];

                refuse(field === undefined ? [] : [field], errorMessage(error));
            }
        }
    };

    // A verdict and an error belong to the inputs they were asked for: an edit drops them, the fields
    // they marked and any answer still in flight; the next Explain judges the inputs as they are then.
    const invalidate = (): void => {
        requestSeq.current += 1;
        setExplanation(null);
        setFailure(null);
        setInvalid([]);
        setRunning(false);
    };

    const onEdit = (field: keyof ExplainDraft, event: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>): void => {
        const next = { ...draft, [field]: event.target.value };

        invalidate();
        setDraft(next);
        onDraftChange?.(next);
    };

    // The alert names the fields it is about; each invalid field points at it.
    const describedBy = (field: ExplainField): string | undefined => (shown.invalid.includes(field) ? fieldId("error") : undefined);

    return (
        <div className="flex flex-col gap-3" data-testid="lunora-access-explainer">
            <div className="grid grid-cols-1 gap-3 rounded-md border border-border p-3 md:grid-cols-3">
                <div className="flex flex-col gap-1.5">
                    <Label htmlFor={fieldId("function")}>{t("Procedure")}</Label>
                    <Input
                        aria-describedby={describedBy("function")}
                        aria-invalid={shown.invalid.includes("function")}
                        className="font-mono text-xs"
                        data-testid="ae-function"
                        id={fieldId("function")}
                        onChange={(event) => {
                            onEdit("functionPath", event);
                        }}
                        placeholder="documents:list"
                        value={functionPath}
                    />
                </div>
                <div className="flex flex-col gap-1.5">
                    <Label htmlFor={fieldId("table")}>{t("Table")}</Label>
                    <Input
                        aria-describedby={describedBy("table")}
                        aria-invalid={shown.invalid.includes("table")}
                        className="font-mono text-xs"
                        data-testid="ae-table"
                        id={fieldId("table")}
                        onChange={(event) => {
                            onEdit("table", event);
                        }}
                        value={table}
                    />
                </div>
                <div className="flex flex-col gap-1.5">
                    <Label htmlFor={fieldId("operation")}>{t("Operation")}</Label>
                    <select
                        className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                        data-testid="ae-operation"
                        id={fieldId("operation")}
                        onChange={(event) => {
                            onEdit("operation", event);
                        }}
                        value={operation}
                    >
                        {OPERATIONS.map((candidate) => (
                            <option key={candidate} value={candidate}>
                                {candidate}
                            </option>
                        ))}
                    </select>
                </div>
                <div className="flex flex-col gap-1.5">
                    <Label htmlFor={fieldId("user")}>{t("User id")}</Label>
                    <Input
                        aria-describedby={describedBy("user")}
                        aria-invalid={shown.invalid.includes("user")}
                        className="font-mono text-xs"
                        data-testid="ae-user"
                        id={fieldId("user")}
                        onChange={(event) => {
                            onEdit("userId", event);
                        }}
                        placeholder={t("Empty for the anonymous caller")}
                        value={userId}
                    />
                </div>
                <div className="flex flex-col gap-1.5 md:col-span-2">
                    <Label htmlFor={fieldId("claims")}>{t("Identity claims (JSON)")}</Label>
                    <Textarea
                        aria-describedby={describedBy("claims")}
                        aria-invalid={shown.invalid.includes("claims")}
                        className="font-mono text-xs"
                        data-testid="ae-claims"
                        id={fieldId("claims")}
                        onChange={(event) => {
                            onEdit("claims", event);
                        }}
                        placeholder='{"roles":["admin"]}'
                        value={draft.claims}
                    />
                </div>
                <div className="flex flex-col gap-1.5 md:col-span-3">
                    <Label htmlFor={fieldId("row")}>{operation === "read" ? t("Row (JSON, optional)") : t("Row (JSON, required)")}</Label>
                    <Textarea
                        aria-describedby={describedBy("row")}
                        aria-invalid={shown.invalid.includes("row")}
                        className="font-mono text-xs"
                        data-testid="ae-row"
                        id={fieldId("row")}
                        onChange={(event) => {
                            onEdit("row", event);
                        }}
                        required={operation !== "read"}
                        value={draft.row}
                    />
                </div>
                {operation === "update" && (
                    <div className="flex flex-col gap-1.5 md:col-span-3">
                        <Label htmlFor={fieldId("next-row")}>{t("Row after the update (JSON, required)")}</Label>
                        <Textarea
                            aria-describedby={describedBy("next-row")}
                            aria-invalid={shown.invalid.includes("next-row")}
                            className="font-mono text-xs"
                            data-testid="ae-next-row"
                            id={fieldId("next-row")}
                            onChange={(event) => {
                                onEdit("nextRow", event);
                            }}
                            required
                            value={draft.nextRow}
                        />
                    </div>
                )}
                <div className="md:col-span-3">
                    <Button
                        // Stays focusable while disabled, so keyboard focus survives the pending request.
                        className="aria-disabled:opacity-50"
                        data-testid="ae-run"
                        disabled={shown.running || functionPath.trim() === "" || table.trim() === ""}
                        focusableWhenDisabled
                        onClick={() => {
                            // `explain` settles every outcome into state itself.
                            fireAndForget(explain());
                        }}
                        type="button"
                    >
                        {shown.running ? t("Explaining…") : t("Explain")}
                    </Button>
                </div>
            </div>

            {shown.failure !== null && (
                <p className="text-sm text-destructive" data-testid="ae-error" id={fieldId("error")} role="alert">
                    {shown.failure}
                </p>
            )}

            <Announcement explanation={shown.explanation} running={shown.running} />

            {shown.explanation !== null && <ExplanationView explanation={shown.explanation} />}
        </div>
    );
};

export type { AccessExplainerProps, ExplainDraft };
