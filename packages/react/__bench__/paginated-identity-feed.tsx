import type { ReactElement, Ref } from "react";
import { memo, useImperativeHandle, useState } from "react";

import { usePaginatedQuery } from "../src/use-paginated-query";

interface FeedHandle {
    loaded: number;
    loadMore: (numberItems: number) => void;
    /** Re-render the feed for a reason unrelated to its pages. */
    rerender: () => void;
}

const List = memo(({ items }: { items: ReadonlyArray<string> }): ReactElement => (
    <ul>
        {items.map((item) => (
            <li key={item}>{item}</li>
        ))}
    </ul>
));

/** A feed that hands `results` to a memoised list. The bench drives it from outside the tree through the ref. */
const Feed = ({ handleRef, numItems }: { handleRef: Ref<FeedHandle>; numItems: number }): ReactElement => {
    const [, setTick] = useState(0);
    const { loadMore, results } = usePaginatedQuery({ __lunoraRef: "messages:list" }, { channelId: "general" }, { initialNumItems: numItems });
    const loaded = results.length;

    useImperativeHandle(handleRef, () => {
        return {
            loaded,
            loadMore,
            rerender: () => {
                setTick((tick) => tick + 1);
            },
        };
    });

    return <List items={results as string[]} />;
};

export default Feed;
