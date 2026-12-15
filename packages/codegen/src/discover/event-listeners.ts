import { LunoraError } from "@lunora/errors";

import type { FunctionIR } from "../ir";
import { sanitizeNamespace } from "../paths";

/**
 * The event → listener function-path map `ctx.events.emit` schedules, from the
 * discovered `defineListener` registrations. Each path is the `LUNORA_FUNCTIONS`
 * key the scheduler dispatches. Functions arrive sorted, so each event's
 * listeners keep a stable order.
 *
 * A listener with no declared `lunora/events.ts` is refused rather than emitted:
 * its event could only have come from a catalog codegen never wires, so no emit
 * would ever reach it.
 */
const collectEventListeners = (functions: ReadonlyArray<FunctionIR>, declaresEvents: boolean): Record<string, string[]> => {
    // A Map, so an event named like an Object.prototype member (`constructor`) starts empty.
    const listeners = new Map<string, string[]>();

    for (const definition of functions) {
        if (definition.listener === undefined || definition.listener.alias === true) {
            continue;
        }

        if (!declaresEvents) {
            throw new LunoraError(
                "LISTENER_EVENT_UNRESOLVED",
                `${definition.filePath}:${definition.exportName} listens to "${definition.listener.event}", but lunora/events.ts does not exist, does not default-export a defineEvents catalog, or is matched by codegen.exclude. Declare the event there with \`export default defineEvents({ … })\`.`,
            );
        }

        const path = `${sanitizeNamespace(definition.filePath)}:${definition.exportName}`;

        const paths = listeners.get(definition.listener.event) ?? [];

        paths.push(path);
        listeners.set(definition.listener.event, paths);
    }

    return Object.fromEntries(listeners);
};

export default collectEventListeners;
