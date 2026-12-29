import type { NotificationEvent, NotificationFacts, NotificationMessage } from "../src/notifications/events";
import { channelsForEvent, renderNotification } from "../src/notifications/events";
import { pendingDeliveryRow } from "../src/notifications/outbox";
import type { Doc as Document_, Id } from "./_generated/dataModel";
import type { MutationCtx as MutationContext } from "./_generated/server";

/**
 * Write side of the notification outbox. A lifecycle mutation (deploy live, domain
 * verified, preview expired) calls {@link enqueueNotification}, which inserts one
 * `pending` delivery per enabled channel subscribed to the event. Nothing is sent
 * here: a mutation can't do I/O, so the every-minute edge sweep
 * (`src/notifications/sweep.ts`) delivers the rows and stamps the outcome.
 */

type ChannelRow = Document_<"notificationChannels">;

/** Insert one pending delivery for a channel. */
export const queueDelivery = async (
    context: MutationContext,
    channel: ChannelRow,
    message: NotificationMessage,
    organizationId: Id<"organizations">,
    eventKey?: string,
): Promise<Id<"notificationDeliveries">> => {
    if (eventKey !== undefined) {
        const { page: existing } = await context.db.notificationDeliveries.findMany({ where: { channelId: channel._id, eventKey } });

        if (existing.length > 0) {
            return existing[0]._id;
        }
    }

    try {
        return await context.db.insert("notificationDeliveries", pendingDeliveryRow(channel, message, organizationId, context.now, eventKey));
    } catch (error) {
        if (eventKey !== undefined) {
            const { page: raced } = await context.db.notificationDeliveries.findMany({ where: { channelId: channel._id, eventKey } });

            if (raced.length > 0) {
                return raced[0]._id;
            }
        }

        throw error;
    }
};

/**
 * Queue `event` for every enabled channel in the org that subscribes to it.
 * Returns how many deliveries were queued. Call it only on the state transition
 * itself, so a retried mutation does not announce the same event twice.
 */
export const enqueueNotification = async (
    context: MutationContext,
    organizationId: Id<"organizations">,
    event: NotificationEvent,
    facts: NotificationFacts,
    eventKey?: string,
): Promise<number> => {
    const { page } = await context.db.notificationChannels.findMany({ where: { organizationId } });
    const targets = channelsForEvent(page as unknown as ChannelRow[], event);
    const message = renderNotification(event, facts);

    for (const channel of targets) {
        // eslint-disable-next-line no-await-in-loop -- a handful of channels per org; sequential keeps writes simple
        await queueDelivery(context, channel, message, organizationId, eventKey);
    }

    return targets.length;
};
