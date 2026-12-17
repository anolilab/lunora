import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { StudioApp } from "../../src/app/app";
import { ADMIN_FUNCTIONS } from "../../src/lib/admin";
import { makeConnection } from "../../src/lib/connections";
import { loadRecentShards, recordShard } from "../../src/lib/shard-history";

const SAVED_KEY = "lunora-studio-connections";
const ALPHA = "https://alpha.example";
const BETA = "https://beta.example";

interface SentRequest {
    authorization: string | null;
    url: URL;
}

/** Every socket the page opened. It never connects: what matters here is which ones are closed again. */
class FakeSocket extends EventTarget {
    public static readonly opened: FakeSocket[] = [];

    public readonly url: string;

    public closed = false;

    public frames = 0;

    public readyState = 0;

    public constructor(url: string | URL) {
        super();
        this.url = String(url);
        FakeSocket.opened.push(this);
    }

    public close(): void {
        this.closed = true;
        this.readyState = 3;
    }

    public send(): void {
        this.frames += 1;
    }
}

const answer = (functionPath: string | undefined, table: string): unknown => {
    switch (functionPath) {
        case ADMIN_FUNCTIONS.getFunctionStats: {
            return { functions: [], sinceMs: 0 };
        }
        case ADMIN_FUNCTIONS.listTables: {
            return [{ name: table, rowCount: 1 }];
        }
        default: {
            return { columns: [], entries: [], rows: [], total: 0 };
        }
    }
};

/**
 * Two deployments behind `fetch`. Each names its own table, so a name on screen says whose data it is.
 * A host in `silent` never answers, which keeps whatever the page already had visible.
 */
const deployments = (tables: Record<string, string>, silent: ReadonlySet<string> = new Set()): SentRequest[] => {
    const sent: SentRequest[] = [];

    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
        const url = new URL(input instanceof Request ? input.url : String(input), globalThis.location.origin);

        sent.push({ authorization: new Headers(init?.headers).get("authorization"), url });

        if (silent.has(url.origin)) {
            return Promise.withResolvers<Response>().promise;
        }

        if (url.pathname.endsWith("/_lunora/admin/ws-token")) {
            return Response.json({ expiresAtMs: Date.now() + 60_000, token: `ticket-${url.host}` });
        }

        if (url.pathname.endsWith("/_lunora/admin/tokens/self")) {
            return Response.json({ expiresAt: Date.UTC(2030, 0, 2, 12), kind: "named", name: "ci", scopes: ["migrations"] });
        }

        if (url.pathname.endsWith("/_lunora/rpc")) {
            const { functionPath } = JSON.parse(init?.body as string) as { functionPath?: string };

            return Response.json({ result: answer(functionPath, tables[url.origin] ?? "unknown") });
        }

        return Response.json({});
    });

    return sent;
};

/** Fill in and submit the add form, at the gate or in the header popover. */
const connect = async (testId: string, draft: { name?: string; remember?: boolean; token: string; url?: string }): Promise<void> => {
    // The form is its own chunk, so it is not there on the first render.
    fireEvent.change(await screen.findByTestId(`${testId}-token`), { target: { value: draft.token } });
    fireEvent.change(screen.getByTestId(`${testId}-name`), { target: { value: draft.name ?? "" } });
    fireEvent.change(screen.getByTestId(`${testId}-url`), { target: { value: draft.url ?? "" } });

    if (draft.remember === true) {
        fireEvent.click(screen.getByTestId(`${testId}-remember`));
    }

    fireEvent.click(screen.getByTestId(`${testId}-submit`));
};

const activeName = async (): Promise<string | null> => {
    const trigger = await screen.findByTestId("dash-connection");

    return trigger.textContent;
};

const openSwitcher = async (): Promise<void> => {
    fireEvent.click(await screen.findByTestId("dash-connection"));
    await screen.findByTestId("dash-connections");
};

const addFromHeader = async (draft: Parameters<typeof connect>[1]): Promise<void> => {
    await openSwitcher();
    fireEvent.click(screen.getByTestId("dash-connection-add"));
    await connect("dash-connection-add", draft);
};

/** The shortcut that opens the operation console, and closes it again. */
const toggleConsole = (): void => {
    fireEvent.keyDown(document.body, { ctrlKey: true, key: "`" });
};

const stored = (): string => JSON.stringify([Object.entries(localStorage), Object.entries(sessionStorage)]);

describe("studio connections", () => {
    beforeEach(() => {
        FakeSocket.opened.length = 0;
        vi.stubGlobal("WebSocket", FakeSocket);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        localStorage.clear();
        sessionStorage.clear();
        globalThis.history.replaceState(undefined, "", "/");
    });

    it("leaves nothing of one deployment behind when it switches to another", async () => {
        expect.hasAssertions();

        // Beta never answers: anything on screen after the switch can only be left over from alpha.
        const sent = deployments({ [ALPHA]: "alpha_orders" }, new Set([BETA]));
        // An embedding page's own cache, which outlives the studio's remount.
        const parent = new QueryClient();

        render(
            <QueryClientProvider client={parent}>
                <StudioApp />
            </QueryClientProvider>,
        );
        await connect("lunora-studio-login", { name: "alpha", token: "token-a", url: ALPHA });
        fireEvent.click(await screen.findByTestId("dash-tab-data"));

        await expect(screen.findAllByText("alpha_orders", undefined, { timeout: 5000 })).resolves.not.toHaveLength(0);

        await waitFor(() => {
            expect(FakeSocket.opened.some((socket) => socket.url.includes("alpha.example"))).toBe(true);
        });

        globalThis.history.replaceState(globalThis.history.state, "", "/data?table=alpha_orders");

        const before = sent.length;
        const left = [...FakeSocket.opened];

        await addFromHeader({ name: "beta", token: "token-b", url: BETA });

        await expect(activeName()).resolves.toBe("beta");
        expect(screen.queryAllByText("alpha_orders")).toHaveLength(0);
        expect(left.every((socket) => socket.closed)).toBe(true);
        expect(parent.getQueryCache().getAll()).toHaveLength(0);
        expect(globalThis.location.href).not.toContain("alpha_orders");
        expect(sent.slice(before).filter((request) => request.url.origin === BETA && request.authorization !== "Bearer token-b")).toHaveLength(0);

        // The new studio is in use now, and the old client answers for nothing in it.
        const settled = sent.length;

        fireEvent.click(screen.getByTestId("dash-tab-home"));

        await waitFor(() => {
            expect(sent.length).toBeGreaterThan(settled);
        });

        expect(sent.slice(settled).filter((request) => request.url.origin === ALPHA)).toHaveLength(0);
    });

    it("clears the token and the shards that a studio without connections left in the tab", async () => {
        expect.assertions(1);

        sessionStorage.setItem("lunora-studio-admin-token", "s3cret");
        sessionStorage.setItem("lunora-studio-recent-shards", JSON.stringify(["room-1"]));
        deployments({});
        render(<StudioApp />);

        await screen.findByTestId("lunora-studio-login-token");

        expect(stored()).not.toMatch(/s3cret|room-1/u);
    });

    it("starts the operation tape again for the next deployment", async () => {
        expect.hasAssertions();

        deployments({ [ALPHA]: "alpha_orders" }, new Set([BETA]));
        render(<StudioApp />);
        await connect("lunora-studio-login", { name: "alpha", token: "token-a", url: ALPHA });
        fireEvent.click(await screen.findByTestId("dash-tab-data"));
        fireEvent.click(await screen.findByTestId("db-table-alpha_orders"));
        toggleConsole();

        // The control: opening a table lands on the tape under its name.
        await waitFor(() => {
            expect(screen.getByTestId("lunora-operation-console").textContent).toContain("alpha_orders");
        });

        await addFromHeader({ name: "beta", token: "token-b", url: BETA });

        await expect(activeName()).resolves.toBe("beta");

        toggleConsole();

        expect(screen.getByTestId("lunora-operation-console").textContent).not.toContain("alpha_orders");
    });

    it("leaves another mounted studio's operation tape alone when one is cleared or unmounted", async () => {
        expect.hasAssertions();

        deployments({});

        const { container: alpha } = render(<StudioApp adminToken="token-a" baseUrl={ALPHA} />);
        const { container: beta, unmount: unmountBeta } = render(<StudioApp adminToken="token-b" baseUrl={BETA} />);

        await within(alpha).findByTestId("dash-connection");
        await within(beta).findByTestId("dash-connection");
        // One shortcut for the window, so it opens both consoles.
        toggleConsole();

        const recorded = (): number => within(alpha).queryAllByTestId("oc-row").length;

        await waitFor(() => {
            expect(recorded()).toBeGreaterThan(0);
        });

        const before = recorded();

        fireEvent.click(within(beta).getByTestId("oc-clear"));

        expect(within(beta).queryAllByTestId("oc-row")).toHaveLength(0);
        expect(recorded()).toBeGreaterThanOrEqual(before);

        unmountBeta();

        expect(recorded()).toBeGreaterThanOrEqual(before);
    });

    it("keeps each connection's recent shards across a switch, and drops them when it is forgotten", async () => {
        expect.assertions(6);

        deployments({});
        render(<StudioApp />);
        await connect("lunora-studio-login", { name: "alpha", token: "s3cret", url: ALPHA });
        await activeName();

        const { id } = makeConnection({ name: "alpha", source: "tab", url: ALPHA });
        const suggested = async (): Promise<(string | null)[]> => {
            fireEvent.click(await screen.findByTestId("dash-tab-data"));
            await screen.findByTestId("db-shard-input");

            return screen.queryAllByRole("option", { hidden: true }).map((option) => option.getAttribute("value"));
        };

        recordShard(id, "alpha-shard");

        await addFromHeader({ name: "beta", token: "token-b", url: BETA });

        await expect(activeName()).resolves.toBe("beta");
        await expect(suggested()).resolves.not.toContain("alpha-shard");

        await openSwitcher();
        fireEvent.click(screen.getByTestId("dash-connection-item-alpha"));

        await expect(activeName()).resolves.toBe("alpha");
        await expect(suggested()).resolves.toContain("alpha-shard");
        expect(Object.keys(sessionStorage).join(" ")).not.toContain("s3cret");

        await openSwitcher();
        fireEvent.click(screen.getByTestId("dash-connection-forget-alpha"));
        fireEvent.click(screen.getByTestId("dash-connection-forget-alpha-confirm"));

        expect(loadRecentShards(id)).toStrictEqual([]);
    });

    it("keeps a token in memory unless asked to remember it, so a reload asks again", async () => {
        expect.assertions(3);

        deployments({});

        const { unmount } = render(<StudioApp />);

        await connect("lunora-studio-login", { token: "s3cret" });

        // Without a name the connection is called after its host.
        await expect(activeName()).resolves.toBe(globalThis.location.host);
        expect(stored()).not.toContain("s3cret");

        unmount();
        render(<StudioApp />);

        await expect(screen.findByTestId("lunora-studio-login")).resolves.toBeDefined();
    });

    it("restores a remembered connection after a reload, and forgets it on request", async () => {
        expect.assertions(5);

        deployments({});

        const { unmount } = render(<StudioApp />);

        await connect("lunora-studio-login", { name: "alpha", remember: true, token: "s3cret", url: ALPHA });
        await activeName();

        expect(localStorage.getItem(SAVED_KEY)).toContain("s3cret");

        unmount();
        render(<StudioApp />);

        await expect(activeName()).resolves.toBe("alpha");

        await openSwitcher();
        fireEvent.click(screen.getByTestId("dash-connection-forget-alpha"));
        fireEvent.click(screen.getByTestId("dash-connection-forget-alpha-confirm"));

        await expect(screen.findByTestId("lunora-studio-login")).resolves.toBeDefined();
        expect(screen.queryByTestId("dash-connection-item-alpha")).toBeNull();
        expect(stored()).not.toContain("s3cret");
    });

    it("asks rather than opens another deployment when the one in use is gone after a reload", async () => {
        expect.assertions(3);

        deployments({});

        const { unmount } = render(<StudioApp adminToken="injected" baseUrl={ALPHA} />);

        await addFromHeader({ name: "beta", token: "token-b", url: BETA });

        await expect(activeName()).resolves.toBe("beta");

        unmount();
        render(<StudioApp adminToken="injected" baseUrl={ALPHA} />);

        // Beta lived in memory only. Landing on alpha unasked would put an operator on the wrong deployment.
        await expect(screen.findByTestId("lunora-studio-login")).resolves.toBeDefined();

        fireEvent.click(screen.getByTestId("dash-connection-item-alpha.example"));

        await expect(activeName()).resolves.toBe("alpha.example");
    });

    it("still asks after a reload when the operator forgot the connection in use", async () => {
        expect.assertions(2);

        deployments({});

        const { unmount } = render(<StudioApp adminToken="injected" baseUrl={ALPHA} />);

        await addFromHeader({ name: "beta", token: "token-b", url: BETA });

        await expect(activeName()).resolves.toBe("beta");

        await openSwitcher();
        fireEvent.click(screen.getByTestId("dash-connection-forget-beta"));
        fireEvent.click(screen.getByTestId("dash-connection-forget-beta-confirm"));
        await screen.findByTestId("lunora-studio-login");

        unmount();
        render(<StudioApp adminToken="injected" baseUrl={ALPHA} />);

        await expect(screen.findByTestId("lunora-studio-login")).resolves.toBeDefined();
    });

    it("keeps its choice apart from a studio mounted at another path in the same tab", async () => {
        expect.assertions(2);

        deployments({});

        const { unmount } = render(<StudioApp adminToken="injected" basePath="/one" baseUrl={ALPHA} />);

        await addFromHeader({ name: "beta", token: "token-b", url: BETA });

        await expect(activeName()).resolves.toBe("beta");

        unmount();
        render(<StudioApp adminToken="injected" basePath="/two" baseUrl={ALPHA} />);

        await expect(activeName()).resolves.toBe("alpha.example");
    });

    it("takes the choice of the path it is moved to, and leaves the old path's choice alone", async () => {
        expect.assertions(3);

        deployments({});

        const { rerender } = render(<StudioApp adminToken="injected" basePath="/one" baseUrl={ALPHA} />);

        await addFromHeader({ name: "beta", token: "token-b", url: BETA });

        await expect(activeName()).resolves.toBe("beta");

        rerender(<StudioApp adminToken="injected" basePath="/two" baseUrl={ALPHA} />);

        await waitFor(() => {
            expect(screen.getByTestId("dash-connection").textContent).toBe("alpha.example");
        });

        rerender(<StudioApp adminToken="injected" basePath="/one" baseUrl={ALPHA} />);

        await waitFor(() => {
            expect(screen.getByTestId("dash-connection").textContent).toBe("beta");
        });
    });

    it("never writes a token the page injected to storage, and offers no way to forget it", async () => {
        expect.assertions(3);

        deployments({});
        render(<StudioApp adminToken="injected" baseUrl={ALPHA} />);

        await addFromHeader({ name: "beta", remember: true, token: "token-b", url: BETA });
        await openSwitcher();

        expect(screen.queryByTestId("dash-connection-forget-alpha.example")).toBeNull();

        fireEvent.click(screen.getByTestId("dash-connection-item-alpha.example"));

        await expect(activeName()).resolves.toBe("alpha.example");
        expect(stored()).not.toContain("injected");
    });

    it("leaves out a saved connection whose URL would send its token in the clear", async () => {
        expect.assertions(2);

        localStorage.setItem(SAVED_KEY, JSON.stringify([{ name: "mine", token: "s3cret", url: "http://beta.example" }]));

        const sent = deployments({});

        render(<StudioApp />);

        await expect(screen.findByLabelText(/admin token/iu)).resolves.toBeDefined();
        expect(sent).toHaveLength(0);
    });

    it("refuses a host's list that names two deployments alike", () => {
        expect.assertions(1);

        vi.spyOn(console, "error").mockImplementation(() => {});

        expect(() =>
            render(
                <StudioApp
                    connections={[
                        { baseUrl: "/production", name: "app" },
                        { baseUrl: "/staging", name: "app" },
                    ]}
                />,
            ),
        ).toThrow('two connections are named "app"');
    });

    it("switches between a host's fixed connections without a token in the page", async () => {
        expect.hasAssertions();

        // A connection saved earlier on this origin is not the host's, so it stays out of the list.
        localStorage.setItem(SAVED_KEY, JSON.stringify([{ name: "mine", token: "s3cret", url: BETA }]));

        const sent = deployments({});

        render(
            <StudioApp
                connections={[
                    { baseUrl: "/production", name: "production" },
                    { baseUrl: "/staging", name: "staging" },
                ]}
            />,
        );

        await expect(activeName()).resolves.toBe("production");

        await openSwitcher();

        expect(within(screen.getByTestId("dash-connections")).getAllByRole("listitem")).toHaveLength(2);
        expect(screen.queryByTestId("dash-connection-add")).toBeNull();

        fireEvent.click(screen.getByTestId("dash-connection-item-staging"));

        await expect(activeName()).resolves.toBe("staging");

        // A live panel, so the page also needs a ticket for its socket.
        fireEvent.click(screen.getByTestId("dash-tab-data"));

        await waitFor(() => {
            expect(sent.some((request) => request.url.pathname === "/staging/_lunora/admin/ws-token")).toBe(true);
        });

        expect(sent.every((request) => request.authorization === null)).toBe(true);
        expect(sent.every((request) => request.url.origin === globalThis.location.origin)).toBe(true);
    });

    it("says so when a host supplies an empty list, and offers no token form", async () => {
        expect.assertions(2);

        render(<StudioApp connections={[]} />);

        const gate = await screen.findByTestId("lunora-studio-login");

        expect(gate.textContent).toContain("no connections configured");
        expect(screen.queryByTestId("lunora-studio-login-form")).toBeNull();
    });

    it("refuses a name already in use and a URL without a scheme, keeping what was typed", async () => {
        expect.assertions(4);

        deployments({});
        render(<StudioApp adminToken="injected" baseUrl={ALPHA} />);

        await addFromHeader({ name: "alpha.example", token: "token-b", url: BETA });

        expect(screen.getByTestId("dash-connection-add-name-error")).toBeDefined();

        await connect("dash-connection-add", { name: "beta", token: "token-b", url: "beta.example" });

        expect(screen.getByTestId("dash-connection-add-url-error")).toBeDefined();
        expect(screen.getByTestId<HTMLInputElement>("dash-connection-add-token").value).toBe("token-b");
        await expect(activeName()).resolves.toBe("alpha.example");
    });

    it("gives the switcher the studio's dark theme, though it mounts outside the studio's root", async () => {
        expect.assertions(2);

        localStorage.setItem("lunora-studio-theme", "dark");
        deployments({});
        render(<StudioApp adminToken="injected" baseUrl={ALPHA} />);
        await openSwitcher();

        const list = screen.getByTestId("dash-connections");

        expect(screen.getByTestId("lunora-studio-app").contains(list)).toBe(false);
        expect(list.matches(".dark *")).toBe(true);
    });

    it("shows the active token's name, scopes and expiry", async () => {
        expect.assertions(4);

        deployments({});
        render(<StudioApp adminToken="injected" baseUrl={ALPHA} />);
        await openSwitcher();

        await expect(screen.findByText("Named token ci")).resolves.toBeDefined();

        const details = screen.getByTestId("dash-connection-token").textContent;

        expect(details).toContain("Scopes: migrations");
        expect(details).toContain("2030");
        expect(details).not.toContain("injected");
    });
});
