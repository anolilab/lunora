/**
 * Which of the imported packages' secrets the app's code can reach, where an import alone does not say.
 *
 * `@lunora/mail` reads `RESEND_API_KEY` only for a mailer that was given no `cloudflareSend`, and a payment adapter that is imported
 * but never used selects no provider. A wrong answer here drops a key the app needs, so each function names what it could establish from
 * the syntax tree and treats every other shape as needing the key.
 */
import { ts } from "ts-morph";

import {
    checkerOf,
    constInitializer,
    declarationOf,
    ESCAPED_CHARACTER,
    isEnvRoot,
    isWritten,
    MAX_DEPTH,
    memberKey,
    mentions,
    referencesTo,
    unwrap,
    wrapped,
} from "./auth-env-keys";

const MAIL_PACKAGE = "@lunora/mail";
const RESEND_KEY_MENTION = /\bRESEND_API_KEY\b/u;

/** How one file reaches a package: the names it imports, and whether it also loads or hands on the module in a way that names none. */
interface PackageUse {
    named: ts.ImportSpecifier[];
    opaque: boolean;
}

const isSpecifier = (node: ts.Node | undefined, specifier: string): boolean => node !== undefined && ts.isStringLiteralLike(node) && node.text === specifier;

/** Whether an `export … from` leaves nothing at run time: `export type { A }`, or `export { type A }`. */
const isTypeOnlyReexport = (node: ts.ExportDeclaration): boolean =>
    node.isTypeOnly ||
    (node.exportClause !== undefined && ts.isNamedExports(node.exportClause) && node.exportClause.elements.every((element) => element.isTypeOnly));

const packageUse = (file: ts.SourceFile, specifier: string): PackageUse => {
    const use: PackageUse = { named: [], opaque: false };

    const visit = (node: ts.Node): void => {
        if (ts.isImportDeclaration(node) && isSpecifier(node.moduleSpecifier, specifier)) {
            const clause = node.importClause;

            if (clause?.phaseModifier === ts.SyntaxKind.TypeKeyword) {
                return;
            }

            if (clause?.namedBindings !== undefined && ts.isNamedImports(clause.namedBindings) && clause.name === undefined) {
                use.named.push(...clause.namedBindings.elements.filter((element) => !element.isTypeOnly));
            } else {
                use.opaque = true;
            }

            return;
        }

        use.opaque ||=
            (ts.isExportDeclaration(node) && !isTypeOnlyReexport(node) && isSpecifier(node.moduleSpecifier, specifier)) ||
            (ts.isExternalModuleReference(node) && isSpecifier(node.expression, specifier)) ||
            // `import("…")`, `require("…")`, and any other call handed the specifier (`createRequire(…)("…")`).
            (ts.isCallExpression(node) && node.arguments.some((argument) => isSpecifier(unwrap(argument), specifier)));

        ts.forEachChild(node, visit);
    };

    visit(file);

    return use;
};

/** Whether a node is erased with the types. `class A extends make()` is not, though TypeScript parses its heritage clause as a type. */
const isTypePosition = (node: ts.Node): boolean =>
    ts.isTypeOnlyExportDeclaration(node.parent) ||
    ts.findAncestor(
        node,
        (ancestor) =>
            ts.isTypeNode(ancestor) &&
            !(
                ts.isExpressionWithTypeArguments(ancestor) &&
                ts.isHeritageClause(ancestor.parent) &&
                ancestor.parent.token === ts.SyntaxKind.ExtendsKeyword &&
                ts.isClassLike(ancestor.parent.parent)
            ),
    ) !== undefined;

/** Every use of an imported name as a value. One whose declaration is not certain counts: that can keep a key and never drop one. */
const valueUses = (checker: ts.TypeChecker, file: ts.SourceFile, binding: ts.ImportSpecifier): ts.Identifier[] => {
    const uses: ts.Identifier[] = [];

    const refersToBinding = (name: ts.Identifier): boolean => {
        const declaration = declarationOf(checker, name);

        return declaration === undefined ? !(ts.isPropertyAccessExpression(name.parent) && name.parent.name === name) : declaration === binding;
    };

    const visit = (node: ts.Node): void => {
        if (ts.isIdentifier(node) && node.text === binding.name.text && !ts.isImportSpecifier(node.parent) && !isTypePosition(node) && refersToBinding(node)) {
            uses.push(node);
        }

        ts.forEachChild(node, visit);
    };

    visit(file);

    return uses;
};

const mayName = (file: ts.SourceFile, specifier: string): boolean => file.text.includes(specifier) || ESCAPED_CHARACTER.test(file.text);

/** Whether any of `files` imports a package at run time. */
const importsPackage = (files: ReadonlyArray<ts.SourceFile>, specifier: string): boolean =>
    files.some((file) => {
        if (!mayName(file, specifier)) {
            return false;
        }

        const { named, opaque } = packageUse(file, specifier);

        return opaque || named.length > 0;
    });

/** Whether any of `files` may build a provider with an adapter. An import that a file leaves unused does not. */
const usesAdapter = (files: ReadonlyArray<ts.SourceFile>, specifier: string): boolean =>
    files.some((file) => {
        if (!mayName(file, specifier)) {
            return false;
        }

        const { named, opaque } = packageUse(file, specifier);

        return opaque || named.some((binding) => valueUses(checkerOf(file), file, binding).length > 0);
    });

/** A condition on one binding of `env`, and the branch taken when the Worker has it. */
interface BindingGuard {
    name: string;
    whenBound: boolean;
}

/** Whether an expression is the built-in `undefined`, not a parameter or variable under that name. */
const isUndefined = (checker: ts.TypeChecker, expression: ts.Expression): boolean =>
    ts.isIdentifier(expression) && expression.text === "undefined" && (checker.getSymbolAtLocation(expression)?.declarations ?? []).length === 0;

/**
 * Whether an expression is the `env` imported from `cloudflare:workers`, also through a `const` under another name. Only that object is sure to
 * carry the configured bindings: a parameter named `env` holds whatever its caller passed, and `process.env` holds no binding objects.
 */
const isImportedEnv = (checker: ts.TypeChecker, expression: ts.Expression, depth = 0): boolean => {
    const name = unwrap(expression);

    if (!ts.isIdentifier(name) || depth >= MAX_DEPTH) {
        return false;
    }

    const declaration = declarationOf(checker, name);

    if (declaration !== undefined && ts.isImportSpecifier(declaration)) {
        return isEnvRoot(checker, name);
    }

    const initializer = constInitializer(checker, name);

    return initializer !== undefined && isImportedEnv(checker, initializer, depth + 1);
};

/** The binding an expression reads off the imported `env`. */
const bindingName = (checker: ts.TypeChecker, expression: ts.Expression): string | undefined => {
    const read = unwrap(expression);

    if (!(ts.isPropertyAccessExpression(read) || ts.isElementAccessExpression(read)) || !isImportedEnv(checker, read.expression)) {
        return undefined;
    }

    if (ts.isPropertyAccessExpression(read)) {
        return read.name.text;
    }

    return ts.isStringLiteralLike(read.argumentExpression) ? read.argumentExpression.text : undefined;
};

const bindingGuard = (checker: ts.TypeChecker, condition: ts.Expression): BindingGuard | undefined => {
    const test = unwrap(condition);

    if (ts.isPrefixUnaryExpression(test) && test.operator === ts.SyntaxKind.ExclamationToken) {
        const inner = bindingGuard(checker, test.operand);

        return inner === undefined ? undefined : { name: inner.name, whenBound: !inner.whenBound };
    }

    if (!ts.isBinaryExpression(test)) {
        const name = bindingName(checker, test);

        return name === undefined ? undefined : { name, whenBound: true };
    }

    const { kind } = test.operatorToken;
    const equal = kind === ts.SyntaxKind.EqualsEqualsEqualsToken || kind === ts.SyntaxKind.EqualsEqualsToken;
    const unequal = kind === ts.SyntaxKind.ExclamationEqualsEqualsToken || kind === ts.SyntaxKind.ExclamationEqualsToken;
    const [left, right] = [unwrap(test.left), unwrap(test.right)];
    const compared = isUndefined(checker, left) ? right : left;
    const name = (equal || unequal) && (isUndefined(checker, left) || isUndefined(checker, right)) ? bindingName(checker, compared) : undefined;

    return name === undefined ? undefined : { name, whenBound: unequal };
};

/** Whether a value is certainly a function: `cloudflareSend: undefined` leaves the mailer on Resend. */
const isFunctionValue = (checker: ts.TypeChecker, expression: ts.Expression): boolean => {
    const value = unwrap(expression);

    if (ts.isArrowFunction(value) || ts.isFunctionExpression(value)) {
        return true;
    }

    if (!ts.isIdentifier(value)) {
        return false;
    }

    const declaration = declarationOf(checker, value);
    const initializer = constInitializer(checker, value);

    return (
        // A function declaration's name can be assigned to, as a `let` can.
        (declaration !== undefined && ts.isFunctionDeclaration(declaration) && !referencesTo(checker, declaration).some((reference) => isWritten(reference))) ||
        (initializer !== undefined && (ts.isArrowFunction(unwrap(initializer)) || ts.isFunctionExpression(unwrap(initializer))))
    );
};

/** What an options expression gives a mailer once the bindings in `guards` exist; `undefined` when it cannot be read. */
interface Delivery {
    guards: string[];
    /** Whether `cloudflareSend` ends up a function; absent when nothing sets it, so a spread without it leaves an earlier one alone. */
    sends?: boolean;
}

/** What a conditional gives once the binding its condition tests exists. */
const conditionalDelivery = (checker: ts.TypeChecker, options: ts.ConditionalExpression): Delivery | undefined => {
    const guard = bindingGuard(checker, options.condition);

    if (guard === undefined) {
        return undefined;
    }

    // eslint-disable-next-line @typescript-eslint/no-use-before-define -- mutual recursion: a branch is an options expression itself
    const taken = deliveryOf(checker, guard.whenBound ? options.whenTrue : options.whenFalse);

    return taken === undefined ? undefined : { ...taken, guards: [guard.name, ...taken.guards] };
};

const memberDelivery = (checker: ts.TypeChecker, member: ts.ObjectLiteralElementLike): Delivery | undefined => {
    if (ts.isSpreadAssignment(member)) {
        // eslint-disable-next-line @typescript-eslint/no-use-before-define -- mutual recursion: a spread is an options expression itself
        return deliveryOf(checker, member.expression);
    }

    const key = memberKey(member.name);

    if (key !== "cloudflareSend") {
        return key === undefined ? undefined : { guards: [] };
    }

    if (ts.isPropertyAssignment(member)) {
        return { guards: [], sends: isFunctionValue(checker, member.initializer) };
    }

    return { guards: [], sends: ts.isMethodDeclaration(member) || (ts.isShorthandPropertyAssignment(member) && isFunctionValue(checker, member.name)) };
};

const deliveryOf = (checker: ts.TypeChecker, expression: ts.Expression): Delivery | undefined => {
    const options = unwrap(expression);

    if (ts.isConditionalExpression(options)) {
        return conditionalDelivery(checker, options);
    }

    if (!ts.isObjectLiteralExpression(options)) {
        return undefined;
    }

    const delivery: Delivery = { guards: [] };

    for (const member of options.properties) {
        const set = memberDelivery(checker, member);

        if (set === undefined) {
            return undefined;
        }

        delivery.guards.push(...set.guards);
        delivery.sends = set.sends ?? delivery.sends;
    }

    return delivery;
};

/** The bindings a use of `createMailerFromEnv` needs to never reach for Resend; `undefined` when it is not a call that shows it. */
const mailerBindings = (checker: ts.TypeChecker, use: ts.Identifier): string[] | undefined => {
    const callee = wrapped(use);
    const call = callee.parent;
    // A spread before the options moves them to a place the syntax does not show.
    const options =
        ts.isCallExpression(call) && call.expression === callee && !call.arguments.slice(0, 2).some((argument) => ts.isSpreadElement(argument))
            ? call.arguments[1]
            : undefined;
    const delivery = options === undefined ? undefined : deliveryOf(checker, options);

    return delivery?.sends === true ? delivery.guards : undefined;
};

/** The bindings one file's mailers need to never reach for Resend, and whether it builds a mailer; `undefined` when any of it cannot be read. */
const fileMailBindings = (file: ts.SourceFile): { bindings: string[]; builds: boolean } | undefined => {
    const { text } = file;

    if (!text.includes(MAIL_PACKAGE) && !RESEND_KEY_MENTION.test(text) && !ESCAPED_CHARACTER.test(text)) {
        return { bindings: [], builds: false };
    }

    const { named, opaque } = packageUse(file, MAIL_PACKAGE);

    if (opaque || mentions(file, RESEND_KEY_MENTION)) {
        return undefined;
    }

    const exportedName = (binding: ts.ImportSpecifier): string => (binding.propertyName ?? binding.name).text;

    const checker = checkerOf(file);

    // Both take the Resend key as an argument, whatever env name it comes from.
    if (named.some((binding) => ["createMailer", "createResendTransport"].includes(exportedName(binding)) && valueUses(checker, file, binding).length > 0)) {
        return undefined;
    }

    const mailers = named
        .filter((binding) => exportedName(binding) === "createMailerFromEnv")
        .flatMap((binding) => valueUses(checker, file, binding))
        .map((use) => mailerBindings(checker, use));

    return mailers.includes(undefined) ? undefined : { bindings: mailers.flatMap((bindings) => bindings ?? []), builds: mailers.length > 0 };
};

/**
 * The `send_email` bindings that must exist for no mailer in `files` to fall back to Resend, or `undefined` when that cannot be
 * established. Every mailer has to come from a direct `createMailerFromEnv(env, options)` call whose options hand over a
 * `cloudflareSend` function, outright or on the condition that a binding exists (the scaffolds' form). No mailer at all is not
 * evidence either: the app imports the package, so one is built somewhere this does not see.
 */
const mailDeliveryBindings = (files: Iterable<ts.SourceFile>): ReadonlySet<string> | undefined => {
    const bindings = new Set<string>();
    let builds = false;

    for (const file of files) {
        const use = fileMailBindings(file);

        if (use === undefined) {
            return undefined;
        }

        builds ||= use.builds;

        for (const name of use.bindings) {
            bindings.add(name);
        }
    }

    return builds ? bindings : undefined;
};

export { importsPackage, mailDeliveryBindings, usesAdapter };
