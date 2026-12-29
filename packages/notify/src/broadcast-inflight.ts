import type { LunoraPush } from "./types";

/** Per-runtime registry of in-flight queue page executions, keyed by delivery id. */
type InflightBroadcasts = Map<string, Promise<unknown>>;

const registries = new WeakMap<LunoraPush, InflightBroadcasts>();

/** Attach a facade to the shared runtime registry it was built from. */
const registerBroadcastInflight = (push: LunoraPush, registry: InflightBroadcasts): void => {
    registries.set(push, registry);
};

/** The registry for `push`; facades not built by `createNotify` keep their own map. */
const getBroadcastInflight = (push: LunoraPush): InflightBroadcasts => {
    let registry = registries.get(push);

    if (registry === undefined) {
        registry = new Map();
        registries.set(push, registry);
    }

    return registry;
};

export { getBroadcastInflight, registerBroadcastInflight };
export type { InflightBroadcasts };
