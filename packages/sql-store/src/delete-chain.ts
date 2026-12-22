import type { SchemaLike } from "@lunora/shard-engine";

/**
 * The first table, below `root` in its `onDelete` chain, that `isForeign` names: a table an action of this delete would
 * have to change that the writer's own connection cannot reach. A `cascade` removes its holder rows, so the walk goes on
 * to the holders of the holder; `restrict` and `set null` end it there.
 * @param schema The schema whose relations declare the actions.
 * @param root The table a row is being deleted from.
 * @param isForeign Whether a table lives outside the writer's database.
 * @returns the offending holder table, or `undefined` when the whole chain is the writer's own.
 */
const findForeignHolder = (schema: SchemaLike, root: string, isForeign: (table: string) => boolean): string | undefined => {
    const seen = new Set<string>();
    const pending = [root];

    for (let parent = pending.pop(); parent !== undefined; parent = pending.pop()) {
        if (seen.has(parent)) {
            continue;
        }

        seen.add(parent);

        for (const [holderTable, holderDefinition] of Object.entries(schema.tables)) {
            const actions = Object.values(holderDefinition.relationMap ?? {}).flatMap((relation) =>
                "onDelete" in relation && relation.kind === "one" && relation.table === parent && relation.onDelete !== undefined ? [relation.onDelete] : [],
            );

            if (actions.length === 0) {
                continue;
            }

            if (isForeign(holderTable)) {
                return holderTable;
            }

            if (actions.includes("cascade")) {
                pending.push(holderTable);
            }
        }
    }

    return undefined;
};

export default findForeignHolder;
