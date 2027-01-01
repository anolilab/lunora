/** What a getter of {@link defineReaders} calls: it is given the object the member was read on. */
type Reader = (self: object) => unknown;

/** Where an object keeps its readers. Enumerable, so a copy of its own enumerable keys carries it beside the getters that need it. */
const READERS = Symbol("lunora.readers");

/** One getter per member name, shared by every object that has the member. */
const sharedGetters = new Map<string, PropertyDescriptor>();

const sharedGetter = (name: string): PropertyDescriptor => {
    let descriptor = sharedGetters.get(name);

    if (descriptor === undefined) {
        descriptor = {
            configurable: true,
            enumerable: true,
            get(this: Record<typeof READERS, Record<string, Reader>>): unknown {
                return (this[READERS][name] as Reader)(this);
            },
        };
        sharedGetters.set(name, descriptor);
    }

    return descriptor;
};

/**
 * `target` with a getter for each of `readers`, for an object built per request.
 *
 * Not `get name() {}` in the literal: that is a new function for every object, and V8 keeps an object's getters in its
 * hidden class. Each request then has a hidden class of its own, allocated where only a full collection frees it, and
 * with it everything the getter closes over, which for a function context is the whole request.
 */
const defineReaders = <T extends object, R extends Record<string, Reader>>(target: T, readers: R): T & { readonly [K in keyof R]: ReturnType<R[K]> } => {
    Object.defineProperty(target, READERS, { configurable: true, enumerable: true, value: readers, writable: true });

    for (const name of Object.keys(readers)) {
        Object.defineProperty(target, name, sharedGetter(name));
    }

    return target as T & { readonly [K in keyof R]: ReturnType<R[K]> };
};

export default defineReaders;
