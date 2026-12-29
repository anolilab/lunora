/** One key that must not repeat across the items, and the error a repeat throws. */
interface DistinctRule<Item> {
    key: (item: Item) => string;
    onDuplicate: (prior: string, item: Item) => Error;
}

/** Throw for the first item holding, under any of the `rules`, a key an earlier item already holds. */
const assertDistinct = <Item extends { exportName: string }>(items: ReadonlyArray<Item>, rules: ReadonlyArray<DistinctRule<Item>>): void => {
    const seen = rules.map((rule) => {
        return { owners: new Map<string, string>(), rule };
    });

    for (const item of items) {
        for (const { owners, rule } of seen) {
            const key = rule.key(item);
            const prior = owners.get(key);

            if (prior !== undefined) {
                throw rule.onDuplicate(prior, item);
            }

            owners.set(key, item.exportName);
        }
    }
};

export default assertDistinct;
