/**
 * `ctx.services` — typed Cloudflare service bindings to sibling Workers the app
 * declares in `lunora.config.*` `services` (plan 457). A service binding is a
 * plain `Fetcher` (or an RPC stub for a `WorkerEntrypoint`) on `env`; this module
 * only types it and resolves it by name, so the app never needs Cloudflare's
 * worker types to call one.
 *
 * A service that declares `identity` is wrapped so every call carries a signed,
 * 30 second token naming this app (see `shared/service-call-token.ts`) and loses
 * the credentials of the request it is being made on behalf of.
 */
import { LunoraError } from "@lunora/errors";

import { CREDENTIAL_HEADERS, DATA_SELECTING_HEADERS } from "../../../shared/rest-surface";
import {
    CALL_TOKEN_HEADER,
    CALL_TOKEN_LIFETIME_SECONDS,
    KEY_ID_VARIABLE,
    MAX_SERVICE_CALL_DEPTH,
    mintTokenId,
    signCallToken,
    SIGNING_KEY_VARIABLE,
} from "../../../shared/service-call-token";

/** What `fetch` takes as its first argument. */
type ServiceRequestInput = Request | string | URL;

/** A fetch-style service: the Worker's `fetch` handler, called without leaving Cloudflare. */
interface ServiceFetcher {
    readonly fetch: (input: ServiceRequestInput, init?: RequestInit) => Promise<Response>;
}

/**
 * An RPC service: every method of the `WorkerEntrypoint` class becomes an async
 * call (an RPC result always arrives as a promise), alongside its `fetch`.
 */
type ServiceRpc<Entrypoint extends abstract new (...parameters: never[]) => unknown> = ServiceFetcher & {
    readonly [
        Key in keyof InstanceType<Entrypoint> as InstanceType<Entrypoint>[Key] extends (...parameters: never[]) => unknown ? Key : never
    ]: InstanceType<Entrypoint>[Key] extends (...parameters: infer Parameters) => infer Result
        ? (...parameters: Parameters) => Promise<Awaited<Result>>
        : never;
};

/** How a call to a service names the calling app. Emitted by codegen from the service's `identity` entry. */
interface ServiceIdentitySpec {
    /** The callee's app id, the token's `aud`. Defaults (in codegen) to the service Worker's base name. */
    readonly audience: string;
    /** Extra request headers to pass through that are otherwise dropped. Never `cookie`. */
    readonly forwardHeaders?: ReadonlyArray<string>;
}

/** Wiring for one declared service, emitted by codegen: its `ctx.services` key, its `env` binding, and whether it is an RPC entrypoint. */
interface ServiceBindingSpec {
    readonly binding: string;
    /** Present when the service is called with a signed caller identity (fetch services only). */
    readonly identity?: ServiceIdentitySpec;
    readonly name: string;
    readonly rpc?: true;
}

/** What `createServices` needs to sign a call: this app's own id and how deep the request being served already is. */
interface ServiceIdentityContext {
    /** This app's id, the token's `iss`. */
    readonly app: string;
    /** How many service hops the request being served already came through (0 when it was not a service call). */
    readonly callerDepth: number;
    /** Injectable clock, epoch milliseconds. */
    readonly now?: () => number;
}

/** Client-address and proxy headers, which name the end user's connection rather than this app's. */
const CLIENT_ADDRESS_HEADERS: ReadonlySet<string> = new Set(["cf-connecting-ip", "forwarded", "proxy-authorization", "true-client-ip", "x-real-ip"]);

/**
 * Headers an identity-enabled call never carries over from the request it is made on behalf of: the credentials of the end
 * user and of the edge (the same list the REST surface treats as credentials), their address, and every `x-lunora-*` header
 * except the ones that choose which data a call reads (the callee never trusts one, but a plain Worker behind the same
 * binding might). Without this an action that forwards its request hands the user's session to a Worker that only ever
 * needed to know which app called.
 */
const isStrippedHeader = (name: string): boolean =>
    (CREDENTIAL_HEADERS as ReadonlyArray<string>).includes(name) ||
    CLIENT_ADDRESS_HEADERS.has(name) ||
    name.startsWith("cf-access-") ||
    name.startsWith("x-forwarded-") ||
    (name.startsWith("x-lunora-") && !(DATA_SELECTING_HEADERS as ReadonlyArray<string>).includes(name));

/** A header the service asked to keep, by name. Never a cookie. */
const isForwardable = (name: string, forward: ReadonlyArray<string> | undefined): boolean =>
    name !== "cookie" && forward?.some((allowed) => allowed.toLowerCase() === name) === true;

const readEnvironmentString = (env: Record<string, unknown>, name: string): string | undefined => {
    const value = env[name];

    return typeof value === "string" && value.length > 0 ? value : undefined;
};

/** The request a call goes out as: credentials removed, redirects left to the caller, the call token set. */
const signedRequest = async (
    input: ServiceRequestInput,
    init: RequestInit | undefined,
    spec: ServiceBindingSpec & { identity: ServiceIdentitySpec },
    context: ServiceIdentityContext,
    env: Record<string, unknown>,
): Promise<Request> => {
    const signingKey = readEnvironmentString(env, SIGNING_KEY_VARIABLE);
    const keyId = readEnvironmentString(env, KEY_ID_VARIABLE);

    if (signingKey === undefined || keyId === undefined) {
        throw new LunoraError(
            "SERVICE_IDENTITY_NOT_CONFIGURED",
            `ctx.services.${spec.name} is declared with \`identity\` but this app has no ${signingKey === undefined ? SIGNING_KEY_VARIABLE : KEY_ID_VARIABLE} — run \`lunora services keygen\` and set both, so a call is never sent without the identity it was declared to carry`,
        );
    }

    const depth = context.callerDepth + 1;

    if (depth > MAX_SERVICE_CALL_DEPTH) {
        throw new LunoraError(
            "SERVICE_CALL_DEPTH_EXCEEDED",
            `ctx.services.${spec.name}: this request is already ${String(context.callerDepth)} service calls deep, and a chain may be at most ${String(MAX_SERVICE_CALL_DEPTH)}`,
        );
    }

    // `redirect: "manual"`: the token is bound to one path, so a followed redirect would arrive at a
    // path it was not signed for. The caller sees the 3xx and decides.
    const request = new Request(input, { ...init, redirect: "manual" });
    const headers = new Headers(request.headers);

    // A snapshot, deleted from afterwards: deleting from the live iterator skips entries.
    const names = [...headers.keys()];

    for (const name of names) {
        if (isStrippedHeader(name) && !isForwardable(name, spec.identity.forwardHeaders)) {
            headers.delete(name);
        }
    }

    const issuedAt = Math.floor((context.now?.() ?? Date.now()) / 1000);

    try {
        headers.set(
            CALL_TOKEN_HEADER,
            await signCallToken(signingKey, keyId, {
                aud: spec.identity.audience,
                dep: depth,
                exp: issuedAt + CALL_TOKEN_LIFETIME_SECONDS,
                iat: issuedAt,
                iss: context.app,
                jti: mintTokenId(),
                mth: request.method,
                pth: new URL(request.url).pathname,
            }),
        );
    } catch (error) {
        // A placeholder or a mangled key is a configuration fault, not a crash: say which variable, and send nothing.
        throw new LunoraError(
            "SERVICE_IDENTITY_NOT_CONFIGURED",
            `ctx.services.${spec.name}: ${SIGNING_KEY_VARIABLE} is not a usable Ed25519 private key (PKCS#8, base64url) — run \`lunora services keygen\``,
            { cause: error },
        );
    }

    return new Request(request, { headers });
};

/** The callee's response without a `Set-Cookie`: a service must not be able to plant a cookie in the end user's browser through the caller. */
const withoutSetCookie = (response: Response): Response => {
    if (!response.headers.has("set-cookie")) {
        return response;
    }

    const headers = new Headers(response.headers);

    headers.delete("set-cookie");

    if (response.status === 101) {
        // A socket upgrade cannot be rebuilt from its body: the standard constructor refuses status 101, and workerd carries the
        // accepted socket in the `webSocket` init member instead. The same socket, without the cookie.
        // eslint-disable-next-line unicorn/no-null -- a `Response` with no body takes `null`
        return new Response(null, { headers, status: 101, webSocket: (response as Response & { webSocket?: unknown }).webSocket });
    }

    return new Response(response.body, { headers, status: response.status, statusText: response.statusText });
};

/** A stand-in for an unbound service: any use throws, naming the binding to add. */
const unboundService = (spec: ServiceBindingSpec): unknown =>
    new Proxy(
        {},
        {
            get(_target, property): undefined {
                // `then` is probed by `await`, and symbols by inspection
                // (`console.log`, `util.inspect`); answering them keeps the stand-in
                // from throwing somewhere unrelated to the call that needs it.
                if (property === "then" || typeof property === "symbol") {
                    return undefined;
                }

                throw new Error(
                    `ctx.services.${spec.name}: the "${spec.binding}" service binding is not bound — run \`lunora dev\` (it reconciles wrangler services[]) or add it to wrangler.jsonc`,
                );
            },
        },
    );

/**
 * An RPC stub whose `fetch` is bound to it, like a fetch service's, so
 * `fetch: ctx.services.x.fetch` works for either kind. The stub is a workerd
 * host object (a wildcard property per entrypoint method), so it is wrapped,
 * not copied or extended, and every other property is read off the stub itself.
 */
const withBoundFetch = (stub: object): unknown => {
    let fetch: ServiceFetcher["fetch"] | undefined;

    return new Proxy(stub, {
        get(target, property): unknown {
            if (property === "fetch") {
                fetch ??= (target as ServiceFetcher).fetch.bind(target);

                return fetch;
            }

            return Reflect.get(target, property, target);
        },
    });
};

/**
 * Build `ctx.services` from the Worker `env` and the codegen-emitted specs. A
 * fetch service comes back as `{ fetch }` with `fetch` bound to the binding; an
 * RPC service as its stub, with `fetch` bound the same way. A
 * declared service whose binding is absent resolves to a stand-in that throws on
 * first use, so a missing binding names itself instead of failing as
 * `Cannot read properties of undefined`.
 */
const createServices = (env: Record<string, unknown>, specs: ReadonlyArray<ServiceBindingSpec>, identity?: ServiceIdentityContext): Record<string, unknown> => {
    const services: Record<string, unknown> = Object.create(null) as Record<string, unknown>;

    for (const spec of specs) {
        const binding = env[spec.binding];

        if ((typeof binding !== "object" && typeof binding !== "function") || binding === null) {
            services[spec.name] = unboundService(spec);
        } else if (spec.rpc === true) {
            // An RPC stub: its methods are called on it, so it is handed over
            // as is — apart from `fetch`, bound so it too can be passed detached.
            services[spec.name] = withBoundFetch(binding);
        } else {
            // A Fetcher's `fetch` needs its `this`; binding it lets callers pass
            // `fetch: ctx.services.x.fetch` to a client, as the docs show.
            const fetcher = binding as ServiceFetcher;
            const identitySpec = spec.identity;

            if (identitySpec === undefined || identity === undefined) {
                // An `identity` spec without a context is a codegen bug; it must not quietly send an unsigned call.
                if (identitySpec !== undefined) {
                    throw new LunoraError(
                        "SERVICE_IDENTITY_NOT_CONFIGURED",
                        `ctx.services.${spec.name} is declared with \`identity\` but the app has no service app id`,
                    );
                }

                services[spec.name] = { fetch: fetcher.fetch.bind(fetcher) } satisfies ServiceFetcher;
            } else {
                const signed = { ...spec, identity: identitySpec };

                services[spec.name] = {
                    fetch: async (input: ServiceRequestInput, init?: RequestInit): Promise<Response> =>
                        withoutSetCookie(await fetcher.fetch(await signedRequest(input, init, signed, identity, env))),
                } satisfies ServiceFetcher;
            }
        }
    }

    return services;
};

export type { ServiceCaller } from "../../../shared/service-call-token";
export type { ServiceBindingSpec, ServiceFetcher, ServiceIdentityContext, ServiceIdentitySpec, ServiceRpc };
export { createServices };
