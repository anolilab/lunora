import type { CallExpression, Project } from "ts-morph";

import { isArgumentDerived } from "../argument-taint";
import type { ArgumentDerivedFetchIR } from "../ir";
import { collectCallRows } from "./ast";
import { callSiteScopeOf } from "./attribution";
import { isContextSurface } from "./context-root";

/** The IR row for a `ctx.fetch(url, …)` call whose URL argument is arg-derived, or `undefined`. */
const fetchInCall = (call: CallExpression, relativePath: string): ArgumentDerivedFetchIR | undefined => {
    if (!isContextSurface(call.getExpression(), ["fetch"])) {
        return undefined;
    }

    const url = call.getArguments()[0];

    if (!url || !isArgumentDerived(url)) {
        return undefined;
    }

    return { scope: callSiteScopeOf(call), file: relativePath, line: call.getStartLineNumber() };
};

/**
 * Discover `ctx.fetch(url, …)` calls in `lunora/` whose URL argument is derived from
 * the handler's `args` — the `action_fetch_ssrf` lint input. `ctx.fetch` is the
 * action-only outbound-request escape hatch with no host allowlist, so a URL built
 * from request input is a server-side request forgery vector (cloud metadata
 * endpoints, internal services). A fixed literal URL, or one built from config /
 * `ctx.*`, is not recorded; only an arg-derived URL (directly, or through one local
 * `const` hop) reaches here.
 */
const discoverArgumentDerivedFetches = (project: Project, lunoraDirectory: string): ArgumentDerivedFetchIR[] =>
    collectCallRows(project, lunoraDirectory, fetchInCall);

export default discoverArgumentDerivedFetches;
