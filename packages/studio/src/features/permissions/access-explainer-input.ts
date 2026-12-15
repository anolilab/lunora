import { decodeWire, isPlainObject } from "@lunora/wire";

import type { useT } from "../../i18n/i18n-context";
import type { RlsOperation } from "../../lib/admin";

/** `restore` is `ctx.db.restore`, which the update policies gate on the current row only. */
type ExplainOperation = RlsOperation | "restore";

/** A form field an Explain can refuse. */
type ExplainField = "claims" | "function" | "next-row" | "row" | "table" | "user";

/** The form as typed. */
interface ExplainDraft {
    claimsText: string;
    functionPath: string;
    nextRowText: string;
    operation: ExplainOperation;
    rowText: string;
    table: string;
    userId: string;
}

/**
 * A JSON-object field: its `value`, absent when the field is blank, or `invalid` when it is not one.
 * Wire-decoded like the probe's arguments, so a `v.bigint()` or `v.bytes()` column can be given in
 * its tagged form.
 */
const parseObject = (text: string): { invalid?: true; value?: Record<string, unknown> } => {
    if (text.trim() === "") {
        return {};
    }

    try {
        const parsed: unknown = decodeWire(JSON.parse(text));

        // A tag that decodes to a Date, Map or bytes is no object of fields: the worker refuses it too.
        return isPlainObject(parsed) ? { value: parsed } : { invalid: true };
    } catch {
        return { invalid: true };
    }
};

/**
 * The field an Explain lacks, with what to put there. The op refuses each of these too; checked here so
 * the form points at the field.
 */
const missingInput = (
    input: { claims: unknown; nextRow: unknown; operation: ExplainOperation; row: unknown; userId: string },
    t: ReturnType<typeof useT>,
): undefined | { field: ExplainField; message: string } => {
    if (input.claims !== undefined && input.userId === "") {
        return {
            field: "user",
            message: t("Identity claims need a user id: enter the id of the user they belong to, or clear the claims for the anonymous caller."),
        };
    }

    if (input.operation !== "read" && input.row === undefined) {
        return { field: "row", message: t("A write needs its row: the document an insert passes, or the current row.") };
    }

    return input.nextRow === undefined && input.operation === "update"
        ? { field: "next-row", message: t("An update also needs the row after the update.") }
        : undefined;
};

/** The arguments an Explain sends for `draft`, or the fields it refuses and why. */
const prepareExplain = (
    draft: ExplainDraft,
    t: ReturnType<typeof useT>,
): { args: Record<string, unknown> } | { fields: ReadonlyArray<ExplainField>; message: string } => {
    const parsed = {
        claims: parseObject(draft.claimsText),
        // Hidden and never sent for any other operation, so a draft left in it must not block them.
        nextRow: draft.operation === "update" ? parseObject(draft.nextRowText) : {},
        row: parseObject(draft.rowText),
    };
    const unparsed = (
        [
            { field: "claims", label: t("Identity claims"), parsed: parsed.claims },
            { field: "row", label: t("Row"), parsed: parsed.row },
            { field: "next-row", label: t("Row after the update"), parsed: parsed.nextRow },
        ] as const
    ).filter((entry) => entry.parsed.invalid === true);

    if (unparsed.length > 0) {
        return {
            fields: unparsed.map((entry) => entry.field),
            message: t("Not a JSON object: {fields}. Each must be a JSON object or left empty.", { fields: unparsed.map((entry) => entry.label).join(", ") }),
        };
    }

    const { value: claims } = parsed.claims;
    const { value: nextRow } = parsed.nextRow;
    const { value: row } = parsed.row;
    const missing = missingInput({ claims, nextRow, operation: draft.operation, row, userId: draft.userId }, t);

    if (missing !== undefined) {
        return { fields: [missing.field], message: missing.message };
    }

    return {
        args: {
            functionPath: draft.functionPath.trim(),
            operation: draft.operation,
            table: draft.table.trim(),
            // Sent as typed: a user id is opaque, and the worker takes only "" for the anonymous caller.
            ...(draft.userId === "" ? {} : { userId: draft.userId }),
            ...(claims === undefined ? {} : { identity: claims }),
            ...(row === undefined ? {} : { row }),
            ...(nextRow === undefined ? {} : { nextRow }),
        },
    };
};

const verdictVariant = (verdict: string): "destructive" | "outline" | "secondary" => {
    if (verdict === "deny") {
        return "destructive";
    }

    return verdict === "allow" ? "secondary" : "outline";
};

export type { ExplainDraft, ExplainField, ExplainOperation };
export { prepareExplain, verdictVariant };
