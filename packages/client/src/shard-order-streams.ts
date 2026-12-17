/**
 * This client's direct-mutation positions in each shard's stream, which the shard holds each mutation to. The shard
 * keeps one stream per verified identity, client id and client instance, and the default shard is one stream however
 * the call named it. So this keeps one counter per client id, instance, shard and identity, and the positions of each
 * such stream run 1, 2, 3 with no gap: a gap is a position the shard would wait for and never receive.
 *
 * A relabel of the same account moves its stream to the new label, since the shard's stream does not change.
 */

interface Stream {
    /** The stream this one was merged into by a relabel; settling a position follows it there. */
    forwardedTo?: Stream;
    next: number;
    /** The positions still in flight. */
    open: Set<number>;
}

const streamOf = (stream: Stream): Stream => (stream.forwardedTo === undefined ? stream : streamOf(stream.forwardedTo));

/** A position taken in a stream: the position itself, the lowest one still open, and the call that finishes it. */
export interface ShardOrderPosition {
    base: number;
    seq: number;
    settle: () => void;
}

export interface ShardOrderRequest {
    /** The client id the request is sent under: the replay client id, or the live client's own. */
    clientId: string;
    /** The server's name for the default shard, once learned. */
    defaultShard: string | undefined;
    /** The identity the call is issued under, as one string. */
    identity: string;
    /** This client instance's ordering incarnation. A reload gets a new one, so its counter is not held behind the last instance's. */
    incarnation: string;
    /** Whether the app sends omitted calls somewhere other than the default, so the two are separate streams. */
    omittedCallsRerouted: boolean;
    /** The shard the call named, or undefined for the default. */
    shardKey: string | undefined;
}

/**
 * Whether a call takes a position at all. A call that names a shard before the default's name is known might be the
 * default, whose counter an omitted call may already be using; sending it on its own counter would give two calls the
 * same position. Such a call is sent without a position until the name is learned.
 */
export const isOrdered = (request: ShardOrderRequest): boolean => request.shardKey === undefined || request.defaultShard !== undefined;

/**
 * The stream's place among this client's streams. Omitted and explicitly named default-shard calls share one stream once the
 * default's name is known, unless the app reroutes omitted calls. The default is keyed apart from a named shard, so an empty
 * name is not mistaken for the default.
 */
export const shardOrderKey = (request: ShardOrderRequest): string => {
    const named = request.omittedCallsRerouted || request.shardKey !== request.defaultShard ? request.shardKey : undefined;
    const target = named === undefined ? "default" : `named\u0000${named}`;

    return `${request.clientId}\u0000${request.incarnation}\u0000${target}`;
};

export class ShardOrderStreams {
    /** The streams by place, then by identity. */
    private readonly streams = new Map<string, Map<string, Stream>>();

    /** Takes the next position in the stream `request` addresses. Call it only for a request that {@link isOrdered}. */
    public take(request: ShardOrderRequest): ShardOrderPosition {
        const key = shardOrderKey(request);
        const byIdentity = this.streams.get(key) ?? new Map<string, Stream>();

        this.streams.set(key, byIdentity);

        const stream = byIdentity.get(request.identity) ?? { next: 1, open: new Set<number>() };

        byIdentity.set(request.identity, stream);

        const seq = stream.next;

        stream.next += 1;
        stream.open.add(seq);

        let base = seq;

        for (const open of stream.open) {
            base = Math.min(base, open);
        }

        let settled = false;

        return {
            base,
            seq,
            settle: () => {
                if (!settled) {
                    settled = true;
                    streamOf(stream).open.delete(seq);
                }
            },
        };
    }

    /**
     * Moves the stream of `from` to `to`, in every place this client has one: the counter and the positions in flight go
     * with it. Where `to` already has a stream, the two are merged and the counter runs on from the larger one.
     */
    public relabel(from: string, to: string): void {
        for (const byIdentity of this.streams.values()) {
            const moving = byIdentity.get(from);

            if (moving === undefined) {
                continue;
            }

            byIdentity.delete(from);

            const existing = byIdentity.get(to);

            if (existing === undefined) {
                byIdentity.set(to, moving);

                continue;
            }

            for (const seq of moving.open) {
                existing.open.add(seq);
            }

            existing.next = Math.max(existing.next, moving.next);
            moving.forwardedTo = existing;
        }
    }
}
