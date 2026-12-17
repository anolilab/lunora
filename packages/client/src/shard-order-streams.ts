/**
 * This client's direct-mutation positions in each shard's stream, which the shard holds each mutation to. The shard
 * keeps one stream per verified identity, client id and client instance, and the shard that omitted calls reach is
 * one stream however the call named it. So this keeps one counter per client id, instance, shard and identity, and the positions of each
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

/** Whether the call joins the stream of the calls that name no shard: it names none, or names the shard those reach. */
const joinsOmitted = (request: ShardOrderRequest): boolean => request.shardKey === undefined || request.shardKey === request.omittedShard;

/** A position taken in a stream: the position itself, the lowest one still open, and the call that finishes it. */
export interface ShardOrderPosition {
    base: number;
    /** The instance name the position is sent under; see {@link ShardOrderStreams.take}. */
    incarnation: string;
    seq: number;
    settle: () => void;
}

export interface ShardOrderRequest {
    /** The client id the request is sent under: the replay client id, or the live client's own. */
    clientId: string;
    /** The identity the call is issued under, as one string. */
    identity: string;
    /** This client instance's ordering incarnation. A reload gets a new one, so its counter is not held behind the last instance's. */
    incarnation: string;
    /** The shard a call that names none reaches, or undefined while unknown: the server's default, or where the app reroutes such calls. */
    omittedShard: string | undefined;
    /** The shard the call named, or undefined when it named none. */
    shardKey: string | undefined;
}

/**
 * Whether a call to `shardKey` takes a position at all. A call that names a shard before the default's name is known might be the
 * default, whose counter an omitted call may already be using; sending it on its own counter would give two calls the
 * same position. Such a call is sent without a position until the name is learned.
 */
export const isOrdered = (shardKey: string | undefined, defaultShard: string | undefined): boolean => shardKey === undefined || defaultShard !== undefined;

/**
 * The stream's place among this client's streams. Omitted calls and calls that name the shard those reach share one stream.
 * It is keyed apart from a named shard, so an empty name is not mistaken for it.
 */
export const shardOrderKey = (request: ShardOrderRequest): string => {
    const target = joinsOmitted(request) ? "omitted" : `named\u0000${String(request.shardKey)}`;

    return `${request.clientId}\u0000${request.incarnation}\u0000${target}`;
};

export class ShardOrderStreams {
    /** The streams by place, then by identity. */
    private readonly streams = new Map<string, Map<string, Stream>>();

    /**
     * Takes the next position in the stream `request` addresses. Call it only for a call that {@link isOrdered}.
     *
     * A named stream goes out under an instance name of its own. Until an answer tells where omitted calls go, both streams
     * may reach one shard, which would otherwise take the second one's positions for ones it has already passed.
     */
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
            incarnation: joinsOmitted(request) ? request.incarnation : `${request.incarnation}.named`,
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
