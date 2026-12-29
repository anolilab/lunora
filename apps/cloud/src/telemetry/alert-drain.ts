/**
 * The undelivered-alert drain — the every-minute sweep that sends `alerts` rows
 * still sitting in `firing`.
 *
 * Every other firing path delivers inline, inside the request or scheduled
 * invocation that fired it — which needs `fetch`. The release path raises its
 * alerts from mutations, which have none, so those rows would never be sent at
 * all. This drains them.
 *
 * It also repairs the other paths: an alert whose delivering request died
 * mid-send stayed `firing` forever, because nothing looked at the table again.
 *
 * Expressed as a pure function over the injected {@link ControlPlaneDatabase},
 * like `runAlertSweep` and `runUptimeSweep`. The edge supplies the real D1 and
 * delivers the returned rows.
 */
import type { ControlPlaneDatabase } from "../store";
import type { AlertChannel, AlertDelivery } from "./alerts";

/**
 * How long a `firing` row is left alone before the drain claims it.
 *
 * The other paths insert and deliver within one request, marking the row
 * `delivered`/`failed` as they go. Waiting out a window longer than those
 * deliveries can take is what keeps this from sending an alert a second time
 * while the request that fired it is still working — without a "sending" status,
 * a claim column, or a lock.
 *
 * This must exceed `deliverAlert`'s 10s `AbortSignal.timeout`, so an inline send
 * finishes or fails inside the window; raise the two together.
 *
 * The residual is honest and one-directional: a row whose status patch fails
 * after a successful send is re-delivered. Duplicating a page is recoverable;
 * dropping one is not.
 */
export const ALERT_DRAIN_GRACE_MS = 60_000;

/** Rows drained per tick. Bounds the sweep's work and its outbound fan-out. */
export const ALERT_DRAIN_MAX = 100;

/** An `alerts` row as the control-plane store returns it. */
interface FiringAlertRow {
    _id: string;
    body: string;
    channel: AlertChannel;
    destination: string;
    subject: string;
}

export interface AlertDrainResult {
    /** Alerts to deliver + stamp, oldest first. */
    deliveries: AlertDelivery[];
}

/** Collect the `firing` alerts that are past the grace window. */
export const runAlertDrain = async (database: ControlPlaneDatabase, options: { now: number }): Promise<AlertDrainResult> => {
    // Order and cutoff are in the query: filtering afterwards lets a burst of in-grace alerts fill the page and starve the oldest.
    const { page } = await database.findMany("alerts", {
        limit: ALERT_DRAIN_MAX,
        orderBy: [{ createdAt: "asc" }],
        where: { createdAt: { lte: options.now - ALERT_DRAIN_GRACE_MS }, status: "firing" },
    });

    return {
        deliveries: (page as FiringAlertRow[]).map((row) => {
            return { body: row.body, channel: row.channel, destination: row.destination, id: row._id, subject: row.subject };
        }),
    };
};
