import type { Node as TsNode, SourceFile } from "ts-morph";
import { Node } from "ts-morph";

import { appFunctionOf } from "../../argument-taint";
import { handlerOf, isFunctionLike } from "../ast";
import { exportedNameOf, exportedVariableDeclarationsOf } from "../attribution";
import { builderChainSteps } from "../builder-chain";
import { classifyProcedureCall } from "./classify-procedure-call";

/** One exported procedure's handler with its attribution. */
interface ExportedProcedureHandler {
    exportName: string;
    /** The functions its `.guard()` steps name or hold, where they can be read, each with the step it belongs to. */
    guards: ReadonlyArray<{ check: TsNode; step: TsNode }>;
    handler: TsNode;
    kind: NonNullable<ReturnType<typeof classifyProcedureCall>>["kind"];
}

const guardsOf = (receiver: TsNode | undefined): ExportedProcedureHandler["guards"] =>
    (receiver === undefined ? [] : builderChainSteps(receiver)).flatMap(({ call, name }) => {
        const argument = name === "guard" ? call.getArguments()[0] : undefined;
        const check = argument !== undefined && isFunctionLike(argument) ? argument : appFunctionOf(argument);

        return check === undefined ? [] : [{ check, step: call }];
    });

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

        return handler
            ? [
                  {
                      exportName: exportedNameOf(declaration) ?? declaration.getName(),
                      guards: guardsOf(classified.receiver),
                      handler,
                      kind: classified.kind,
                  },
              ]
            : [];
    });

export default exportedProcedureHandlers;
export type { ExportedProcedureHandler };
