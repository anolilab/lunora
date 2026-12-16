import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { StudioApp } from "../../src/app/app";
import { createAdminWsTokenProvider } from "../../src/lib/ws-token-provider";

vi.mock(import("../../src/lib/ws-token-provider"), () => {
    return {
        createAdminWsTokenProvider: vi.fn<typeof createAdminWsTokenProvider>(() => {
            return { getToken: async (): Promise<string> => "sub-token", invalidate: (): void => {} };
        }),
    };
});

describe("studioApp credentials", () => {
    afterEach(() => {
        sessionStorage.clear();
        vi.mocked(createAdminWsTokenProvider).mockClear();
    });

    it("offers no default URL when that is plain http on another machine", async () => {
        expect.assertions(2);

        render(<StudioApp baseUrl="http://app.example" />);
        fireEvent.change(await screen.findByTestId("lunora-studio-login-token"), { target: { value: "s3cret" } });

        expect(screen.queryAllByText(/^Leave empty to use/u)).toHaveLength(0);

        fireEvent.click(screen.getByTestId("lunora-studio-login-submit"));

        expect(screen.getAllByTestId("lunora-studio-login-url-error")).toHaveLength(1);
    });

    it("builds the first post-login client with the token, not 300 ms later", async () => {
        expect.assertions(3);

        render(<StudioApp baseUrl="https://app.example" />);

        fireEvent.change(await screen.findByTestId("lunora-studio-login-token"), { target: { value: "s3cret" } });

        expect(screen.getAllByText("Leave empty to use https://app.example.")).toHaveLength(1);

        fireEvent.click(screen.getByTestId("lunora-studio-login-submit"));

        // The gate opens on the RAW token, so the client the shell mounts against
        // must carry the credential on that same render. Asserted with no elapsed
        // time on purpose: a debounce window here is a row of 401s across every
        // panel that mounts inside it.
        expect(createAdminWsTokenProvider).toHaveBeenCalledWith(expect.objectContaining({ adminToken: "s3cret" }));
        expect(screen.queryByTestId("lunora-studio-login-token")).toBeNull();
    });
});
