import type { StandIn } from "./stand-in";
import { delegateOtherMembers } from "./stand-in";

/** The headers of a `ShardRequest`: looked up in the record the worker wrote, which needs no validating or copying. */
class ShardHeaders implements StandIn {
    #full: Headers | undefined;

    readonly #values = new Map<string, string>();

    public constructor(init: Record<string, string>) {
        for (const [name, value] of Object.entries(init)) {
            this.#values.set(name.toLowerCase(), value);
        }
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
