/**
 * What a `lunora dev --remote-data <env>` session (plan 798) tells the framework dev server it spawns. The CLI owns
 * the session (the proxy, the admin token, the mirror's lifetime); a Vite child learns of it through one environment
 * variable, because the worker config and the studio document are both built inside that child.
 */
import { LunoraError } from "@lunora/errors";

/** The variable `lunora dev` sets on the framework dev server it spawns while a `--remote-data` session runs. */
const REMOTE_DATA_SESSION_ENV = "LUNORA_REMOTE_DATA_SESSION";

interface RemoteDataSessionFacts {
    /** The deployed environment the shards follow, as passed to `--remote-data`. */
    environment: string;
    /** The deployed worker's origin. */
    origin: string;

    /**
     * Set when the receiving dev server runs the shard worker itself (the Vite flavor): the worker `vars` that point
     * its shards at the session's proxy, and the directory the mirror persists in, apart from `.wrangler/state`.
     * Absent where another process runs the shards (the framework-worker sidecar), which leaves only the studio banner.
     */
    worker?: { persistDirectory: string; vars: Record<string, string> };
    /** Whether mutations may write the deployed environment. `false` (read-only) unless the session was started to write. */
    writable: boolean;
}

const isStringRecord = (value: unknown): value is Record<string, string> =>
    typeof value === "object" && value !== null && Object.values(value).every((entry) => typeof entry === "string");

const isWorker = (value: unknown): value is NonNullable<RemoteDataSessionFacts["worker"]> => {
    const worker = value as { persistDirectory?: unknown; vars?: unknown } | null;

    return typeof worker === "object" && worker !== null && typeof worker.persistDirectory === "string" && isStringRecord(worker.vars);
};

/**
 * The session in {@link REMOTE_DATA_SESSION_ENV}, or `undefined` when none runs. A value that is set but unreadable
 * throws: the developer asked for deployed rows, and a dev server that shrugged would serve local ones under that name.
 */
const readRemoteDataSession = (value: string | undefined): RemoteDataSessionFacts | undefined => {
    if (value === undefined || value === "") {
        return undefined;
    }

    let parsed: Partial<RemoteDataSessionFacts> | undefined;

    try {
        parsed = JSON.parse(value) as Partial<RemoteDataSessionFacts>;
    } catch {
        parsed = undefined;
    }

    if (
        typeof parsed?.environment !== "string" ||
        typeof parsed.origin !== "string" ||
        typeof parsed.writable !== "boolean" ||
        (parsed.worker !== undefined && !isWorker(parsed.worker))
    ) {
        throw new LunoraError(
            "REMOTE_DATA_UNAVAILABLE",
            `${REMOTE_DATA_SESSION_ENV} is not a lunora dev --remote-data session; start the dev server with \`lunora dev --remote-data <env>\``,
        );
    }

    return {
        environment: parsed.environment,
        origin: parsed.origin,
        writable: parsed.writable,
        ...(parsed.worker === undefined ? {} : { worker: parsed.worker }),
    };
};

/** The banner text for a session, as `lunora dev` and the Vite dev server print it. */
const describeRemoteDataSession = (session: Pick<RemoteDataSessionFacts, "environment" | "origin" | "writable">): string =>
    `LIVE from ${session.environment} (${session.origin}), ${session.writable ? "writes enabled — mutations write deployed data" : "read-only — mutations are refused"}`;

export type { RemoteDataSessionFacts };
export { describeRemoteDataSession, readRemoteDataSession, REMOTE_DATA_SESSION_ENV };
