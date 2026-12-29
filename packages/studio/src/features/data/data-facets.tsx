import type { MouseEvent, ReactElement } from "react";

import { useT } from "../../i18n/i18n-context";
import { formatCell } from "../../lib/internal";
import type { MaskView } from "../../lib/mask-preview";
import type { FacetState } from "./hooks/use-data-browser";

/** Render a facet value for display, distinguishing the empty string and NULL from a real value. */
const formatValue = (value: unknown): string => {
    if (value === null || value === undefined) {
        return "∅";
    }

    if (value === "") {
        return "(empty)";
    }

    // `formatCell`, not `JSON.stringify`: a `v.bytes()` facet value is an
    // ArrayBuffer, which JSON renders as `{}`.
    return formatCell(value);
};

/**
 * One faceted column's value rows: a click-to-filter button per distinct value
 * (label + count), the loading/error states, and the truncated note. Split out so
 * each value button gets a stable `onClick` (no fresh closure per render in the
 * parent's JSX). The data-browser model owns the toggle/filter handlers.
 */
const FacetSection = ({
    column,
    onFacetFilter,
    state,
}: {
    column: string;
    onFacetFilter: (column: string, value: unknown) => void;
    state: FacetState;
}): ReactElement => {
    const t = useT();

    const onValueClick = (event: MouseEvent<HTMLButtonElement>): void => {
        const index = Number(event.currentTarget.dataset["index"]);
        const entry = state.result?.values[index];

        if (entry !== undefined) {
            onFacetFilter(column, entry.value);
        }
    };

    return (
        <section className="flex flex-col gap-1" data-testid={`db-facet-${column}`}>
            <span className="font-medium text-foreground">{column}</span>

            {state.loading && state.result === null && <span className="text-muted-foreground">{t("Loading…")}</span>}

            {state.error !== null && (
                <span className="text-destructive" role="alert">
                    {state.error}
                </span>
            )}

            {(state.result?.values ?? []).map((entry, index) => (
                <button
                    className="flex items-center justify-between gap-2 rounded px-1 py-0.5 text-left text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
                    data-index={index}
                    data-testid={`db-facet-value-${column}`}
                    // `1` and `"1"` render alike, and JSON refuses the real bigint of a `v.bigint()` column.
                    key={`${typeof entry.value}:${formatValue(entry.value)}`}
                    onClick={onValueClick}
                    type="button"
                >
                    <span className="truncate">{formatValue(entry.value)}</span>
                    <span className="shrink-0 tabular-nums text-foreground/70">{entry.count}</span>
                </button>
            ))}

            {state.result?.truncated === true && (
                <span className="text-muted-foreground" data-testid={`db-facet-truncated-${column}`}>
                    {t("Showing the {n} most common values.", { n: state.result.values.length })}
                </span>
            )}
        </section>
    );
};

/**
 * The Datasette-style facet sidebar. The operator toggles a column on (opt-in,
 * since faceting a wide column is costly) and sees its distinct values with their
 * counts over the **active view** (the same filters/search the grid is showing).
 * Clicking a value adds an `eq` filter for that column/value, narrowing the view.
 * Capped to the server's top-N; a truncated note appears when more values existed.
 *
 * Pure markup — all state (`facets`, the toggle, the value-click handler) is owned
 * by the data-browser model. Hidden entirely when there are no columns to facet.
 *
 * Mask-covered columns are withheld while the preview is on — both the toggle and
 * any section already open. A facet is a plaintext dump of a column's DISTINCT
 * values, and clicking one writes that value into the URL as an `eq` filter, so
 * offering it for a covered column would leak exactly what every other surface
 * (grid cell, row detail, JSON, transposed, all three exports) hides — and put a
 * secret in a shareable link besides. Same rule the grid cell takes when it drops
 * the expand-to-raw affordance for a covered column.
 */
const DataFacets = ({
    columns,
    facets,
    mask,
    onFacetFilter,
    onToggleFacet,
}: {
    columns: ReadonlyArray<string>;
    facets: Record<string, FacetState>;
    mask: MaskView;
    onFacetFilter: (column: string, value: unknown) => void;
    onToggleFacet: (column: string) => void;
}): null | ReactElement => {
    const t = useT();

    const toggle = (event: MouseEvent<HTMLButtonElement>): void => {
        const { column } = event.currentTarget.dataset;

        if (column !== undefined) {
            onToggleFacet(column);
        }
    };

    const isMasked = (column: string): boolean => mask.enabled && mask.columns.has(column);
    const facetable = columns.filter((column) => !isMasked(column));
    const openFacets = Object.entries(facets).filter(([column]) => !isMasked(column));

    if (facetable.length === 0) {
        return null;
    }

    return (
        <aside className="flex w-56 shrink-0 flex-col gap-3 overflow-auto border-l border-border p-3 text-xs" data-testid="db-facets">
            <div className="flex flex-col gap-1.5">
                <span className="font-mono text-[11px] tracking-wide uppercase text-muted-foreground">{t("Facets")}</span>
                <div className="flex flex-wrap gap-1">
                    {facetable.map((column) => (
                        <button
                            aria-pressed={column in facets}
                            className="rounded border border-border px-1.5 py-0.5 text-muted-foreground transition-colors hover:bg-accent aria-pressed:bg-accent aria-pressed:text-accent-foreground"
                            data-column={column}
                            data-testid={`db-facet-toggle-${column}`}
                            key={column}
                            onClick={toggle}
                            type="button"
                        >
                            {column}
                        </button>
                    ))}
                </div>
            </div>

            {openFacets.map(([column, state]) => (
                <FacetSection column={column} key={column} onFacetFilter={onFacetFilter} state={state} />
            ))}
        </aside>
    );
};

export default DataFacets;
