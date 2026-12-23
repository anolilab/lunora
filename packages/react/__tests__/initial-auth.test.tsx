import { LunoraClient } from "@lunora/client";
import { act, render } from "@testing-library/react";
import type { ReactElement } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { SessionFixture } from "../../client/__tests__/lib/session-fixture";
import { ADA, BOB, createSessionFixture } from "../../client/__tests__/lib/session-fixture";
import type { InitialAuth } from "../src";
import { Authenticated, AuthLoading, LunoraProvider, Unauthenticated, useAuth } from "../src";

const SIGNED_OUT: InitialAuth = { status: "unauthenticated", user: null };

const createClient = (): SessionFixture<LunoraClient> => createSessionFixture((options) => new LunoraClient(options));

const Who = (): ReactElement => {
    const { user } = useAuth();

    return <i>{user?.id ?? "nobody"}</i>;
};

const Page = ({ client, initialAuth }: { client: LunoraClient; initialAuth?: InitialAuth }): ReactElement => (
    <LunoraProvider client={client} initialAuth={initialAuth}>
        <Authenticated>in:</Authenticated>
        <AuthLoading>loading:</AuthLoading>
        <Unauthenticated>out:</Unauthenticated>
        <Who />
    </LunoraProvider>
);

describe("lunoraProvider initialAuth", () => {
    it("renders each request's own session from one shared client, and none where none was given", () => {
        expect.hasAssertions();

        const { client, fetchImpl } = createClient();

        expect(renderToString(<Page client={client} initialAuth={ADA} />)).toBe("in:<i>ada</i>");
        expect(renderToString(<Page client={client} initialAuth={BOB} />)).toBe("in:<i>bob</i>");
        expect(renderToString(<Page client={client} initialAuth={SIGNED_OUT} />)).toBe("out:<i>nobody</i>");
        expect(renderToString(<Page client={client} />)).toBe("loading:<i>nobody</i>");
        expect(fetchImpl).not.toHaveBeenCalled();

        client.close();
    });

    it("hydrates the server's markup without a mismatch, then takes the server's answer", async () => {
        expect.hasAssertions();

        const { answer, client, fetchImpl } = createClient();
        const container = document.createElement("div");
        const onRecoverableError = vi.fn<() => void>();

        container.innerHTML = renderToString(<Page client={client} initialAuth={ADA} />);

        const root = await act(async () => hydrateRoot(container, <Page client={client} initialAuth={ADA} />, { onRecoverableError }));

        expect(container.textContent).toBe("in:ada");
        expect(onRecoverableError).not.toHaveBeenCalled();
        expect(fetchImpl).toHaveBeenCalledTimes(1);

        await act(async () => {
            answer(null);
        });
        await vi.waitFor(() => {
            expect(container.textContent).toBe("out:nobody");
        });

        act(() => {
            root.unmount();
        });
        client.close();
    });

    it("matches the server's markup in a tree that hydrates after the answer landed", async () => {
        expect.hasAssertions();

        const { answer, client } = createClient();
        const container = document.createElement("div");
        const onRecoverableError = vi.fn<() => void>();

        container.innerHTML = renderToString(<Page client={client} initialAuth={ADA} />);

        const view = render(<Page client={client} initialAuth={ADA} />);

        await act(async () => {
            answer(null);
        });
        await vi.waitFor(() => {
            expect(view.container.textContent).toBe("out:nobody");
        });

        const root = await act(async () => hydrateRoot(container, <Page client={client} initialAuth={ADA} />, { onRecoverableError }));

        expect(onRecoverableError).not.toHaveBeenCalled();
        expect(container.textContent).toBe("out:nobody");

        act(() => {
            root.unmount();
        });
        client.close();
    });

    it("does not carry over to a client swapped in later", () => {
        expect.hasAssertions();

        const { client } = createClient();
        const { client: next } = createClient();
        const { container, rerender } = render(<Page client={client} initialAuth={ADA} />);

        expect(container.textContent).toBe("in:ada");

        rerender(<Page client={next} initialAuth={ADA} />);

        expect(container.textContent).toBe("loading:nobody");

        client.close();
        next.close();
    });
});
