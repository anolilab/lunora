import type { FunctionReference, LunoraClient } from "@lunora/client";
import { act, render } from "@testing-library/react";
import type { ReactNode } from "react";

import type { AdapterDriver, Mounted } from "../../client/__tests__/lib/adapter-scenarios";
import { PRESENCE } from "../../client/__tests__/lib/adapter-scenarios";
import type { LunoraProvider, useMutation, usePresence, useQueryProvenance, useSubscription } from "../src";

/** The hooks a driver needs — taken as a parameter so `@lunora/react-native`'s barrel can be driven the same way. */
interface ReactHooks {
    LunoraProvider: typeof LunoraProvider;
    useMutation: typeof useMutation;
    usePresence: typeof usePresence;
    // Structural, not `typeof useQuery`: the barrel of `@lunora/react-native` reads the built declarations, whose `QueryValue` is not
    // the alias this source resolves, and two copies of a conditional type are not assignable to each other.
    useQuery: (function_: FunctionReference, args: Record<string, unknown>, options?: { shardKey?: string }) => unknown;
    useQueryProvenance: typeof useQueryProvenance;
    useSubscription: typeof useSubscription;
}

/** Mounts each hook under `LunoraProvider` with Testing Library; `dispose` unmounts the tree. */
const createReactDriver = (hooks: ReactHooks): AdapterDriver => {
    const { LunoraProvider: Provider } = hooks;

    const mount = <T,>(client: unknown, useProbe: () => T): Mounted<T> => {
        let latest: T | undefined;

        const Probe = (): ReactNode => {
            latest = useProbe();

            return null;
        };

        const { unmount } = render(
            <Provider client={client as LunoraClient}>
                <Probe />
            </Provider>,
        );

        return { current: () => latest as T, dispose: unmount };
    };

    return {
        act: async (fn) => {
            await act(async () => {
                await fn();
            });
        },
        mutation: (client, ref) => mount(client, () => hooks.useMutation(ref).mutate),
        presence: (client, { intervalMs, leave, sessionId = PRESENCE.sessionId }) =>
            mount(
                client,
                () =>
                    hooks.usePresence(PRESENCE.roomId, {
                        heartbeat: PRESENCE.heartbeat,
                        intervalMs,
                        ...(leave === undefined ? {} : { leave }),
                        listPresent: PRESENCE.listPresent,
                        sessionId,
                    }).present,
            ),
        provenance: (client, ref, args) => mount(client, () => hooks.useQueryProvenance(ref, args)),
        query: (client, ref, args, options) => mount(client, () => hooks.useQuery(ref, args, options)),
        subscription: (client, ref, args, { onError }) => mount(client, () => hooks.useSubscription(ref, args, { onError }).data),
    };
};

export default createReactDriver;
