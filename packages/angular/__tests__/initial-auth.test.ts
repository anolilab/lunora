import type { EnvironmentInjector } from "@angular/core";
import { createEnvironmentInjector, DestroyRef, inject, InjectionToken, Injector, PLATFORM_ID, runInInjectionContext } from "@angular/core";
import { LunoraClient } from "@lunora/client";
import { describe, expect, it, vi } from "vitest";

import type { SessionFixture } from "../../client/__tests__/lib/session-fixture";
import { ADA, BOB, createSessionFixture } from "../../client/__tests__/lib/session-fixture";
import type { AuthResult, InitialAuth } from "../src";
import { auth, provideLunora } from "../src";

const createClient = (): SessionFixture<LunoraClient> => createSessionFixture((options) => new LunoraClient(options));

/** What a server passes into each request's own injector, as Angular's `REQUEST_CONTEXT` does. */
const SESSION = new InjectionToken<InitialAuth | undefined>("test.session");

/** Two requests share one providers array, as they do with a module-level `appConfig`. */
const requestsOver = (client: LunoraClient, platform: "browser" | "server") => {
    const providers = [provideLunora(client, { initialAuth: () => inject(SESSION) }), { provide: PLATFORM_ID, useValue: platform }];

    return (session?: InitialAuth): EnvironmentInjector =>
        createEnvironmentInjector([...providers, { provide: SESSION, useValue: session }], Injector.NULL as EnvironmentInjector);
};

const shown = ({ status, user }: AuthResult): string => `${status()}:${user()?.id ?? "nobody"}`;

describe("provideLunora initialAuth", () => {
    it("shows each request its own session from shared providers and one shared client, and asks nothing", () => {
        expect.hasAssertions();

        const { client, fetchImpl } = createClient();
        const request = requestsOver(client, "server");

        expect(shown(runInInjectionContext(request(ADA), () => auth()))).toBe("authenticated:ada");
        expect(shown(runInInjectionContext(request(BOB), () => auth()))).toBe("authenticated:bob");
        expect(shown(runInInjectionContext(request(), () => auth()))).toBe("loading:nobody");
        // The client still comes from DI here, so the platform does too.
        expect(shown(runInInjectionContext(request(ADA), () => auth({ destroyRef: inject(DestroyRef) })))).toBe("authenticated:ada");
        expect(fetchImpl).not.toHaveBeenCalled();

        client.close();
    });

    it("asks the server once in the browser and takes its answer", async () => {
        expect.hasAssertions();

        const { answer, client, fetchImpl } = createClient();
        const injector = requestsOver(client, "browser")(ADA);
        const result = runInInjectionContext(injector, () => auth());

        expect(shown(result)).toBe("authenticated:ada");
        expect(fetchImpl).toHaveBeenCalledTimes(1);

        answer(null);
        await vi.waitFor(() => {
            expect(shown(result)).toBe("unauthenticated:nobody");
        });

        injector.destroy();
        client.close();
    });
});
