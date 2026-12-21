/**
 * The callee side of a service call: turn the signed call token on an inbound request into the verified
 * calling app, or refuse the request.
 *
 * A token that is present and does not verify refuses the WHOLE request. It never falls through to the
 * cookie or bearer the same request carries, and a request that verifies never reaches the identity
 * resolver either (and so never the resolver's memo, which is keyed on `authorization` + `cookie`).
 */
import type { ParsedCallerKeys, ServiceCaller } from "../../../shared/service-call-token";
import { CALL_TOKEN_HEADER, CALLER_KEYS_VARIABLE, parseCallerKeys, verifyCallToken } from "../../../shared/service-call-token";
import { LunoraError } from "./errors";
import { logRefusal } from "./refusal-log";

/** A callee's declaration of who may call it, emitted by codegen from `incomingCalls` in `lunora.config`. */
interface IncomingCallsOptions {
    /** The apps whose tokens are accepted. A token from any other app is refused after it verifies. */
    readonly accept: ReadonlyArray<string>;
    /** This app's id, which a token's `aud` must equal. The same in every environment. */
    readonly app: string;
}

/**
 * How an inbound route treats a call token. `"dispatch"`: one token is one dispatch (an RPC, a REST call), so the
 * token id becomes the shard's replay key. `"route"`: the route may spend a token on several dispatches (a batch,
 * whose entries carry their own replay keys, or an HTTP action's `ctx.run*`), so no replay key is set. `"refuse"`:
 * a route a token may not open (a socket upgrade, which has no per-message identity to vouch for it). `"ignore"`:
 * the route does not read the header (an admin route, whose authority is the admin credential, or the in-process
 * `serverQuery`, whose request is an SSR page's).
 */
type CallTokenPolicy = "dispatch" | "ignore" | "refuse" | "route";

/** A verified call: who called, and the replay key that makes a re-delivered dispatch answer from its stored result. */
interface VerifiedCall {
    readonly caller: ServiceCaller;
    /** `svc:<jti>`: one token is one dispatch, so a replay of it inside its 30 seconds is the same call. */
    readonly replayKey: string;
}

/** The catalog code for each way a token fails verification, and its status (the catalog is the source of both). */
const CODE = { depth: "SERVICE_CALL_DEPTH_EXCEEDED", expired: "SERVICE_TOKEN_EXPIRED", invalid: "SERVICE_TOKEN_INVALID" } as const;
const STATUS = { SERVICE_CALL_DEPTH_EXCEEDED: 403, SERVICE_TOKEN_EXPIRED: 401, SERVICE_TOKEN_INVALID: 401 } as const;

let parsedKeys: { parsed: ParsedCallerKeys; raw: unknown } | undefined;

/** Parse the key list once per distinct value: it is a var, so it only changes with a deploy. An unset one is no keys at all. */
const callerKeys = (raw: unknown): ParsedCallerKeys | undefined => {
    if (raw === undefined || raw === "") {
        return undefined;
    }

    if (parsedKeys?.raw !== raw) {
        parsedKeys = { parsed: parseCallerKeys(raw), raw };
    }

    return parsedKeys.parsed;
};

const logTokenRefusal = (path: string, code: string, reason: string): void => {
    // The reason stays in the callee's own log; the response carries only the code, so a caller cannot probe which check failed.
    logRefusal({ code, path, reason, transport: "http" });
};

/**
 * Check the call token on `request` against `config`.
 *
 * Returns `undefined` for a request that carries none, which is then an ordinary (anonymous or cookie/bearer)
 * request exactly as it was before. Throws a `LunoraError` for one that carries a token it must not accept.
 *
 * `policy` is what the route does with a token (see {@link CallTokenPolicy}); `now` is an injected clock, epoch milliseconds.
 */
const verifyIncomingCall = async (
    request: Request,
    env: unknown,
    config: IncomingCallsOptions,
    policy: CallTokenPolicy,
    now: () => number = Date.now,
): Promise<VerifiedCall | undefined> => {
    const token = policy === "ignore" ? undefined : (request.headers.get(CALL_TOKEN_HEADER) ?? undefined);

    if (token === undefined) {
        return undefined;
    }

    const { pathname } = new URL(request.url);

    if (policy === "refuse") {
        logTokenRefusal(pathname, "SERVICE_CALL_REFUSED", "a call token does not open this route");

        throw new LunoraError("a service call token cannot open this route", { code: "SERVICE_CALL_REFUSED", status: 403 });
    }

    const keys = callerKeys((env as Record<string, unknown> | undefined)?.[CALLER_KEYS_VARIABLE]);
    const verdict = await verifyCallToken(token, {
        audience: config.app,
        keysFor: (issuer) => keys?.keys.get(issuer),
        method: request.method,
        now,
        pathname,
    });

    if (!verdict.ok) {
        const code = CODE[verdict.code];

        // What is wrong with the key list goes with the reason: "no public key" alone sends the operator looking at the token.
        const keyProblems = keys === undefined ? [`${CALLER_KEYS_VARIABLE} is not set`] : keys.problems;

        logTokenRefusal(pathname, code, [verdict.reason, ...keyProblems].join("; "));

        throw new LunoraError(`the service call token was refused (${code})`, { code, status: STATUS[code] });
    }

    if (!config.accept.includes(verdict.claims.iss)) {
        logTokenRefusal(pathname, "SERVICE_CALL_REFUSED", `${verdict.claims.iss} is not in incomingCalls`);

        throw new LunoraError("this app does not accept calls from the calling app", { code: "SERVICE_CALL_REFUSED", status: 403 });
    }

    return { caller: { app: verdict.claims.iss, depth: verdict.claims.dep }, replayKey: `svc:${verdict.claims.jti}` };
};

export type { CallTokenPolicy, IncomingCallsOptions, VerifiedCall };
export { verifyIncomingCall };
