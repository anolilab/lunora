import useStudioClient from "../../hooks/use-studio-client";
import { ADMIN_FUNCTIONS } from "../../lib/admin";
import { adminRef, callOptions, errorCode, errorMessage } from "../../lib/internal";

/**
 * The admin RPC that executes a target function under a forged identity — the
 * same primitive the function runner's "Run as identity" tool uses. Routed
 * through `client.query` (the DO intercepts admin RPCs by `functionPath`
 * regardless of method) and gated server-side by the admin bearer.
 */
const RUN_AS = adminRef(ADMIN_FUNCTIONS.runAs);

/**
 * The codes that ARE a verdict on the probed identity's access (an RLS refusal, no policy on a
 * secure-by-default table, a missing identity). Any other failure says nothing about the rule.
 */
const DENIAL_CODES: ReadonlySet<string> = new Set(["FORBIDDEN", "RLS_REQUIRED", "UNAUTHORIZED"]);

/**
 * Outcome of a probe run. `errored` is a dispatch failure that is not an access verdict;
 * `invalid` means nothing was dispatched because the inputs cannot answer the question.
 */
type ProbeOutcome =
    | { kind: "allowed"; value: unknown }
    | { kind: "denied"; message: string }
    | { kind: "errored"; message: string }
    | { kind: "invalid"; message: string };

interface RunAsProbeArgs {
    /** Parsed JSON args passed to the probed function. */
    args: Record<string, unknown>;
    /** Dotted function path to dispatch under the forged identity. */
    functionPath: string;
    /** Optional shard key; empty ⇒ the root shard. */
    shardKey?: string;
    /** The userId to forge as the per-request identity. */
    userId: string;
}

/**
 * Dispatch a function under a forged identity via the admin-gated `runAs` RPC and classify the
 * outcome; a thrown error becomes an outcome rather than propagating. A blank `userId` is refused
 * here: the server's `BAD_REQUEST` for it would say nothing about the rule under test.
 */
const useRunAsProbe = (): ((probe: RunAsProbeArgs) => Promise<ProbeOutcome>) => {
    const client = useStudioClient();

    return async ({ args, functionPath, shardKey = "", userId }: RunAsProbeArgs): Promise<ProbeOutcome> => {
        if (userId.trim() === "") {
            return { kind: "invalid", message: "No identity to probe: enter the userId whose access you want to test." };
        }

        try {
            const value = await client.query(RUN_AS, { args, functionPath, userId }, callOptions(shardKey));

            return { kind: "allowed", value };
        } catch (error) {
            const message = errorMessage(error);
            const code = errorCode(error);

            return code !== undefined && DENIAL_CODES.has(code) ? { kind: "denied", message } : { kind: "errored", message };
        }
    };
};

export default useRunAsProbe;
export type { ProbeOutcome, RunAsProbeArgs };
