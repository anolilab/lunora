import type { ReactElement } from "react";

import { TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { COLUMN_LABEL } from "@/lib/typography";
import { cn } from "@/lib/utils";

/** A data table's header row from its column labels; `srOnly` is for the actions column. */
export type ColumnLabel = string | { label: string; srOnly: true };

/** Render one data table's header from its column labels. */
export const ColumnHeader = ({ labels }: { labels: ReadonlyArray<ColumnLabel> }): ReactElement => (
    <TableHeader>
        <TableRow>
            {labels.map((entry) => {
                const label = typeof entry === "string" ? entry : entry.label;
                const srOnly = typeof entry !== "string";

                return (
                    <TableHead className={srOnly ? cn(COLUMN_LABEL, "sr-only") : COLUMN_LABEL} key={label}>
                        {label}
                    </TableHead>
                );
            })}
        </TableRow>
    </TableHeader>
);
