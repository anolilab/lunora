import type { LunoraClient } from "@lunora/client";
import { render } from "@solidjs/testing-library";
import { createSignal } from "solid-js";
import { describe, expect, it, vi } from "vitest";

import type { FlagSchema } from "../src/create-flag";
import { createFlag, createFlags } from "../src/create-flag";
import { LunoraProvider } from "../src/lunora-provider";
import { createFakeClient } from "./fake-client";

/** The reserved reactive channel every flag read subscribes to. */
const FLAGS_REF = "__lunora_flags__:eval";

/** Accepts `{ columns: number }` and derives `wide`, so a passing value is visibly the schema's output. */
const layoutSchema: FlagSchema<{ columns: number; wide: boolean }> = {
    "~standard": {
        validate: (value) => {
            const { columns } = value as { columns?: unknown };

            return typeof columns === "number" ? { value: { columns, wide: columns > 2 } } : { issues: [{ message: "columns must be a number" }] };
        },
    },
};

describe(createFlag, () => {
    it("subscribes on the reserved flags channel, reads the default until a value lands, then updates", () => {
        const fake = createFakeClient();

        const { container } = render(
            () => {
                const enabled = createFlag("dark-mode", false);

                return <pre>{String(enabled())}</pre>;
            },
            { wrapper: (props) => <LunoraProvider client={fake.asClient}>{props.children}</LunoraProvider> },
        );

        expect(fake.subscriptions).toHaveLength(1);
        expect(fake.subscriptions[0]?.functionPath).toBe(FLAGS_REF);
        expect(container.textContent).toBe("false");

        fake.subscriptions[0]?.push(true);

        expect(container.textContent).toBe("true");
    });

    it("sends the flag key, inferred type, and default as subscribe args", () => {
        const fake = createFakeClient();

        render(
            () => {
                const hero = createFlag("hero", "control");

                return <pre>{hero()}</pre>;
            },
            { wrapper: (props) => <LunoraProvider client={fake.asClient}>{props.children}</LunoraProvider> },
        );

        expect(fake.subscriptions[0]?.args).toStrictEqual({ default: "control", key: "hero", type: "string" });
    });

    it("re-subscribes and resets to the default when a reactive key changes", () => {
        const fake = createFakeClient();
        const [key, setKey] = createSignal("alpha");

        const { container } = render(
            () => {
                const enabled = createFlag(key, false);

                return <pre>{String(enabled())}</pre>;
            },
            { wrapper: (props) => <LunoraProvider client={fake.asClient}>{props.children}</LunoraProvider> },
        );

        fake.subscriptions[0]?.push(true);

        expect(container.textContent).toBe("true");

        // A different key is a different flag — the old subscription is torn down,
        // the prior `true` dropped, and a fresh subscription opened.
        setKey("beta");

        expect(fake.subscriptions).toHaveLength(2);
        expect(fake.subscriptions[0]?.unsubscribed).toBe(true);
        expect(container.textContent).toBe("false");
    });

    it("fails open — a thrown subscribe keeps the default", () => {
        const throwing = {
            subscribe: () => {
                throw new Error("socket closed");
            },
        } as unknown as LunoraClient;

        const { container } = render(
            () => {
                const enabled = createFlag("dark-mode", false);

                return <pre>{String(enabled())}</pre>;
            },
            { wrapper: (props) => <LunoraProvider client={throwing}>{props.children}</LunoraProvider> },
        );

        expect(container.textContent).toBe("false");
    });

    it("tears down the subscription on unmount", () => {
        const fake = createFakeClient();

        const { unmount } = render(
            () => {
                const enabled = createFlag("dark-mode", false);

                return <pre>{String(enabled())}</pre>;
            },
            { wrapper: (props) => <LunoraProvider client={fake.asClient}>{props.children}</LunoraProvider> },
        );

        expect(fake.subscriptions[0]?.unsubscribed).toBe(false);

        unmount();

        expect(fake.subscriptions[0]?.unsubscribed).toBe(true);
    });
});

describe("createFlag fail-open contract", () => {
    it("resolves back to the default on a server-pushed evaluation error", () => {
        // Regression: the docblock promises "a provider error resolves the default",
        // but only an ATTACH throw honoured it. A provider that started failing
        // mid-session kept serving the last resolved value — e.g. an experiment arm
        // that should have been rolled back.
        const fake = createFakeClient();

        const { container } = render(
            () => {
                const hero = createFlag("hero", "control");

                return <pre>{hero()}</pre>;
            },
            { wrapper: (props) => <LunoraProvider client={fake.asClient}>{props.children}</LunoraProvider> },
        );

        fake.subscriptions[0]?.push("variant-b");

        expect(container.textContent).toBe("variant-b");

        fake.subscriptions[0]?.error({ message: "provider unavailable" });

        expect(container.textContent).toBe("control");
    });

    it("resolves the schema's output, and the default for a value that fails it", () => {
        const log = vi.spyOn(console, "error").mockImplementation(() => {});
        const fake = createFakeClient();

        const { container } = render(
            () => {
                const layout = createFlag("layout", { columns: 1, wide: false }, { schema: layoutSchema });

                return <pre>{JSON.stringify(layout())}</pre>;
            },
            { wrapper: (props) => <LunoraProvider client={fake.asClient}>{props.children}</LunoraProvider> },
        );

        fake.subscriptions[0]?.push({ columns: 3 });

        expect(container.textContent).toBe('{"columns":3,"wide":true}');

        fake.subscriptions[0]?.push({ columns: "three" });

        expect(container.textContent).toBe('{"columns":1,"wide":false}');

        log.mockRestore();
    });
});

describe(createFlags, () => {
    it("opens one subscription per key and resolves each independently", () => {
        const fake = createFakeClient();

        const { container } = render(
            () => {
                const flags = createFlags({ "dark-mode": false, "page-size": 10 });

                return <pre>{JSON.stringify(flags())}</pre>;
            },
            { wrapper: (props) => <LunoraProvider client={fake.asClient}>{props.children}</LunoraProvider> },
        );

        expect(fake.subscriptions).toHaveLength(2);
        expect(container.textContent).toBe(JSON.stringify({ "dark-mode": false, "page-size": 10 }));

        fake.subscriptions.find((sub) => sub.args["key"] === "dark-mode")?.push(true);
        fake.subscriptions.find((sub) => sub.args["key"] === "page-size")?.push(50);

        expect(container.textContent).toBe(JSON.stringify({ "dark-mode": true, "page-size": 50 }));
    });

    it("fails open per key on a server-pushed evaluation error", () => {
        const fake = createFakeClient();

        const { container } = render(
            () => {
                const flags = createFlags({ "dark-mode": false, "page-size": 10 });

                return <pre>{JSON.stringify(flags())}</pre>;
            },
            { wrapper: (props) => <LunoraProvider client={fake.asClient}>{props.children}</LunoraProvider> },
        );

        const dark = fake.subscriptions.find((sub) => sub.args["key"] === "dark-mode");

        dark?.push(true);
        fake.subscriptions.find((sub) => sub.args["key"] === "page-size")?.push(50);

        expect(container.textContent).toBe(JSON.stringify({ "dark-mode": true, "page-size": 50 }));

        // Only the failing flag reverts; the healthy one keeps its resolved value.
        dark?.error({ message: "provider unavailable" });

        expect(container.textContent).toBe(JSON.stringify({ "dark-mode": false, "page-size": 50 }));
    });
});
