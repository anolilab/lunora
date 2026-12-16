/**
 * This client's direct-mutation positions in each shard's stream, which the shard holds each mutation to. The shard
 * keeps one stream per verified identity and client id, and one of those is the default shard under every spelling of
 * its name, so this keeps one counter per client id and shard, and the same counter for the default shard however the
 * call named it.
 */

interface Stream {
    epoch: number;
    next: number;
    open: Set<number>;
}

/** A position taken in a stream: the position itself, the lowest one still open, and the call that finishes it. */
export interface ShardOrderPosition {
    base: number;
    seq: number;
    settle: () => void;
}

export interface ShardOrderRequest {
    /** The client id the request is sent under: the replay client id, or empty for the live client. */
    clientId: string;
    /** The server's name for the default shard, once learned. */
    defaultShard: string | undefined;
    /** The identity retirement count; open positions taken under an earlier one belong to the previous identity's stream. */
    epoch: number;
    /** The shard the call named, or undefined for the default. */
    shardKey: string | undefined;
}

/**
 * The stream key. Omitted and explicitly named default-shard calls share one stream once the default's name is known.
 * Until then a call that names the default shard is on its own counter, so it can collide with an omitted call that is
 * still open; that window closes once an omitted call has returned and the default's name is learned.
 */
export const shardOrderKey = ({ clientId, defaultShard, shardKey }: ShardOrderRequest): string => {
    const shard = shardKey === undefined || shardKey === defaultShard ? "" : shardKey;

    return `${clientId}\u0000${shard}`;
};

export class ShardOrderStreams {
    private readonly streams = new Map<string, Stream>();

    /** Takes the next position in the stream `request` addresses. */
    public take(request: ShardOrderRequest): ShardOrderPosition {
        const key = shardOrderKey(request);
        const stream = this.streams.get(key) ?? { epoch: request.epoch, next: 1, open: new Set<number>() };

        this.streams.set(key, stream);

        if (stream.epoch !== request.epoch) {
            // The shard's stream for the new identity has none of these positions, so they are not waited for. The counter
            // runs on, as the shard's stream for a returning identity does; settling an old position finds nothing to remove.
            stream.epoch = request.epoch;
            stream.open = new Set<number>();
        }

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
                    stream.open.delete(seq);
                }
            },
        };
    }
}
