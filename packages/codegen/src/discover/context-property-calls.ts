import type { Node as TsNode, Project, SourceFile } from "ts-morph";
import { Node } from "ts-morph";

import type { ContextPropertyCallIR } from "../ir";
import { flatMapLunoraSources } from "./ast";
import { contextSurfaceNodesIn } from "./context-root";
import type { ExportedProcedureHandler } from "./functions/exported-procedure-handlers";
import exportedProcedureHandlers from "./functions/exported-procedure-handlers";

/**
 * The callee label for a `ctx.<property>` access, or `undefined` when the access
 * is not `ctx.<property>`. A direct method call (`ctx.sql.query(...)`) yields
 * `ctx.sql` suffixed with the method name; a bare `ctx.sql` (called, passed or
 * aliased) yields `ctx.sql`.
 */
const calleeOf = (access: TsNode, property: string): string => {
    const parent = access.getParent();

    // `ctx.<property>.<method>` — the `ctx.<property>` node is the receiver of an
    // outer member access; label it with the method name.
    if (parent && Node.isPropertyAccessExpression(parent) && parent.getExpression() === access) {
        return `ctx.${property}.${parent.getName()}`;
    }

    return `ctx.${property}`;
};

/** `ctx.<property>` access records lexically inside one resolved query/mutation handler. */
const accessesInHandler = (
    procedure: Omit<ExportedProcedureHandler, "guards"> & { kind: "mutation" | "query" },
    file: string,
    property: string,
): ContextPropertyCallIR[] => {
    const found: ContextPropertyCallIR[] = [];

    // Renamed (`c.sql`) and destructured (`const { sql } = ctx`) surfaces resolve by symbol.
    for (const access of contextSurfaceNodesIn(procedure.handler, property)) {
        found.push({ callee: calleeOf(access, property), exportName: procedure.exportName, file, kind: procedure.kind, line: access.getStartLineNumber() });
    }

    return found;
};

/** `ctx.<property>` access records across every exported query/mutation in one file. */
const accessesInSourceFile = (sourceFile: SourceFile, relativePath: string, property: string): ContextPropertyCallIR[] =>
    exportedProcedureHandlers(sourceFile).flatMap(({ exportName, handler, kind }) =>
        // `action(...)` / `stream(...)` are where these action-only surfaces belong.
        kind === "query" || kind === "mutation" ? accessesInHandler({ exportName, handler, kind }, relativePath, property) : [],
    );

/**
 * Discover `ctx.<property>` accesses lexically inside the handler body of every
 * exported `query(...)` / `mutation(...)` registration under the lunora source
 * directory — the feeder shape behind the "action-only surface used outside an
 * action" lints. `action(...)` (and `stream(...)`) registrations are
 * intentionally skipped: those surfaces are typed on `ActionCtx` only, so an
 * action is where they belong.
 *
 * Traversal is scoped to the handler node (not the whole declaration), mirroring
 * `discoverNondeterministicCalls` — so a touch in a sibling helper outside the
 * handler is not attributed to the query/mutation. One record per access site.
 */
const discoverContextPropertyCalls = (project: Project, lunoraDirectory: string, property: string): ContextPropertyCallIR[] =>
    flatMapLunoraSources(project, lunoraDirectory, (sourceFile, relativePath) => accessesInSourceFile(sourceFile, relativePath, property));

export default discoverContextPropertyCalls;
