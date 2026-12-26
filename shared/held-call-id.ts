/**
 * The outbox ids of the calls a mutation holds until its commit that are not schedules.
 *
 * A held `runAfter`/`runAt` is stored under its job id. A held `cancel` and a held queue send have
 * no id of their own, so they get one with a `:` in it, which a job id cannot contain
 * (`resolveScheduleId`). The id alone therefore says what a stored call is and how to replay it.
 */
const CANCEL_PREFIX = "cancel:";
const QUEUE_PREFIX = "queue:";

/** One per job, so a later cancel of the same job replaces the stored one, and a schedule can ask whether a cancel of its id is still outstanding. */
export const heldCancelId = (jobId: string): string => `${CANCEL_PREFIX}${jobId}`;

export const newHeldQueueId = (): string => `${QUEUE_PREFIX}${crypto.randomUUID()}`;

export const heldCallKind = (id: string): "cancel" | "queue" | "schedule" => {
    if (id.startsWith(CANCEL_PREFIX)) {
        return "cancel";
    }

    return id.startsWith(QUEUE_PREFIX) ? "queue" : "schedule";
};
