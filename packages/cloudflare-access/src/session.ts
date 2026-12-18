import type { ExecutionContextLike } from "../../../shared/execution-context";
import { nonEmpty } from "../../../shared/jwt-verify";
import type { ResolvedIdentityLike, ResolveIdentityFunction } from "./types";

/**
 * The probe `@lunora/client` sends to learn the signed-in user: `GET` on `get-session` under the auth
 * base path. The runtime hands the auth handler only requests under that base, so the suffix is enough
 * whatever base the app configured.
 */
const GET_SESSION_SUFFIX = "/get-session";

/** Whether a request is the browser's session probe. */
const isProbe = (request: Request): boolean => request.method === "GET" && new URL(request.url).pathname.endsWith(GET_SESSION_SUFFIX);

const stringField = (record: unknown, key: string): string | undefined => {
    if (typeof record !== "object" || record === null) {
        return undefined;
    }

    return nonEmpty((record as Record<string, unknown>)[key]);
};

/** When the identity stops being valid, in epoch ms. The runtime reads `expiresAtMs` before `exp`, so this does too. */
const expiresAt = (identity: ResolvedIdentityLike): number | undefined => {
    if (typeof identity.expiresAtMs === "number") {
        return identity.expiresAtMs;
    }

    return typeof identity.exp === "number" ? identity.exp * 1000 : undefined;
};

/** The visitor as the browser's session probe and `getAccessSession` report them. */
interface AccessSessionUser {
    readonly email: string;
    readonly id: string;
    readonly name: string;
}

const toUser = (identity: ResolvedIdentityLike | null): AccessSessionUser | undefined => {
    if (identity === null) {
        return undefined;
    }

    const email = stringField(identity, "email");
    const expiry = expiresAt(identity);

    if (email === undefined || stringField(identity, "userId") === undefined || (expiry !== undefined && expiry <= Date.now())) {
        return undefined;
    }

    return {
        // Access carries a display name only on the platform identity. Without one, the email's local part
        // is what the person already knows themselves by.
        id: identity.userId,
        email,
        name: stringField(identity.access, "name") ?? email.split("@")[0] ?? email,
    };
};

/**
 * Answer the client's `/api/auth/get-session` probe from the Cloudflare Access identity, for an app
 * with no Better Auth of its own. Without it the browser never learns who is signed in: the
 * server resolves the visitor for every RPC, but `useAuth()` only reads the probe.
 *
 * Returns `{ user: { id, email, name } }` for a verified person. A service token has no email, so it
 * has no user, and neither does an expired token. For anyone else, and for any other request, it
 * returns `undefined` so the caller falls through: an app that also runs Better Auth answers the probe
 * from its own handler. `answerAnonymous` makes it answer `null` instead, which an app with no other
 * handler needs for the browser to learn that nobody is signed in.
 */
const accessSessionResponse = async (
    request: Request,
    resolveIdentity: ResolveIdentityFunction,
    env?: unknown,
    context?: ExecutionContextLike,
    options?: { readonly answerAnonymous?: boolean },
): Promise<Response | undefined> => {
    if (!isProbe(request)) {
        return undefined;
    }

    const user = toUser(await resolveIdentity(request, env, context));
    const headers = { "cache-control": "private, no-store" };

    if (user === undefined) {
        if (options?.answerAnonymous !== true) {
            return undefined;
        }

        // eslint-disable-next-line unicorn/no-null -- the wire's "nobody is signed in" answer
        return Response.json(null, { headers });
    }

    // The client reads `body?.user`, so a signed-in answer is wrapped the way Better Auth wraps it.
    return Response.json({ user }, { headers });
};

/** Whether a Better Auth answer carries a signed-in user. A body that is not JSON carries none. */
const carriesUser = async (response: Response): Promise<boolean> => {
    const body = await response
        .clone()
        .json()
        .catch(() => undefined);

    return Boolean((body as { user?: unknown } | undefined)?.user);
};

/**
 * The probe for a worker that may also run Better Auth. A Better Auth session answers first, and the
 * Access identity answers only when Better Auth has none, so an existing session keeps its answer.
 * `previous` is Better Auth's answer to the same request, or `undefined` when the app has no Better Auth.
 */
const answerSession = async (
    request: Request,
    resolveIdentity: ResolveIdentityFunction,
    env: unknown,
    context: ExecutionContextLike | undefined,
    previous: Response | undefined,
): Promise<Response | undefined> => {
    if (!isProbe(request)) {
        return previous;
    }

    if (previous !== undefined && (await carriesUser(previous))) {
        return previous;
    }

    const access = await accessSessionResponse(request, resolveIdentity, env, context, { answerAnonymous: previous === undefined });

    return access ?? previous;
};

/**
 * Who is signed in, for a server loader of an app with no Better Auth. Where `getServerSession` reads
 * headers, this takes the request's execution context too, because a Worker-scoped Access policy puts
 * the identity there and not on any header.
 *
 * Returns `{ user: { id, email, name } }` for a verified person. A service token, an expired token and
 * an anonymous request return `null`. There is no `session` beside `user`: Access keeps no session
 * record to report. A resolver that throws, such as a failed `linkUserId` lookup, fails the call
 * instead of reading as signed out.
 *
 * It only names the visitor, and not whether the app accepts them: a declared identity contract can
 * refuse a verified person who lacks a required claim, so the load can run anonymous or be denied while
 * `user` is set. To run the load itself as that visitor, call `worker.serverQuery` with the
 * same `context`; `createServerClient` carries no execution context, so it runs anonymous under a
 * Worker-scoped policy.
 */
const getAccessSession = async (
    request: Request,
    resolveIdentity: ResolveIdentityFunction,
    env?: unknown,
    context?: ExecutionContextLike,
): Promise<{ readonly user: AccessSessionUser } | null> => {
    const user = toUser(await resolveIdentity(request, env, context));

    // eslint-disable-next-line unicorn/no-null -- mirrors getServerSession's "nobody is signed in" contract
    return user === undefined ? null : { user };
};

export type { AccessSessionUser };
export { accessSessionResponse, answerSession, getAccessSession };
