import type { AdvisorQueryCallerCheck } from "@lunora/advisor";
import type { Identifier, Node as TsNode, Project, Statement, ts, VariableDeclaration } from "ts-morph";
import { Node, SyntaxKind, VariableDeclarationKind } from "ts-morph";

import { appFunctionOf } from "../argument-taint";
import { descendantsOfKind, flatMapLunoraSources, handlerOf, unwrapExpression } from "./ast";
import { declarationOf, exportedNameOf, exportedVariableDeclarationsOf, isValueIdentifier } from "./attribution";
import { walkBuilderChain } from "./builder-chain";
import { isServerImport } from "./callee";
import { contextSurfaceNodesIn, isContextIdentifier } from "./context-root";
import { classifyProcedureCall } from "./functions/classify-procedure-call";

/** The ctx surfaces that say who is asking. */
const CALLER_SURFACES = ["auth", "ip"];

/** `ctx` methods that run another function as the same caller (`ctx.runQuery`). */
const COMPOSING_METHOD = /^run[A-Z]/u;

/** A place that reads the caller, or that hands the ctx on to where this analysis cannot follow. */
interface CallerUse {
    known: boolean;
    node: TsNode;
}

/** Whether `identifier` declares a name rather than reading one: `ctx` in `({ ctx }) =>` or in `(ctx: QueryCtx) =>`. */
const isDeclaredName = (identifier: Identifier): boolean => {
    const parent = identifier.getParent();

    return (
        (Node.isParameterDeclaration(parent) || Node.isBindingElement(parent) || Node.isVariableDeclaration(parent)) && parent.getInitializer() !== identifier
    );
};

/** What handing the ctx to `call` as `identifier` reads of the caller, or `undefined` for nothing. */
const handedContextUse = (identifier: Identifier, visiting: Set<ts.Node>): CallerUse | undefined => {
    const call = identifier.getParent();
    const helper = Node.isCallExpression(call) ? appFunctionOf(call.getExpression()) : undefined;
    const index = Node.isCallExpression(call) ? call.getArguments().indexOf(identifier) : -1;
    const parameter = helper?.getParameters()[index]?.getNameNode();

    // Only a parameter named `ctx` is read as one inside the helper.
    if (helper === undefined || parameter?.getText() !== "ctx") {
        return { known: false, node: identifier };
    }

    if (visiting.has(helper.compilerNode)) {
        return undefined;
    }

    visiting.add(helper.compilerNode);

    // eslint-disable-next-line @typescript-eslint/no-use-before-define -- a helper is read the same way as the handler
    const uses = callerUsesIn(helper, visiting);

    return uses.length === 0 ? undefined : { known: uses.every(({ known }) => known), node: identifier };
};

/** What one mention of the ctx object reads of the caller, or `undefined` for nothing. A member read is listed by its surface. */
const contextUse = (identifier: Identifier, visiting: Set<ts.Node>): CallerUse | undefined => {
    const parent = identifier.getParent();

    if (Node.isPropertyAccessExpression(parent)) {
        return COMPOSING_METHOD.test(parent.getName()) ? { known: false, node: identifier } : undefined;
    }

    if (Node.isVariableDeclaration(parent)) {
        const pattern = parent.getNameNode();
        const elements = Node.isObjectBindingPattern(pattern) ? pattern.getElements() : undefined;

        if (elements?.every((element) => element.getDotDotDotToken() === undefined) === true) {
            const takesCaller = elements.some((element) => CALLER_SURFACES.includes(element.getPropertyNameNode()?.getText() ?? element.getName()));

            return takesCaller ? { known: true, node: identifier } : undefined;
        }
    }

    return handedContextUse(identifier, visiting);
};

/** Every use of the caller in `root`, a handler or a helper that is handed its ctx. */
const callerUsesIn = (root: TsNode, visiting: Set<ts.Node>): CallerUse[] => [
    ...CALLER_SURFACES.flatMap((surface) => contextSurfaceNodesIn(root, surface)).map((node) => {
        return { known: true, node };
    }),
    ...descendantsOfKind(root, SyntaxKind.Identifier)
        .filter((identifier) => isContextIdentifier(identifier) && isValueIdentifier(identifier) && !isDeclaredName(identifier))
        .flatMap((identifier) => contextUse(identifier, visiting) ?? []),
];

const isWithin = (node: TsNode, ancestor: TsNode): boolean => node === ancestor || node.getAncestors().includes(ancestor);

/** Whether a statement leaves the handler: it is, or ends in, a `throw` or a `return`. */
const leavesHandler = (statement: Statement): boolean => {
    const last = Node.isBlock(statement) ? statement.getStatements().at(-1) : statement;

    return Node.isThrowStatement(last) || Node.isReturnStatement(last);
};

/** Whether calling the app function `callee` names can throw, in its own body or in an app function it calls. */
const canThrow = (callee: TsNode, visiting = new Set<ts.Node>()): boolean => {
    const helper = appFunctionOf(callee);

    if (helper === undefined || visiting.has(helper.compilerNode)) {
        return false;
    }

    visiting.add(helper.compilerNode);

    return (
        descendantsOfKind(helper, SyntaxKind.ThrowStatement).length > 0 ||
        descendantsOfKind(helper, SyntaxKind.CallExpression).some((call) => canThrow(call.getExpression(), visiting))
    );
};

/** The source of the check `statement` makes, given that it reads the caller; `undefined` when it does anything else with them. */
const checkOf = (statement: Statement): string | undefined => {
    if (Node.isIfStatement(statement)) {
        return statement.getElseStatement() === undefined && leavesHandler(statement.getThenStatement()) ? statement.getExpression().getText() : undefined;
    }

    const expression = Node.isExpressionStatement(statement) ? statement.getExpression() : undefined;
    const call = unwrapExpression(Node.isAwaitExpression(expression) ? expression.getExpression() : expression);

    return Node.isCallExpression(call) && canThrow(call.getExpression()) ? expression?.getText() : undefined;
};

/** The declarations of the locals that `statement` reads and an earlier statement of `body` made. */
const earlierLocalsOf = (statement: Statement, body: TsNode): ts.Node[] =>
    descendantsOfKind(statement, SyntaxKind.Identifier)
        .filter((identifier) => isValueIdentifier(identifier) && !isDeclaredName(identifier))
        .flatMap((identifier) => declarationOf(identifier) ?? [])
        .filter((declaration) => isWithin(declaration, body) && !isWithin(declaration, statement))
        .map(({ compilerNode }) => compilerNode);

/** Everything a `const` statement declares, or `undefined` for any other statement. */
const constantsOf = (statement: Statement): ts.Node[] | undefined =>
    Node.isVariableStatement(statement) && statement.getDeclarationKind() === VariableDeclarationKind.Const
        ? [...descendantsOfKind(statement, SyntaxKind.VariableDeclaration), ...descendantsOfKind(statement, SyntaxKind.BindingElement)].map(
              ({ compilerNode }) => compilerNode,
          )
        : undefined;

/**
 * The first check of the caller in `handler`, when checks are all it does with the caller.
 *
 * Every statement that reads the caller has to be a check, or a `const` that only checks go on to use. A check may not use
 * another local: `if (doc.ownerId !== ctx.auth.userId)` decides about a row, and cannot run before the row is read.
 */
const soleCallerCheck = (handler: TsNode): { check: string; line: number } | undefined => {
    const body = Node.isBodyable(handler) || Node.isArrowFunction(handler) ? handler.getBody() : undefined;
    const uses = callerUsesIn(handler, new Set());

    if (!Node.isBlock(body) || uses.some(({ known }) => !known)) {
        return undefined;
    }

    const callerLocals = new Set<ts.Node>();
    const readsCaller = (statement: Statement): boolean =>
        uses.some(({ node }) => isWithin(node, statement)) || earlierLocalsOf(statement, body).some((local) => callerLocals.has(local));
    const callerStatements = body.getStatements().filter((statement) => {
        const isCallerStatement = readsCaller(statement);

        for (const constant of isCallerStatement ? (constantsOf(statement) ?? []) : []) {
            callerLocals.add(constant);
        }

        return isCallerStatement;
    });
    const checks = callerStatements
        .filter((statement) => constantsOf(statement) === undefined)
        .map((statement) => {
            return { check: checkOf(statement), line: statement.getStartLineNumber() };
        });
    const [first] = checks;
    const readsRows = contextSurfaceNodesIn(handler, "db").some((node) => !callerStatements.some((statement) => isWithin(node, statement)));

    if (
        first?.check === undefined ||
        !readsRows ||
        checks.some(({ check }) => check === undefined) ||
        callerStatements.some((statement) => earlierLocalsOf(statement, body).some((local) => !callerLocals.has(local)))
    ) {
        return undefined;
    }

    return { check: first.check, line: first.line };
};

/** The check of one exported declaration, when it is a public query without steps that would change what moving it does. */
const callerCheckOf = (declaration: VariableDeclaration, file: string): AdvisorQueryCallerCheck[] => {
    const initializer = declaration.getInitializer();
    const classified = Node.isCallExpression(initializer) ? classifyProcedureCall(initializer) : undefined;

    if (!Node.isCallExpression(initializer) || classified?.kind !== "query" || classified.receiver === undefined) {
        return [];
    }

    // Only `query` itself backs a live query, and a builder from another file can carry steps this does not see. A `.use()` step such as `rls()` may read the caller itself.
    const { root, steps } = walkBuilderChain(classified.receiver);

    if (root === undefined || !isServerImport(root, "query") || steps.some(({ name }) => name === "use" || name === "guard")) {
        return [];
    }

    const handler = handlerOf(initializer, classified.receiver);
    const check = handler === undefined ? undefined : soleCallerCheck(handler);

    return check === undefined ? [] : [{ ...check, exportName: exportedNameOf(declaration) ?? declaration.getName(), file }];
};

/**
 * Discover the public queries that check their caller in the handler and read rows that do not depend on them, which is
 * what `.guard()` is for. Fails toward silence: a query whose use of the caller cannot be read in full is not recorded,
 * because following the suggestion there could share one caller's rows with another.
 */
const discoverQueryCallerChecks = (project: Project, lunoraDirectory: string): AdvisorQueryCallerCheck[] =>
    flatMapLunoraSources(project, lunoraDirectory, (sourceFile, relativePath) =>
        exportedVariableDeclarationsOf(sourceFile).flatMap((declaration) => callerCheckOf(declaration, relativePath)),
    );

export default discoverQueryCallerChecks;
