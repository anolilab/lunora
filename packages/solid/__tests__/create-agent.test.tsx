import type { FunctionReference } from "@lunora/client";
import { render } from "@solidjs/testing-library";
import { describe, expect, it } from "vitest";

import type { CreateAgentApi, CreateAgentOptions, CreateAgentResult } from "../src/create-agent";
import { createAgent } from "../src/create-agent";
import { LunoraProvider } from "../src/lunora-provider";
import { createFakeClient } from "./fake-client";

const makeRef = (reference: string): FunctionReference => {
    return { __lunoraRef: reference };
};

const THREAD_REF = "agents:agentThread";
const RUN_REF = "chat:startRun";
const CANCEL_REF = "chat:cancelRun";

const buildApi = (): CreateAgentApi =>
    ({
        agents: {
            agentThread: makeRef(THREAD_REF),
        },
    }) as unknown as CreateAgentApi;

const pushTo = (subscriptions: { functionPath: string; push: (value: unknown) => void }[], reference: string, value: unknown): void => {
    subscriptions.find((sub) => sub.functionPath === reference)?.push(value);
};

/** Mounts `createAgent` under a provider on a fresh fake client. */
const mount = (options: Partial<CreateAgentOptions> = {}): { agent: CreateAgentResult; fake: ReturnType<typeof createFakeClient> } => {
    const fake = createFakeClient();
    let agent!: CreateAgentResult;

    render(
        () => {
            agent = createAgent({ api: buildApi(), run: makeRef(RUN_REF) as FunctionReference<"mutation">, threadKey: "t1", ...options });

            return <pre>{String(agent.status())}</pre>;
        },
        { wrapper: (props) => <LunoraProvider client={fake.asClient}>{props.children}</LunoraProvider> },
    );

    return { agent, fake };
};

describe(createAgent, () => {
    it("subscribes to the thread channel and flows live status through", () => {
        const { agent, fake } = mount({ cancel: makeRef(CANCEL_REF) as FunctionReference<"mutation"> });

        expect(fake.subscriptions.map((sub) => sub.functionPath)).toStrictEqual([THREAD_REF]);
        expect(agent.status()).toBeUndefined();

        pushTo(fake.subscriptions, THREAD_REF, { instanceId: "wf-1", status: "running" });

        expect(agent.status()).toBe("running");
        expect(agent.thread()).toStrictEqual({ instanceId: "wf-1", status: "running" });
    });

    it("fires the run mutation with the input, thread key, and merged run args", async () => {
        const { agent, fake } = mount({ runArgs: { owner: "u_1" } });

        await agent.run("hello", { title: "greeting" });

        expect(fake.mutationCalls).toContainEqual({
            args: { input: "hello", owner: "u_1", threadKey: "t1", title: "greeting" },
            functionPath: RUN_REF,
        });
    });

    it("cancel is a no-op when no run is in flight", async () => {
        const { agent, fake } = mount({ cancel: makeRef(CANCEL_REF) as FunctionReference<"mutation"> });

        await agent.cancel();

        expect(fake.mutationCalls).toStrictEqual([]);
    });

    it("cancel terminates the in-flight run with the instanceId and thread key", async () => {
        const { agent, fake } = mount({ cancel: makeRef(CANCEL_REF) as FunctionReference<"mutation"> });

        pushTo(fake.subscriptions, THREAD_REF, { instanceId: "wf-1", status: "running" });

        await agent.cancel();

        expect(fake.mutationCalls).toContainEqual({ args: { instanceId: "wf-1", threadKey: "t1" }, functionPath: CANCEL_REF });
    });

    it("cancel is a no-op when no cancel mutation was supplied", async () => {
        const { agent, fake } = mount();

        pushTo(fake.subscriptions, THREAD_REF, { instanceId: "wf-1", status: "running" });

        await agent.cancel();

        expect(fake.mutationCalls).toStrictEqual([]);
    });

    // A session expiry or RLS denial on the thread/history subscription used to be
    // dropped: `status` simply froze with nothing to read and no handler to call.
    // Matches React's `useAgent` / `useAgentChat` error channel.
    it("surfaces a thread subscription error on `error` and through `onError`", () => {
        const seen: { code?: string; message: string }[] = [];
        const { agent, fake } = mount({ onError: (subscriptionError) => seen.push(subscriptionError) });

        fake.subscriptions.find((sub) => sub.functionPath === THREAD_REF)?.error({ code: "FORBIDDEN", message: "denied" });

        expect(agent.error()?.message).toBe("denied");
        expect(seen).toStrictEqual([{ code: "FORBIDDEN", message: "denied" }]);
    });
});
