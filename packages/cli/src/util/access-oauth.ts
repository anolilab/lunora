/**
 * Cloudflare Access managed-OAuth sign-in for the CLI, via the OAuth 2.0 Device
 * Authorization Grant (RFC 8628): the CLI shows a URL and a code, the user
 * approves in a browser on any device, and the CLI polls for its token.
 *
 * The access token is opaque (`oauth:…`) and short-lived (15 minutes by
 * default), so it is stored with its refresh token and renewed on use. It is
 * keyed by the origin it was issued for and handed out only for that exact
 * `https:` origin — it is a user credential, and a redirect or a mistyped URL
 * must not carry it to another host.
 *
 * Pure over injected `fetch`, clock and sleep, so every branch is testable
 * without a network or a wall clock.
 */
import { mkdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

import { writeAtomic } from "./mcp-config-file";

/** The form fields every grant request carries, as a `fetch` body. */
type FormFields = Record<string, string>;

/** The slice of `fetch` the flow needs; injectable. */
type OAuthFetch = (
    url: string,
    init: { body?: string; headers?: Record<string, string>; method: "GET" | "POST"; redirect: "manual" },
) => Promise<{ json: () => Promise<unknown>; ok: boolean; status: number }>;

interface AccessOAuthEntry {
    accessToken: string;
    clientId: string;
    /** Epoch ms the access token lapses; absent when the server did not say. */
    expiresAt?: number;
    /** Absent when the server issued none: the user then signs in again when the access token lapses. */
    refreshToken?: string;
    tokenEndpoint: string;
}

type AccessOAuthStore = Record<string, AccessOAuthEntry>;

interface DeviceAuthorization {
    deviceCode: string;
    expiresInSec: number;
    intervalSec: number;
    userCode: string;
    verificationUri: string;
    verificationUriComplete?: string;
}

interface OAuthEndpoints {
    deviceAuthorizationEndpoint: string;
    tokenEndpoint: string;
}

const DEVICE_GRANT = "urn:ietf:params:oauth:grant-type:device_code";

const VISIBLE_ASCII = /^[\u0021-\u007E]+$/u;

/** RFC 8628 §3.5: the default polling interval when the response names none. */
const DEFAULT_INTERVAL_SEC = 5;

/** RFC 8628 §3.5: what `slow_down` adds to the interval, for good. */
const SLOW_DOWN_STEP_SEC = 5;

/** Renew this early, so a token never lapses between the check and the request it rides on. */
const EXPIRY_SKEW_MS = 30_000;

/** Raised for every failure of the flow; the message is safe to print (it never carries a token or device code). */
class AccessOAuthError extends Error {
    public constructor(message: string) {
        super(message);
        this.name = "AccessOAuthError";
    }
}

/**
 * The `https:` origin a token is keyed by. Anything else is refused: the device
 * flow and every bearer it yields travel in clear over `http:`.
 */
const accessOrigin = (url: string): string => {
    let parsed: URL;

    try {
        parsed = new URL(url);
    } catch {
        throw new AccessOAuthError(`invalid URL: ${url}`);
    }

    if (parsed.protocol !== "https:") {
        throw new AccessOAuthError(`Access sign-in needs an https:// URL, got ${parsed.protocol}//${parsed.host}`);
    }

    return parsed.origin;
};

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

const text = (value: unknown): string | undefined => (typeof value === "string" && value !== "" ? value : undefined);

const seconds = (value: unknown): number | undefined => (typeof value === "number" && Number.isFinite(value) && value > 0 ? value : undefined);

const readJson = async (response: { json: () => Promise<unknown> }): Promise<Record<string, unknown>> => {
    try {
        const body = await response.json();

        return isRecord(body) ? body : {};
    } catch {
        return {};
    }
};

const httpsEndpoint = (value: unknown, name: string): string => {
    const candidate = text(value);

    if (candidate === undefined || !URL.canParse(candidate) || new URL(candidate).protocol !== "https:") {
        throw new AccessOAuthError(`the OAuth metadata has no https ${name}; is managed OAuth with device authorization enabled for this application?`);
    }

    return candidate;
};

/** Read the device-authorization and token endpoints from the origin's RFC 8414 metadata. */
const discoverEndpoints = async (origin: string, fetchImpl: OAuthFetch): Promise<OAuthEndpoints> => {
    const response = await fetchImpl(`${origin}/.well-known/oauth-authorization-server`, { method: "GET", redirect: "manual" });

    if (!response.ok) {
        throw new AccessOAuthError(
            `${origin} answered HTTP ${String(response.status)} for its OAuth metadata; is Managed OAuth turned on for this application?`,
        );
    }

    const metadata = await readJson(response);

    return {
        deviceAuthorizationEndpoint: httpsEndpoint(metadata.device_authorization_endpoint, "device_authorization_endpoint"),
        tokenEndpoint: httpsEndpoint(metadata.token_endpoint, "token_endpoint"),
    };
};

const post = async (url: string, fields: FormFields, fetchImpl: OAuthFetch): ReturnType<OAuthFetch> =>
    fetchImpl(url, {
        body: new URLSearchParams(fields).toString(),
        headers: { accept: "application/json", "content-type": "application/x-www-form-urlencoded" },
        method: "POST",
        redirect: "manual",
    });

/** Ask for a device code. `resource` names the protected application (RFC 8707). */
const requestDeviceAuthorization = async (
    endpoints: OAuthEndpoints,
    { clientId, resource }: { clientId: string; resource: string },
    fetchImpl: OAuthFetch,
): Promise<DeviceAuthorization> => {
    const response = await post(endpoints.deviceAuthorizationEndpoint, { client_id: clientId, resource }, fetchImpl);
    const body = await readJson(response);

    if (!response.ok) {
        const code = text(body.error) ?? `HTTP ${String(response.status)}`;
        const hint = code === "unauthorized_client" ? ' — turn on "Allow device authorization" for the application, and check the client id' : "";

        throw new AccessOAuthError(`the device authorization request failed: ${code}${hint}`);
    }

    const deviceCode = text(body.device_code);
    const userCode = text(body.user_code);
    const verificationUri = text(body.verification_uri);
    const expiresInSec = seconds(body.expires_in);

    if (deviceCode === undefined || userCode === undefined || verificationUri === undefined || expiresInSec === undefined) {
        throw new AccessOAuthError("the device authorization response is missing device_code, user_code, verification_uri or expires_in");
    }

    const verificationUriComplete = text(body.verification_uri_complete);

    return {
        deviceCode,
        expiresInSec,
        intervalSec: seconds(body.interval) ?? DEFAULT_INTERVAL_SEC,
        userCode,
        verificationUri,
        ...(verificationUriComplete === undefined ? {} : { verificationUriComplete }),
    };
};

interface Clock {
    now: () => number;
    sleep: (ms: number) => Promise<void>;
}

const realClock: Clock = {
    now: () => Date.now(),
    sleep: async (ms) =>
        new Promise((resolve) => {
            setTimeout(resolve, ms);
        }),
};

const toEntry = (body: Record<string, unknown>, base: { clientId: string; tokenEndpoint: string }, now: number, previousRefresh?: string): AccessOAuthEntry => {
    const accessToken = text(body.access_token);

    if (accessToken === undefined) {
        throw new AccessOAuthError("the token response carries no access_token");
    }

    // It becomes an `Authorization` header: a value a header cannot carry would fail later with the token in the error text.
    if (!VISIBLE_ASCII.test(accessToken)) {
        throw new AccessOAuthError("the token response carries an access_token that cannot be sent in a header");
    }

    const lifetime = seconds(body.expires_in);
    // A refresh response may omit the refresh token; the old one then stays valid.
    const refreshToken = text(body.refresh_token) ?? previousRefresh;

    return {
        accessToken,
        clientId: base.clientId,
        tokenEndpoint: base.tokenEndpoint,
        ...(lifetime === undefined ? {} : { expiresAt: now + lifetime * 1000 }),
        ...(refreshToken === undefined ? {} : { refreshToken }),
    };
};

/**
 * Poll the token endpoint until the user approves, denies, or the code lapses.
 * Waits `interval` before the first poll and between polls; `slow_down` adds
 * five seconds to the interval permanently (RFC 8628 §3.5).
 */
const pollForToken = async (
    endpoints: OAuthEndpoints,
    authorization: DeviceAuthorization,
    clientId: string,
    fetchImpl: OAuthFetch,
    clock: Clock = realClock,
): Promise<AccessOAuthEntry> => {
    const deadline = clock.now() + authorization.expiresInSec * 1000;
    let { intervalSec } = authorization;

    for (;;) {
        // eslint-disable-next-line no-await-in-loop -- the protocol is sequential: each poll waits out the interval before the next
        await clock.sleep(intervalSec * 1000);

        if (clock.now() >= deadline) {
            throw new AccessOAuthError("the sign-in code expired before it was approved; run the login again");
        }

        // eslint-disable-next-line no-await-in-loop -- same
        const response = await post(
            endpoints.tokenEndpoint,
            { client_id: clientId, device_code: authorization.deviceCode, grant_type: DEVICE_GRANT },
            fetchImpl,
        );
        // eslint-disable-next-line no-await-in-loop -- same
        const body = await readJson(response);

        if (response.ok) {
            return toEntry(body, { clientId, tokenEndpoint: endpoints.tokenEndpoint }, clock.now());
        }

        const code = text(body.error);

        if (code === "slow_down") {
            intervalSec += SLOW_DOWN_STEP_SEC;
        } else if (code !== "authorization_pending") {
            throw new AccessOAuthError(
                code === "access_denied" ? "the sign-in was denied" : `the token request failed: ${code ?? `HTTP ${String(response.status)}`}`,
            );
        }
    }
};

/** Exchange a refresh token for a new access token; `undefined` when the grant is no longer valid. */
const refreshAccessToken = async (entry: AccessOAuthEntry, fetchImpl: OAuthFetch, now: number): Promise<AccessOAuthEntry | undefined> => {
    if (entry.refreshToken === undefined) {
        return undefined;
    }

    try {
        const response = await post(
            entry.tokenEndpoint,
            { client_id: entry.clientId, grant_type: "refresh_token", refresh_token: entry.refreshToken },
            fetchImpl,
        );

        if (!response.ok) {
            return undefined;
        }

        return toEntry(await readJson(response), entry, now, entry.refreshToken);
    } catch {
        return undefined;
    }
};

/** The sign-in store: under `XDG_CONFIG_HOME` when set, else the home `.config` folder. */
const storePath = (env: Readonly<Record<string, string | undefined>> = process.env): string => {
    const base = env.XDG_CONFIG_HOME !== undefined && env.XDG_CONFIG_HOME !== "" ? env.XDG_CONFIG_HOME : join(homedir(), ".config");

    return join(base, "lunora", "access-oauth.json");
};

const isEntry = (value: unknown): value is AccessOAuthEntry =>
    isRecord(value) && typeof value.accessToken === "string" && typeof value.clientId === "string" && typeof value.tokenEndpoint === "string";

/** An unreadable or malformed store is an empty one: the user signs in again rather than the command failing. */
const readStore = (path: string): AccessOAuthStore => {
    try {
        const parsed: unknown = JSON.parse(readFileSync(path, "utf8"));

        return isRecord(parsed) ? (Object.fromEntries(Object.entries(parsed).filter(([, value]) => isEntry(value))) as AccessOAuthStore) : {};
    } catch {
        return {};
    }
};

/** Owner-only (`writeAtomic` creates the file `0600`) and renamed into place, so a crash never leaves a half-written credential file. */
const writeStore = (path: string, store: AccessOAuthStore): void => {
    mkdirSync(dirname(path), { mode: 0o700, recursive: true });
    writeAtomic(path, `${JSON.stringify(store, undefined, 2)}\n`);
};

interface AccessOAuthDeps {
    clock?: Clock;
    env?: Readonly<Record<string, string | undefined>>;
    fetchImpl?: OAuthFetch;
}

const defaultFetch: OAuthFetch = async (url, init) => fetch(url, { ...init, signal: AbortSignal.timeout(15_000) });

/**
 * The access token to send to `url`, renewed from its refresh token when it has
 * lapsed or is about to. `undefined` when none is stored for that exact https
 * origin, or it cannot be renewed (the user signs in again).
 */
const resolveAccessToken = async (
    url: string,
    { clock = realClock, env = process.env, fetchImpl = defaultFetch }: AccessOAuthDeps = {},
): Promise<string | undefined> => {
    let origin: string;

    try {
        origin = accessOrigin(url);
    } catch {
        return undefined;
    }

    const path = storePath(env);
    const store = readStore(path);
    const entry = store[origin];

    if (entry === undefined) {
        return undefined;
    }

    const now = clock.now();

    if (entry.expiresAt === undefined || entry.expiresAt - EXPIRY_SKEW_MS > now) {
        return entry.accessToken;
    }

    const renewed = await refreshAccessToken(entry, fetchImpl, now);

    if (renewed === undefined) {
        return undefined;
    }

    try {
        // Re-read: the refresh took a network round trip, and a `logout` or `login` that ran meanwhile must not be undone by writing the snapshot back.
        const current = readStore(path);

        if (current[origin] !== undefined) {
            writeStore(path, { ...current, [origin]: renewed });
        }
    } catch {
        // The renewed token is still good for this request; a read-only home only costs the next one a refresh.
    }

    return renewed.accessToken;
};

interface LoginInputs {
    clientId: string;
    /** Called with the code to show the user, before polling starts. */
    onCode: (authorization: DeviceAuthorization) => void;
    url: string;
}

/** Run the whole device flow for `url` and store the result. Returns the origin signed in to. */
const login = async (
    { clientId, onCode, url }: LoginInputs,
    { clock = realClock, env = process.env, fetchImpl = defaultFetch }: AccessOAuthDeps = {},
): Promise<string> => {
    const origin = accessOrigin(url);
    const endpoints = await discoverEndpoints(origin, fetchImpl);
    const authorization = await requestDeviceAuthorization(endpoints, { clientId, resource: origin }, fetchImpl);

    onCode(authorization);

    const entry = await pollForToken(endpoints, authorization, clientId, fetchImpl, clock);
    const path = storePath(env);

    writeStore(path, { ...readStore(path), [origin]: entry });

    return origin;
};

/** Forget the stored sign-in for `url`'s origin, or every origin when `url` is omitted. Returns the origins removed. */
const logout = (url: string | undefined, env: Readonly<Record<string, string | undefined>> = process.env): string[] => {
    const path = storePath(env);
    const store = readStore(path);
    const target = url === undefined ? undefined : accessOrigin(url);
    const removed = target === undefined ? Object.keys(store) : Object.keys(store).filter((origin) => origin === target);

    if (removed.length > 0) {
        writeStore(path, Object.fromEntries(Object.entries(store).filter(([origin]) => !removed.includes(origin))));
    }

    return removed;
};

interface SignInStatus {
    /** Epoch ms the access token lapses, when known. */
    expiresAt?: number;
    origin: string;
    /** Whether a refresh token is held, so an expired access token renews itself. */
    renewable: boolean;
}

/** Every stored sign-in, without its tokens. */
const listSignIns = (env: Readonly<Record<string, string | undefined>> = process.env): SignInStatus[] =>
    Object.entries(readStore(storePath(env))).map(([origin, entry]) => {
        return {
            origin,
            renewable: entry.refreshToken !== undefined,
            ...(entry.expiresAt === undefined ? {} : { expiresAt: entry.expiresAt }),
        };
    });

export type { AccessOAuthDeps, Clock, OAuthFetch, SignInStatus };
export { AccessOAuthError, listSignIns, login, logout, resolveAccessToken, storePath };
