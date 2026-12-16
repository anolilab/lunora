import type { ReactElement } from "react";

import { sanitizeNamespace } from "../../../../../shared/dispatch-namespace";
import ErrorAlert from "../../components/error-alert";
import { LiveError } from "../../components/live-status";
import { Alert } from "../../components/ui/alert";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { EmptyState } from "../../components/ui/empty-state";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../../components/ui/table";
import { useAdminQuery } from "../../hooks/use-admin-query";
import type { TFunction } from "../../i18n/i18n-context";
import { useT } from "../../i18n/i18n-context";
import type { AdvisoriesResult, MaskColumnMetadata, MaskPoliciesResult, RlsOperation, RlsPoliciesResult, RlsPolicyMetadata } from "../../lib/admin";
import { ADMIN_FUNCTIONS } from "../../lib/admin";

/** The four CRUD operations, in read→write order for the matrix columns. */
const OPERATIONS: ReadonlyArray<RlsOperation> = ["read", "insert", "update", "delete"];

/** Localized column header per operation. */
const operationLabel = (t: TFunction, operation: RlsOperation): string =>
    ({ delete: t("Delete"), insert: t("Insert"), read: t("Read"), update: t("Update") })[operation];

/** One table × operation cell: the procedure covering it, if any, and the one forbidding rows in it. */
interface CellState {
    /** A `forbid(...)` policy on the cell. It grants nothing, so it never counts as coverage. */
    forbid?: { path: string; procedure: string };
    /** Registry key of the covering procedure — what the probe must dispatch; `undefined` ⇒ no policy. */
    path?: string;
    /** Procedure whose `.use(rls(...))` chain declared the covering policy; `undefined` ⇒ no policy. */
    procedure?: string;
}

/**
 * The key the function registry is actually dispatched on: `<file>:<function>`
 * (e.g. `documents:list`), the file part as codegen keys it (`billing/invoices` →
 * `billing_invoices`). Policy metadata reports the two halves separately, and
 * the bare export name is NOT a path — sending it resolves to no function at all.
 * A policy with no `file` falls back to the bare name rather than emitting a
 * leading colon.
 */
const functionPathOf = (policy: RlsPolicyMetadata): string => (policy.file === "" ? policy.procedure : `${sanitizeNamespace(policy.file)}:${policy.procedure}`);

/** Per-table coverage: the four operation cells, masked columns, and an "uncovered" advisory flag. */
interface TableRowState {
    /** `read|insert|update|delete` → covering procedure (or no policy). */
    cells: Record<RlsOperation, CellState>;
    /** Columns this table masks (from `maskPolicies`). */
    /** Columns this table masks. A Set, so the fold dedups without a parallel map. */
    maskedColumns: Set<string>;
    table: string;
    /** True when an `rls_uncovered_table` advisory names this table — reachable without a policy. */
    uncovered: boolean;
}

/** Pull the `rls_uncovered_table` advisory tables out of the advisories payload. */
const uncoveredTables = (advisories: AdvisoriesResult | null): Set<string> => {
    const set = new Set<string>();

    for (const advisory of advisories?.advisories ?? []) {
        if (advisory.name === "rls_uncovered_table") {
            const { table } = advisory.metadata;

            if (typeof table === "string" && table !== "") {
                set.add(table);
            }
        }
    }

    return set;
};

/**
 * The tables an `rls_not_required` advisory names: the schema is not
 * `.rls("required")`, so public procedures reach them with no policy and no guard.
 * Empty when the schema requires RLS or no such procedure exists.
 */
const unrequiredTables = (advisories: AdvisoriesResult | null): string[] => {
    const advisory = advisories?.advisories.find((candidate) => candidate.name === "rls_not_required");
    const tables = advisory?.metadata["tables"];

    return Array.isArray(tables) ? tables.filter((table): table is string => typeof table === "string" && table !== "") : [];
};

/**
 * Fold the flat policy list, the masked-column list, and the advisory set into
 * one matrix row per table, in alphabetical table order. A table appears when it
 * has a policy, a masked column, or an uncovered advisory.
 */
const buildRows = (policies: RlsPolicyMetadata[], maskColumns: MaskColumnMetadata[], uncovered: Set<string>): TableRowState[] => {
    const byTable = new Map<string, TableRowState>();

    const ensure = (table: string): TableRowState => {
        const existing = byTable.get(table);

        if (existing !== undefined) {
            return existing;
        }

        const row: TableRowState = {
            cells: { delete: {}, insert: {}, read: {}, update: {} },
            maskedColumns: new Set<string>(),
            table,
            uncovered: uncovered.has(table),
        };

        byTable.set(table, row);

        return row;
    };

    for (const policy of policies) {
        const { cells } = ensure(policy.table);
        const declared = { path: functionPathOf(policy), procedure: policy.procedure };

        cells[policy.on] = policy.effect === "forbid" ? { ...cells[policy.on], forbid: declared } : { ...cells[policy.on], ...declared };
    }

    // Deduped through the row's own Set rather than a parallel map keyed by the
    // same table — one structure, and dedup comes free.
    for (const column of maskColumns) {
        ensure(column.table).maskedColumns.add(column.column);
    }

    for (const table of uncovered) {
        ensure(table);
    }

    return [...byTable.values()].toSorted((a, b) => a.table.localeCompare(b.table));
};

/** A policy's badge in a cell, and the probe that runs the procedure declaring it. */
const Declaration = ({
    label,
    onProbe,
    probeTestId,
    probeText,
    variant,
}: {
    label: string;
    onProbe: (() => void) | undefined;
    probeTestId: string;
    probeText: string;
    variant: "secondary" | "warning";
}): ReactElement => (
    <>
        <Badge variant={variant}>{label}</Badge>
        {onProbe !== undefined && (
            <Button className="h-auto justify-start p-0 text-[11px]" data-testid={probeTestId} onClick={onProbe} size="xs" type="button" variant="ghost">
                {probeText}
            </Button>
        )}
    </>
);

interface PermissionsMatrixProps {
    /** Seed the explainer with a covered cell's procedure, table and operation. Omitted ⇒ no explain links. */
    readonly onExplain?: (table: string, operation: RlsOperation, functionPath: string) => void;

    /**
     * Invoked when an operator clicks a covered cell's "Probe this" affordance,
     * prefilled with the cell's table + operation + the covering procedure's
     * REGISTRY PATH (`<file>:<function>`) so the playground can seed the right
     * function. Only covered cells render the link (an uncovered cell has no
     * procedure to probe). Omitted ⇒ no probe links (the matrix is read-only).
     */
    readonly onProbe?: (table: string, operation: RlsOperation, functionPath: string) => void;
}

/**
 * The Permissions Matrix — a read-only table × operation grid showing, per
 * table, which `read|insert|update|delete` operation is covered by an RLS policy
 * (and the procedure that declared it), the table's masked columns, and an
 * "uncovered" marker cross-referenced from the `rls_uncovered_table` advisory.
 *
 * It assembles three existing admin RPCs — `rlsPolicies` (live, so it refreshes
 * on every codegen run), `maskPolicies`, and `getAdvisories` — into a single
 * authorization view. Strictly read-only: the `when` predicate is an opaque
 * closure that is never serialized, so this surfaces only the shape of the
 * configuration for auditing.
 */
export const PermissionsMatrix = ({ onExplain, onProbe }: PermissionsMatrixProps = {}): ReactElement => {
    const t = useT();

    // Live policy channel: each codegen-triggered push refreshes the grid's
    // coverage without a remount. `liveError` holds a rejected-subscription
    // message so the panel can say why it stopped updating; the policies read is
    // the only one that surfaces a hard `error` (masks/advisories are additive).
    const policiesQuery = useAdminQuery<RlsPoliciesResult>(ADMIN_FUNCTIONS.rlsPolicies, {}, { live: true });

    // One-shot reads for the supporting metadata (masks + advisories). These only
    // change on codegen, and a stale read here merely under-/over-flags a cell
    // until the next refetch; their errors are tolerated (treated as empty).
    const masksQuery = useAdminQuery<MaskPoliciesResult>(ADMIN_FUNCTIONS.maskPolicies, {});
    const advisoriesQuery = useAdminQuery<AdvisoriesResult>(ADMIN_FUNCTIONS.getAdvisories, {});

    // `null` while the policies read is in flight; an array once it resolves
    // (coerced to `[]` for a malformed payload), so the matrix knows "not loaded
    // yet" vs "loaded, empty".
    let policies: RlsPolicyMetadata[] | null = null;

    if (policiesQuery.data !== undefined) {
        policies = Array.isArray(policiesQuery.data.policies) ? policiesQuery.data.policies : [];
    }

    const maskColumns: MaskColumnMetadata[] = Array.isArray(masksQuery.data?.columns) ? masksQuery.data.columns : [];
    const advisories: AdvisoriesResult | null = advisoriesQuery.data ?? null;

    // Only a failed policies read blanks the matrix; masks/advisories degrade silently.
    const { error, errorSource, liveError } = policiesQuery;

    const rows = policies === null ? [] : buildRows(policies, maskColumns, uncoveredTables(advisories));
    const unrequired = unrequiredTables(advisories);

    return (
        <div className="flex flex-col gap-3" data-testid="lunora-permissions-matrix">
            <div className="flex items-center justify-end">
                <LiveError message={liveError} prefix="pm" />
            </div>

            {error !== null && <ErrorAlert error={errorSource} testId="pm-error" />}

            {unrequired.length > 0 && (
                <Alert testId="pm-rls-not-required" variant="warning">
                    {t('The schema is not .rls("required"): public procedures reach {tables} without rls(), and a forgotten rls() serves every row.', {
                        tables: unrequired.join(", "),
                    })}
                </Alert>
            )}

            {policies !== null && rows.length === 0 ? (
                <EmptyState
                    description={t("Add a `definePolicy` and wire it through `.use(rls(...))` to populate this matrix.")}
                    testId="pm-empty"
                    title={t("No policy")}
                />
            ) : (
                <Table data-testid="pm-table">
                    <TableHeader>
                        <TableRow>
                            <TableHead>{t("Table")}</TableHead>
                            {OPERATIONS.map((operation) => (
                                <TableHead key={operation}>{operationLabel(t, operation)}</TableHead>
                            ))}
                            <TableHead>{t("Masked columns")}</TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {rows.map((row) => (
                            <TableRow data-testid={`pm-row-${row.table}`} key={row.table}>
                                <TableCell className="font-mono text-xs">
                                    <span className="flex items-center gap-1.5">
                                        {row.table}
                                        {row.uncovered && (
                                            <Badge
                                                data-testid={`pm-uncovered-${row.table}`}
                                                title={t("Uncovered — reachable without a policy")}
                                                variant="destructive"
                                            >
                                                {t("Uncovered — reachable without a policy")}
                                            </Badge>
                                        )}
                                    </span>
                                </TableCell>
                                {OPERATIONS.map((operation) => {
                                    const cell = row.cells[operation];

                                    return (
                                        <TableCell data-testid={`pm-cell-${row.table}-${operation}`} key={operation}>
                                            {cell.procedure === undefined && cell.forbid === undefined ? (
                                                <span className="text-xs text-muted-foreground">{t("No policy")}</span>
                                            ) : (
                                                <span className="flex flex-col gap-1">
                                                    {cell.procedure !== undefined && (
                                                        <Declaration
                                                            label={t("Covered by {procedure}", { procedure: cell.procedure })}
                                                            onProbe={
                                                                onProbe === undefined
                                                                    ? undefined
                                                                    : () => {
                                                                          onProbe(row.table, operation, cell.path ?? "");
                                                                      }
                                                            }
                                                            probeTestId={`pm-probe-${row.table}-${operation}`}
                                                            probeText={t("Probe this")}
                                                            variant="secondary"
                                                        />
                                                    )}
                                                    {cell.forbid !== undefined && (
                                                        <Declaration
                                                            label={t("Forbidden by {procedure}", { procedure: cell.forbid.procedure })}
                                                            onProbe={
                                                                onProbe === undefined
                                                                    ? undefined
                                                                    : () => {
                                                                          onProbe(row.table, operation, cell.forbid?.path ?? "");
                                                                      }
                                                            }
                                                            probeTestId={`pm-probe-forbid-${row.table}-${operation}`}
                                                            probeText={t("Probe this")}
                                                            variant="warning"
                                                        />
                                                    )}
                                                    {onExplain !== undefined && (
                                                        <Button
                                                            // The visible text starts it, so a voice command naming the text still finds it.
                                                            aria-label={t("Explain this: {operation} on {table}", { operation, table: row.table })}
                                                            className="justify-start px-0 text-[11px]"
                                                            data-testid={`pm-explain-${row.table}-${operation}`}
                                                            onClick={() => {
                                                                // A refusal-only cell has no grant to seed from, so its forbid's procedure is explained.
                                                                onExplain(row.table, operation, cell.path ?? cell.forbid?.path ?? "");
                                                            }}
                                                            size="xs"
                                                            type="button"
                                                            variant="ghost"
                                                        >
                                                            {t("Explain this")}
                                                        </Button>
                                                    )}
                                                </span>
                                            )}
                                        </TableCell>
                                    );
                                })}
                                <TableCell>
                                    {row.maskedColumns.size === 0 ? (
                                        <span aria-hidden="true" className="text-muted-foreground">
                                            —
                                        </span>
                                    ) : (
                                        <span className="flex flex-wrap gap-1">
                                            {[...row.maskedColumns].map((column) => (
                                                <Badge key={column} variant="outline">
                                                    {column}
                                                </Badge>
                                            ))}
                                        </span>
                                    )}
                                </TableCell>
                            </TableRow>
                        ))}
                    </TableBody>
                </Table>
            )}
        </div>
    );
};

export type { PermissionsMatrixProps };
