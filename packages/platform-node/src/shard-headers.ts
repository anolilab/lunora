import type { StandIn } from "./stand-in";
import { delegateOtherMembers } from "./stand-in";

/** A value `Headers` stores as it is: printable ASCII with no space at either end. */
const PLAIN_VALUE = /^[\u0021-\u007E](?:[\u0020-\u007E]*[\u0021-\u007E])?$/u;

/**
 * The headers of a `ShardRequest`, looked up in the record the worker wrote. A record `Headers` would change or refuse, and
 * any use beyond a lookup, goes to the real `Headers`, which then answers every later call.
 */
class ShardHeaders implements StandIn {
    #full: Headers | undefined;

    readonly #values = new Map<string, string>();

    public constructor(init: Record<string, string>) {
        for (const [name, value] of Object.entries(init)) {
            const key = name.toLowerCase();

            if (!PLAIN_VALUE.test(value) || this.#values.has(key)) {
                this.#full = new Headers(init);

                return;
            }

            this.#values.set(key, value);
        }
    }

    /** Whether these are still exactly the headers they were built from. */
    public get untouched(): boolean {
        return this.#full === undefined;
    }

    /** Answer from `headers` from now on, so an edit made here or there is seen in both. */
    public follow(headers: Headers): void {
        this.#full = headers;
    }

    public get(name: string): string | null {
        // eslint-disable-next-line unicorn/no-null -- what `Headers.get` answers for an absent name
        return this.#full === undefined ? (this.#values.get(name.toLowerCase()) ?? null) : this.#full.get(name);
    }

    public has(name: string): boolean {
        return this.#full === undefined ? this.#values.has(name.toLowerCase()) : this.#full.has(name);
    }

    public platformObject(): Headers {
        this.#full ??= new Headers([...this.#values]);

        return this.#full;
    }
}

delegateOtherMembers(ShardHeaders);

export default ShardHeaders;
