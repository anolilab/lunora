import type { FunctionReference, LunoraClient, Unsubscribe } from "@lunora/client";

interface PaginationOpts {
    cursor: null | string;
    endCursor?: null | string;
    numItems: number;
}

interface PageSubscription {
    callback: (value: unknown) => void;
    opts: PaginationOpts;
}

/**
 * A client serving `items` as a paginated query: pages over HTTP `query`, pushes through `subscribe`. `subs` holds
 * every live page subscription, so a bench can push a frame to one of them.
 */
const createPaginatedClient = (
    items: ReadonlyArray<string>,
): { client: LunoraClient; evaluate: (opts: PaginationOpts) => unknown; subs: PageSubscription[] } => {
    const evaluate = ({ cursor, endCursor, numItems }: PaginationOpts): unknown => {
        const after = cursor === null ? items : items.filter((value) => value > cursor);

        if (endCursor != null) {
            return { continueCursor: endCursor, isDone: true, page: after.filter((value) => value <= endCursor), splitCursor: null };
        }

        const page = after.slice(0, numItems);
        const isDone = after.length <= numItems;

        return { continueCursor: isDone ? null : (page.at(-1) ?? null), isDone, page };
    };

    const subs: PageSubscription[] = [];

    const client = {
        expectsPush: () => true,
        getAuthToken: () => null,
        // No socket implementation selects the HTTP `query` fallback for the page fetches; pushes still arrive through `subscribe`.
        getWebSocketImpl: () => undefined,
        isCrossTabFollower: () => false,
        onAuthTokenChange: (): Unsubscribe => () => undefined,
        onConnectionStatus: (): Unsubscribe => () => undefined,
        onIdentityChange: (): Unsubscribe => () => undefined,
        query: async (_reference: FunctionReference, args: unknown) => evaluate((args as { paginationOpts: PaginationOpts }).paginationOpts),
        subscribe: (_reference: FunctionReference, args: unknown, callback: (value: unknown) => void): Unsubscribe => {
            const sub = { callback, opts: (args as { paginationOpts: PaginationOpts }).paginationOpts };

            subs.push(sub);
            callback(evaluate(sub.opts));

            return () => {
                subs.splice(subs.indexOf(sub), 1);
            };
        },
    } as unknown as LunoraClient;

    return { client, evaluate, subs };
};

export default createPaginatedClient;
