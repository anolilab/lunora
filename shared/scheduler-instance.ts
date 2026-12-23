/** Send one POST to a named `SchedulerDO` instance and answer its JSON body; rejects on a non-2xx. */
type PostToInstance = (instance: string, path: string, body: unknown) => Promise<unknown>;

/**
 * Register a named `SchedulerDO` instance with the primary one the first time it is used, and bring
 * it to the deployment's pause state. The primary answers under the same input gate that serialises
 * a pause, so an instance registered before a pause is reached by that pause's fan-out and one
 * registered after it is told here. The registry is also what Studio lists, so an unregistered
 * instance would hold jobs nobody can see.
 *
 * `known` holds the registrations this isolate already made, under `key`. Registering is idempotent,
 * so a cold isolate only repeats it. Nothing is remembered on a failure, and the failure is raised:
 * running unregistered would let a later pause miss the instance's jobs.
 */
const ensureSchedulerInstance = async (post: PostToInstance, primary: string, name: string, known: Set<string>, key: string = name): Promise<void> => {
    if (name === primary || known.has(key)) {
        return;
    }

    const state = (await post(primary, "/instances/register", { name })) as { paused?: boolean; reason?: string };

    if (state.paused === true) {
        await post(name, "/pause", { paused: true, ...(state.reason === undefined ? {} : { reason: state.reason }) });
    }

    known.add(key);
};

export { ensureSchedulerInstance };
