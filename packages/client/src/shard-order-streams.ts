/**
 * This client's direct-mutation positions in each shard's stream, which the shard holds each mutation to. The shard
 * keeps one stream per verified identity, client id and client instance, and the default shard is one stream however
 * the call named it. So this keeps one counter per client id, instance and shard, and one counter for the default shard.
 *
 * The counter runs on across identities, and the positions still in flight are kept per identity: an identity that
 * returns to a prior state finds the positions it left open, and a new identity starts from none of them.
 */

interface Stream {
    next: number;
    /** The positions still in flight, by identity. Positions are unique within a stream, so one settle clears every identity. */
    open: Map<string, Set<number>>;
}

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
 * The stream key. Omitted and explicitly named default-shard calls share one stream once the default's name is known.
 * The default is keyed apart from a named shard, so an empty name is not mistaken for the default.
 */
export const shardOrderKey = (request: ShardOrderRequest): string => {
    const target = request.shardKey === undefined || request.shardKey === request.defaultShard ? "default" : `named\u0000${request.shardKey}`;

    return `${request.clientId}\u0000${request.incarnation}\u0000${target}`;
};

export class ShardOrderStreams {
    private readonly streams = new Map<string, Stream>();

    /** Takes the next position in the stream `request` addresses. Call it only for a request that {@link isOrdered}. */
    public take(request: ShardOrderRequest): ShardOrderPosition {
        const key = shardOrderKey(request);
        const stream = this.streams.get(key) ?? { next: 1, open: new Map<string, Set<number>>() };

        this.streams.set(key, stream);

        const seq = stream.next;

        stream.next += 1;

        const open = stream.open.get(request.identity) ?? new Set<number>();

        stream.open.set(request.identity, open);
        open.add(seq);

        let base = seq;

        for (const position of open) {
            base = Math.min(base, position);
        }

        let settled = false;

        return {
            base,
            seq,
            settle: () => {
                if (settled) {
                    return;
                }

                settled = true;

                for (const [identity, positions] of stream.open) {
                    positions.delete(seq);

                    if (positions.size === 0) {
                        stream.open.delete(identity);
                    }
                }
            },
        };
    }

    /**
     * Moves the positions in flight under `from` to `to`, for a change of label that is the same account: the shard's
     * stream does not change, so neither may the positions still waiting on it.
     */
    public relabel(from: string, to: string): void {
        for (const stream of this.streams.values()) {
            const moving = stream.open.get(from);

            if (moving === undefined) {
                continue;
            }

            stream.open.delete(from);

            const target = stream.open.get(to) ?? new Set<number>();

            for (const position of moving) {
                target.add(position);
            }

            stream.open.set(to, target);
        }
    }
}
