import { afterEach, describe, expect, it, vi } from "vitest";

import type { AuthClient, AuthResponse, ControllerContext, SessionData } from "../../src/core";
import { createImpersonationController, DEFAULT_LOCALIZATION, impersonationLabel, resolveContext } from "../../src/core";
import { ok } from "../fake-client";

const IMPERSONATED: SessionData = { session: { impersonatedBy: "admin-1" }, user: { email: "ada@x.dev", name: "Ada" } };
const OWN: SessionData = { session: { impersonatedBy: null }, user: { email: "root@x.dev", name: "Root" } };

/** A client whose session is whatever `current` holds, until an impersonation stops. */
const sessionClient = (initial: SessionData) => {
    const holder = { current: initial };
    const getSession = vi.fn(() => ok(holder.current));
    const stopImpersonating = vi.fn((): Promise<AuthResponse<SessionData>> => {
        holder.current = OWN;

        return ok(OWN);
    });

    return { client: { admin: { stopImpersonating }, getSession } as unknown as AuthClient, getSession, holder, stopImpersonating };
};

const makeContext = (authClient: AuthClient) => {
    const nav = { navigate: vi.fn(), replace: vi.fn() };
    const onError = vi.fn();
    const context: ControllerContext = resolveContext({ authClient, nav, onError, redirects: { afterSignIn: "/app" } });

    return { context, nav, onError };
};

type Impersonation = ReturnType<typeof createImpersonationController>;

const controllers: Impersonation[] = [];

const create = (...args: Parameters<typeof createImpersonationController>): Impersonation => {
    const controller = createImpersonationController(...args);

    controllers.push(controller);

    return controller;
};

/** Resolves on the controller's next push. */
const nextChange = async (controller: Impersonation): Promise<void> =>
    new Promise((resolve) => {
        const stop = controller.subscribe(() => {
            stop();
            resolve();
        });
    });

afterEach(() => {
    // The session-change listeners are module-level, so a live controller would
    // answer the next test's announcement.
    for (const controller of controllers.splice(0)) {
        controller.destroy();
    }

    vi.unstubAllGlobals();
});

describe("createImpersonationController", () => {
    it("names the user while the session is impersonated, and nobody otherwise", async () => {
        expect.assertions(2);

        const impersonated = create(makeContext(sessionClient(IMPERSONATED).client).context, { autoLoad: false });
        const own = create(makeContext(sessionClient(OWN).client).context, { autoLoad: false });

        await impersonated.actions.refetch();
        await own.actions.refetch();

        expect(impersonated.getState().user).toStrictEqual(IMPERSONATED.user);
        expect(own.getState().user).toBeUndefined();
    });

    it("hands the session back, then navigates", async () => {
        expect.assertions(4);

        const { client, stopImpersonating } = sessionClient(IMPERSONATED);
        const { context, nav } = makeContext(client);
        const controller = create(context, { autoLoad: false });

        await controller.actions.refetch();

        expect(controller.getState().user).toBeDefined();

        await controller.actions.stop();

        expect(stopImpersonating).toHaveBeenCalledTimes(1);
        expect(controller.getState().user).toBeUndefined();
        expect(nav.navigate).toHaveBeenCalledWith("/app");
    });

    it("keeps the banner and shows the refusal when the server does not end it", async () => {
        expect.assertions(4);

        const { client, stopImpersonating } = sessionClient(IMPERSONATED);
        const { context, nav, onError } = makeContext(client);

        stopImpersonating.mockResolvedValueOnce({ data: null, error: { message: "Failed to find admin session" } });

        const controller = create(context, { autoLoad: false });

        await controller.actions.refetch();
        await controller.actions.stop();

        expect(controller.getState()).toMatchObject({ status: "error", user: IMPERSONATED.user });
        expect(controller.getState().error).toBeDefined();
        expect(nav.navigate).not.toHaveBeenCalled();
        expect(onError).toHaveBeenCalledTimes(1);
    });

    it("keeps the banner when a later session read fails", async () => {
        expect.assertions(1);

        const { client, getSession } = sessionClient(IMPERSONATED);
        const controller = create(makeContext(client).context, { autoLoad: false });

        await controller.actions.refetch();
        getSession.mockRejectedValueOnce(new Error("offline"));
        await controller.actions.refetch();

        expect(controller.getState().user).toStrictEqual(IMPERSONATED.user);
    });

    it("appears when an impersonation starts elsewhere on the page, without a remount", async () => {
        expect.assertions(2);

        const { client, holder } = sessionClient(OWN);
        const { context } = makeContext(client);
        const controller = create(context);

        await nextChange(controller);

        expect(controller.getState().user).toBeUndefined();

        const changed = nextChange(controller);

        holder.current = IMPERSONATED;
        // A different provider's context: the admin card and the app shell need not share one.
        makeContext(client).context.onSessionChange?.();
        await changed;

        expect(controller.getState().user).toStrictEqual(IMPERSONATED.user);
    });

    it("stops listening once destroyed", () => {
        expect.assertions(1);

        const { client, getSession } = sessionClient(OWN);
        const { context } = makeContext(client);
        const controller = create(context);

        controller.subscribe(() => undefined);
        controller.destroy();
        getSession.mockClear();
        context.onSessionChange?.();

        expect(getSession).not.toHaveBeenCalled();
    });

    it("asks for no session on a server", () => {
        expect.assertions(1);

        vi.stubGlobal("location", undefined);

        const { client, getSession } = sessionClient(IMPERSONATED);
        const { context } = makeContext(client);

        create(context).subscribe(() => undefined);
        context.onSessionChange?.();

        expect(getSession).not.toHaveBeenCalled();
    });
});

describe("impersonationLabel", () => {
    it("inserts the name verbatim, replacement patterns included", () => {
        expect.assertions(2);

        expect(impersonationLabel({ email: "ada@x.dev" }, DEFAULT_LOCALIZATION)).toBe("You are signed in as ada@x.dev.");
        expect(impersonationLabel({ name: "A$&B" }, DEFAULT_LOCALIZATION)).toBe("You are signed in as A$&B.");
    });
});
