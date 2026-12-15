import { decodeWire, encodeWire, isPlainObject } from "@lunora/wire";
import type { ChangeEvent, ReactElement } from "react";
import { useEffect, useRef, useState } from "react";

import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { Label } from "../../components/ui/label";
import { Textarea } from "../../components/ui/textarea";
import useStudioClient from "../../hooks/use-studio-client";
import { useT } from "../../i18n/i18n-context";
import type { AccessExplanationResult, RlsOperation } from "../../lib/admin";
import { ADMIN_FUNCTIONS } from "../../lib/admin";
import { adminRef, errorMessage, fireAndForget } from "../../lib/internal";

/** `restore` is `ctx.db.restore`, which the update policies gate on the current row only. */
type ExplainOperation = RlsOperation | "restore";

const OPERATIONS: ReadonlyArray<ExplainOperation> = ["read", "insert", "update", "delete", "restore"];

const EXPLAIN_ACCESS = adminRef(ADMIN_FUNCTIONS.explainAccess);

/** The caller the form names, kept by the Permissions page across matrix clicks. */
interface ExplainCaller {
    claims: string;
    userId: string;
}

interface AccessExplainerProps {
    /** The procedure, table and operation a matrix "Explain this" click starts from, and the caller so far. */
    readonly initial?: Partial<ExplainCaller> & { functionPath: string; operation: RlsOperation; table: string };
    /** Called on each edit of the user id or the claims. */
    readonly onCallerChange?: (caller: ExplainCaller) => void;
}

/**
 * A JSON-object field: `undefined` when blank, the object, or `null` when it is not one. Wire-decoded
 * like the probe's arguments, so a `v.bigint()` or `v.bytes()` column can be given in its tagged form.
 */
const parseObject = (text: string): Record<string, unknown> | null | undefined => {
    if (text.trim() === "") {
        return undefined;
    }

    try {
        const parsed: unknown = decodeWire(JSON.parse(text));

        // A tag that decodes to a Date, Map or bytes is no object of fields: the worker refuses it too.
        return isPlainObject(parsed) ? parsed : null;
    } catch {
        return null;
    }
};

/**
 * The field an Explain lacks, with what to put there. The op refuses each of these too; checked here so
 * the form points at the field.
 */
const missingInput = (
    input: { claims: unknown; nextRow: unknown; operation: ExplainOperation; row: unknown; userId: string },
    t: ReturnType<typeof useT>,
): undefined | { field: string; message: string } => {
    if (input.claims !== undefined && input.userId.trim() === "") {
        return {
            field: "ae-user",
            message: t("Identity claims need a user id: enter the id of the user they belong to, or clear the claims for the anonymous caller."),
        };
    }

    if (input.operation !== "read" && input.row === undefined) {
        return { field: "ae-row", message: t("A write needs its row: the document an insert passes, or the current row.") };
    }

    return input.nextRow === undefined && input.operation === "update"
        ? { field: "ae-next-row", message: t("An update also needs the row after the update.") }
        : undefined;
};

/** What the form shows while its state belongs to a client it no longer has. */
const NOTHING_SHOWN = { explanation: null, failure: null, invalid: [] as ReadonlyArray<string>, running: false };

const verdictVariant = (verdict: string): "destructive" | "outline" | "secondary" => {
    if (verdict === "deny") {
        return "destructive";
    }

    return verdict === "allow" ? "secondary" : "outline";
};

const ExplanationView = ({ explanation }: { readonly explanation: AccessExplanationResult }): ReactElement => {
    const t = useT();
    const label = { allow: t("Allowed"), deny: t("Denied"), filter: t("Filtered") }[explanation.decision];
    // A step has no identity but its place in the chain, which is fixed within one result.
    const numberedSteps = explanation.steps.map((step, index) => {
        return { number: String(index + 1), step };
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
                <pre className="overflow-auto rounded-md border border-border bg-muted/50 p-3 font-mono text-xs" data-testid="ae-filter">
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

/**
 * Explain an RLS decision: what a procedure's policies decide for a caller, an
 * operation and a row (optional for a read). It calls the admin-gated `explainAccess` op,
 * which the worker answers with `@lunora/server`'s `explainProcedureAccess` — the
 * same answer `lunora rls explain` and the MCP `lunora_explain_access` tool give.
 * Unlike the probe beside it, nothing runs as the caller: only the policies and any
 * mask() bypass are evaluated, so it needs no loopback-dev gate.
 */
export const AccessExplainer = ({ initial, onCallerChange }: AccessExplainerProps = {}): ReactElement => {
    const client = useStudioClient();
    const t = useT();
    const [functionPath, setFunctionPath] = useState(initial?.functionPath ?? "");
    const [table, setTable] = useState(initial?.table ?? "");
    const [operation, setOperation] = useState<ExplainOperation>(initial?.operation ?? "read");
    const [userId, setUserId] = useState(initial?.userId ?? "");
    const [claimsText, setClaimsText] = useState(initial?.claims ?? "");
    const [rowText, setRowText] = useState("");
    const [nextRowText, setNextRowText] = useState("");
    const [running, setRunning] = useState(false);
    const [explanation, setExplanation] = useState<AccessExplanationResult | null>(null);
    const [failure, setFailure] = useState<null | string>(null);
    // The ids of the fields the last Explain refused.
    const [invalid, setInvalid] = useState<ReadonlyArray<string>>([]);
    // The client the shown verdict, error and pending request belong to: an embedding Studio can swap
    // the client without remounting this form, and another deployment's verdict must not stay up.
    const [answeredBy, setAnsweredBy] = useState(client);
    const shown = answeredBy === client ? { explanation, failure, invalid, running } : NOTHING_SHOWN;
    // A slower earlier request must not paint its answer over a later one.
    const requestSeq = useRef(0);
    const [seenClient, setSeenClient] = useState(client);

    // Back on a client it showed before, the form must not bring that client's old answer back.
    if (seenClient !== client) {
        setSeenClient(client);
        setExplanation(null);
        setFailure(null);
        setInvalid([]);
        setRunning(false);
    }

    // An answer still in flight belongs to the client it was asked of.
    useEffect(() => {
        requestSeq.current += 1;
    }, [client]);

    const explain = async (): Promise<void> => {
        const claims = parseObject(claimsText);
        const row = parseObject(rowText);
        // Hidden and never sent for any other operation, so a draft left in it must not block them.
        const nextRow = operation === "update" ? parseObject(nextRowText) : undefined;

        const unparsed = [
            { id: "ae-claims", label: t("Identity claims"), value: claims },
            { id: "ae-row", label: t("Row"), value: row },
            { id: "ae-next-row", label: t("Row after the update"), value: nextRow },
        ].filter((field) => field.value === null);

        // Marks the fields, points them at the alert and focuses the first, so the operator lands on it.
        const refuse = (fields: ReadonlyArray<string>, message: string): void => {
            setInvalid(fields);
            setAnsweredBy(client);
            setExplanation(null);
            setFailure(message);
            document.querySelector<HTMLElement>(`#${fields[0] ?? ""}`)?.focus();
        };

        if (unparsed.length > 0) {
            refuse(
                unparsed.map((field) => field.id),
                t("Not a JSON object: {fields}. Each must be a JSON object or left empty.", { fields: unparsed.map((field) => field.label).join(", ") }),
            );

            return;
        }

        const missing = missingInput({ claims, nextRow, operation, row, userId }, t);

        if (missing !== undefined) {
            refuse([missing.field], missing.message);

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
            const args = {
                functionPath: functionPath.trim(),
                operation,
                table: table.trim(),
                ...(userId.trim() === "" ? {} : { userId: userId.trim() }),
                ...(claims === undefined ? {} : { identity: claims }),
                ...(row === undefined ? {} : { row }),
                ...(nextRow === undefined ? {} : { nextRow }),
            };
            const result = (await client.query(EXPLAIN_ACCESS, args)) as AccessExplanationResult;

            if (seq === requestSeq.current) {
                setExplanation(result);
                setRunning(false);
            }
        } catch (error) {
            if (seq === requestSeq.current) {
                setExplanation(null);
                setFailure(errorMessage(error));
                setRunning(false);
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

    const onText = (set: (value: string) => void, event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>): void => {
        invalidate();
        set(event.target.value);
    };

    // The alert names the fields it is about; each invalid field points at it.
    const describedBy = (id: string): string | undefined => (shown.invalid.includes(id) ? "ae-error" : undefined);

    const onUserId = (event: ChangeEvent<HTMLInputElement>): void => {
        onText(setUserId, event);
        onCallerChange?.({ claims: claimsText, userId: event.target.value });
    };

    const onClaims = (event: ChangeEvent<HTMLTextAreaElement>): void => {
        onText(setClaimsText, event);
        onCallerChange?.({ claims: event.target.value, userId });
    };

    return (
        <div className="flex flex-col gap-3" data-testid="lunora-access-explainer">
            <div className="grid grid-cols-1 gap-3 rounded-md border border-border p-3 md:grid-cols-3">
                <div className="flex flex-col gap-1.5">
                    <Label htmlFor="ae-function">{t("Procedure")}</Label>
                    <Input
                        className="font-mono text-xs"
                        data-testid="ae-function"
                        id="ae-function"
                        onChange={(event) => {
                            onText(setFunctionPath, event);
                        }}
                        placeholder="documents:list"
                        value={functionPath}
                    />
                </div>
                <div className="flex flex-col gap-1.5">
                    <Label htmlFor="ae-table">{t("Table")}</Label>
                    <Input
                        className="font-mono text-xs"
                        data-testid="ae-table"
                        id="ae-table"
                        onChange={(event) => {
                            onText(setTable, event);
                        }}
                        value={table}
                    />
                </div>
                <div className="flex flex-col gap-1.5">
                    <Label htmlFor="ae-operation">{t("Operation")}</Label>
                    <select
                        className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                        data-testid="ae-operation"
                        id="ae-operation"
                        onChange={(event) => {
                            invalidate();
                            setOperation(event.target.value as ExplainOperation);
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
                    <Label htmlFor="ae-user">{t("User id")}</Label>
                    <Input
                        aria-describedby={describedBy("ae-user")}
                        aria-invalid={shown.invalid.includes("ae-user")}
                        className="font-mono text-xs"
                        data-testid="ae-user"
                        id="ae-user"
                        onChange={onUserId}
                        placeholder={t("Empty for the anonymous caller")}
                        value={userId}
                    />
                </div>
                <div className="flex flex-col gap-1.5 md:col-span-2">
                    <Label htmlFor="ae-claims">{t("Identity claims (JSON)")}</Label>
                    <Textarea
                        aria-describedby={describedBy("ae-claims")}
                        aria-invalid={shown.invalid.includes("ae-claims")}
                        className="font-mono text-xs"
                        data-testid="ae-claims"
                        id="ae-claims"
                        onChange={onClaims}
                        placeholder='{"roles":["admin"]}'
                        value={claimsText}
                    />
                </div>
                <div className="flex flex-col gap-1.5 md:col-span-3">
                    <Label htmlFor="ae-row">{operation === "read" ? t("Row (JSON, optional)") : t("Row (JSON, required)")}</Label>
                    <Textarea
                        aria-describedby={describedBy("ae-row")}
                        aria-invalid={shown.invalid.includes("ae-row")}
                        className="font-mono text-xs"
                        data-testid="ae-row"
                        id="ae-row"
                        onChange={(event) => {
                            onText(setRowText, event);
                        }}
                        required={operation !== "read"}
                        value={rowText}
                    />
                </div>
                {operation === "update" && (
                    <div className="flex flex-col gap-1.5 md:col-span-3">
                        <Label htmlFor="ae-next-row">{t("Row after the update (JSON, required)")}</Label>
                        <Textarea
                            aria-describedby={describedBy("ae-next-row")}
                            aria-invalid={shown.invalid.includes("ae-next-row")}
                            className="font-mono text-xs"
                            data-testid="ae-next-row"
                            id="ae-next-row"
                            onChange={(event) => {
                                onText(setNextRowText, event);
                            }}
                            required
                            value={nextRowText}
                        />
                    </div>
                )}
                <div className="md:col-span-3">
                    <Button
                        data-testid="ae-run"
                        disabled={shown.running || functionPath.trim() === "" || table.trim() === ""}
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
                <p className="text-sm text-destructive" data-testid="ae-error" id="ae-error" role="alert">
                    {shown.failure}
                </p>
            )}

            {/* Mounted before the first answer, so a screen reader announces each verdict as it arrives. */}
            <p aria-live="polite" className="sr-only" data-testid="ae-announcement">
                {shown.explanation === null
                    ? ""
                    : `${{ allow: t("Allowed"), deny: t("Denied"), filter: t("Filtered") }[shown.explanation.decision]}: ${shown.explanation.reason}`}
            </p>

            {shown.explanation !== null && <ExplanationView explanation={shown.explanation} />}
        </div>
    );
};

export type { AccessExplainerProps, ExplainCaller };
