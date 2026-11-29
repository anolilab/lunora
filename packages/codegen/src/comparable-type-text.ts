import { ts } from "ts-morph";

import { compareCodeUnits } from "./discover/functions/internal/canonical-type-text";

const PREFIX = "type T = ";

const printer = ts.createPrinter({ omitTrailingSemicolon: true, removeComments: true });

const hasParseError = (node: ts.Node): boolean => {
    // eslint-disable-next-line no-bitwise -- NodeFlags is a bit set
    if ((node.flags & ts.NodeFlags.ThisNodeHasError) !== 0) {
        return true;
    }

    return ts.forEachChild(node, (child) => (hasParseError(child) ? true : undefined)) === true;
};

/**
 * Type text in a form where union member order and object type literal member
 * order do not matter, for deciding whether two recorded types are the same.
 *
 * For EQUALITY ONLY, never for generated output: it re-prints the type, so its
 * spacing and separators are the printer's. The same type was rendered with its
 * unions in checker order before codegen canonicalised them, so a baseline
 * recorded then and a snapshot recorded now can differ in order alone.
 * Tuples, parameters, intersections and overloads keep their order, since there
 * order is meaning; a type literal with anything besides property signatures is
 * left in its order for the same reason. Text that does not parse as a type is
 * returned unchanged, so it still compares exactly.
 */
const comparableTypeText = (text: string): string => {
    const source = ts.createSourceFile("comparable-type.ts", `${PREFIX}${text};`, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
    const [statement] = source.statements;

    if (source.statements.length !== 1 || statement === undefined || !ts.isTypeAliasDeclaration(statement) || hasParseError(source)) {
        return text;
    }

    const print = (node: ts.Node): string => printer.printNode(ts.EmitHint.Unspecified, node, source);
    const sortedBy = <T extends ts.Node>(nodes: ReadonlyArray<T>): T[] => nodes.toSorted((left, right) => compareCodeUnits(print(left), print(right)));

    const visit = (node: ts.Node, context: ts.TransformationContext): ts.Node => {
        const visited = ts.visitEachChild(node, (child) => visit(child, context), context);

        if (ts.isUnionTypeNode(visited)) {
            return context.factory.updateUnionTypeNode(visited, context.factory.createNodeArray(sortedBy(visited.types)));
        }

        if (ts.isTypeLiteralNode(visited) && visited.members.every((member) => ts.isPropertySignature(member))) {
            return context.factory.updateTypeLiteralNode(visited, context.factory.createNodeArray(sortedBy(visited.members)));
        }

        return visited;
    };

    const result = ts.transform(statement.type, [(context) => (root) => visit(root, context) as ts.TypeNode]);
    const [transformed] = result.transformed;
    const printed = transformed === undefined ? text : print(transformed);

    result.dispose();

    return printed;
};

export default comparableTypeText;
