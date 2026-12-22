import { resolveWorkflowHandle } from "../../../shared/workflow-binding";
import { agentClassName } from "./naming";
import { toFunctionReference } from "./paths";
import type { AgentFunctionPaths, AgentRunFunction, AgentWorkflowBindingLike } from "./types";

/** Tries to release a thread and wake its next run before giving up. */
const RELEASE_ATTEMPTS = 3;

/** What the release mutations report: the parked run that now owns the thread `key`, if there was one. */
interface RunRelease {
    dequeued?: string;
    key?: string;
}

/**
 * The event type a parked run waits on. Scoped to `(threadKey, instanceId)`
 * because Cloudflare Workflows matches a waiter by `type` alone, so a shared
 * type would let one parked run's wake resolve a different one.
 */
const dequeueEventType = (threadKey: string, instanceId: string): string => `agent-dequeue:${threadKey}:${instanceId}`;

/** Wake a parked run that a completion or release has just made the owner of `threadKey`. */
const sendDequeueWake = async (binding: Pick<AgentWorkflowBindingLike, "get">, threadKey: string, instanceId: string): Promise<void> => {
    const instance = await binding.get(instanceId);

    await instance.sendEvent({ payload: { threadKey }, type: dequeueEventType(threadKey, instanceId) });
};

/**
 * Dispatch a release mutation and wake the run it handed the thread to, for the
 * callers that have no durable step to retry in.
 *
 * Both trips are retried as one: the mutations re-report the successor until it
 * has started, so a lost reply and a failed wake are both repaired by
 * dispatching again. Throws the last failure once the attempts run out.
 */
const releaseAndWake = async (binding: Pick<AgentWorkflowBindingLike, "get"> | undefined, release: () => Promise<unknown>): Promise<void> => {
    let failure: unknown;

    for (let attempt = 0; attempt < RELEASE_ATTEMPTS; attempt += 1) {
        try {
            // eslint-disable-next-line no-await-in-loop -- attempts are sequential; a retry follows a failure
            const { dequeued, key } = ((await release()) ?? {}) as RunRelease;

            if (dequeued !== undefined && key !== undefined && binding !== undefined) {
                // eslint-disable-next-line no-await-in-loop -- as above
                await sendDequeueWake(binding, key, dequeued);
            }

            return;
        } catch (error) {
            failure = error;
        }
    }

    throw failure;
};

/**
 * End a voice session's hold on the shared thread and wake the run it goes to.
 *
 * Never throws: the outcome of the turn or greeting is already decided when it
 * runs, and a failed release must neither withdraw an answer the caller heard nor
 * replace the error that ended it.
 */
const releaseVoiceHold = async (hold: {
    env: Record<string, unknown>;
    exportName: string;
    exports: unknown;
    paths: AgentFunctionPaths;
    run: AgentRunFunction;
    threadKey: string;
}): Promise<void> => {
    const { env, exportName, exports, paths, run, threadKey } = hold;

    try {
        const binding = resolveWorkflowHandle<AgentWorkflowBindingLike>(env, exports, agentClassName(exportName), ["get"]);

        await releaseAndWake(binding, async () => run(toFunctionReference(paths.releaseThread), { key: threadKey }));
    } catch (error) {
        // eslint-disable-next-line no-console -- the thread stays held until the staleness reclaim, which must be visible
        console.warn(`@lunora/agent: could not release thread "${threadKey}" held by a voice session`, error);
    }
};

export type { RunRelease };
export { dequeueEventType, releaseAndWake, releaseVoiceHold, sendDequeueWake };
