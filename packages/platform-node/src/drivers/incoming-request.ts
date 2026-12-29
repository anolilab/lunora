/**
 * The `Request` the Node listener hands to the worker, whose `signal` fires when the client goes away.
 *
 * Passing a signal to `new Request` makes undici link the two for every request, through an abort listener and a
 * `FinalizationRegistry` entry that outlive young collections, though almost no handler reads `signal`. Here the controller is
 * made when `signal` is first read, and a disconnect costs something only when it happens.
 */
class IncomingRequest extends Request {
    #controller: AbortController | undefined;

    #disconnected = false;

    /** The client went away: abort `signal`, and the signal of every copy, made before now or later. */
    public disconnect(): void {
        if (this.#disconnected) {
            return;
        }

        this.#disconnected = true;
        this.#controller?.abort();

        // `new Request(request, init)` follows the signal undici keeps inside `request`, not the property below, so that one has to
        // read as aborted too. Its own controller is out of reach, but a copy only looks at `aborted` and `reason`, and listens.
        const { signal: internal } = this.#undiciSignal();

        Object.defineProperties(internal, {
            aborted: { configurable: true, value: true },
            reason: { configurable: true, value: this.signal.reason as unknown },
        });
        internal.dispatchEvent(new Event("abort"));
    }

    // undici links a clone to its original through a table only its own controllers are in.
    public override clone(): Request {
        return new Request(super.clone(), { signal: this.signal });
    }

    public readSignal(): AbortSignal {
        this.#controller ??= new AbortController();

        if (this.#disconnected && !this.#controller.signal.aborted) {
            this.#controller.abort();
        }

        return this.#controller.signal;
    }

    #undiciSignal(): { signal: AbortSignal } {
        return { signal: super.signal };
    }
}

// Defined on the prototype because TypeScript types `signal` as a property, which a class may not override with an accessor.
Object.defineProperty(IncomingRequest.prototype, "signal", {
    configurable: true,
    get(this: IncomingRequest) {
        return this.readSignal();
    },
});

export default IncomingRequest;
