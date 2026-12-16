/**
 * This client's direct-mutation positions in each shard's stream, which the shard holds each mutation to. The shard
 * keeps one stream per verified identity, client id and client instance, and the default shard is one stream however
 * the call named it. So this keeps one counter per client id, instance and shard, and one counter for the default shard.
 */

interface Stream {
    epoch: number;
    /** Set when this counter was folded into another after the default shard's name was learned. */
    into?: Stream;
    next: number;
    open: Set<number>;
}

const streamKey = (clientId: string, incarnation: string, shard: string): string => `${clientId}\u0000${incarnation}\u0000${shard}`;

/** The counter a position belongs to, after any fold. */
const resolve = (stream: Stream): Stream => {
    let current = stream;

    while (current.into !== undefined) {
        current = current.into;
    }

    return current;
};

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
    /** The identity retirement count; open positions taken under an earlier one belong to the previous identity's stream. */
    epoch: number;
    /** This client instance's ordering incarnation. A reload gets a new one, so its counter is not held behind the last instance's. */
    incarnation: string;
    /** The shard the call named, or undefined for the default. */
    shardKey: string | undefined;
}

/**
 * The stream key. Omitted and explicitly named default-shard calls share one stream once the default's name is known.
 * Until then a call that names the default shard is on its own counter; the first call after the name is learned folds
 * that counter into the default's. Positions both counters sent before the name was known cannot be undone.
 */
export const shardOrderKey = (request: ShardOrderRequest): string => {
    const shard = request.shardKey === undefined || request.shardKey === request.defaultShard ? "" : request.shardKey;

    return streamKey(request.clientId, request.incarnation, shard);
};

export class ShardOrderStreams {
    private readonly streams = new Map<string, Stream>();

    /** Takes the next position in the stream `request` addresses. */
    public take(request: ShardOrderRequest): ShardOrderPosition {
        this.foldNamedDefault(request);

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

                    const target = resolve(stream);

                    // A folded counter's open positions are in the target only when both were taken under one identity.
                    if (target === stream || target.epoch === stream.epoch) {
                        target.open.delete(seq);
                    }
                }
            },
        };
    }

    /**
     * Once the default shard's name is known, a counter that calls naming it took before is the default's counter. It
     * moves onto the default's key so the next position continues from it, and its open positions move with it.
     */
    private foldNamedDefault(request: ShardOrderRequest): void {
        if (request.defaultShard === undefined) {
            return;
        }

        const namedKey = streamKey(request.clientId, request.incarnation, request.defaultShard);
        const named = this.streams.get(namedKey);

        if (named === undefined) {
            return;
        }

        const defaultKey = streamKey(request.clientId, request.incarnation, "");
        const defaultStream = this.streams.get(defaultKey);

        this.streams.delete(namedKey);

        if (defaultStream === undefined) {
            this.streams.set(defaultKey, named);

            return;
        }

        defaultStream.next = Math.max(defaultStream.next, named.next);

        // The folded counter runs under the current identity. Its open positions from an earlier identity are not waited
        // for, but a position the current identity took under the name must still hold the base down until it settles.
        if (defaultStream.epoch !== request.epoch) {
            defaultStream.epoch = request.epoch;
            defaultStream.open = new Set<number>();
        }

        if (named.epoch === request.epoch) {
            for (const seq of named.open) {
                defaultStream.open.add(seq);
            }
        }

        named.into = defaultStream;
    }
}
