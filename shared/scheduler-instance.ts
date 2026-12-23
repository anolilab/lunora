/** Send one POST to a named `SchedulerDO` instance and answer its JSON body; rejects on a non-2xx. */
type PostToInstance = (instance: string, path: string, body: unknown) => Promise<unknown>;

/**
 * Register a named `SchedulerDO` instance with the primary one and bring it to the deployment's
 * pause state. The primary answers under the same input gate that serialises a pause, so an
 * instance registered before a pause is reached by that pause's fan-out and one registered after it
 * is told here. The registry is also what Studio lists, so an unregistered instance would hold jobs
 * nobody can see. A failure is raised: running unregistered would let a later pause miss its jobs.
 */
const registerSchedulerInstance = async (post: PostToInstance, primary: string, name: string): Promise<void> => {
    const state = (await post(primary, "/instances/register", { name })) as { paused?: boolean; reason?: string };

    if (state.paused === true) {
        await post(name, "/pause", { paused: true, ...(state.reason === undefined ? {} : { reason: state.reason }) });
    }
};

export { registerSchedulerInstance };
