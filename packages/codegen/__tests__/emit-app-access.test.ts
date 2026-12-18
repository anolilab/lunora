import { describe, expect, it } from "vitest";

import { emitApp } from "../src/emit-app";
import baseOptions from "./emit-app-options";

describe("emitApp — Cloudflare Access", () => {
    it("emits the .access() method, field and import when the package is a dependency", () => {
        expect.assertions(4);

        const output = emitApp({ ...baseOptions, hasAccess: true });

        expect(output).toContain("public access(selector?: Selector<Env, CreateAccessResolverOptions>): this");
        expect(output).toContain("private accessSelector?: Selector<Env, CreateAccessResolverOptions | undefined>;");
        expect(output).toContain('import type { CreateAccessResolverOptions } from "@lunora/cloudflare-access";');
        expect(output).toContain('import { accessSessionResponse, createAccessResolver } from "@lunora/cloudflare-access";');
    });

    it("makes the selector optional so a Worker-scoped Access policy needs no JWT config", () => {
        expect.assertions(1);

        const output = emitApp({ ...baseOptions, hasAccess: true });

        // `.access()` with no argument still records the wiring; the resolver then
        // authenticates purely off the execution-context identity.
        expect(output).toContain("this.accessSelector = selector ?? (() => undefined);");
    });

    it("sets resolveIdentity directly (no compose) when Access is used without auth", () => {
        expect.assertions(5);

        const output = emitApp({ ...baseOptions, hasAccess: true });

        expect(output).toContain("const accessResolver = memoizeIdentityPerRequest(createAccessResolver(this.accessSelector(env)));");
        expect(output).toContain("options.resolveIdentity = accessResolver;");
        expect(output).toMatch(/import \{[^}]*\bmemoizeIdentityPerRequest\b[^}]*\} from/u);
        // composeResolvers is only needed to fall back to a better-auth resolver.
        expect(output).not.toContain("composeResolvers");
        expect(output).not.toContain("import { createAccessResolver, composeResolvers }");
    });

    it("answers the browser's get-session probe from the Access identity when Access is used without auth", () => {
        expect.assertions(1);

        const output = emitApp({ ...baseOptions, hasAccess: true });

        expect(output).toContain(
            "(await accessSessionResponse(request, accessResolver, env, context, { answerAnonymous: true })) ?? previousAuthHandler?.(request, context);",
        );
    });

    it("composes Access ahead of the better-auth resolver when both are present", () => {
        expect.assertions(4);

        const output = emitApp({ ...baseOptions, hasAccess: true, hasAuth: true });

        expect(output).toContain('import { accessSessionResponse, createAccessResolver, composeResolvers } from "@lunora/cloudflare-access";');
        expect(output).toContain("const fallback = options.resolveIdentity;");
        expect(output).toContain("options.resolveIdentity = fallback ? composeResolvers(accessResolver, fallback) : accessResolver;");
        // Access answers the probe first; a signed-out visitor falls through to the better-auth handler it wraps.
        expect(output).toContain("(await accessSessionResponse(request, accessResolver, env, context)) ?? previousAuthHandler?.(request, context);");
    });

    it("emits nothing Access-related when the package is not a dependency", () => {
        expect.assertions(2);

        const output = emitApp(baseOptions);

        expect(output).not.toContain("@lunora/cloudflare-access");
        expect(output).not.toContain("accessSelector");
    });
});
