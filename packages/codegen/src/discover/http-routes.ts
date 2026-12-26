import type { CallExpression, Project, PropertyAccessExpression, SourceFile } from "ts-morph";
import { Node } from "ts-morph";

import { compareCodeUnits } from "../../../../shared/compare-code-units";
import type { HttpRouteIR, ValidatorIR } from "../ir";
import { parseObjectShape, parseValidator, resolveObjectLiteral } from "../parse-validator";
import { listLunoraSourceFiles, lunoraRelativePath, unwrapToCallExpression } from "./ast";
import { exportedNameOf, exportedVariableDeclarationsOf } from "./attribution";
import { unwrapHandlerReturn } from "./functions/unwrap-handler-return";
import { HTTP_ROUTE_TERMINAL_STEPS, httpRouteChainOf } from "./http-route-grammar";

/** The builder steps that accumulate a validator map keyed by field name. */
const MAP_STEPS = new Set(["body", "params", "searchParams"]);

/** Accumulated state walked out of a `httpRoute` builder chain (terminal → root). */
interface RouteChainState {
    body: Record<string, ValidatorIR>;
    method: HttpRouteIR["method"];
    output?: ValidatorIR;
    params: Record<string, ValidatorIR>;
    path: string;
    searchParams: Record<string, ValidatorIR>;
    stream: boolean;
}

/** Read the validator-map argument of a `.searchParams({...})` / `.body({...})` / `.params({...})` step. */
const readMapArgument = (call: CallExpression): Record<string, ValidatorIR> => {
    const first = call.getArguments()[0];

    const shape = first && Node.isExpression(first) ? resolveObjectLiteral(first) : undefined;

    return shape === undefined ? {} : parseObjectShape(shape);
};

/**
 * Read a `httpRoute.<verb>("/p").searchParams({...}).body({...}).output(v).handler(fn)` chain, merging the input
 * maps and recording `.output()`. Mirrors `discover/functions`' `argsFromBuilderChain`: steps arrive terminal →
 * root, so a key set by a later (encountered-first) `.body()` wins over an earlier one — matching the runtime's
 * `{ ...state.body, ...validators }` spread.
 *
 * Returns `undefined` when the chain isn't a Lunora REST route, or when its path is not a string literal: a
 * computed path can't be rendered into the OpenAPI document, so the route is skipped.
 */
const walkRouteChain = (terminalCall: CallExpression, terminalStep: string): RouteChainState | undefined => {
    const chain = httpRouteChainOf(terminalCall);

    if (chain?.path === undefined) {
        return undefined;
    }

    const state: RouteChainState = { body: {}, method: chain.method, params: {}, path: chain.path, searchParams: {}, stream: terminalStep === "stream" };

    for (const { call: node, name: step } of chain.steps) {
        if (MAP_STEPS.has(step)) {
            const map = readMapArgument(node);

            // Earlier-in-source steps are encountered later in this leftward walk,
            // so spread the already-merged map last to let later calls win.
            state[step as "body" | "params" | "searchParams"] = { ...map, ...state[step as "body" | "params" | "searchParams"] };
        } else if (step === "output" && state.output === undefined) {
            const argument = node.getArguments()[0];

            if (argument && Node.isExpression(argument)) {
                // Not through `parseOutput`: a route's output feeds only its
                // OpenAPI JSON Schema, which never reads the recovered TS type,
                // so an erasure here reaches no generated type to report.
                state.output = parseValidator(argument);
            }
        }
    }

    return state;
};

/**
 * Render the SSE chunk type of a `.stream(handler)` terminal — the `R` the
 * handler yields. The handler is the terminal call's only argument; its
 * `AsyncGenerator<R, …>` / `AsyncIterable<R>` return type is unwrapped by
 * `unwrapHandlerReturn` (shared with function discovery), so the same
 * degraded-checker fallbacks apply. The `streamChunk` flag collapses the
 * `sseEvent` wrapper here only, since ordinary handlers return it intact.
 * `"unknown"` when the argument isn't an inline function expression (e.g. a
 * hoisted identifier).
 */
const chunkTypeFromStreamTerminal = (call: CallExpression): string => {
    const handler = call.getArguments()[0];

    if (!handler || !(Node.isArrowFunction(handler) || Node.isFunctionExpression(handler))) {
        return "unknown";
    }

    return unwrapHandlerReturn(handler, true);
};

/**
 * Recognise a `httpRoute` builder terminal (`.handler(...)` / `.stream(...)`),
 * returning the fully-walked {@link HttpRouteIR} or `undefined` when the chain
 * isn't a Lunora REST route.
 */
const routeFromTerminal = (call: CallExpression, callee: PropertyAccessExpression, exportName: string, filePath: string): HttpRouteIR | undefined => {
    const step = callee.getName();

    if (!HTTP_ROUTE_TERMINAL_STEPS.has(step)) {
        return undefined;
    }

    const state = walkRouteChain(call, step);

    if (!state) {
        return undefined;
    }

    return {
        body: state.body,
        exportName,
        filePath,
        method: state.method,
        params: state.params,
        path: state.path,
        searchParams: state.searchParams,
        stream: state.stream,
        ...(state.stream ? { chunkType: chunkTypeFromStreamTerminal(call) } : {}),
        ...(state.output ? { output: state.output } : {}),
    };
};

/** Lift every `httpRoute` REST route exported from one source file into {@link HttpRouteIR} entries. */
const discoverFileRoutes = (source: SourceFile, relativePath: string): HttpRouteIR[] => {
    const found: HttpRouteIR[] = [];

    for (const declaration of exportedVariableDeclarationsOf(source)) {
        const call = unwrapToCallExpression(declaration.getInitializer());
        const callee = call?.getExpression();

        if (!call || !Node.isPropertyAccessExpression(callee)) {
            continue;
        }

        const route = routeFromTerminal(call, callee, exportedNameOf(declaration) ?? declaration.getName(), relativePath);

        if (route) {
            found.push(route);
        }
    }

    return found;
};

/**
 * Scan all `.ts` files under `lunoraDir` (skipping `_generated/` and `schema.ts`)
 * for `export const x = httpRoute.<verb>(...)…handler(...)` typed REST routes.
 * These are the headline OpenAPI target: each becomes a real `paths` entry.
 */
const discoverHttpRoutes = (project: Project, lunoraDirectory: string): HttpRouteIR[] => {
    const filePaths = listLunoraSourceFiles(lunoraDirectory);
    const routes: HttpRouteIR[] = [];

    for (const filePath of filePaths) {
        const source: SourceFile = project.getSourceFile(filePath) ?? project.addSourceFileAtPath(filePath);
        const relativePath = lunoraRelativePath(lunoraDirectory, filePath);

        routes.push(...discoverFileRoutes(source, relativePath));
    }

    routes.sort((a, b) => compareCodeUnits(`${a.method} ${a.path}`, `${b.method} ${b.path}`) || compareCodeUnits(a.filePath, b.filePath));

    return routes;
};

export default discoverHttpRoutes;
