/**
 * Which env names an app's `createAuth(...)` reads for `secret` and `baseURL`, read from the syntax tree.
 *
 * The deploy gate asks for the registry's `AUTH_SECRET` / `AUTH_URL` unless the app reads others: an app that passes
 * `env.BETTER_AUTH_SECRET` never reads `AUTH_SECRET`, so asking for it is noise and minting it is wrong. A wrong
 * substitution drops a key the app needs, so every shape this cannot resolve with certainty keeps the registry's key.
 */

import { readFileSync } from "node:fs";

import { ts } from "ts-morph";

interface AuthEnvKeys {
    secret?: string;
    url?: string;
}

type AuthOption = "baseURL" | "secret";

/** What the files that call `createAuth` say about one option: how many members name it, and the env names read directly. */
interface AuthOptionEvidence {
    names: string[];
    properties: number;
}

type FileEvidence = Record<AuthOption, AuthOptionEvidence>;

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

/** An `env` read root: the identifier `env`, or a property named `env` (`this.env`, `c.env`, `process.env`). */
const isEnvRoot = (expression: ts.Expression): boolean => {
    const inner = unwrap(expression);

    return (ts.isIdentifier(inner) && inner.text === "env") || (ts.isPropertyAccessExpression(inner) && inner.name.text === "env");
};

/** The local names a named-import clause binds `createAuth` to. */
const importedCreateAuthNames = (bindings: ts.NamedImportBindings | undefined): string[] => {
    if (bindings === undefined || !ts.isNamedImports(bindings)) {
        // A namespace import needs no name: `auth.createAuth(…)` is recognised by the property it calls.
        return [];
    }

    return bindings.elements
        .filter((specifier) => !specifier.isTypeOnly && (specifier.propertyName ?? specifier.name).text === "createAuth")
        .map((specifier) => specifier.name.text);
};

/** The local names `createAuth` is imported under from `@lunora/auth`: `import { createAuth as make }` gives `make`. */
const importedCreateAuth = (file: ts.SourceFile): Set<string> => {
    const names = new Set<string>();

    for (const statement of file.statements) {
        const clause =
            ts.isImportDeclaration(statement) && ts.isStringLiteral(statement.moduleSpecifier) && AUTH_SPECIFIER.test(statement.moduleSpecifier.text)
                ? statement.importClause
                : undefined;

        // `import type { … }` is erased: it binds nothing a call can reach.
        if (clause !== undefined && clause.phaseModifier !== ts.SyntaxKind.TypeKeyword) {
            for (const name of importedCreateAuthNames(clause.namedBindings)) {
                names.add(name);
            }
        }
    }

    return names;
};

/** The name a callee spells out: `make` in `make(…)`, `createAuth` in `auth.createAuth(…)`. */
const calleeName = (callee: ts.Expression): string | undefined => {
    if (ts.isIdentifier(callee)) {
        return callee.text;
    }

    return ts.isPropertyAccessExpression(callee) ? callee.name.text : undefined;
};

/**
 * Whether the file calls `createAuth`: through an import alias, off a namespace import (`auth.createAuth(…)`), or under its own name
 * however it was obtained (a lazy import, a `require`, a wrapper): the caller has already seen the package named in the file, and
 * reading too many files as auth only ever keeps the registry's key. A mention in a string or comment is not a call node.
 */
const callsCreateAuth = (file: ts.SourceFile, aliases: ReadonlySet<string>): boolean => {
    let found = false;

    const visit = (node: ts.Node): void => {
        if (found) {
            return;
        }

        if (ts.isCallExpression(node)) {
            const name = calleeName(node.expression);

            found = name === "createAuth" || (name !== undefined && ts.isIdentifier(node.expression) && aliases.has(name));
        }

        ts.forEachChild(node, visit);
    };

    visit(file);

    return found;
};

/** Whether a node introduces `name` into some scope: a variable, binding, parameter, function, class, enum, or an import of that name. */
const declaresName = (node: ts.Node, name: string): boolean => {
    if (ts.isVariableDeclaration(node) || ts.isBindingElement(node) || ts.isParameter(node)) {
        return ts.isIdentifier(node.name) && node.name.text === name;
    }

    if (ts.isFunctionDeclaration(node) || ts.isClassDeclaration(node) || ts.isEnumDeclaration(node) || ts.isImportClause(node)) {
        return node.name?.text === name;
    }

    return (ts.isImportSpecifier(node) || ts.isNamespaceImport(node)) && node.name.text === name;
};

/** Every declaration in the file that introduces `name`, wherever it is scoped. */
const declarationsOf = (file: ts.SourceFile, name: string): ts.Node[] => {
    const found: ts.Node[] = [];

    const visit = (node: ts.Node): void => {
        if (declaresName(node, name)) {
            found.push(node);
        }

        ts.forEachChild(node, visit);
    };

    visit(file);

    return found;
};

/** Whether `declaration`, a `const` or a binding of one, is in scope at `use`: the block (or file) it sits in contains the use. */
const isInScopeAt = (declaration: ts.VariableDeclaration, use: ts.Node): boolean => {
    // `VariableDeclaration` → `VariableDeclarationList` → `VariableStatement` → the block or file that holds it.
    const scope = declaration.parent.parent.parent;

    return scope.pos <= use.pos && use.end <= scope.end;
};

/** `const { NAME } = env` (no default, no rest): the env name the binding reads. */
const destructuredEnvName = (element: ts.BindingElement): string | undefined => {
    const pattern = element.parent;
    const declaration = pattern.parent;

    if (
        element.initializer !== undefined ||
        element.dotDotDotToken !== undefined ||
        !ts.isObjectBindingPattern(pattern) ||
        !ts.isVariableDeclaration(declaration) ||
        declaration.initializer === undefined ||
        !isEnvRoot(declaration.initializer)
    ) {
        return undefined;
    }

    return staticKey(element.propertyName ?? element.name);
};

/** Whether a declaration list is `const`: `let` and `var` may be reassigned, so what they hold at the call is unknown. */
// eslint-disable-next-line no-bitwise -- `NodeFlags` is a bit set; the public API has no `isConst` predicate
const isConstList = (list: ts.VariableDeclarationList): boolean => (list.flags & ts.NodeFlags.Const) !== 0;

/** What a local name stands for: an env name it was destructured from `env` as, or the expression it is initialised with. */
interface LocalBinding {
    envName?: string;
    initializer?: ts.Expression;
}

/**
 * What a local name stands for at `use`: an env name (destructured from `env`) or the expression a `const` was initialised with.
 * `undefined` when the name is declared more than once in the file, or its one declaration is not in scope at the use (another
 * function's local, a closed block, an import of the same name): this scan does not model scopes, so it declines rather than guess.
 */
const bindingOf = (file: ts.SourceFile, use: ts.Identifier): LocalBinding | undefined => {
    const declarations = declarationsOf(file, use.text);
    const [declaration] = declarations;

    if (declarations.length !== 1 || declaration === undefined) {
        return undefined;
    }

    const variable = ts.isBindingElement(declaration) ? declaration.parent.parent : declaration;

    if (!ts.isVariableDeclaration(variable) || !ts.isVariableDeclarationList(variable.parent) || !isConstList(variable.parent) || !isInScopeAt(variable, use)) {
        return undefined;
    }

    if (ts.isBindingElement(declaration)) {
        const envName = destructuredEnvName(declaration);

        return envName === undefined ? undefined : { envName };
    }

    return variable.initializer === undefined ? undefined : { initializer: variable.initializer };
};

/** The env name a property or element read of `env` spells out, `env.NAME` / `this.env.NAME` / `env["NAME"]`. */
const directEnvName = (expression: ts.Expression): string | undefined => {
    if (ts.isPropertyAccessExpression(expression) && isEnvRoot(expression.expression)) {
        return expression.name.text;
    }

    if (ts.isElementAccessExpression(expression) && isEnvRoot(expression.expression) && ts.isStringLiteralLike(expression.argumentExpression)) {
        return expression.argumentExpression.text;
    }

    return undefined;
};

/**
 * The one env name an expression reads and nothing else: `env.NAME`, `this.env.NAME`, `env["NAME"]`, or a local `const` bound to one
 * (directly, or by destructuring `env`). A fallback (`env.A ?? env.B`), a call (`env.A.trim()`), or anything computed has no single name.
 */
const envReadName = (file: ts.SourceFile, expression: ts.Expression): string | undefined => {
    const seen = new Set<string>();
    let current: ts.Expression | undefined = unwrap(expression);

    while (current !== undefined) {
        const direct = directEnvName(current);

        if (direct !== undefined || !ts.isIdentifier(current) || seen.has(current.text)) {
            return direct;
        }

        seen.add(current.text);

        const binding = bindingOf(file, current);

        if (binding?.envName !== undefined) {
            return binding.envName;
        }

        current = binding?.initializer === undefined ? undefined : unwrap(binding.initializer);
    }

    return undefined;
};

/** The option a member names (`secret`, `baseURL`) and the value it carries; a shorthand carries its own identifier, a method no plain value. */
const optionMember = (node: ts.Node): { option: AuthOption; value: ts.Expression | undefined } | undefined => {
    if (!ts.isPropertyAssignment(node) && !ts.isShorthandPropertyAssignment(node) && !ts.isMethodDeclaration(node) && !ts.isGetAccessorDeclaration(node)) {
        return undefined;
    }

    const key = staticKey(node.name);
    const option = OPTIONS.find((candidate) => candidate === key);

    if (option === undefined) {
        return undefined;
    }

    if (ts.isPropertyAssignment(node)) {
        return { option, value: node.initializer };
    }

    return { option, value: ts.isShorthandPropertyAssignment(node) ? node.name : undefined };
};

/** What one file says about `secret` and `baseURL`: every object member of that name counts, and the plain env reads are named. */
const fileEvidence = (file: ts.SourceFile): FileEvidence => {
    const evidence: FileEvidence = { baseURL: { names: [], properties: 0 }, secret: { names: [], properties: 0 } };

    const visit = (node: ts.Node): void => {
        const member = optionMember(node);

        if (member !== undefined) {
            const entry = evidence[member.option];
            const name = member.value === undefined ? undefined : envReadName(file, member.value);

            entry.properties += 1;

            if (name !== undefined) {
                entry.names.push(name);
            }
        }

        ts.forEachChild(node, visit);
    };

    visit(file);

    return evidence;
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

const mergedEvidence = (all: ReadonlyArray<FileEvidence>, option: AuthOption): AuthOptionEvidence => {
    return { names: all.flatMap((evidence) => evidence[option].names), properties: all.reduce((total, evidence) => total + evidence[option].properties, 0) };
};

/** The one name an option reads, or `undefined` when a member of that name is not a plain read, or the names differ. */
const soleEnvName = (evidence: AuthOptionEvidence): string | undefined => {
    const [name] = evidence.names;

    return name !== undefined && evidence.properties === evidence.names.length && evidence.names.every((other) => other === name) ? name : undefined;
};

/** What one scanned file contributes: whether it names the registry's keys, and its options when it calls `createAuth`. */
interface FileScan {
    evidence?: FileEvidence;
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
        return { mentionsSecret: false, mentionsUrl: false };
    }

    const file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
    const callsAuth = maybeAuthCall && callsCreateAuth(file, importedCreateAuth(file));

    return {
        ...(callsAuth ? { evidence: fileEvidence(file) } : {}),
        mentionsSecret: maybeSecret && mentions(file, AUTH_SECRET_MENTION),
        mentionsUrl: maybeUrl && mentions(file, AUTH_URL_MENTION),
    };
};

/**
 * The env names the app hands `createAuth` as `secret` and `baseURL`, when they differ from the registry's `AUTH_SECRET` and `AUTH_URL`.
 *
 * Fails closed: every `secret:` (or `baseURL:`) member in the files that import `@lunora/auth` and call `createAuth` must be a plain
 * read of the same env name, and no scanned file may mention the registry's own name. Two names, a computed or defaulted value, an
 * option set in a file this scan does not read, or `AUTH_SECRET` still referenced anywhere keeps the registry's key. The scan reads
 * members, not calls, so an unrelated `secret:` in such a file counts against the substitution rather than for it. `baseURL` is
 * trusted only once `secret` resolved, since a file that reads its auth secret plainly is one whose options this scan understands.
 */
const authEnvKeys = (scannedFiles: ReadonlySet<string>, usesAuth: boolean): AuthEnvKeys => {
    if (!usesAuth) {
        return {};
    }

    const scans = [...scannedFiles].map((path) => scanFile(path));
    const evidence = scans.flatMap((scan) => (scan.evidence === undefined ? [] : [scan.evidence]));
    const secretName = soleEnvName(mergedEvidence(evidence, "secret"));
    const secret = scans.some((scan) => scan.mentionsSecret) ? undefined : secretName;
    const url = secretName === undefined || scans.some((scan) => scan.mentionsUrl) ? undefined : soleEnvName(mergedEvidence(evidence, "baseURL"));

    return { ...(secret === undefined ? {} : { secret }), ...(url === undefined ? {} : { url }) };
};

export type { AuthEnvKeys };
export { authEnvKeys };
