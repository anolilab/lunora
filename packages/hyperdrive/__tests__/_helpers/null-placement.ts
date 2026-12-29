import type { DatabaseWriterLike } from "@lunora/shard-engine";

interface Combo {
    nulls: "first" | "last";
    sort: "asc" | "desc";
}

export const COMBOS: Combo[] = [
    { nulls: "first", sort: "asc" },
    { nulls: "last", sort: "asc" },
    { nulls: "first", sort: "desc" },
    { nulls: "last", sort: "desc" },
];

/** The order a correct engine returns: by key with NULLs where asked, ties by id in the sort's direction. */
export const nullPlacementOrder = (rows: [string, null | number][], { nulls, sort }: Combo): string[] => {
    const sign = sort === "asc" ? 1 : -1;

    return rows
        .toSorted(([leftId, left], [rightId, right]) => {
            if (left !== right) {
                if (left === null) {
                    return nulls === "first" ? -1 : 1;
                }

                if (right === null) {
                    return nulls === "first" ? 1 : -1;
                }

                return (left - right) * sign;
            }

            return leftId.localeCompare(rightId) * sign;
        })
        .map(([id]) => id);
};

/** Page through `table` three rows at a time and return every id in the order the pages came back. */
export const pageAll = async (writer: DatabaseWriterLike, table: string, field: string, combo: Combo): Promise<string[]> => {
    const seen: string[] = [];
    let cursor: null | string | undefined;

    for (let guard = 0; guard < 10; guard += 1) {
        // eslint-disable-next-line no-await-in-loop -- each page needs the previous page's cursor
        const page = await writer.findMany(table, { cursor, limit: 3, orderBy: [{ [field]: combo }] });

        seen.push(...page.page.map((row) => String(row["_id"])));

        if (page.isDone) {
            return seen;
        }

        cursor = page.continueCursor;
    }

    throw new Error("paging did not terminate");
};
