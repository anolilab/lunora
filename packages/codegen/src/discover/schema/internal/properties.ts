import type { CallExpression, Expression, Node as TsNode, ObjectLiteralExpression, SourceFile } from "ts-morph";
import { Node, SyntaxKind, VariableDeclarationKind } from "ts-morph";

import { diagnosticAt } from "../../../diagnostics";
import type { VectorIndexIR } from "../../../ir";
import { findObjectProperty } from "../../ast";

const VECTOR_METRICS = new Set(["cosine", "dot-product", "euclidean"]);

/** Read the named property's initializer off an object literal, or `undefined` when absent / not a plain property assignment. */
const objectPropertyInitializer = (objectLiteral: ObjectLiteralExpression, name: string): Expression | undefined => {
    const property = findObjectProperty(objectLiteral, name);

    if (property && Node.isPropertyAssignment(property)) {
        return property.getInitializer();
    }

    return undefined;
};

/** Read a string-literal property from an object literal, or `undefined`. */
const getStringProperty = (object: ObjectLiteralExpression, key: string): string | undefined => {
    const initializer = objectPropertyInitializer(object, key);

    if (initializer && Node.isStringLiteral(initializer)) {
        return initializer.getLiteralText();
    }

    return undefined;
};

/** Read a numeric-literal property from an object literal, or `undefined`. */
const getNumberProperty = (object: ObjectLiteralExpression, key: string): number | undefined => {
    const initializer = objectPropertyInitializer(object, key);

    if (initializer && Node.isNumericLiteral(initializer)) {
        return Number(initializer.getLiteralText());
    }

    return undefined;
};

/** Read a boolean-literal property, or `undefined` when absent (or not a literal). */
const getBooleanProperty = (object: ObjectLiteralExpression, key: string): boolean | undefined => {
    const initializer = objectPropertyInitializer(object, key);

    if (initializer && (Node.isTrueLiteral(initializer) || Node.isFalseLiteral(initializer))) {
        return initializer.getLiteralValue();
    }

    return undefined;
};

/** Read an array-of-string-literals property, or `undefined`. */
const getStringArrayProperty = (object: ObjectLiteralExpression, key: string): string[] | undefined => {
    const initializer = objectPropertyInitializer(object, key);

    if (initializer && Node.isArrayLiteralExpression(initializer)) {
        return initializer
            .getElements()
            .filter((element): element is Expression & { getLiteralText: () => string } => Node.isStringLiteral(element))
            .map((element) => element.getLiteralText());
    }

    return undefined;
};

const asMetric = (value: string | undefined): VectorIndexIR["metric"] => (value && VECTOR_METRICS.has(value) ? (value as VectorIndexIR["metric"]) : undefined);

/** Read the literal name of an index/search/vector builder's first string argument, or `"_unnamed_"`. */
const indexNameOf = (nameArgument: Node | undefined): string =>
    nameArgument && Node.isStringLiteral(nameArgument) ? nameArgument.getLiteralText() : "_unnamed_";

/** Read a non-empty string-array-literal property off an object literal, or `undefined`. */
const stringArrayPropertyOf = (object: ObjectLiteralExpression, property: string): string[] | undefined => {
    const items = getStringArrayProperty(object, property);

    return items !== undefined && items.length > 0 ? items : undefined;
};

/** One `.name(...)` call on a schema's builder chain. */
interface SchemaChainLink {
    readonly call: CallExpression;
    readonly name: string;
}

/** The binding `reference` names; for the shorthand `{ schema }` that is the variable, not the property. */
const bindingSymbol = (reference: TsNode): ReturnType<TsNode["getSymbol"]> => {
    const parent = reference.getParent();
    const initializer: TsNode | undefined = Node.isShorthandPropertyAssignment(parent) ? parent.getObjectAssignmentInitializer() : undefined;

    return Node.isShorthandPropertyAssignment(parent) && initializer !== reference ? parent.getValueSymbol() : reference.getSymbol();
};

/**
 * The method name and receiver of a call's callee: `schema.rls` or `schema["rls"]`. Throws for a
 * computed name, which could be any builder method, so no setting is silently left out.
 */
const memberOf = (callee: TsNode): { name: string; receiver: TsNode } | undefined => {
    if (Node.isPropertyAccessExpression(callee)) {
        return { name: callee.getName(), receiver: callee.getExpression() };
    }

    if (!Node.isElementAccessExpression(callee)) {
        return undefined;
    }

    const argument = callee.getArgumentExpression();

    if (argument === undefined || !Node.isStringLiteral(argument)) {
        throw diagnosticAt(callee, "a schema builder method is called by a computed name: call it by name, so codegen can read the setting it applies");
    }

    return { name: argument.getLiteralText(), receiver: callee.getExpression() };
};

/** The chain links wrapped directly around `defineSchemaCall` (`defineSchema(...).rls(...).extend(...)`), innermost first. */
const directChain = (defineSchemaCall: CallExpression): SchemaChainLink[] => {
    const links: SchemaChainLink[] = [];
    let current: TsNode = defineSchemaCall;

    for (;;) {
        const access = current.getParent();
        const call = access?.getParent();

        if (access === undefined || call === undefined || !Node.isCallExpression(call) || call.getExpression() !== access) {
            return links;
        }

        const member = memberOf(access);

        if (member?.receiver !== current) {
            return links;
        }

        links.push({ call, name: member.name });
        current = call;
    }
};

/** `node` without the parentheses, `as`, `satisfies` and `!` around it. */
const withoutTypeWrappers = (node: TsNode): TsNode => {
    let current = node;

    while (
        Node.isParenthesizedExpression(current) ||
        Node.isAsExpression(current) ||
        Node.isSatisfiesExpression(current) ||
        Node.isNonNullExpression(current)
    ) {
        current = current.getExpression();
    }

    return current;
};

/** Whether `reference` is written to: an assignment's target, destructured or not, `++`/`--`, or a for-in/of variable. */
const isWrittenTo = (reference: TsNode): boolean => {
    let target: TsNode = reference;
    let parent = reference.getParent();

    // `({ other = reference } = value)`: the default is read, only `other` is written.
    const shorthandDefault: TsNode | undefined = Node.isShorthandPropertyAssignment(parent) ? parent.getObjectAssignmentInitializer() : undefined;

    if (shorthandDefault === reference) {
        return false;
    }

    while (
        parent !== undefined &&
        (Node.isArrayLiteralExpression(parent) ||
            Node.isObjectLiteralExpression(parent) ||
            Node.isPropertyAssignment(parent) ||
            Node.isShorthandPropertyAssignment(parent) ||
            Node.isSpreadElement(parent) ||
            Node.isParenthesizedExpression(parent))
    ) {
        target = parent;
        parent = parent.getParent();
    }

    if (Node.isBinaryExpression(parent)) {
        const operator = parent.getOperatorToken().getKind();

        return parent.getLeft() === target && operator >= SyntaxKind.FirstAssignment && operator <= SyntaxKind.LastAssignment;
    }

    if (Node.isPrefixUnaryExpression(parent) || Node.isPostfixUnaryExpression(parent)) {
        const operator = parent.getOperatorToken();

        return operator === SyntaxKind.PlusPlusToken || operator === SyntaxKind.MinusMinusToken;
    }

    return (Node.isForInStatement(parent) || Node.isForOfStatement(parent)) && parent.getInitializer() === target;
};

/** Whether `node` sits in a function or class, whose code may run at any point of the file's run. */
const runsAnytime = (node: TsNode): boolean =>
    node
        .getAncestors()
        .some(
            (ancestor) =>
                Node.isFunctionLikeDeclaration(ancestor) ||
                Node.isArrowFunction(ancestor) ||
                Node.isFunctionExpression(ancestor) ||
                Node.isClassDeclaration(ancestor) ||
                Node.isClassExpression(ancestor),
        );

/**
 * Where the top-level statement that reads `identifier` ends: top-level code past it runs only once the
 * value is read, so a write there cannot change it. `undefined` for `export { name as default }`, which
 * exports the live binding, and for a read that may run at any time.
 */
const readEnd = (identifier: TsNode): number | undefined =>
    Node.isExportSpecifier(identifier.getParent()) || runsAnytime(identifier)
        ? undefined
        : identifier
              .getAncestors()
              .find((ancestor) => Node.isSourceFile(ancestor.getParent()))
              ?.getEnd();

/**
 * The initializer of the same-file binding `identifier` names, or `undefined` for anything else.
 * Throws for a `let` or `var` the file reassigns before it is read: the assignment can replace its
 * initializer, and guessing would route the deployment by a schema it does not export.
 */
const localInitializer = (identifier: TsNode): TsNode | undefined => {
    const declaration = identifier
        .getSymbol()
        ?.getDeclarations()
        // A bare `var schema;` ahead of `var schema = defineSchema(...)` declares the same binding.
        .find((candidate) => Node.isVariableDeclaration(candidate) && candidate.getSourceFile() === identifier.getSourceFile() && candidate.hasInitializer());

    if (declaration === undefined || !Node.isVariableDeclaration(declaration)) {
        return undefined;
    }

    const symbol = identifier.getSymbol();
    const end = readEnd(identifier);
    const before = (node: TsNode): boolean => end === undefined || node.getStart() < end || runsAnytime(node);
    // A second initialized `var` of the same name is an assignment too.
    const reassigned =
        declaration.getVariableStatement()?.getDeclarationKind() !== VariableDeclarationKind.Const &&
        ((symbol?.getDeclarations().filter((candidate) => Node.isVariableDeclaration(candidate) && candidate.hasInitializer() && before(candidate)).length ??
            0) > 1 ||
            identifier
                .getSourceFile()
                .getDescendantsOfKind(SyntaxKind.Identifier)
                .some(
                    (reference) =>
                        reference.getText() === identifier.getText() && bindingSymbol(reference) === symbol && isWrittenTo(reference) && before(reference),
                ));

    if (reassigned) {
        throw diagnosticAt(
            identifier,
            `the default-exported schema "${identifier.getText()}" is not a const and is reassigned: codegen reads its .rls(...) and .jurisdiction(...) only through a binding it is never reassigned from, so declare it with const`,
        );
    }

    return declaration.getInitializer();
};

/** The expression the file default-exports: `export default <expression>` or `export { name as default }`. */
const defaultExport = (file: SourceFile): TsNode | undefined =>
    file.getExportAssignment((assignment) => !assignment.isExportEquals())?.getExpression() ??
    file
        .getExportDeclarations()
        .filter((declaration) => !declaration.hasModuleSpecifier())
        .flatMap((declaration) => declaration.getNamedExports())
        .find((specifier) => specifier.getAliasNode()?.getText() === "default")
        ?.getNameNode();

/**
 * Walk back from the file's default export, through builder calls and local `const` bindings, to the
 * first node `isTarget` accepts. `links` are the builder calls passed on the way, innermost first.
 */
const traceDefaultExport = (file: SourceFile, isTarget: (node: TsNode) => boolean): { links: SchemaChainLink[]; target?: TsNode } => {
    const links: SchemaChainLink[] = [];
    const visited = new Set<TsNode>();
    let current: TsNode | undefined = defaultExport(file);

    while (current !== undefined && !visited.has(current)) {
        visited.add(current);

        current = withoutTypeWrappers(current);

        if (isTarget(current)) {
            return { links: links.toReversed(), target: current };
        }

        if (Node.isCallExpression(current)) {
            const member = memberOf(current.getExpression());

            if (member === undefined) {
                break;
            }

            links.push({ call: current, name: member.name });
            current = member.receiver;
        } else if (Node.isIdentifier(current)) {
            current = localInitializer(current);
        } else {
            break;
        }
    }

    return { links: [] };
};

/**
 * The chain links that produce the schema the file default-exports, innermost first, followed through
 * local `const` bindings: `const schema = defineSchema(...).jurisdiction("eu"); export default
 * schema.rls("required")` yields both links. Each builder call returns a new schema, so a call whose
 * result the export never uses (`schema.rls("required");` on its own, or an unused variant) does not
 * count. With no default export, only the links wrapped directly around `defineSchemaCall` count;
 * a default export that cannot be traced back to it is refused, as its settings cannot be read.
 */
const exportedSchemaChain = (defineSchemaCall: CallExpression): SchemaChainLink[] => {
    const file = defineSchemaCall.getSourceFile();
    const { links, target } = traceDefaultExport(file, (node) => node === defineSchemaCall);

    if (target !== undefined) {
        return links;
    }

    const exported = defaultExport(file);

    if (exported !== undefined) {
        throw diagnosticAt(
            exported,
            "codegen cannot trace the default export back to defineSchema() through builder calls and const bindings, so it cannot read its .rls(...) and .jurisdiction(...): export the builder chain itself, or a const that holds it",
        );
    }

    return directChain(defineSchemaCall);
};

/** Which of a file's `defineSchema(...)` `calls` its default export is built on, if it traces back to one. */
const exportedDefineSchemaCall = (file: SourceFile, calls: ReadonlyArray<CallExpression>): CallExpression | undefined =>
    traceDefaultExport(file, (node) => calls.includes(node as CallExpression)).target as CallExpression | undefined;

/**
 * The first `.<methodName>("literal")` link of `chain` (see {@link exportedSchemaChain}) with its
 * validated string-literal argument, or `undefined` when the method is absent from the chain. Shared
 * by `jurisdictionOf` and `rlsModeOf`, which differ only in the method name, the allowed-literal
 * `Set`, and the diagnostic phrasing. Throws (via {@link diagnosticAt}) on a non-literal argument or
 * an unrecognised literal, so a typo fails loudly rather than silently mis-modelling the schema.
 */
const chainedStringLiteralArgument = <T extends string>(
    chain: ReadonlyArray<SchemaChainLink>,
    methodName: string,
    noun: string,
    allowed: ReadonlySet<T>,
    expected: string,
): { call: CallExpression; value: T } | undefined => {
    const link = chain.find((candidate) => candidate.name === methodName);

    if (link === undefined) {
        return undefined;
    }

    const argument = link.call.getArguments()[0];

    if (!argument || !Node.isStringLiteral(argument)) {
        throw diagnosticAt(link.call, `\`.${methodName}(...)\` expects a string literal (${expected})`);
    }

    const value = argument.getLiteralText() as T;

    if (!allowed.has(value)) {
        throw diagnosticAt(argument, `unknown ${noun} ${JSON.stringify(value)} — expected ${expected}`);
    }

    return { call: link.call, value };
};

export type { SchemaChainLink };
export {
    asMetric,
    chainedStringLiteralArgument,
    exportedDefineSchemaCall,
    exportedSchemaChain,
    getBooleanProperty,
    getNumberProperty,
    getStringArrayProperty,
    getStringProperty,
    indexNameOf,
    objectPropertyInitializer,
    stringArrayPropertyOf,
};
