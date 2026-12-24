import { randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { transformSync } from "esbuild";

import { apiKeyCredentialHeaders } from "../../../auth/src/api-key-config";
import { effectiveCookieCache } from "../../../auth/src/cookie-cache";
import type { memoizeIdentity } from "../../../runtime/src/memoize-identity";
import { emitApp } from "../../src/emit-app";
import baseOptions from "../emit-app-options";

type Resolver = (request: Request, env?: unknown, context?: unknown) => Promise<unknown>;

interface IdentityMemoInput {
    env: object;
    /** What the emitted block reads as the options the auth init awaited; `null` before it finished. */
    getAuthOptions: () => unknown;
    identityMemos: WeakMap<object, unknown>;
    memo: typeof memoizeIdentity;
    resolveIdentity: Resolver;
}

/**
 * The emitted `if (options.resolveIdentity) { … }` block of `app.ts`, compiled as a function
 * of what it closes over, so a test runs the real emitted memo policy and asserts behaviour,
 * not text. The `deferred.auth` helpers the block calls are bound here to the real ones, so a
 * new helper the block reads is added in this one place.
 */
const liftIdentityMemo = async (scratch: string): Promise<(input: IdentityMemoInput) => Resolver> => {
    const source = emitApp({ ...baseOptions, hasAuth: true });
    const match = /(if \(options\.resolveIdentity\) \{\n[\s\S]*?\n {8}\})/u.exec(source);

    if (match?.[1] === undefined) {
        throw new Error("could not locate the emitted identity memo in app.ts");
    }

    // codeql[js/bad-code-sanitization] -- test-local literal rendered by codegen and compiled in-process, not user input
    const program = `export const build = (memoizeIdentity, identityMemos, options, env, getAuthOptions, effectiveCookieCache, apiKeyCredentialHeaders) => { ${match[1]} return options.resolveIdentity; };`;
    const file = join(scratch, `memo-${randomUUID()}.mjs`);

    // codeql[js/bad-code-sanitization] -- test-local literal rendered by codegen and compiled in-process, not user input
    writeFileSync(file, transformSync(program, { loader: "ts" }).code);

    const { build } = (await import(pathToFileURL(file).href)) as {
        build: (
            memo: typeof memoizeIdentity,
            identityMemos: WeakMap<object, unknown>,
            options: { resolveIdentity: Resolver },
            env: object,
            getAuthOptions: () => unknown,
            cookieCacheOf: typeof effectiveCookieCache,
            keyHeadersOf: typeof apiKeyCredentialHeaders,
        ) => Resolver;
    };

    return ({ env, getAuthOptions, identityMemos, memo, resolveIdentity }) =>
        build(memo, identityMemos, { resolveIdentity }, env, getAuthOptions, effectiveCookieCache, apiKeyCredentialHeaders);
};

export type { IdentityMemoInput, Resolver };
export { liftIdentityMemo };
