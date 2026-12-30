import type { ShardRequestInit, ShardRequestTarget } from "@lunora/platform";

import type { NodeDurableObjectInstance } from "./node-durable-object";
import type { NodeShard, NodeShardRegistryOptions } from "./node-shard-registry";
import ShardHeaders from "./shard-headers";
import type { StandIn } from "./stand-in";
import { delegateOtherMembers } from "./stand-in";

/**
 * The request a worker sends a shard in its own process. Building a `Request` there validates and copies every header and
 * wraps the body in a stream, only for the shard to undo it: this keeps the parts as they are.
 */
class ShardRequest implements StandIn {
    public readonly headers: ShardHeaders;

    public readonly method: string;

    public readonly url: string;

    #full: Request | undefined;

    readonly #init: ShardRequestInit;

    #read = false;

    public constructor(url: string, init: ShardRequestInit) {
        this.headers = new ShardHeaders(init.headers);
        this.method = init.method;
        this.url = url;
        this.#init = init;
    }

    public get bodyUsed(): boolean {
        return this.#read || this.#full?.bodyUsed === true;
    }

    public clone(): ShardRequest | Request {
        return this.#read || this.#full !== undefined || !this.headers.untouched ? this.platformObject().clone() : new ShardRequest(this.url, this.#init);
    }

    /** What this was built from, or `undefined` once something read it or changed it. */
    public get parts(): ShardRequestInit | undefined {
        return this.#read || this.#full !== undefined || !this.headers.untouched ? undefined : this.#init;
    }

    public async json(): Promise<unknown> {
        return JSON.parse(await this.text()) as unknown;
    }

    public platformObject(): Request {
        if (this.#full === undefined) {
            this.#full = new Request(this.url, { ...this.#init, headers: this.headers.platformObject() });
            this.headers.follow(this.#full.headers);

            if (this.#read) {
                // Read once already: spend this copy too, so a second read fails here as it does on any request.
                this.#full.text().catch(() => undefined);
            }
        }

        return this.#full;
    }

    public async text(): Promise<string> {
        if (this.#read || this.#full !== undefined) {
            return this.platformObject().text();
        }

        this.#read = true;

        return this.#init.body;
    }
}

delegateOtherMembers(ShardRequest);

/** The cheap request a worker in this process sends a shard. Every member of `Request` answers; only the class differs. */
const createShardRequest = (url: string, init: ShardRequestInit): Request =>
    // `ShardRequest` defines the members read per call and `delegateOtherMembers` answers the others, which no type can show.
    new ShardRequest(url, init) as unknown as Request;

/** `request` as `target` can take it: itself, or the platform's own `Request` when `target` does not take a stand-in. */
const requestFor = (target: ShardRequestTarget, request: Request): Request => {
    // Widened, so `instanceof` narrows to the stand-in, which `Request` cannot describe.
    const given: unknown = request;

    return given instanceof ShardRequest && target.takesShardRequest !== true ? given.platformObject() : request;
};

/** What of a request has to reach a shard in another thread. */
interface ShardRequestParts {
    body: ReadableStream<Uint8Array> | string | undefined;
    headers: [string, string][];
    method: string;
    signal: AbortSignal | undefined;
    url: string;
}

/** Take `request` apart, without building the platform's `Request` when it is still the stand-in a worker made. */
const shardRequestParts = (request: Request): ShardRequestParts => {
    const given: unknown = request;
    const parts = given instanceof ShardRequest ? given.parts : undefined;

    if (parts !== undefined) {
        return { body: parts.body, headers: Object.entries(parts.headers), method: parts.method, signal: parts.signal, url: request.url };
    }

    const { body, headers, method, signal, url } = given instanceof ShardRequest ? given.platformObject() : request;

    return { body: body ?? undefined, headers: [...headers], method, signal, url };
};

/** The `onFetch` that hands each request to the shard's Durable Object instance, as `createNodeDurableObjectFactory` resolves it. */
const createShardFetch = (instanceFor: (shard: NodeShard) => Promise<NodeDurableObjectInstance>): NonNullable<NodeShardRegistryOptions["onFetch"]> => {
    const onFetch = async (request: Request, shard: NodeShard): Promise<Response> => {
        const instance = await instanceFor(shard);

        return instance.fetch(requestFor(instance, request));
    };

    return Object.assign(onFetch, { takesShardRequest: true });
};

export { createShardFetch, createShardRequest, requestFor, shardRequestParts };
