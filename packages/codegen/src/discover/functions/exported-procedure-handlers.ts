import type { Node as TsNode, SourceFile } from "ts-morph";
import { Node } from "ts-morph";

import { handlerOf } from "../ast";
import { exportedNameOf, exportedVariableDeclarationsOf } from "../attribution";
import { classifyProcedureCall } from "./classify-procedure-call";

/** One exported procedure's handler with its attribution. */
interface ExportedProcedureHandler {
    exportName: string;
    handler: TsNode;
    kind: NonNullable<ReturnType<typeof classifyProcedureCall>>["kind"];
}

/**
 * Every exported procedure registration in `sourceFile`, of any kind, whose handler is statically recognisable.
 * Callers that care about one kind filter on `kind`.
 */
const exportedProcedureHandlers = (sourceFile: SourceFile): ExportedProcedureHandler[] =>
    exportedVariableDeclarationsOf(sourceFile).flatMap((declaration) => {
        const initializer = declaration.getInitializer();

        if (!initializer || !Node.isCallExpression(initializer)) {
            return [];
        }

        const classified = classifyProcedureCall(initializer);
        const handler = classified && handlerOf(initializer, classified.receiver);

        return handler ? [{ exportName: exportedNameOf(declaration) ?? declaration.getName(), handler, kind: classified.kind }] : [];
    });

export default exportedProcedureHandlers;
export type { ExportedProcedureHandler };
