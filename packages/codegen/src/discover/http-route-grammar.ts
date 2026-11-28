/**
 * The `httpRoute.<verb>(path)` factory verbs: the root of a typed-route builder chain, whose name
 * uppercased is the HTTP method the route binds to. Every pass that walks a route chain reads this one
 * set, because a pass that missed a verb would skip that route without a diagnostic.
 */
export const HTTP_ROUTE_VERBS: ReadonlySet<string> = new Set(["delete", "get", "head", "options", "patch", "post", "put", "query"]);

/** The terminal steps that close a route builder chain into a mountable handler. */
export const HTTP_ROUTE_TERMINAL_STEPS: ReadonlySet<string> = new Set(["handler", "stream"]);
