import { existsSync } from "node:fs";
import { join } from "node:path";

import { LunoraError } from "@lunora/errors";

import type { FunctionIR } from "../ir";
import { sanitizeNamespace } from "../paths";

/**
 * The event → listener function-path map `ctx.events.emit` schedules, from the
 * discovered `defineListener` registrations. Each path is the `LUNORA_FUNCTIONS`
 * key the scheduler dispatches. Functions arrive sorted, so each event's
 * listeners keep a stable order.
 *
 * A listener with no `lunora/events.ts` is refused rather than emitted: its
 * event could only have come from a catalog codegen never wires, so no emit
 * would ever reach it.
 */
const collectEventListeners = (functions: ReadonlyArray<FunctionIR>, lunoraDirectory: string): Record<string, string[]> => {
    const listeners: Record<string, string[]> = {};

    for (const definition of functions) {
        if (definition.listener === undefined) {
            continue;
        }

        if (!existsSync(join(lunoraDirectory, "events.ts"))) {
            throw new LunoraError(
                "LISTENER_EVENT_UNRESOLVED",
                `${definition.filePath}:${definition.exportName} listens to "${definition.listener.event}", but lunora/events.ts does not exist. Declare the event there with defineEvents.`,
            );
        }

        const path = `${sanitizeNamespace(definition.filePath)}:${definition.exportName}`;

        const paths = listeners[definition.listener.event] ?? [];

        paths.push(path);
        listeners[definition.listener.event] = paths;
    }

    return listeners;
};

export default collectEventListeners;
