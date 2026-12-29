import { useEffect, useMemo, useRef, useState } from "react";

import useStudioClient from "../../hooks/use-studio-client";
import type { TableInfo, TablePage } from "../../lib/admin";
import { ADMIN_FUNCTIONS } from "../../lib/admin";
import { adminRef, callOptions, fireAndForget } from "../../lib/internal";
import type { SqlSchema } from "./sql-autocomplete";

const LIST_TABLES = adminRef(ADMIN_FUNCTIONS.listTables);
const READ_TABLE_PAGE = adminRef(ADMIN_FUNCTIONS.readTablePage);

/**
 * Load the shard's table names (and, lazily, each table's columns) to feed the
 * editor's autocomplete. Tables come from one `listTables`; columns are probed
 * per table with a one-row `readTablePage` (the same RPC the schema viewer
 * uses) the first time the operator types a `tbl.` qualifier or otherwise needs
 * them — so an unexplored schema still completes table names without N probes
 * up front. All best-effort: a failed probe simply leaves that table's columns
 * absent. Re-loads when `shardKey` changes; a fast shard switch discards a stale
 * in-flight list via the cancel token.
 *
 * ## The probe reads `sqlColumns`, not `columns`
 *
 * `readTablePage` reports two lists. `columns` is what the DATA BROWSER shows:
 * every `__doc__` field lifted to a top-level column. `sqlColumns` is what the
 * table physically has — `id`, `_creationTime`, `__doc__`.
 *
 * This is a SQL surface, so it takes the second. Feeding it the first offered
 * `status` and `zip` as columns and taught the linter they resolved, so the
 * editor completed `SELECT status FROM posts`, lint-checked it clean, and the
 * database rejected it — or worse: workerd's SQLite resolves a bare `"status"`
 * that names nothing to the string literal `'status'` rather than raising, so
 * the quoted spelling comes back with `status` in every row and no error at all.
 * The lifted names are still loaded, as `docFields`, which is how the linter
 * names that mistake precisely.
 */
const useSqlSchema = (shardKey: string): { probe: (table: string) => void; schema: SqlSchema } => {
    const client = useStudioClient();

    const [tables, setTables] = useState<string[]>([]);
    const [columns, setColumns] = useState<Record<string, string[]>>({});
    const [documentFields, setDocumentFields] = useState<Record<string, string[]>>({});
    // Tables a probe has already been kicked off for, so `probe` is idempotent
    // without nesting the fetch inside a setState updater. Cleared on shard switch.
    const probed = useRef<Set<string>>(new Set());

    useEffect(() => {
        const token = { cancelled: false };

        const load = async (): Promise<void> => {
            try {
                const result = (await client.query(LIST_TABLES, {}, callOptions(shardKey))) as TableInfo[];

                if (!token.cancelled) {
                    setTables(result.map((table) => table.name));
                    setColumns({});
                    setDocumentFields({});
                    probed.current = new Set();
                }
            } catch {
                if (!token.cancelled) {
                    setTables([]);
                    setColumns({});
                    setDocumentFields({});
                    probed.current = new Set();
                }
            }
        };

        fireAndForget(load());

        return () => {
            token.cancelled = true;
        };
    }, [client, shardKey]);

    // Fetch one table's columns once, on demand; a failure leaves it un-probed so
    // a later call can retry. Keyed by table only — the effect above resets the
    // cache on a shard switch, so a stale shard's columns can't bleed through.
    const probe = (table: string): void => {
        if (probed.current.has(table)) {
            return;
        }

        // The shard-switch effect swaps this set; a reply for the old shard must not write into the new one.
        const owner = probed.current;

        owner.add(table);

        const fetchColumns = async (): Promise<void> => {
            try {
                const page = (await client.query(READ_TABLE_PAGE, { limit: 1, offset: 0, table }, callOptions(shardKey))) as TablePage;
                const { sqlColumns } = page;

                if (sqlColumns === undefined) {
                    // An older shard that reports only the display list. Leave
                    // the table UNPROBED rather than record the lifted names: a
                    // wrong column list is worse here than none, because the
                    // linter treats a recorded list as authoritative and would
                    // certify a statement SQLite cannot run.
                    owner.delete(table);

                    return;
                }

                if (probed.current !== owner) {
                    return;
                }

                // Whatever the display list carries beyond the physical
                // columns IS the set of lifted `__doc__` fields.
                const physical = new Set(sqlColumns);
                const lifted = page.columns.filter((column) => !physical.has(column));

                setColumns((previous) => {
                    return { ...previous, [table]: sqlColumns };
                });
                setDocumentFields((previous) => {
                    return { ...previous, [table]: lifted };
                });
            } catch {
                // Best-effort: drop the in-flight marker so a later probe can retry.
                owner.delete(table);
            }
        };

        fireAndForget(fetchColumns());
    };

    // LOAD-BEARING memo, kept deliberately. `schema` is a dependency of the
    // autocomplete's `refresh` callback and, through it, of the panel's
    // probe-refresh effect. A fresh object per render churns both identities, the
    // effect fires on every render, and Escape stops dismissing the popover — it
    // reopens on the very next render with the same suggestions at the same
    // caret.
    //
    // React Compiler WOULD hold this stable in the packem build, but the vitest
    // `component` project runs the JSX through esbuild with no compiler
    // transform, and that suite is what gates CI — the same reasoning already
    // recorded on `refresh`'s own `useCallback` in `sql-autocomplete-ui.tsx`.
    // Deleting this one while keeping that one defeats it.
    // react-doctor-disable-next-line react-doctor/react-compiler-no-manual-memoization -- identity is behaviour: see above; the CI suite runs without the compiler transform
    const schema = useMemo(() => {
        return { columns, docFields: documentFields, tables };
    }, [columns, documentFields, tables]);

    return { probe, schema };
};

/** Table names referenced in `sql` after `FROM`/`JOIN`/`UPDATE`/`INTO`, or as a `tbl.` qualifier. */
const TABLE_REF = /\b(?:from|join|update|into)\s+([a-z_][\w$]*)|\b([a-z_][\w$]*)\s*\./gi;

/** Mentioned table names in a draft, so the schema hook can pre-probe their columns for column completion. */
const referencedTables = (sql: string): string[] => {
    const names = new Set<string>();

    TABLE_REF.lastIndex = 0;
    let match: null | RegExpExecArray = TABLE_REF.exec(sql);

    while (match !== null) {
        names.add((match[1] ?? match[2]) as string);
        match = TABLE_REF.exec(sql);
    }

    return [...names];
};

export { referencedTables, useSqlSchema };
