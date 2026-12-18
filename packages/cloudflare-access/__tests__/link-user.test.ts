import { describe, expect, it, vi } from "vitest";

import type { AccessIdentityLike, ExecutionContextLike } from "../../../shared/execution-context";
import { createAccessResolver } from "../src/resolver";

/** An `ExecutionContext` shaped like the one Cloudflare hands a Worker protected by Access. */
const contextWith = (identity: AccessIdentityLike | null): ExecutionContextLike => {
    return { access: { getIdentity: () => Promise.resolve(identity) } };
};

const visitor: AccessIdentityLike = { email: "dana@acme.test", name: "Dana Ruiz", sub: "access-sub-1" };

describe("createAccessResolver — linkUserId", () => {
    it("re-keys the verified visitor to the account the lookup returns for their email", async () => {
        expect.assertions(2);

        const linkUserId = vi.fn<(email: string) => Promise<string | undefined>>(() => Promise.resolve("better-auth-user-7"));
        const resolve = createAccessResolver({ linkUserId });

        const identity = await resolve(new Request("https://app.test/"), undefined, contextWith(visitor));

        expect(linkUserId).toHaveBeenCalledWith("dana@acme.test");
        expect(identity?.userId).toBe("better-auth-user-7");
    });

    it("keeps the Access identity, and its claims, when no account is linked", async () => {
        expect.assertions(2);

        const resolve = createAccessResolver({ linkUserId: () => Promise.resolve(undefined) });

        const identity = await resolve(new Request("https://app.test/"), undefined, contextWith(visitor));

        expect(identity?.userId).toBe("access-sub-1");
        expect(identity?.email).toBe("dana@acme.test");
    });

    it("keeps the Access id when the lookup fails, so a broken lookup cannot block the request", async () => {
        expect.assertions(2);

        const resolve = createAccessResolver({ linkUserId: () => Promise.reject(new Error("database unavailable")) });

        const identity = await resolve(new Request("https://app.test/"), undefined, contextWith(visitor));

        expect(identity?.userId).toBe("access-sub-1");
        expect(identity?.email).toBe("dana@acme.test");
    });

    it("keeps the Access id when the lookup throws before it returns a promise", async () => {
        expect.assertions(1);

        const resolve = createAccessResolver({
            linkUserId: () => {
                throw new Error("binding missing");
            },
        });

        const identity = await resolve(new Request("https://app.test/"), undefined, contextWith(visitor));

        expect(identity?.userId).toBe("access-sub-1");
    });

    it("does not consult the lookup for an anonymous request", async () => {
        expect.assertions(2);

        const linkUserId = vi.fn<(email: string) => Promise<string | undefined>>(() => Promise.resolve("better-auth-user-7"));
        const resolve = createAccessResolver({ linkUserId });

        const identity = await resolve(new Request("https://app.test/"), undefined, contextWith(null));

        expect(identity).toBeNull();
        expect(linkUserId).not.toHaveBeenCalled();
    });
});
