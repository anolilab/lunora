import type { Finding } from "@lunora/advisor";

import type { FunctionIR } from "../ir";

const IDENTIFIER = /^[A-Za-z_$][\w$]*$/u;

/** How `events` reads `event`: `events.order`, or `events["order-paid"]` for a name that is no identifier. */
const catalogAccessOf = (event: string): string => (IDENTIFIER.test(event) ? `events.${event}` : `events[${JSON.stringify(event)}]`);

/**
 * Report a `defineListener` whose event argument codegen could not follow to the event catalog
 * (a function's parameter or result, a `let`, an object code may change). The listener is still
 * wired, by the event its type names, but with no catalog entry to read codegen cannot tell whether
 * the payload holds a `v.sensitive` field, so it masks the whole payload in job views and compiles
 * no parser for it.
 *
 * A warning, never an abort: the listener runs and validates its payload at run time, and the
 * masking errs toward hiding data. A second export name of one listener is not reported again.
 */
const findingFor = (entry: FunctionIR, event: string): Finding => {
    const where = `${entry.filePath}:${entry.exportName}`;

    return {
        cacheKey: `listener_event_untraced:${where}`,
        categories: ["SCHEMA"],
        description:
            "Codegen reads a listener's payload validator from the `lunora/events.ts` entry its event argument names. An argument it cannot follow there is still wired by the event its type names, but its payload is masked as a whole in Studio's Schedule tab and job views, and parsed by the runtime validator alone rather than a compiled parser.",
        detail: `\`${where}\` listens to "${event}" through an argument codegen could not trace to lunora/events.ts, so its payload is masked in job views and validated without a compiled parser.`,
        facing: "INTERNAL",
        level: "WARN",
        metadata: { event, exportName: entry.exportName, file: `lunora/${entry.filePath}.ts`, filePath: entry.filePath },
        name: "listener_event_untraced",
        remediation: `Pass \`${catalogAccessOf(event)}\` (the default export of lunora/events.ts) to defineListener, or a \`const\` that holds it, so codegen can read the event's validator: where the catalog entry is statically readable, it then compiles the payload's parser and masks only its \`v.sensitive\` fields.`,
        title: "Listener event is not traced to the event catalog",
    };
};

/** Every wired listener whose event argument codegen could not trace to the event catalog. */
const untracedListenerFindings = (functions: ReadonlyArray<FunctionIR>): Finding[] =>
    functions.flatMap((entry) => (entry.listener?.untraced === true && entry.listener.alias !== true ? [findingFor(entry, entry.listener.event)] : []));

export default untracedListenerFindings;
