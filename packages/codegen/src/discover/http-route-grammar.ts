import type { HttpMethod } from "@lunora/server";
import type { CallExpression, Node as TsNode } from "ts-morph";
import { Node } from "ts-morph";

/**
 * The `httpRoute.<verb>(path)` factory names and the HTTP method each binds. Keyed by every member of the
 * server's `HttpMethod`, so a verb added to `httpRoute` fails to compile here until it is listed. Every pass
 * that reads a route chain goes through {@link httpRouteChainOf}: a pass that missed a verb would skip that
 * route without a diagnostic.
 */
const HTTP_ROUTE_METHODS: { readonly [M in HttpMethod as Lowercase<M>]: M } = {
    delete: "DELETE",
    get: "GET",
    head: "HEAD",
    options: "OPTIONS",
    patch: "PATCH",
    post: "POST",
    put: "PUT",
    query: "QUERY",
};

const HTTP_ROUTE_VERBS: ReadonlyMap<string, HttpMethod> = new Map(Object.entries(HTTP_ROUTE_METHODS));

/** The terminal steps that close a route builder chain into a mountable handler. */
const HTTP_ROUTE_TERMINAL_STEPS: ReadonlySet<string> = new Set(["handler", "stream"]);

/** A `httpRoute.<verb>(path)…<terminal>(…)` chain, read from its terminal call. */
interface HttpRouteChain {
    method: HttpMethod;
    /** The path argument, or `undefined` when it is not a string literal. */
    path: string | undefined;
    /** The builder steps between the root and the terminal, terminal side first. */
    steps: { call: CallExpression; name: string }[];
}

/**
 * Walk a route builder chain leftward from its `.handler(…)` / `.stream(…)` terminal to the
 * `httpRoute.<verb>(path)` root. Returns `undefined` when the call is not such a terminal or the chain does not
 * root at the `httpRoute` identifier, which is what tells `httpRoute.get(…)` apart from an unrelated `.get`.
 */
const httpRouteChainOf = (terminalCall: CallExpression): HttpRouteChain | undefined => {
    const terminalCallee = terminalCall.getExpression();

    if (!Node.isPropertyAccessExpression(terminalCallee) || !HTTP_ROUTE_TERMINAL_STEPS.has(terminalCallee.getName())) {
        return undefined;
    }

    const steps: HttpRouteChain["steps"] = [];
    let node: TsNode = terminalCallee.getExpression();

    while (Node.isCallExpression(node)) {
        const callee = node.getExpression();

        if (!Node.isPropertyAccessExpression(callee)) {
            return undefined;
        }

        const name = callee.getName();
        const method = HTTP_ROUTE_VERBS.get(name);

        if (method !== undefined) {
            const receiver = callee.getExpression();

            if (!Node.isIdentifier(receiver) || receiver.getText() !== "httpRoute") {
                return undefined;
            }

            const first = node.getArguments()[0];

            return { method, path: first && Node.isStringLiteral(first) ? first.getLiteralValue() : undefined, steps };
        }

        steps.push({ call: node, name });
        node = callee.getExpression();
    }

    return undefined;
};

export type { HttpRouteChain };
export { HTTP_ROUTE_TERMINAL_STEPS, httpRouteChainOf };
