import { existsSync } from "node:fs";
import { join } from "node:path";

import { LunoraError } from "@lunora/errors";
import isValidCronExpression from "@lunora/scheduler/validate";
import { workflowClassName, workflowDefaultName } from "@lunora/workflow";
import type { CallExpression, Expression, Identifier, ObjectLiteralExpression, Project, PropertyAccessExpression, SourceFile } from "ts-morph";
import { Node, SyntaxKind, VariableDeclarationKind } from "ts-morph";

import { compareCodeUnits } from "../../../../shared/compare-code-units";
import { diagnosticAt } from "../diagnostics";
import type { HandlerSiteIR, WorkflowIR, WorkflowStepIR } from "../ir";
import { declarationLineOf, findObjectProperty, lunoraRelativePath, stringPropertyFor, unwrapToCallExpression } from "./ast";
import { addressableExportNameOf } from "./attribution";
import { namespaceMemberOf } from "./callee";
import { resolveHandlerReference } from "./handler-reference";
import { assertInlineSettings } from "./static-settings";

/** The only file workflows may be declared in — mirrors `lunora/containers.ts`. */
const WORKFLOWS_FILENAME = "workflows.ts";

/** The native durable-step methods whose first string argument names a memoized step. */
const STEP_METHODS = new Set(["do", "sleep", "sleepUntil", "waitForEvent"]);

/**
 * Decide whether a callee identifier refers to `defineWorkflow` from
 * `@lunora/workflow`. Mirrors `isDefineContainer`: trust the import declaration
 * when the checker has a symbol (so aliasing survives), and fall back to the
 * surface text when no symbol is available.
 */
const isDefineWorkflow = (identifier: Identifier): boolean => {
    const symbol = identifier.getSymbol();

    if (!symbol) {
        return identifier.getText() === "defineWorkflow";
    }

    for (const declaration of symbol.getDeclarations()) {
        if (!Node.isImportSpecifier(declaration)) {
            continue;
        }

        if (declaration.getImportDeclaration().getModuleSpecifierValue() !== "@lunora/workflow") {
            return false;
        }

        return declaration.getNameNode().getText() === "defineWorkflow";
    }

    return false;
};

/** Whether a call's callee is `defineWorkflow`, imported by name or reached through a namespace import. */
const isDefineWorkflowCallee = (callee: Node): boolean =>
    Node.isIdentifier(callee) ? isDefineWorkflow(callee) : namespaceMemberOf(callee, (specifier) => specifier === "@lunora/workflow") === "defineWorkflow";

/** Read a property's string-literal value, or throw a located diagnostic. */
const stringProperty = stringPropertyFor("workflow");

/** Read a property's numeric-literal value, or throw a located diagnostic. */
const numberProperty = (expression: Expression, exportName: string, property: string): number => {
    if (Node.isNumericLiteral(expression)) {
        return expression.getLiteralValue();
    }

    throw diagnosticAt(
        expression,
        `workflow "${exportName}": \`${property}\` must be a static number literal — it is deploy configuration codegen writes into wrangler.jsonc`,
    );
};

/** The initializer of `object.<name>` when it is a plain `name: value` assignment. */
const assignedProperty = (object: ObjectLiteralExpression, name: string): Expression | undefined => {
    const property = findObjectProperty(object, name);

    return property && Node.isPropertyAssignment(property) ? property.getInitializerOrThrow() : undefined;
};

/** Require an inline object literal for a nested settings block (`limits`, `defaultRetention`). */
const objectProperty = (expression: Expression, exportName: string, property: string): ObjectLiteralExpression => {
    if (Node.isObjectLiteralExpression(expression)) {
        return expression;
    }

    throw diagnosticAt(
        expression,
        `workflow "${exportName}": \`${property}\` must be an inline object literal — it is deploy configuration codegen writes into wrangler.jsonc`,
    );
};

/**
 * Lift `schedules: ["0 * * * *", …]` — each a string literal holding a valid
 * cron expression, since the list is written verbatim to wrangler and a typo
 * would otherwise surface only as a rejected deploy.
 */
const schedulesFrom = (expression: Expression, exportName: string): string[] => {
    if (!Node.isArrayLiteralExpression(expression) || expression.getElements().length === 0) {
        throw diagnosticAt(expression, `workflow "${exportName}": \`schedules\` must be a non-empty inline array of cron expression string literals`);
    }

    return expression.getElements().map((element) => {
        const schedule = stringProperty(element, exportName, "schedules[]");

        if (!isValidCronExpression(schedule)) {
            throw diagnosticAt(element, `workflow "${exportName}": schedule "${schedule}" is not a valid cron expression`);
        }

        return schedule;
    });
};

/** Lift the optional deploy settings (`schedules`, `limits`, `defaultRetention`). */
const settingsFrom = (argument: ObjectLiteralExpression, exportName: string): Pick<WorkflowIR, "defaultRetention" | "limits" | "schedules"> => {
    const what = `workflow "${exportName}"`;

    assertInlineSettings(argument, ["defaultRetention", "limits", "name", "schedules"], what);

    const settings: Pick<WorkflowIR, "defaultRetention" | "limits" | "schedules"> = {};
    const schedules = assignedProperty(argument, "schedules");

    if (schedules !== undefined) {
        settings.schedules = schedulesFrom(schedules, exportName);
    }

    const limits = assignedProperty(argument, "limits");

    if (limits !== undefined) {
        const block = objectProperty(limits, exportName, "limits");

        assertInlineSettings(block, ["steps"], what, "limits.");

        const steps = assignedProperty(block, "steps");

        if (steps === undefined) {
            settings.limits = {};
        } else {
            const value = numberProperty(steps, exportName, "limits.steps");

            // The rule `defineWorkflow` and the wrangler validator apply too.
            if (!Number.isInteger(value) || value <= 0) {
                throw diagnosticAt(steps, `workflow "${exportName}": \`limits.steps\` must be a positive integer (got ${String(value)})`);
            }

            settings.limits = { steps: value };
        }
    }

    const retention = assignedProperty(argument, "defaultRetention");

    if (retention !== undefined) {
        const block = objectProperty(retention, exportName, "defaultRetention");

        assertInlineSettings(block, ["errorRetention", "successRetention"], what, "defaultRetention.");

        const defaultRetention: NonNullable<WorkflowIR["defaultRetention"]> = {};

        for (const key of ["errorRetention", "successRetention"] as const) {
            const value = assignedProperty(block, key);

            if (value !== undefined) {
                defaultRetention[key] = stringProperty(value, exportName, `defaultRetention.${key}`);
            }
        }

        settings.defaultRetention = defaultRetention;
    }

    return settings;
};

/**
 * True when a call expression is a native durable-step invocation —
 * `ctx.step.do(...)`, `ctx.step.sleep(...)`, etc., or a destructured
 * `step.do(...)`. Matches on the `.step.method` / `step.method` shape rather
 * than the receiver identity, so a renamed/destructured context still resolves.
 */
const isStepCall = (call: CallExpression): boolean => {
    const callee = call.getExpression();

    if (!Node.isPropertyAccessExpression(callee) || !STEP_METHODS.has(callee.getName())) {
        return false;
    }

    const receiver = callee.getExpression();

    // `<x>.step.<method>(...)` — receiver is a `.step` property access.
    if (Node.isPropertyAccessExpression(receiver) && receiver.getName() === "step") {
        return true;
    }

    // `const { step } = ctx; step.<method>(...)` — receiver is a bare `step`.
    return Node.isIdentifier(receiver) && receiver.getText() === "step";
};

/**
 * Lift the durable step labels from a workflow's `handler` body — the first
 * string-literal argument of each native step call. Steps named by a non-literal
 * (a variable, template with substitutions) are omitted: they can't be compared
 * for duplication statically. A handler passed by reference (`handler: onboard`,
 * local or imported) is followed to its declaration by the caller; one that
 * cannot be resolved yields `[]`. Order follows source order so the lint's
 * "first wins" is deterministic.
 */
const stepsFromHandler = (body: Node | undefined): WorkflowStepIR[] => {
    if (!body) {
        return [];
    }

    const steps: WorkflowStepIR[] = [];

    for (const call of body.getDescendantsOfKind(SyntaxKind.CallExpression)) {
        if (!isStepCall(call)) {
            continue;
        }

        const nameArgument = call.getArguments()[0];

        if (!nameArgument || !(Node.isStringLiteral(nameArgument) || Node.isNoSubstitutionTemplateLiteral(nameArgument))) {
            continue;
        }

        steps.push({
            line: call.getStartLineNumber(),
            // `isStepCall` already proved the callee is a `.<method>` property access.
            method: (call.getExpression() as PropertyAccessExpression).getName(),
            name: nameArgument.getLiteralValue(),
        });
    }

    return steps;
};

/** Strip `as` / `satisfies` / parenthesized wrappers from an expression. */
const unwrapTypeWrappers = (node: Node | undefined): Node | undefined => {
    let current = node;

    while (current && (Node.isAsExpression(current) || Node.isSatisfiesExpression(current) || Node.isParenthesizedExpression(current))) {
        current = current.getExpression();
    }

    return current;
};

/**
 * Resolve `defineWorkflow`'s argument to the object literal describing the
 * workflow, following one local `const` hop.
 *
 * Passing a typed `WorkflowConfig` variable is the natural thing to reach for
 * once the handlers grow — putting three 100-line handlers in the registry file
 * is worse code — so the scan resolves `const config = { … };
 * defineWorkflow(config)` rather than rejecting it.
 *
 * Deliberately one hop and local-only: the point is to read `name` and the
 * `ctx.step.*` calls statically, and a value assembled across modules or by a
 * function call cannot be read at all. Those still fail loudly — silently
 * registering a workflow whose declared `name` we could not see would make
 * `ctx.workflows.get("<name>")` throw at runtime with nothing pointing here.
 */
const resolveWorkflowConfig = (argument: Node | undefined): ObjectLiteralExpression | undefined => {
    const unwrapped = unwrapTypeWrappers(argument);

    if (unwrapped && Node.isObjectLiteralExpression(unwrapped)) {
        return unwrapped;
    }

    if (!unwrapped || !Node.isIdentifier(unwrapped)) {
        return undefined;
    }

    for (const declaration of unwrapped.getSymbol()?.getDeclarations() ?? []) {
        // `const` only. A `let`/`var` binding can be reassigned after the
        // literal, so codegen would emit the original `name`/steps while the
        // runtime receives the replacement — a divergence nothing would catch.
        const isConst = Node.isVariableDeclaration(declaration) && declaration.getVariableStatement()?.getDeclarationKind() === VariableDeclarationKind.Const;
        const initializer = isConst ? unwrapTypeWrappers(declaration.getInitializer()) : undefined;

        if (initializer && Node.isObjectLiteralExpression(initializer)) {
            return initializer;
        }
    }

    return undefined;
};

/** A workflow's handler as discovery reads it: the function, and — for one passed by reference — where it is declared. */
interface WorkflowHandler {
    body: Node | undefined;
    file?: string;
    site?: HandlerSiteIR;
}

/**
 * The `handler` property's function: the inline one, or — for a reference — the
 * function it resolves to (see `resolveHandlerReference`).
 */
const handlerOfWorkflow = (argument: ObjectLiteralExpression, lunoraDirectory: string): WorkflowHandler => {
    const property = findObjectProperty(argument, "handler");
    const resolved = resolveHandlerReference(property, lunoraDirectory);

    if (resolved !== undefined) {
        return resolved;
    }

    // An inline `handler: async (ctx) => …` or `async handler(ctx) { … }` method.
    return { body: property !== undefined && Node.isPropertyAssignment(property) ? property.getInitializer() : property };
};

/** Lift one exported `defineWorkflow({...})` declaration into {@link WorkflowIR}. */
const workflowFromCall = (call: CallExpression, exportName: string, lunoraDirectory: string): WorkflowIR => {
    const argument = resolveWorkflowConfig(call.getArguments()[0]);

    if (!argument) {
        throw diagnosticAt(
            call,
            `workflow "${exportName}": defineWorkflow's argument must be an object literal, or a local \`const\` holding one — codegen reads \`name\` and the \`ctx.step.*\` calls out of it statically. ` +
                `Keep the handler wherever you like and pass it through: \`const config = { handler: myHandler }; export const ${exportName} = defineWorkflow(config);\`.`,
        );
    }

    const handler = handlerOfWorkflow(argument, lunoraDirectory);
    const ir: WorkflowIR = {
        className: workflowClassName(exportName),
        exportName,
        file: lunoraRelativePath(lunoraDirectory, call.getSourceFile().getFilePath()),
        line: declarationLineOf(call),
        name: workflowDefaultName(exportName),
        steps: stepsFromHandler(handler.body),
        ...(handler.file === undefined ? {} : { handlerFile: handler.file }),
        ...(handler.site === undefined ? {} : { handlerSite: handler.site }),
    };

    const nameProperty = findObjectProperty(argument, "name");

    if (nameProperty && Node.isPropertyAssignment(nameProperty)) {
        ir.name = stringProperty(nameProperty.getInitializerOrThrow(), exportName, "name");
    }

    return { ...ir, ...settingsFrom(argument, exportName) };
};

/**
 * Collect exported `defineWorkflow` declarations from one source file. A
 * `defineWorkflow({...})` initializer may be wrapped in `as`/`satisfies`/parens
 * — {@link unwrapToCallExpression} sees through those to the inner call.
 */
const workflowsFromSource = (source: SourceFile, lunoraDirectory: string): WorkflowIR[] => {
    const workflows: WorkflowIR[] = [];

    for (const declaration of source.getVariableDeclarations()) {
        const call = unwrapToCallExpression(declaration.getInitializer());

        if (!call) {
            continue;
        }

        const callee = call.getExpression();

        if (!isDefineWorkflowCallee(callee)) {
            continue;
        }

        const nameNode = declaration.getNameNode();

        // Only the `export` keyword can export a destructuring; an unexported one is a local.
        if (!Node.isIdentifier(nameNode)) {
            if (declaration.getVariableStatement()?.hasExportKeyword() !== true) {
                continue;
            }

            throw diagnosticAt(nameNode, "defineWorkflow exports must be plain named exports (no destructuring)");
        }

        const exportName = addressableExportNameOf(declaration, "binding");

        if (exportName === undefined) {
            continue;
        }

        workflows.push(workflowFromCall(call, exportName, lunoraDirectory));
    }

    return workflows;
};

/**
 * Reject workflows whose deployed `name` or generated `className` collide across
 * exports — both flow into wrangler (`exports.<Class>.name` / the `exports` key),
 * so a `name` collision emits conflicting entries and a `className` collision
 * (e.g. `myFlow`/`MyFlow` both → `MyFlowWorkflow`) makes two workflows compete
 * for one export. Mirrors the cron/migration uniqueness guards.
 */
const assertUniqueNames = (workflows: ReadonlyArray<WorkflowIR>): void => {
    const seenNames = new Map<string, string>();
    const seenClasses = new Map<string, string>();

    for (const workflow of workflows) {
        const priorName = seenNames.get(workflow.name);

        if (priorName !== undefined) {
            throw new LunoraError(
                // eslint-disable-next-line no-secrets/no-secrets -- an error code, not a secret
                "DUPLICATE_WORKFLOW_NAME",
                `Duplicate workflow name "${workflow.name}": produced by both "${priorName}" and "${workflow.exportName}". Deployed workflow names must be unique across the project.`,
                { status: 500 },
            );
        }

        seenNames.set(workflow.name, workflow.exportName);

        const priorClass = seenClasses.get(workflow.className);

        if (priorClass !== undefined) {
            throw new LunoraError(
                "DUPLICATE_WORKFLOW_CLASS",
                `Duplicate workflow class "${workflow.className}": produced by both "${priorClass}" and "${workflow.exportName}". Workflow export names must yield unique generated class names.`,
                { status: 500 },
            );
        }

        seenClasses.set(workflow.className, workflow.exportName);
    }
};

/**
 * Discover every workflow the project declares: exported `defineWorkflow()`
 * calls in `lunora/workflows.ts`. Returns `[]` when the file doesn't exist. The
 * wrangler-relevant literals are the optional `name` override and the deploy
 * settings (`schedules`, `limits`, `defaultRetention`); the workflow body is
 * runtime-only, so codegen never evaluates it.
 */
const discoverWorkflows = (project: Project, lunoraDirectory: string): WorkflowIR[] => {
    const workflowsPath = join(lunoraDirectory, WORKFLOWS_FILENAME);

    if (!existsSync(workflowsPath)) {
        return [];
    }

    const source = project.getSourceFile(workflowsPath) ?? project.addSourceFileAtPath(workflowsPath);
    const workflows = workflowsFromSource(source, lunoraDirectory);

    workflows.sort((a, b) => compareCodeUnits(a.exportName, b.exportName));
    assertUniqueNames(workflows);

    return workflows;
};

export { discoverWorkflows, WORKFLOWS_FILENAME };
