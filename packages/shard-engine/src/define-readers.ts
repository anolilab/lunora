/** What a getter of {@link defineReaders} calls: it is given the object the member was read on. */
type Reader = (self: object) => unknown;

interface SharedMember {
    descriptor: PropertyDescriptor;

    /**
     * Where an object keeps its reader of this member. One key per member, so spreading another object's members over this
     * one replaces no reader but theirs. Enumerable, so a copy of the own enumerable keys carries it beside the getter.
     */
    key: symbol;
}

/** One getter per member name, shared by every object that has the member. */
const sharedMembers = new Map<string, SharedMember>();

const sharedMember = (name: string): SharedMember => {
    let member = sharedMembers.get(name);

    if (member === undefined) {
        const key = Symbol(name);

        member = {
            descriptor: {
                configurable: true,
                enumerable: true,
                get(this: Record<symbol, Reader>): unknown {
                    return (this[key] as Reader)(this);
                },
            },
            key,
        };
        sharedMembers.set(name, member);
    }

    return member;
};

/**
 * `target` with a getter for each of `readers`, for an object built per request.
 *
 * Not `get name() {}` in the literal: that is a new function for every object, and V8 keeps an object's getters in its
 * hidden class. Each request then has a hidden class of its own, allocated where only a full collection frees it, and
 * with it everything the getter closes over, which for a function context is the whole request.
 */
const defineReaders = <T extends object, R extends Record<string, Reader>>(target: T, readers: R): T & { readonly [K in keyof R]: ReturnType<R[K]> } => {
    for (const [name, read] of Object.entries(readers)) {
        const { descriptor, key } = sharedMember(name);

        Object.defineProperty(target, key, { configurable: true, enumerable: true, value: read, writable: true });
        Object.defineProperty(target, name, descriptor);
    }

    return target as T & { readonly [K in keyof R]: ReturnType<R[K]> };
};

export default defineReaders;
