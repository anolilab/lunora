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

/** The specifiers that export `createAuth` (see the package's `exports`): the root and `./worker`. A plugin or helper subpath cannot hand out the factory. */
const AUTH_SPECIFIER = /^@lunora\/auth(?:\/worker)?$/u;

/**
 * The package or any subpath, quoted anywhere in a file's text: a pre-filter, before anything is parsed. It is wider than the specifier on purpose,
 * so a `createAuth` imported from a subpath that does not export it still reaches `calleeName` and keeps the registry's key.
 */
const AUTH_QUOTED = /["'`]@lunora\/auth(?:\/[^"'`]*)?["'`]/u;

/** The registry's own auth key names, as whole words: `BETTER_AUTH_SECRET` does not mention `AUTH_SECRET`. */
const AUTH_SECRET_MENTION = /\bAUTH_SECRET\b/u;
const AUTH_URL_MENTION = /\bAUTH_URL\b/u;

/** A `\u` or `\x` escape, which a name can be spelled with in code and in a string; the raw-text checks above cannot see through it. */
const ESCAPED_CHARACTER: RegExp = /\\[ux]/u;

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

/** The key a member names when it is a plain name or string, including a computed string literal (`["secret"]`). */
const memberKey = (name: ts.PropertyName): string | undefined => {
    if (!ts.isComputedPropertyName(name)) {
        return staticKey(name);
    }

    const key = unwrap(name.expression);

    return ts.isStringLiteralLike(key) ? key.text : undefined;
};

/** One option's resolution per member seen: a name, or `undefined` for a member whose value this cannot name. A missing key was never set. */
type Options = Map<AuthOption, string | undefined>;

/** Bounds a chain of aliases and spreads, so a self-referential one ends instead of looping. */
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

/**
 * The one declaration a name resolves to by lexical scope (a parameter shadows an import); `undefined` when it is global or merged. The name in a
 * local export list (`export { make }`) is the binding it exports, so an export counts as a use of it.
 */
const declarationOf = (checker: ts.TypeChecker, use: ts.Identifier): ts.Declaration | undefined => {
    let symbol: ts.Symbol | undefined;

    if (ts.isShorthandPropertyAssignment(use.parent) && use.parent.name === use) {
        symbol = checker.getShorthandAssignmentValueSymbol(use.parent);
    } else if (ts.isExportSpecifier(use.parent) && use.parent.parent.parent.moduleSpecifier === undefined) {
        symbol = checker.getExportSpecifierLocalTargetSymbol(use.parent);
    } else {
        symbol = checker.getSymbolAtLocation(use);
    }

    return symbol?.declarations?.length === 1 ? symbol.declarations[0] : undefined;
};

/** Whether a declaration list is `const`: `let` and `var` may be reassigned, so what they hold at the call is unknown. */
// eslint-disable-next-line no-bitwise -- `NodeFlags` is a bit set; the public API has no `isConst` predicate
const isConstList = (list: ts.Node): boolean => ts.isVariableDeclarationList(list) && (list.flags & ts.NodeFlags.Const) !== 0;

/** The outermost parenthesis or cast around an expression, which is where its parent sees it. */
const wrapped = (node: ts.Expression): ts.Expression => {
    const { parent } = node;

    return ts.isParenthesizedExpression(parent) ||
        ts.isAsExpression(parent) ||
        ts.isSatisfiesExpression(parent) ||
        ts.isNonNullExpression(parent) ||
        ts.isTypeAssertionExpression(parent)
        ? wrapped(parent)
        : node;
};

/** Every reference to a declaration in its file, indexed once per file: a walk per lookup would repeat for each options object and call. */
const referenceIndexes = new WeakMap<ts.SourceFile, Map<ts.Declaration, ts.Identifier[]>>();

/** The identifiers in the declaration's file that resolve to it, its own name included; a name in a type query (`typeof o`) reads nothing and is left out. */
const referencesTo = (checker: ts.TypeChecker, declaration: ts.Declaration): ReadonlyArray<ts.Identifier> => {
    const file = declaration.getSourceFile();
    let index = referenceIndexes.get(file);

    if (index === undefined) {
        const built = new Map<ts.Declaration, ts.Identifier[]>();

        const visit = (node: ts.Node): void => {
            const target = ts.isIdentifier(node) && !ts.findAncestor(node, ts.isTypeQueryNode) ? declarationOf(checker, node) : undefined;

            if (target !== undefined && ts.isIdentifier(node)) {
                const references = built.get(target) ?? [];

                references.push(node);
                built.set(target, references);
            }

            ts.forEachChild(node, visit);
        };

        visit(file);
        index = built;
        referenceIndexes.set(file, built);
    }

    return index.get(declaration) ?? [];
};

/** Whether a reference is assigned to or deleted: `x = …`, `x += …`, `x++`, `[x] = …`, `({ x } = …)`, `for (x of …)`, `delete x`. */
const isWritten = (reference: ts.Expression): boolean => {
    let node: ts.Node = wrapped(reference);

    for (;;) {
        const { parent } = node;

        if (ts.isBinaryExpression(parent) && parent.left === node) {
            return parent.operatorToken.kind >= ts.SyntaxKind.FirstAssignment && parent.operatorToken.kind <= ts.SyntaxKind.LastAssignment;
        }

        if (ts.isPrefixUnaryExpression(parent) || ts.isPostfixUnaryExpression(parent)) {
            return parent.operator === ts.SyntaxKind.PlusPlusToken || parent.operator === ts.SyntaxKind.MinusMinusToken;
        }

        if (ts.isForInStatement(parent) || ts.isForOfStatement(parent)) {
            return parent.initializer === node;
        }

        // `delete env.NAME` removes a name the Worker supplied.
        if (ts.isDeleteExpression(parent)) {
            return true;
        }

        // A pattern nests: `[{ a: x }] = …` reaches the assignment through the array, the object and the property.
        if (
            ts.isArrayLiteralExpression(parent) ||
            ts.isObjectLiteralExpression(parent) ||
            ts.isSpreadElement(parent) ||
            ts.isSpreadAssignment(parent) ||
            ts.isShorthandPropertyAssignment(parent) ||
            (ts.isPropertyAssignment(parent) && parent.initializer === node)
        ) {
            node = parent;
        } else {
            return false;
        }
    }
};

/** Whether an expression names `Object` or `Reflect`, the namespaces whose functions write to their first argument. */
const isGlobalNamespace = (expression: ts.Expression): boolean => {
    const inner = unwrap(expression);

    return ts.isIdentifier(inner) && (inner.text === "Object" || inner.text === "Reflect");
};

/**
 * The `Object` / `Reflect` functions that only look at the object they are handed first. Every other member of those namespaces may change
 * it (`assign`, `defineProperty`, `deleteProperty`, `freeze`, `seal`, `preventExtensions`, `setPrototypeOf`, …), so a list of the ones that
 * change it would miss the next one the platform adds.
 */
const READERS = new Set([
    "entries",
    "get",
    "getOwnPropertyDescriptor",
    "getOwnPropertyDescriptors",
    "getOwnPropertyNames",
    "getOwnPropertySymbols",
    "getPrototypeOf",
    "has",
    "hasOwn",
    "is",
    "isExtensible",
    "isFrozen",
    "isSealed",
    "keys",
    "ownKeys",
    "values",
]);

/**
 * Whether an expression is the first argument of a call that may write to it: any `Object.*` / `Reflect.*` member that is not a reader, by a dot
 * (`Object.assign(x, …)`) or a bracket (`Object["freeze"](x)`). A name this cannot read (`Object[fn](x, …)`) may be any of them. Only the first
 * argument is the target; `Object.assign({}, x)` copies from `x`.
 */
const handedToMutator = (outer: ts.Expression): boolean => {
    const { parent } = outer;

    if (!ts.isCallExpression(parent) || parent.arguments[0] !== outer) {
        return false;
    }

    const callee = unwrap(parent.expression);

    if (ts.isPropertyAccessExpression(callee)) {
        return isGlobalNamespace(callee.expression) && !READERS.has(callee.name.text);
    }

    return (
        ts.isElementAccessExpression(callee) &&
        isGlobalNamespace(callee.expression) &&
        !(ts.isStringLiteralLike(callee.argumentExpression) && READERS.has(callee.argumentExpression.text))
    );
};

/** Whether a member of an expression is assigned to (`x.k = …`, `x[k] += …`). */
const writtenThrough = (outer: ts.Expression): boolean => {
    const { parent } = outer;

    return (ts.isPropertyAccessExpression(parent) || ts.isElementAccessExpression(parent)) && parent.expression === outer && isWritten(parent);
};

/** Whether a reference has a member written (`x.k = …`) or is handed to a function that writes to its first argument (`Object.assign(x, …)`). */
const writesThrough = (reference: ts.Expression): boolean => {
    const outer = wrapped(reference);

    return writtenThrough(outer) || handedToMutator(outer);
};

/** A name a value is bound to, and whether what it holds is a context that carries an `env` (`const d = c`) rather than the object itself. */
interface Alias {
    context: boolean;
    name: ts.Identifier;
}

/** The identifiers an assignment target writes to: `x` in `x = …`, and every name in `({ a: x, y } = …)` or `[x, ...y] = …`. */
const assignedNames = (target: ts.Expression): ts.Identifier[] => {
    const inner = unwrap(target);

    if (ts.isIdentifier(inner)) {
        return [inner];
    }

    if (ts.isObjectLiteralExpression(inner)) {
        return inner.properties.flatMap((member) => {
            if (ts.isShorthandPropertyAssignment(member)) {
                return [member.name];
            }

            if (ts.isPropertyAssignment(member)) {
                return assignedNames(member.initializer);
            }

            return ts.isSpreadAssignment(member) ? assignedNames(member.expression) : [];
        });
    }

    if (ts.isArrayLiteralExpression(inner)) {
        return inner.elements.flatMap((element) => {
            if (ts.isSpreadElement(element)) {
                return assignedNames(element.expression);
            }

            return ts.isOmittedExpression(element) ? [] : assignedNames(element);
        });
    }

    return [];
};

/** Whether a name destructured out of a context can be its `env`: the key `env`, or one this cannot read (`{ [key]: x }`). Any other name is a sibling. */
const mayBeEnv = (pattern: ts.ObjectBindingPattern | ts.ArrayBindingPattern, element: ts.BindingElement): boolean => {
    if (!ts.isObjectBindingPattern(pattern)) {
        return true;
    }

    const key = element.propertyName === undefined ? staticKey(element.name) : memberKey(element.propertyName);

    return key === undefined || key === "env";
};

/**
 * The references to what a value is bound to, by an initializer (`const e = c.env` gives `e`) or a later assignment (`let e; e = c.env`), so a
 * write through the name is a write to the value. Out of a pattern, a context hands over only the members that can be its `env` (`env`, a key
 * this cannot read, or the rest, which is a copy of the context holding the same `env`); any other name in it is a sibling that is not the env.
 * A rest out of the env itself is a copy of its members, so writing to it leaves the env as it was.
 */
const aliasesOf = (checker: ts.TypeChecker, value: ts.Expression, context: boolean): ReadonlyArray<Alias> => {
    const outer = wrapped(value);
    const { parent } = outer;

    const named = (declaration: ts.Declaration | undefined, holdsContext: boolean): Alias[] => {
        const references = declaration === undefined ? [] : referencesTo(checker, declaration);

        return references.map((name) => {
            return { context: holdsContext, name };
        });
    };

    if (ts.isBinaryExpression(parent) && parent.right === outer && parent.operatorToken.kind === ts.SyntaxKind.EqualsToken) {
        // A pattern may take the value in pieces (`({ env: held } = c)`), so every name it writes to is an alias of what it took.
        const target = unwrap(parent.left);
        const holdsContext = context && ts.isIdentifier(target);

        return assignedNames(target).flatMap((name) => named(declarationOf(checker, name), holdsContext));
    }

    if (!ts.isVariableDeclaration(parent) || parent.initializer !== outer) {
        return [];
    }

    if (ts.isIdentifier(parent.name)) {
        return named(parent, context);
    }

    const aliases: Alias[] = [];

    const collect = (pattern: ts.BindingName, fromContext: boolean): void => {
        if (ts.isIdentifier(pattern)) {
            aliases.push(...named(checker.getSymbolAtLocation(pattern)?.declarations?.[0], fromContext));

            return;
        }

        for (const element of pattern.elements) {
            if (!ts.isBindingElement(element)) {
                continue;
            }

            if (element.dotDotDotToken !== undefined) {
                if (fromContext) {
                    collect(element.name, true);
                }
            } else if (!fromContext || mayBeEnv(pattern, element)) {
                collect(element.name, false);
            }
        }
    };

    collect(parent.name, context);

    return aliases;
};

/**
 * Whether the object a reference names is written: a member assigned, handed to a function that may write to it, or the same through a name it
 * was bound to. Assigning the reference itself counts (`env = local`), but not when it is a name bound to the object (`held = local` points the
 * name elsewhere and leaves the object as it was).
 */
const writtenObject = (checker: ts.TypeChecker, reference: ts.Expression, depth = 0, bound = false): boolean =>
    depth >= MAX_DEPTH ||
    (!bound && isWritten(reference)) ||
    writesThrough(reference) ||
    aliasesOf(checker, reference, false).some(({ name }) => name !== reference && writtenObject(checker, name, depth + 1, true));

/**
 * Whether the context a reference names may carry an `env` that is not the runtime's: its `env` is assigned (`c.env = …`, `c["env"] = …`,
 * `({ env: c.env } = …)`), has a member written (`c.env.NAME = …`) or is handed to `Object.assign` (also through a name bound to it,
 * `const e = c.env; e.NAME = …`), or the context itself is. A computed key this cannot read (`c[key] = …`) may name `env` too. A read that names
 * a member such a write added is not a binding the Worker supplies.
 */
const replacesEnv = (checker: ts.TypeChecker, reference: ts.Expression, depth = 0): boolean => {
    const outer = wrapped(reference);
    const member = outer.parent;

    if (depth >= MAX_DEPTH || handedToMutator(outer)) {
        return true;
    }

    // A name bound to the context itself (`const d = c`) writes through to it; one destructured out of it (`const { env } = c`) is its env.
    if (
        aliasesOf(checker, outer, true).some((alias) =>
            alias.context ? replacesEnv(checker, alias.name, depth + 1) : writtenObject(checker, alias.name, depth + 1, true),
        )
    ) {
        return true;
    }

    if ((!ts.isPropertyAccessExpression(member) && !ts.isElementAccessExpression(member)) || member.expression !== outer) {
        return false;
    }

    // `undefined` is a key this cannot read, which may be `env`.
    let name: string | undefined;

    if (ts.isPropertyAccessExpression(member)) {
        name = member.name.text;
    } else if (ts.isStringLiteralLike(member.argumentExpression)) {
        name = member.argumentExpression.text;
    }

    if (name !== undefined && name !== "env") {
        return false;
    }

    return writtenObject(checker, member, depth + 1);
};

/** The initializer of the `const` an identifier names. */
const constInitializer = (checker: ts.TypeChecker, use: ts.Identifier): ts.Expression | undefined => {
    const declaration = declarationOf(checker, use);

    return declaration !== undefined && ts.isVariableDeclaration(declaration) && isConstList(declaration.parent) ? declaration.initializer : undefined;
};

/**
 * Whether a declaration is a parameter, or a name destructured from one, that no default replaces and nothing assigns. A default on any
 * destructuring element on the way (`({ ctx: { env } = fallback })`) replaces what the name reads just as one on the name or parameter does.
 */
const isUnassignedParameter = (checker: ts.TypeChecker, declaration: ts.Declaration): boolean => {
    let node: ts.Node = declaration;

    while (ts.isBindingElement(node)) {
        if (node.initializer !== undefined || node.dotDotDotToken !== undefined) {
            return false;
        }

        node = node.parent.parent;
    }

    return ts.isParameter(node) && node.initializer === undefined && !referencesTo(checker, declaration).some((reference) => isWritten(reference));
};

/**
 * The class whose instance `this` is: the nearest scope that binds its own `this`, looking through arrow functions, which capture it. An ordinary
 * function, an object literal's method or a static member binds another receiver, and the class around it says nothing about that one.
 */
const instanceOwner = (node: ts.Node): ts.ClassLikeDeclaration | undefined => {
    const scope = ts.findAncestor(
        node,
        (candidate) =>
            ts.isFunctionDeclaration(candidate) ||
            ts.isFunctionExpression(candidate) ||
            ts.isClassLike(candidate) ||
            ts.isMethodDeclaration(candidate) ||
            ts.isAccessor(candidate) ||
            ts.isConstructorDeclaration(candidate) ||
            ts.isPropertyDeclaration(candidate),
    );

    if (
        scope === undefined ||
        !(ts.isMethodDeclaration(scope) || ts.isAccessor(scope) || ts.isConstructorDeclaration(scope) || ts.isPropertyDeclaration(scope))
    ) {
        return undefined;
    }

    const isStatic = ts.getModifiers(scope)?.some((modifier) => modifier.kind === ts.SyntaxKind.StaticKeyword) === true;

    return ts.isClassLike(scope.parent) && !isStatic ? scope.parent : undefined;
};

/**
 * Whether an instance member of a class may be named `env`: its own name, or a computed name this cannot read (`[ENV_FIELD]`), which may be.
 * A static member is never the instance's.
 */
const mayNameInstanceEnv = (member: ts.ClassElement): boolean => {
    const isStatic = ts.canHaveModifiers(member) && ts.getModifiers(member)?.some((modifier) => modifier.kind === ts.SyntaxKind.StaticKeyword) === true;

    if (member.name === undefined || isStatic) {
        return false;
    }

    const key = memberKey(member.name);

    return key === "env" || (key === undefined && ts.isComputedPropertyName(member.name));
};

/** Whether a class gives itself an `env` (a member, a constructor parameter property, or an assignment to `this.env`), so `this.env` is not the runtime's. */
const ownsEnv = (checker: ts.TypeChecker, owner: ts.ClassLikeDeclaration): boolean => {
    if (
        owner.members.some(
            (member) =>
                mayNameInstanceEnv(member) ||
                (ts.isConstructorDeclaration(member) &&
                    member.parameters.some((parameter) => ts.isParameterPropertyDeclaration(parameter, member) && staticKey(parameter.name) === "env")),
        )
    ) {
        return true;
    }

    let assigned = false;

    const visit = (node: ts.Node): void => {
        // A `this` in a nested class or an object's method is another receiver, whose `env` is not this class's.
        if (!assigned && node.kind === ts.SyntaxKind.ThisKeyword && instanceOwner(node) === owner) {
            assigned = replacesEnv(checker, node as ts.Expression);
        }

        ts.forEachChild(node, visit);
    };

    visit(owner);

    return assigned;
};

/** The classes the runtime builds with an `env` of its own: a Durable Object, an entrypoint or a workflow. */
const RUNTIME_BASES = new Set(["DurableObject", "WorkerEntrypoint", "WorkflowEntrypoint"]);

/** Whether a class extends one of the runtime's own: a global, or the import from `cloudflare:workers`. Any other base may give the class an `env` of its own. */
const extendsRuntimeBase = (checker: ts.TypeChecker, owner: ts.ClassLikeDeclaration): boolean => {
    const base = owner.heritageClauses?.find((clause) => clause.token === ts.SyntaxKind.ExtendsKeyword)?.types[0]?.expression;

    if (base === undefined || !ts.isIdentifier(base)) {
        return false;
    }

    const declarations = checker.getSymbolAtLocation(base)?.declarations ?? [];
    const [declaration] = declarations;

    // No declaration is a runtime global, which is only the runtime's under its own name.
    if (declaration === undefined) {
        return RUNTIME_BASES.has(base.text);
    }

    if (declarations.length > 1 || !ts.isImportSpecifier(declaration)) {
        return false;
    }

    const { moduleSpecifier } = declaration.parent.parent.parent;

    // The name the module exports, not the local one: `import { RpcTarget as DurableObject }` is not a Durable Object.
    return (
        RUNTIME_BASES.has((declaration.propertyName ?? declaration.name).text) &&
        ts.isStringLiteral(moduleSpecifier) &&
        moduleSpecifier.text === "cloudflare:workers"
    );
};

/** The globals the runtime installs a Worker's variables on: `process.env`. Any other name with no declaration in the file is a global some other file installed. */
const RUNTIME_GLOBALS = new Set(["process"]);

const globalIndexes = new WeakMap<ts.SourceFile, Map<string, ts.Identifier[]>>();

/** The references in a file to a global the file does not declare (the one the runtime, or another file, provides), indexed once per file. */
const globalReferences = (checker: ts.TypeChecker, file: ts.SourceFile, name: string): ReadonlyArray<ts.Identifier> => {
    let index = globalIndexes.get(file);

    if (index === undefined) {
        const built = new Map<string, ts.Identifier[]>();

        const visit = (node: ts.Node): void => {
            if (ts.isIdentifier(node)) {
                const symbol =
                    ts.isShorthandPropertyAssignment(node.parent) && node.parent.name === node
                        ? checker.getShorthandAssignmentValueSymbol(node.parent)
                        : checker.getSymbolAtLocation(node);

                if (symbol === undefined) {
                    const references = built.get(node.text) ?? [];

                    references.push(node);
                    built.set(node.text, references);
                }
            }

            ts.forEachChild(node, visit);
        };

        visit(file);
        index = built;
        globalIndexes.set(file, built);
    }

    return index.get(name) ?? [];
};

/**
 * What carries the Worker's `env`: `this` (a Durable Object or entrypoint), the runtime's `process`, or a parameter the handler was handed. An
 * app's own object is none of these, and neither is a global it installs from another file.
 */
const isWorkerContext = (checker: ts.TypeChecker, expression: ts.Expression): boolean => {
    const inner = unwrap(expression);

    if (inner.kind === ts.SyntaxKind.ThisKeyword) {
        // The runtime hands `env` to an instance of its own classes that does not set one itself; any other `this` is an app's object.
        const owner = instanceOwner(inner);

        return owner !== undefined && extendsRuntimeBase(checker, owner) && !ownsEnv(checker, owner);
    }

    if (!ts.isIdentifier(inner)) {
        return false;
    }

    const [declaration, ...others] = checker.getSymbolAtLocation(inner)?.declarations ?? [];

    if (declaration === undefined) {
        return (
            RUNTIME_GLOBALS.has(inner.text) &&
            !globalReferences(checker, inner.getSourceFile(), inner.text).some((reference) => replacesEnv(checker, reference))
        );
    }

    // A parameter whose `env` member the function replaces hands the read an object of the app's own, though the parameter itself is untouched.
    return (
        others.length === 0 &&
        isUnassignedParameter(checker, declaration) &&
        !referencesTo(checker, declaration).some((reference) => replacesEnv(checker, reference))
    );
};

/**
 * An `env` read root: a property named `env` on the Worker's context (`this.env`, `c.env`, `process.env`), or an identifier that is the
 * Worker's: `env` from `cloudflare:workers` (under any local name), or an identifier named `env` that is a parameter (or a destructured one)
 * never assigned and without a default, an ambient `const`, the runtime's global, or a `const` aliasing another root. Any other binding named
 * `env`, or `env` on an app's own object (`config.env`), is not the Worker's variables.
 */
const isEnvRoot = (checker: ts.TypeChecker, expression: ts.Expression, depth = 0): boolean => {
    const inner = unwrap(expression);

    if (ts.isPropertyAccessExpression(inner)) {
        return inner.name.text === "env" && isWorkerContext(checker, inner.expression);
    }

    if (!ts.isIdentifier(inner) || depth >= MAX_DEPTH) {
        return false;
    }

    const declarations = checker.getSymbolAtLocation(inner)?.declarations ?? [];
    const [declaration] = declarations;

    // No declaration at all is the runtime's global, unless the file writes to it; two are a redeclaration whose last write wins.
    if (declaration === undefined) {
        return inner.text === "env" && !globalReferences(checker, inner.getSourceFile(), "env").some((reference) => writtenObject(checker, reference));
    }

    // A member written on the binding (`env.NAME = …`, `Object.assign(env, …)`) is a name the Worker never supplied.
    if (declarations.length > 1 || referencesTo(checker, declaration).some((reference) => writtenObject(checker, reference))) {
        return false;
    }

    // The export's own name decides, whatever the import calls it.
    if (ts.isImportSpecifier(declaration)) {
        const { moduleSpecifier } = declaration.parent.parent.parent;

        return (
            (declaration.propertyName ?? declaration.name).text === "env" &&
            ts.isStringLiteral(moduleSpecifier) &&
            moduleSpecifier.text === "cloudflare:workers"
        );
    }

    if (inner.text !== "env") {
        return false;
    }

    if (ts.isVariableDeclaration(declaration)) {
        // A `let` or `var` may hold another object by the read, whatever it was first set from. Without an initializer only `declare const env` is
        // the Worker's: a `for (const env of …)` binding has none either, and takes whatever the loop yields.
        return (
            isConstList(declaration.parent) &&
            (declaration.initializer === undefined
                ? ts.isVariableStatement(declaration.parent.parent) &&
                  declaration.parent.parent.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.DeclareKeyword) === true
                : isEnvRoot(checker, declaration.initializer, depth + 1))
        );
    }

    // A name pulled out of a parameter by another key (`{ CONFIG: env }`) is that binding's own object, not the Worker's `env`.
    return (
        (!ts.isBindingElement(declaration) || staticKey(declaration.propertyName ?? declaration.name) === "env") && isUnassignedParameter(checker, declaration)
    );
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

/** Whether a reference is the options argument of a call to the factory, however it is wrapped in casts. */
const isFactoryArgument = (checker: ts.TypeChecker, reference: ts.Expression): boolean => {
    const outer = wrapped(reference);
    const call = outer.parent;

    return ts.isCallExpression(call) && call.arguments[0] === outer && isFactoryCall(checker, unwrap(call.expression));
};

/** Whether a declaration is exported from its module, where another module could change what it holds. */
const isExported = (declaration: ts.VariableDeclaration): boolean => {
    const statement = declaration.parent.parent;

    return ts.canHaveModifiers(statement) && ts.getModifiers(statement)?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword) === true;
};

/**
 * The initializer of a `const` options object, when nothing in the file can change it before the call reads it. A `const` fixes the binding,
 * not the object: a write (`o.secret = …`), a pass to another function, an alias, or an export another module imports could all change what it
 * holds. Every use must be the options argument of a factory call or a spread of it into one.
 */
const stableOptions = (checker: ts.TypeChecker, use: ts.Identifier): ts.Expression | undefined => {
    const declaration = declarationOf(checker, use);

    if (
        declaration === undefined ||
        !ts.isVariableDeclaration(declaration) ||
        !isConstList(declaration.parent) ||
        !ts.isIdentifier(declaration.name) ||
        isExported(declaration)
    ) {
        return undefined;
    }

    const uses = referencesTo(checker, declaration).filter((reference) => reference !== declaration.name);

    return uses.every((reference) => ts.isSpreadAssignment(wrapped(reference).parent) || isFactoryArgument(checker, reference))
        ? declaration.initializer
        : undefined;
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
 * read (it may carry either option) unsets what came before, and a later definite member sets it again. Anything but an object literal
 * or a `const` holding one (a call, a helper's return) is opaque: both options unknown.
 */
const optionsOf = (checker: ts.TypeChecker, expression: ts.Expression, depth = 0): Options => {
    const target = unwrap(expression);

    if (depth >= MAX_DEPTH) {
        return unknownOptions();
    }

    if (!ts.isObjectLiteralExpression(target)) {
        const next = ts.isIdentifier(target) ? stableOptions(checker, target) : undefined;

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
    const [argument] = call.arguments;
    const first = argument === undefined ? undefined : unwrap(argument);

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
    if (
        ts.isImportSpecifier(name.parent) ||
        ts.isNamespaceImport(name.parent) ||
        ts.isImportClause(name.parent) ||
        ts.findAncestor(name, ts.isTypeNode) ||
        // `export { type createAuth }` and `export type { createAuth }` hand out a type, not the function.
        (ts.isExportSpecifier(name.parent) && (name.parent.isTypeOnly || name.parent.parent.parent.isTypeOnly))
    ) {
        return false;
    }

    if (isFactoryImport(checker, name)) {
        return true;
    }

    // A namespace is only read member by member; a member other than `createAuth` is another export, and `createAuth` itself is a call or an escape.
    const { parent } = name;
    const otherMember =
        (ts.isPropertyAccessExpression(parent) && parent.expression === name && parent.name.text !== "createAuth") ||
        (ts.isElementAccessExpression(parent) &&
            parent.expression === name &&
            ts.isStringLiteralLike(parent.argumentExpression) &&
            parent.argumentExpression.text !== "createAuth");

    return isNamespaceImport(checker, name) && !otherMember;
};

/** Whether an export declaration hands the package's factory (or all of it) to other modules: `export * from`, `export { createAuth as make } from`. */
const reexportsAuth = (node: ts.ExportDeclaration): boolean => {
    const { exportClause, moduleSpecifier } = node;

    return (
        !node.isTypeOnly &&
        moduleSpecifier !== undefined &&
        ts.isStringLiteral(moduleSpecifier) &&
        AUTH_SPECIFIER.test(moduleSpecifier.text) &&
        (exportClause === undefined ||
            ts.isNamespaceExport(exportClause) ||
            exportClause.elements.some((element) => !element.isTypeOnly && (element.propertyName ?? element.name).text === "createAuth"))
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
 * reads (`const make = createAuth`, `ns["createAuth"]`, `export { createAuth as make } from "@lunora/auth"`): the registry's keys stay.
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
        } else if ((ts.isIdentifier(node) && escapesFactory(checker, node)) || (ts.isExportDeclaration(node) && reexportsAuth(node))) {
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
    // An escape can spell the registry's name (`AUTH_SECRET`), which the raw text does not contain: parse those files too.
    const escaped = ESCAPED_CHARACTER.test(text);
    const maybeSecret = escaped || AUTH_SECRET_MENTION.test(text);
    const maybeUrl = escaped || AUTH_URL_MENTION.test(text);
    const maybeAuthCall = AUTH_QUOTED.test(text);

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
export {
    authEnvKeys,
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
};
