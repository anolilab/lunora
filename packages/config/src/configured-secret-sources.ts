/**
 * Which of the imported packages' secrets the app's code can reach, where an import alone does not say.
 *
 * `@lunora/mail` reads `RESEND_API_KEY` only for a mailer that was given no `cloudflareSend`, and a payment adapter that is imported
 * but never used selects no provider. A wrong answer here drops a key the app needs, so each function names what it could establish from
 * the syntax tree and treats every other shape as needing the key.
 */
import { readFileSync } from "node:fs";

import { ts } from "ts-morph";

import { checkerOf, constInitializer, declarationOf, envReadName, ESCAPED_CHARACTER, isEnvRoot, memberKey, mentions, unwrap, wrapped } from "./auth-env-keys";

const MAIL_PACKAGE = "@lunora/mail";
const RESEND_KEY_MENTION = /\bRESEND_API_KEY\b/u;

/** How one file reaches a package: the names it imports, and whether it also loads or hands on the module in a way that names none. */
interface PackageUse {
    named: ts.ImportSpecifier[];
    opaque: boolean;
}

const isSpecifier = (node: ts.Node | undefined, specifier: string): boolean => node !== undefined && ts.isStringLiteralLike(node) && node.text === specifier;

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
            (ts.isExportDeclaration(node) && !node.isTypeOnly && isSpecifier(node.moduleSpecifier, specifier)) ||
            (ts.isExternalModuleReference(node) && isSpecifier(node.expression, specifier)) ||
            // `import("…")`, `require("…")`, and any other call handed the specifier (`createRequire(…)("…")`).
            (ts.isCallExpression(node) && node.arguments.some((argument) => isSpecifier(unwrap(argument), specifier)));

        ts.forEachChild(node, visit);
    };

    visit(file);

    return use;
};

/** Every use of an imported name as a value. By spelling, not scope: a shadowed name only adds a use, which can keep a key and never drop one. */
const valueUses = (file: ts.SourceFile, binding: ts.ImportSpecifier): ts.Identifier[] => {
    const uses: ts.Identifier[] = [];

    const visit = (node: ts.Node): void => {
        if (
            ts.isIdentifier(node) &&
            node.text === binding.name.text &&
            !ts.isImportSpecifier(node.parent) &&
            ts.findAncestor(node, ts.isTypeNode) === undefined
        ) {
            uses.push(node);
        }

        ts.forEachChild(node, visit);
    };

    visit(file);

    return uses;
};

const parse = (path: string, code: string): ts.SourceFile => ts.createSourceFile(path, code, ts.ScriptTarget.Latest, true);

/** Whether the app may build a provider with the adapter it imports. Only an import that every file leaves unused says no. */
const usesAdapter = (files: Iterable<string>, specifier: string): boolean => {
    let importedUnused = false;

    for (const path of files) {
        const code = readFileSync(path, "utf8");

        if (code.includes(specifier) || ESCAPED_CHARACTER.test(code)) {
            const file = parse(path, code);
            const { named, opaque } = packageUse(file, specifier);

            if (opaque || named.some((binding) => valueUses(file, binding).length > 0)) {
                return true;
            }

            importedUnused ||= named.length > 0;
        }
    }

    return !importedUnused;
};

/** A condition on one binding of `env`, and the branch taken when the Worker has it. */
interface BindingGuard {
    name: string;
    whenBound: boolean;
}

const isUndefined = (expression: ts.Expression): boolean => ts.isIdentifier(expression) && expression.text === "undefined";

/** The `env` name an expression reads, also through a `const` under another name: the auth scaffold casts `env` to `fullEnv` to index it. */
const bindingName = (checker: ts.TypeChecker, expression: ts.Expression): string | undefined => {
    const direct = envReadName(checker, expression);
    const read = unwrap(expression);

    if (direct !== undefined || !(ts.isPropertyAccessExpression(read) || ts.isElementAccessExpression(read))) {
        return direct;
    }

    const base = unwrap(read.expression);
    const initializer = ts.isIdentifier(base) ? constInitializer(checker, base) : undefined;

    if (initializer === undefined || !isEnvRoot(checker, initializer)) {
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
    const name = (equal || unequal) && isUndefined(unwrap(test.right)) ? bindingName(checker, test.left) : undefined;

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
        (declaration !== undefined && ts.isFunctionDeclaration(declaration)) ||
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
    const options = ts.isCallExpression(call) && call.expression === callee ? call.arguments[1] : undefined;
    const delivery = options === undefined ? undefined : deliveryOf(checker, options);

    return delivery?.sends === true ? delivery.guards : undefined;
};

/** The bindings one file's mailers need to never reach for Resend, and whether it builds a mailer; `undefined` when any of it cannot be read. */
const fileMailBindings = (path: string): { bindings: string[]; builds: boolean } | undefined => {
    const code = readFileSync(path, "utf8");

    if (!code.includes(MAIL_PACKAGE) && !RESEND_KEY_MENTION.test(code) && !ESCAPED_CHARACTER.test(code)) {
        return { bindings: [], builds: false };
    }

    const file = parse(path, code);
    const { named, opaque } = packageUse(file, MAIL_PACKAGE);

    if (opaque || mentions(file, RESEND_KEY_MENTION)) {
        return undefined;
    }

    const exportedName = (binding: ts.ImportSpecifier): string => (binding.propertyName ?? binding.name).text;

    // Both take the Resend key as an argument, whatever env name it comes from.
    if (named.some((binding) => ["createMailer", "createResendTransport"].includes(exportedName(binding)))) {
        return undefined;
    }

    const checker = checkerOf(file);
    const mailers = named
        .filter((binding) => exportedName(binding) === "createMailerFromEnv")
        .flatMap((binding) => valueUses(file, binding))
        .map((use) => mailerBindings(checker, use));

    return mailers.includes(undefined) ? undefined : { bindings: mailers.flatMap((bindings) => bindings ?? []), builds: mailers.length > 0 };
};

/**
 * The `send_email` bindings that must exist for no mailer in `files` to fall back to Resend, or `undefined` when that cannot be
 * established. Every mailer has to come from a direct `createMailerFromEnv(env, options)` call whose options hand over a
 * `cloudflareSend` function, outright or on the condition that a binding exists (the scaffolds' form). No mailer at all is not
 * evidence either: the app imports the package, so one is built somewhere this does not see.
 */
const mailDeliveryBindings = (files: Iterable<string>): ReadonlySet<string> | undefined => {
    const bindings = new Set<string>();
    let builds = false;

    for (const path of files) {
        const use = fileMailBindings(path);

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

export { mailDeliveryBindings, usesAdapter };
