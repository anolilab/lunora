import type { ReactElement } from "react";
import { memo, useState } from "react";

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

/** A feed that hands `results` to a memoised list. The bench drives it from outside the tree through `handle`. */
const Feed = ({ handle, numItems }: { handle: FeedHandle; numItems: number }): ReactElement => {
    const [, setTick] = useState(0);
    const { loadMore, results } = usePaginatedQuery({ __lunoraRef: "messages:list" }, { channelId: "general" }, { initialNumItems: numItems });

    /* eslint-disable no-param-reassign -- the bench's handle is written on every render, the way a ref would be */
    handle.loaded = results.length;
    handle.loadMore = loadMore;
    handle.rerender = () => {
        setTick((tick) => tick + 1);
    };
    /* eslint-enable no-param-reassign */

    return <List items={results as string[]} />;
};

export default Feed;
