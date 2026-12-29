/**
 * `@better-auth/sso` statically imports `samlify` and `node:crypto`'s `X509Certificate`, so an OIDC-only setup
 * loads the SAML tree too. This boots a worker importing both plugins in workerd; no SAML ACS verify or CPU cost
 * is measured.
 */
import { SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";

describe("enterprise-auth plugins under workerd", () => {
    it("boots a worker that imports @better-auth/sso and @better-auth/scim", async () => {
        expect.assertions(2);

        // A non-500 answer means the module graph — including the samlify tree
        // dragged in by the static import — resolved and evaluated in workerd.
        const response = await SELF.fetch("https://example.test/");

        expect(response.status).toBe(200);
        await expect(response.text()).resolves.toBe("auth-enterprise-test-worker");
    });

    it("constructs both plugin factories inside the runtime", async () => {
        expect.assertions(3);

        const response = await SELF.fetch("https://example.test/plugins");

        expect(response.status).toBe(200);

        const body: { ids: string[] } = await response.json();

        // Plugin ids are better-auth's own; asserting them pins that we wired the
        // real plugins rather than something that merely imports cleanly.
        expect(body.ids).toContain("sso");
        expect(body.ids).toContain("scim");
    });
});
