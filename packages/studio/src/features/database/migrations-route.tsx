import type { ReactElement } from "react";
import { useState } from "react";

import { useT } from "../../i18n/i18n-context";
import { cn } from "../../lib/utils";
import { MigrationsPanel } from "./migrations";
import { SchemaHistoryPanel } from "./schema-history";

/** The three readings this page offers, in tab order. */
type MigrationsPane = "changes" | "data" | "diagram";

/** One tab's classes; `focus-visible` restores the keyboard ring that `outline-none` removes. */
const tabClass = (active: boolean): string =>
    cn(
        "-mb-px border-b-2 px-3 py-2.5 font-mono text-[11px] tracking-wider uppercase transition-colors outline-none",
        "hover:bg-accent/40 focus-visible:bg-accent/40",
        active ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
    );

/**
 * The Migrations page: tabs over three readings of migration state (schema canvas,
 * schema diff, data migrations). Only the active one is mounted.
 *
 * Schema and data migrations stay separate, not one timeline: schema is applied at
 * runtime from `defineSchema`, `defineMigration` is hand-written data movement, and
 * interleaving them would imply a causal link the data does not carry.
 *
 * A component, not inline router JSX, because `buildRouter` cannot call `useT()`.
 */
const MigrationsRoutePanel = ({ initialShardKey }: { readonly initialShardKey?: string }): ReactElement => {
    const t = useT();

    const [pane, setPane] = useState<MigrationsPane>("diagram");

    const tab = (key: MigrationsPane, label: string, testId: string, count?: number): ReactElement => (
        <button
            aria-selected={pane === key}
            className={tabClass(pane === key)}
            data-testid={testId}
            onClick={() => {
                setPane(key);
            }}
            role="tab"
            type="button"
        >
            {label}
            {count !== undefined && <span className="ms-2 tabular-nums text-muted-foreground/70">{count}</span>}
        </button>
    );

    return (
        <div className="flex min-h-0 flex-1 flex-col pt-4" data-testid="lunora-migrations-route">
            <div className="flex shrink-0 items-center gap-1 border-b border-border px-3" data-testid="mg-panes" role="tablist">
                {tab("diagram", t("Diagram"), "mg-pane-diagram")}
                {tab("changes", t("Changes"), "mg-pane-changes")}
                {tab("data", t("Data migrations"), "mg-pane-data")}
            </div>

            {/* Only the selected pane is mounted, so the React Flow canvas is not
                measuring and re-fitting behind a form nobody is looking at. */}
            <div className="flex min-h-0 flex-1 flex-col">
                {pane === "data" ? (
                    // The inset is THIS pane's, not the container's: the schema
                    // panes own their edges — the version rail runs to the left
                    // edge and the canvas is a full-bleed surface — so padding on
                    // the shared wrapper indented those too.
                    <div className="min-h-0 flex-1 overflow-y-auto px-4">
                        <MigrationsPanel initialShardKey={initialShardKey} />
                    </div>
                ) : (
                    <SchemaHistoryPanel pane={pane} shardKey={initialShardKey} />
                )}
            </div>
        </div>
    );
};
export default MigrationsRoutePanel;
