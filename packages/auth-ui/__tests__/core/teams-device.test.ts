import { describe, expect, it, vi } from "vitest";

import type { AuthClient, AuthResponse, ControllerContext } from "../../src/core";
import { createDeviceAuthorizationController, createTeamsController, resolveContext } from "../../src/core";

const ok = <T>(data: T = null as T): Promise<AuthResponse<T>> => Promise.resolve({ data, error: null });

const makeContext = (authClient: unknown): ControllerContext =>
    resolveContext({ authClient: authClient as AuthClient, nav: { navigate: vi.fn(), replace: vi.fn() } });

describe("createTeamsController", () => {
    it("reports whether create succeeded, so a card keeps the typed name on failure", async () => {
        expect.assertions(2);

        const createTeam = vi
            .fn()
            .mockResolvedValueOnce({ data: null, error: { message: "nope" } })
            .mockReturnValueOnce(ok({ id: "t1" }));
        const controller = createTeamsController(makeContext({ organization: { createTeam, listTeams: vi.fn(() => ok([])) } }), { autoLoad: false });

        await expect(controller.actions.create("Core")).resolves.toBe(false);
        await expect(controller.actions.create("Core")).resolves.toBe(true);
    });
});

describe("createDeviceAuthorizationController", () => {
    it("keeps submitting while the code is edited, so a second decision cannot start", async () => {
        expect.assertions(3);

        let finish: () => void = () => {};
        const approve = vi.fn(
            () =>
                new Promise((resolve) => {
                    finish = () => {
                        resolve({ data: { success: true }, error: null });
                    };
                }),
        );
        const controller = createDeviceAuthorizationController(makeContext({ device: { approve, deny: vi.fn() } }), { userCode: "AAAA" });

        const pending = controller.actions.approve();

        controller.actions.setCode("BBBB");

        expect(controller.getState().status).toBe("submitting");

        await controller.actions.deny();

        expect(approve).toHaveBeenCalledTimes(1);

        finish();
        await pending;

        expect(controller.getState().status).toBe("success");
    });
});
