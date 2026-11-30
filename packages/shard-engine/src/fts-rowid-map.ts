/**
 * The FTS5 companion helpers the root entry exports, kept apart from `./fts-companion`'s drizzle-typed
 * statement builders so the root entry's declarations never reach a drizzle type.
 */
/** The ordinary table mapping a document id to its FTS5 rowid. */
const ftsRowidMapName = (companion: string): string => `${companion}__ids`;

/** Group an `ftsUnmappedPage` (`./fts-companion`) result by document id. */
const groupUnmappedRows = (rows: ReadonlyArray<Record<string, unknown>>): Map<string, number[]> => {
    const byId = new Map<string, number[]>();

    for (const row of rows) {
        const id = String(row["id"]);

        byId.set(id, [...(byId.get(id) ?? []), Number(row["rowid"])]);
    }

    return byId;
};

export { ftsRowidMapName, groupUnmappedRows };
