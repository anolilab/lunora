/**
 * Which env names an app's `createAuth(...)` reads for `secret` and `baseURL`, read from the syntax tree.
 *
 * The deploy gate asks for the registry's `AUTH_SECRET` / `AUTH_URL` unless the app reads others: an app that passes
 * `env.BETTER_AUTH_SECRET` never reads `AUTH_SECRET`, so asking for it is noise and minting it is wrong. A wrong
 * substitution drops a key the app needs, so every shape this cannot resolve with certainty keeps the registry's key.
 */

import { readFileSync } from "node:fs";

import { ts } from "ts-morph";

import { DEV_VARS_KEY_PATTERN } from "./dev-variables-format";

interface AuthEnvKeys {
    secret?: string;
    url?: string;
}

type AuthOption = "baseURL" | "secret";

const OPTIONS: ReadonlyArray<AuthOption> = ["secret", "baseURL"];

/** The package or one of its subpaths, as an import specifier. */
const AUTH_SPECIFIER = /^@lunora\/auth(?:\/.*)?$/u;

/** The same, quoted anywhere in a file's text: a pre-filter, before anything is parsed. */
const AUTH_QUOTED = /["']@lunora\/auth(?:\/[^"']*)?["']/u;

/** Pre-filter: a file is parsed only when its text could matter. */
const CREATE_AUTH_NAME = /\bcreateAuth\b/u;

/** The registry's own auth key names, as whole words: `BETTER_AUTH_SECRET` does not mention `AUTH_SECRET`. */
const AUTH_SECRET_MENTION = /\bAUTH_SECRET\b/u;
const AUTH_URL_MENTION = /\bAUTH_URL\b/u;

/** Strips the wrappers that do not change a value: parentheses, `as`, `satisfies`, `!` and angle-bracket assertions. */
const unwrap = (expression: ts.Expression): ts.Expression => {
    let current = expression;

    while (
        ts.isParenthesizedExpression(current) ||
        ts.isAsExpression(current) ||
        ts.isSatisfiesExpression(current) ||
        ts.isNonNullExpression(current) ||
        ts.isTypeAssertionExpression(current)
    ) {
        current = current.expression;
    }

    return current;
};

/** The key a binding element or member reads, when it is a plain name or string. */
const staticKey = (name: ts.BindingName | ts.PropertyName): string | undefined =>
    ts.isIdentifier(name) || ts.isStringLiteralLike(name) ? name.text : undefined;

/** One option's resolution per member seen: a name, or `undefined` for a member whose value this cannot name. A missing key was never set. */
type Options = Map<AuthOption, string | undefined>;

/** Bounds a chain of aliases, spreads and helper calls, so a self-referential one ends instead of looping. */
const MAX_DEPTH = 8;

/** The options a value this cannot read might set: every one of them, to something unknown. */
const unknownOptions = (): Options => new Map(OPTIONS.map((option) => [option, undefined]));

/** A checker over this one file, with no libs and no module resolution: all it answers is which declaration a name in the file stands for. */
const checkerOf = (file: ts.SourceFile): ts.TypeChecker => {
    const host: ts.CompilerHost = {
        fileExists: (name) => name === file.fileName,
        getCanonicalFileName: (name) => name,
        getCurrentDirectory: () => "",
        getDefaultLibFileName: () => "lib.d.ts",
        getNewLine: () => "\n",
        getSourceFile: (name) => (name === file.fileName ? file : undefined),
        readFile: () => undefined,
        useCaseSensitiveFileNames: () => true,
        writeFile: () => undefined,
    };

    return ts.createProgram({ host, options: { allowJs: true, noLib: true, noResolve: true, types: [] }, rootNames: [file.fileName] }).getTypeChecker();
};

/** The one declaration a name resolves to by lexical scope (a parameter shadows an import); `undefined` when it is global or merged. */
const declarationOf = (checker: ts.TypeChecker, use: ts.Identifier): ts.Declaration | undefined => {
    const symbol =
        ts.isShorthandPropertyAssignment(use.parent) && use.parent.name === use
            ? checker.getShorthandAssignmentValueSymbol(use.parent)
            : checker.getSymbolAtLocation(use);

    return symbol?.declarations?.length === 1 ? symbol.declarations[0] : undefined;
};

/** Whether a declaration list is `const`: `let` and `var` may be reassigned, so what they hold at the call is unknown. */
// eslint-disable-next-line no-bitwise -- `NodeFlags` is a bit set; the public API has no `isConst` predicate
const isConstList = (list: ts.Node): boolean => ts.isVariableDeclarationList(list) && (list.flags & ts.NodeFlags.Const) !== 0;

/** The initializer of the `const` an identifier names. */
const constInitializer = (checker: ts.TypeChecker, use: ts.Identifier): ts.Expression | undefined => {
    const declaration = declarationOf(checker, use);

    return declaration !== undefined && ts.isVariableDeclaration(declaration) && isConstList(declaration.parent) ? declaration.initializer : undefined;
};

/**
 * An `env` read root: a property named `env` (`this.env`, `c.env`, `process.env`), or the identifier `env`. A variable named `env` that the
 * file initialises is the Worker's only when it is a `const` whose initializer is itself an `env` root: `const env = { KEY: readSecret(bindings) }`
 * is the app's own object, whose keys are not the Worker's variables. A parameter or an ambient declaration has no initializer and stays trusted.
 */
const isEnvRoot = (checker: ts.TypeChecker, expression: ts.Expression, depth = 0): boolean => {
    const inner = unwrap(expression);

    if (ts.isPropertyAccessExpression(inner)) {
        return inner.name.text === "env";
    }

    if (!ts.isIdentifier(inner) || inner.text !== "env" || depth >= MAX_DEPTH) {
        return false;
    }

    const declaration = declarationOf(checker, inner);

    if (declaration !== undefined && ts.isVariableDeclaration(declaration) && declaration.initializer !== undefined) {
        // A `let` or `var` may hold another object by the read, whatever it was first set from.
        return isConstList(declaration.parent) && isEnvRoot(checker, declaration.initializer, depth + 1);
    }

    return true;
};

/** `const { NAME } = env` (no default, no rest): the env name the binding reads. */
const destructuredEnvName = (checker: ts.TypeChecker, element: ts.BindingElement): string | undefined => {
    const pattern = element.parent;
    const declaration = pattern.parent;

    if (
        element.initializer !== undefined ||
        element.dotDotDotToken !== undefined ||
        !ts.isObjectBindingPattern(pattern) ||
        !ts.isVariableDeclaration(declaration) ||
        !isConstList(declaration.parent) ||
        declaration.initializer === undefined ||
        !isEnvRoot(checker, declaration.initializer)
    ) {
        return undefined;
    }

    return staticKey(element.propertyName ?? element.name);
};

/** The env name a property or element read of `env` spells out, `env.NAME` / `this.env.NAME` / `env["NAME"]`. */
const directEnvName = (checker: ts.TypeChecker, expression: ts.Expression): string | undefined => {
    if (ts.isPropertyAccessExpression(expression) && isEnvRoot(checker, expression.expression)) {
        return expression.name.text;
    }

    if (ts.isElementAccessExpression(expression) && isEnvRoot(checker, expression.expression) && ts.isStringLiteralLike(expression.argumentExpression)) {
        return expression.argumentExpression.text;
    }

    return undefined;
};

/**
 * The one env name an expression reads and nothing else: `env.NAME`, `this.env.NAME`, `env["NAME"]`, or a `const` bound to one
 * (directly, or by destructuring `env`). A fallback (`env.A ?? env.B`), a call (`env.A.trim()`), or anything computed has no single name.
 */
const envReadName = (checker: ts.TypeChecker, expression: ts.Expression): string | undefined => {
    let current: ts.Expression | undefined = unwrap(expression);

    for (let hops = 0; current !== undefined && hops < MAX_DEPTH; hops += 1) {
        const direct = directEnvName(checker, current);

        if (direct !== undefined || !ts.isIdentifier(current)) {
            return direct;
        }

        const declaration = declarationOf(checker, current);

        if (declaration !== undefined && ts.isBindingElement(declaration)) {
            return destructuredEnvName(checker, declaration);
        }

        const initializer = constInitializer(checker, current);

        current = initializer === undefined ? undefined : unwrap(initializer);
    }

    return undefined;
};

/**
 * The one expression a function returns, when it has exactly one `return` and that return is a statement of the body itself (an arrow with an
 * expression body returns that). A `return` inside an `if` or a loop leaves a path that falls off the end and returns nothing.
 */
const returnedExpression = (routine: ts.FunctionLikeDeclaration): ts.Expression | undefined => {
    if (routine.body === undefined || !ts.isBlock(routine.body)) {
        return routine.body;
    }

    const returns: ts.ReturnStatement[] = [];

    const visit = (node: ts.Node): void => {
        if (ts.isReturnStatement(node)) {
            returns.push(node);
        }

        if (!ts.isFunctionLike(node)) {
            ts.forEachChild(node, visit);
        }
    };

    for (const statement of routine.body.statements) {
        visit(statement);
    }

    return returns.length === 1 && returns[0]?.parent === routine.body ? returns[0].expression : undefined;
};

/**
 * What a call to a local function returns: `options(env)` where `options` is a function declaration or a `const` arrow or function expression.
 * The body reads its parameters as whatever the call passed, so every argument must be the Worker's `env`: `options({ KEY: env.REAL })` makes
 * `env.KEY` inside the helper something else.
 */
const helperResult = (checker: ts.TypeChecker, call: ts.CallExpression, callee: ts.Identifier): ts.Expression | undefined => {
    if (call.arguments.some((argument) => ts.isSpreadElement(argument) || !isEnvRoot(checker, argument))) {
        return undefined;
    }

    const declaration = declarationOf(checker, callee);
    const initializer =
        declaration !== undefined && ts.isVariableDeclaration(declaration) && isConstList(declaration.parent) ? declaration.initializer : undefined;
    const routine = initializer === undefined ? declaration : unwrap(initializer);

    return routine !== undefined && (ts.isFunctionDeclaration(routine) || ts.isArrowFunction(routine) || ts.isFunctionExpression(routine))
        ? returnedExpression(routine)
        : undefined;
};

/** The key a member names when it is a plain name or string, including a computed string literal (`["secret"]`). */
const memberKey = (name: ts.PropertyName): string | undefined => {
    if (!ts.isComputedPropertyName(name)) {
        return staticKey(name);
    }

    const key = unwrap(name.expression);

    return ts.isStringLiteralLike(key) ? key.text : undefined;
};

/** Whether the specifier binds the package's own export, not a type-only or foreign one. */
const isAuthImport = (binding: ts.ImportSpecifier | ts.NamespaceImport): boolean => {
    const clause = ts.isImportSpecifier(binding) ? binding.parent.parent : binding.parent;
    const { moduleSpecifier } = clause.parent;

    return (
        clause.phaseModifier !== ts.SyntaxKind.TypeKeyword &&
        !(ts.isImportSpecifier(binding) && binding.isTypeOnly) &&
        ts.isStringLiteral(moduleSpecifier) &&
        AUTH_SPECIFIER.test(moduleSpecifier.text)
    );
};

/** Whether a name is the package's `createAuth` import (aliased or not), by lexical scope. */
const isFactoryImport = (checker: ts.TypeChecker, name: ts.Identifier): boolean => {
    const declaration = declarationOf(checker, name);

    return (
        declaration !== undefined &&
        ts.isImportSpecifier(declaration) &&
        (declaration.propertyName ?? declaration.name).text === "createAuth" &&
        isAuthImport(declaration)
    );
};

/** Whether a name is a namespace import of the package, by lexical scope. */
const isNamespaceImport = (checker: ts.TypeChecker, name: ts.Identifier): boolean => {
    const declaration = declarationOf(checker, name);

    return declaration !== undefined && ts.isNamespaceImport(declaration) && isAuthImport(declaration);
};

/** Whether a call is the package's `createAuth`: its callee is the import (aliased or not) or the export off a namespace import. */
const isFactoryCall = (checker: ts.TypeChecker, callee: ts.Expression): boolean =>
    ts.isIdentifier(callee)
        ? isFactoryImport(checker, callee)
        : ts.isPropertyAccessExpression(callee) &&
          callee.name.text === "createAuth" &&
          ts.isIdentifier(callee.expression) &&
          isNamespaceImport(checker, callee.expression);

/** The outermost parenthesis or cast around an expression, which is where its parent sees it. */
const wrapped = (node: ts.Expression): ts.Expression => {
    const { parent } = node;

    return ts.isParenthesizedExpression(parent) || ts.isAsExpression(parent) || ts.isSatisfiesExpression(parent) || ts.isNonNullExpression(parent)
        ? wrapped(parent)
        : node;
};

/** Whether a reference is the options argument of a call to the factory, however it is wrapped in casts. */
const isFactoryArgument = (checker: ts.TypeChecker, reference: ts.Expression): boolean => {
    const outer = wrapped(reference);
    const call = outer.parent;

    return ts.isCallExpression(call) && call.arguments[0] === outer && isFactoryCall(checker, unwrap(call.expression));
};

/**
 * The initializer of a `const` options object, when nothing in the file can change it before the call reads it. A `const` fixes the binding,
 * not the object: a write (`o.secret = …`), a pass to another function or an alias could all change what it holds. Every use must be the
 * options argument of a factory call or a spread of it into one.
 */
const stableOptions = (checker: ts.TypeChecker, use: ts.Identifier): ts.Expression | undefined => {
    const declaration = declarationOf(checker, use);

    if (declaration === undefined || !ts.isVariableDeclaration(declaration) || !isConstList(declaration.parent) || !ts.isIdentifier(declaration.name)) {
        return undefined;
    }

    const { name } = declaration;
    const uses: ts.Identifier[] = [];

    const visit = (node: ts.Node): void => {
        if (ts.isIdentifier(node) && node !== name && node.text === name.text && declarationOf(checker, node) === declaration) {
            uses.push(node);
        }

        ts.forEachChild(node, visit);
    };

    visit(use.getSourceFile());

    return uses.every((reference) => ts.isSpreadAssignment(reference.parent) || isFactoryArgument(checker, reference)) ? declaration.initializer : undefined;
};

/** The expression a name or a call to a local function stands for, to read in its place; `undefined` for anything else. */
const referencedExpression = (checker: ts.TypeChecker, target: ts.Expression): ts.Expression | undefined => {
    if (ts.isIdentifier(target)) {
        return stableOptions(checker, target);
    }

    return ts.isCallExpression(target) && ts.isIdentifier(target.expression) ? helperResult(checker, target, target.expression) : undefined;
};

/** The member's value when it carries a plain one: a shorthand carries its own identifier, a method or accessor none. */
const memberValue = (member: ts.ObjectLiteralElementLike): ts.Expression | undefined => {
    if (ts.isPropertyAssignment(member)) {
        return member.initializer;
    }

    return ts.isShorthandPropertyAssignment(member) ? member.name : undefined;
};

/** What one member of an options literal sets: a key this cannot read, both unknown; `secret`/`baseURL`, that value. */
const memberOptions = (checker: ts.TypeChecker, member: Exclude<ts.ObjectLiteralElementLike, ts.SpreadAssignment>): Options => {
    const key = memberKey(member.name);
    const option = OPTIONS.find((candidate) => candidate === key);

    if (key === undefined) {
        return unknownOptions();
    }

    const value = memberValue(member);

    return option === undefined
        ? new Map<AuthOption, string | undefined>()
        : new Map([[option, value === undefined ? undefined : envReadName(checker, value)]]);
};

/**
 * What an options argument sets for `secret` and `baseURL`. Members apply in source order, so a later spread or computed key this cannot
 * read (it may carry either option) unsets what came before, and a later definite member sets it again. Anything but an object literal,
 * a `const` holding one, or a call to a local function returning one is opaque: both options unknown.
 */
const optionsOf = (checker: ts.TypeChecker, expression: ts.Expression, depth = 0): Options => {
    const target = unwrap(expression);

    if (depth >= MAX_DEPTH) {
        return unknownOptions();
    }

    if (!ts.isObjectLiteralExpression(target)) {
        const next = referencedExpression(checker, target);

        return next === undefined ? unknownOptions() : optionsOf(checker, next, depth + 1);
    }

    const options: Options = new Map();

    for (const member of target.properties) {
        for (const [option, name] of ts.isSpreadAssignment(member) ? optionsOf(checker, member.expression, depth + 1) : memberOptions(checker, member)) {
            options.set(option, name);
        }
    }

    return options;
};

/** Whether a call loads the package at run time (`import("@lunora/auth")`, `require("@lunora/auth")`): its bindings are not followed. */
const loadsAuth = (call: ts.CallExpression): boolean => {
    const [first] = call.arguments;

    return (
        (call.expression.kind === ts.SyntaxKind.ImportKeyword || (ts.isIdentifier(call.expression) && call.expression.text === "require")) &&
        first !== undefined &&
        ts.isStringLiteralLike(first) &&
        AUTH_SPECIFIER.test(first.text)
    );
};

/**
 * Whether a use of the package's factory (or of its namespace) is anything but a call this reads or a type: a local alias, a destructuring,
 * `ns["createAuth"]`, an argument. Such a reference may be called elsewhere with options this never sees.
 */
const escapesFactory = (checker: ts.TypeChecker, name: ts.Identifier): boolean => {
    if (ts.isImportSpecifier(name.parent) || ts.isNamespaceImport(name.parent) || ts.isImportClause(name.parent) || ts.findAncestor(name, ts.isTypeNode)) {
        return false;
    }

    if (isFactoryImport(checker, name)) {
        return true;
    }

    // A namespace is only read member by member; a member other than `createAuth` is another export, and `createAuth` itself is a call or an escape.
    return (
        isNamespaceImport(checker, name) &&
        !(ts.isPropertyAccessExpression(name.parent) && name.parent.expression === name && name.parent.name.text !== "createAuth")
    );
};

/** The name a callee spells out: `make` in `make(…)`, `createAuth` in `auth.createAuth(…)`. */
const calleeName = (callee: ts.Expression): string | undefined => {
    if (ts.isIdentifier(callee)) {
        return callee.text;
    }

    return ts.isPropertyAccessExpression(callee) ? callee.name.text : undefined;
};

/**
 * The options each `createAuth` call in the file sets. A call is the package's factory when its callee resolves, by lexical scope, to the
 * import of `createAuth` from `@lunora/auth` (aliased or not) or to `createAuth` on a namespace import of it: a parameter that shadows
 * the alias is another function. A call this cannot attribute (named `createAuth` but bound elsewhere, or a run-time load of the
 * package, whose bindings are not followed) contributes unknown options, and so does a reference to the factory that is not a call this
 * reads (`const make = createAuth`, `ns["createAuth"]`): the registry's keys stay.
 */
const authCalls = (file: ts.SourceFile, checker: ts.TypeChecker): Options[] => {
    const calls: Options[] = [];

    const visit = (node: ts.Node): void => {
        if (ts.isCallExpression(node)) {
            const callee = unwrap(node.expression);
            const [argument] = node.arguments;

            if (isFactoryCall(checker, callee)) {
                calls.push(argument === undefined ? unknownOptions() : optionsOf(checker, argument));

                // The callee is the call this just read; only what the call is handed can hold another reference.
                for (const handed of node.arguments) {
                    visit(handed);
                }

                return;
            }

            if (loadsAuth(node) || calleeName(callee) === "createAuth") {
                calls.push(unknownOptions());
            }
        } else if (ts.isIdentifier(node) && escapesFactory(checker, node)) {
            calls.push(unknownOptions());
        }

        ts.forEachChild(node, visit);
    };

    visit(file);

    return calls;
};

/** Whether a name appears as code or a string in the tree, never in a comment: that is what separates a read from an explanation. */
const mentions = (file: ts.SourceFile, pattern: RegExp): boolean => {
    let found = false;

    const visit = (node: ts.Node): void => {
        if (found) {
            return;
        }

        if (
            ts.isIdentifier(node) ||
            ts.isStringLiteralLike(node) ||
            ts.isTemplateLiteralToken(node) ||
            ts.isRegularExpressionLiteral(node) ||
            ts.isJsxText(node)
        ) {
            found = pattern.test(node.text);
        }

        ts.forEachChild(node, visit);
    };

    visit(file);

    return found;
};

/** The one name an option reads in every `createAuth` call, or `undefined` when a call leaves it unset, unreadable, or at another name. */
const soleEnvName = (calls: ReadonlyArray<Options>, option: AuthOption): string | undefined => {
    const [name] = calls.map((call) => call.get(option));

    // A name the registry cannot carry (`BETTER-AUTH-SECRET`, a dotted key) would be dropped after being returned: keep the registry's key.
    return name !== undefined && DEV_VARS_KEY_PATTERN.test(name) && calls.every((call) => call.get(option) === name) ? name : undefined;
};

/** What one scanned file contributes: whether it names the registry's keys, and the options of each `createAuth` call in it. */
interface FileScan {
    calls: Options[];
    mentionsSecret: boolean;
    mentionsUrl: boolean;
}

/** Parses the file only when its text could matter, so a project's other files cost a read and three string tests. */
const scanFile = (path: string): FileScan => {
    const text = readFileSync(path, "utf8");
    const maybeSecret = AUTH_SECRET_MENTION.test(text);
    const maybeUrl = AUTH_URL_MENTION.test(text);
    const maybeAuthCall = CREATE_AUTH_NAME.test(text) && AUTH_QUOTED.test(text);

    if (!maybeSecret && !maybeUrl && !maybeAuthCall) {
        return { calls: [], mentionsSecret: false, mentionsUrl: false };
    }

    const file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);

    return {
        calls: maybeAuthCall ? authCalls(file, checkerOf(file)) : [],
        mentionsSecret: maybeSecret && mentions(file, AUTH_SECRET_MENTION),
        mentionsUrl: maybeUrl && mentions(file, AUTH_URL_MENTION),
    };
};

/**
 * The env names the app hands `createAuth` as `secret` and `baseURL`, when they differ from the registry's `AUTH_SECRET` and `AUTH_URL`.
 *
 * Fails closed: every `createAuth` call in the files that import `@lunora/auth` must reach its options through a literal this can read,
 * and each of its `secret` (or `baseURL`) must be a plain read of the same env name, with no scanned file mentioning the registry's own
 * name. Two names, a computed or defaulted value, opaque options, a call this cannot attribute to the package (a run-time load, a
 * wrapper), a name the registry cannot carry, or `AUTH_SECRET` still referenced anywhere keeps the registry's key. A `secret:` member that
 * no call's options reach is not evidence. `baseURL` is trusted only once `secret` resolved, since a file that reads its auth secret
 * plainly is one whose options this scan understands.
 */
const authEnvKeys = (scannedFiles: ReadonlySet<string>, usesAuth: boolean): AuthEnvKeys => {
    if (!usesAuth) {
        return {};
    }

    const scans = [...scannedFiles].map((path) => scanFile(path));
    const calls = scans.flatMap((scan) => scan.calls);
    const secretName = soleEnvName(calls, "secret");
    const secret = scans.some((scan) => scan.mentionsSecret) ? undefined : secretName;
    const url = secretName === undefined || scans.some((scan) => scan.mentionsUrl) ? undefined : soleEnvName(calls, "baseURL");

    return { ...(secret === undefined ? {} : { secret }), ...(url === undefined ? {} : { url }) };
};

export type { AuthEnvKeys };
export { authEnvKeys };
