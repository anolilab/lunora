import { existsSync, readFileSync } from "node:fs";

import type { CallExpression, SourceFile } from "ts-morph";
import { Node, Project, SyntaxKind } from "ts-morph";

import { defaultExportObject } from "../project-config-file";
import { PROJECT_CONFIG_FILENAMES } from "../project-config-path";
import {
    chainRootOf,
    descendantsOfKind,
    isSameNode,
    listLunoraSourceFiles,
    memberAccessOf,
    propertyKeyName,
    returningFunctionOf,
    unwrapExpression,
} from "./ast";
import { callsServerFactory } from "./callee";
import { contextPropertiesRead } from "./feature-usage";

/**
 * Code-usage signals for the platform features that are app-DECLARABLE but have
 * no `ctx.*` capability row — so `discoverFeatureUsage` (keyed off
 * `CAPABILITY_ROWS`) cannot see them and the platform gate had nothing to gate
 * them on.
 *
 * Only the ones that need an AST walk live here. `globalTables`, `queues` and
 * `crossShardFanout` are read straight off the schema/queue IR by the caller.
 */
interface PlatformCodeSignals {
    /** A `.browser(...)` call on the app builder, the thunk that builds `ctx.browser`. Without it the generated stub throws on first use. */
    browserConfigured: boolean;
    /** A `defineContainer` call carrying an egress policy (`allowedHosts` / `deniedHosts` / `interceptHttps`). */
    containerEgressPolicy: boolean;
    /** A `.deliveryAuthorization(...)` call on the app builder, matched by receiver. The shard answers its authority-fenced routes under it, and with `liveStreams` it answers every live route 501. */
    deliveryAuthorization: boolean;
    /** A `.stream(handler, { durable: … })` registration — a persisted, socket-outliving stream run. */
    durableStreams: boolean;
    /** A `ctx.live` read in a handler — the live publisher, which a target that withholds live streams never sets on the context. */
    liveContext: boolean;
    /** A `defineLiveStream` call: a topic SSE stream the shard serves over its subscriber registry. */
    liveStreams: boolean;
    /** A `.scheduler({ instanceName })` call on the app builder: a `SchedulerDO` instance per shard. */
    schedulerInstances: boolean;
    /** A `ctx.secrets` read — the Secrets Store facade, which needs a host binding. */
    secrets: boolean;
    /** A `defineWebSocket` route alone, not a room: the delivery-authorization refusal covers routes, and rooms are disabled rather than refused. */
    socketRoutes: boolean;
    /** A `defineWebSocket` route or `defineRoom` room — both ride hibernated shard sockets. */
    typedWebSockets: boolean;
    /** A `defineStep` call declaring a `rollback` compensation. */
    workflowRollback: boolean;
}

/**
 * The declarations that carry a platform feature: socket routes and rooms ride hibernated shard sockets, live streams the subscriber registry.
 * `.deliveryAuthorization(...)` is not here: it is a method on the app builder, so it is matched by receiver in {@link isAppBuilderReceiver}.
 */
const DECLARATION_SIGNALS: Readonly<Record<string, "liveStreams" | "socketRoutes" | "typedWebSockets">> = {
    defineLiveStream: "liveStreams",
    defineRoom: "typedWebSockets",
    defineWebSocket: "socketRoutes",
};

/** The `defineContainer` keys that turn on outbound interception. */
const EGRESS_POLICY_KEYS = new Set(["allowedHosts", "deniedHosts", "interceptHttps"]);

/**
 * The object literal `node` denotes: itself, or — when it is an identifier —
 * the initializer of a same-named variable declared in this file.
 *
 * Hoisting the options out of the call (`const streamOptions = { durable: true }`)
 * is ordinary style and used to slip the gate entirely, so the stream ran as
 * ephemeral on a host with no durable stream storage and nothing said so. The
 * lookup is by NAME within the file rather than through the type checker: this
 * walk runs over every call in every source, a same-named local elsewhere can
 * only ever over-report, and over-reporting here is a diagnostic while
 * under-reporting is a silent behavioural change on the deployed host — the same
 * trade {@link declaresKey} already makes for a non-literal value.
 */
const resolveObjectLiteral = (sourceFile: SourceFile, node: Node | undefined): Node | undefined => {
    const expression = unwrapExpression(node);

    if (expression === undefined || !Node.isIdentifier(expression)) {
        return expression;
    }

    const name = expression.getText();

    return unwrapExpression(
        sourceFile
            .getDescendantsOfKind(SyntaxKind.VariableDeclaration)
            .find((declaration) => declaration.getName() === name)
            ?.getInitializer(),
    );
};

/**
 * True when `node` is an object literal declaring a durable stream.
 *
 * The KEY's presence is not enough: `{ durable: false }` is an app explicitly
 * opting out, and treating it as a declaration hard-failed the build for a
 * feature the app said it does not want. A value that is not a literal `false`
 * counts (a shorthand `{ durable }`, a variable, `{ durable: { … } }` — the
 * documented long form) because nothing here can evaluate it, and over-reporting
 * a declaration is a diagnostic while under-reporting one is a silent
 * behavioural change on the deployed host.
 */
const declaresKey = (node: Node | undefined, keys: ReadonlySet<string>): boolean =>
    node !== undefined &&
    Node.isObjectLiteralExpression(node) &&
    node.getProperties().some((property) => {
        // A method (`browser(env) { … }`, `rollback(step) { … }`) is a declared function like a shorthand.
        if (Node.isShorthandPropertyAssignment(property) || Node.isMethodDeclaration(property)) {
            return keys.has(propertyKeyName(property));
        }

        if (!Node.isPropertyAssignment(property) || !keys.has(propertyKeyName(property))) {
            return false;
        }

        const value = unwrapExpression(property.getInitializer())?.getText();

        return value !== "false" && value !== "undefined";
    });

const DURABLE_KEY = new Set(["durable"]);
const ROLLBACK_KEY = new Set(["rollback"]);
const BROWSER_KEY = new Set(["browser"]);
const INSTANCE_NAME_KEY: ReadonlySet<string> = new Set(["instanceName"]);

/** The called function's name: `stream`, `defineStep`, also through a namespace (`workflow.defineStep`). */
const calleeName = (call: CallExpression): string => {
    const callee = call.getExpression();

    return Node.isPropertyAccessExpression(callee) ? callee.getName() : callee.getText();
};

/** The app builder's factory: `defineApp().ai(…).deliveryAuthorization(…)` is a builder chain rooted here. */
const APP_FACTORY = "defineApp";

/** A specifier naming the generated `_generated/app` module, by any relative path or alias, with or without an extension. */
const GENERATED_APP_MODULE = /(?:^|\/)_generated\/app(?:\.[cm]?[jt]s)?$/u;

/** The `lunora.config` hook whose function receives the generated `defineApp()` builder. */
const APP_HOOK_KEY = "app";

/** True when the config hands the binding `name` to its `app` key: `app: name`, or the shorthand `{ app }`. */
const isNamedAppHook = (configFile: SourceFile, name: string): boolean =>
    configFile
        .getDescendantsOfKind(SyntaxKind.PropertyAssignment)
        .some((property) => propertyKeyName(property) === APP_HOOK_KEY && property.getInitializer()?.getText() === name) ||
    (name === APP_HOOK_KEY &&
        configFile.getDescendantsOfKind(SyntaxKind.ShorthandPropertyAssignment).some((property) => propertyKeyName(property) === APP_HOOK_KEY));

/**
 * True when `node` is a `lunora.config` `app` hook function, `app: (app) => …`.
 * Only the project's config file carries the hook: an `app` key on any object
 * under `lunora/` is not the generated builder's hook.
 */
const isAppHookFunction = (node: Node | undefined): boolean => {
    if (node === undefined || !PROJECT_CONFIG_FILENAMES.includes(node.getSourceFile().getBaseName())) {
        return false;
    }

    // Method shorthand: `app(builder) { … }`.
    if (Node.isMethodDeclaration(node)) {
        return Node.isObjectLiteralExpression(node.getParent()) && propertyKeyName(node) === APP_HOOK_KEY;
    }

    if (!(Node.isArrowFunction(node) || Node.isFunctionExpression(node) || Node.isFunctionDeclaration(node))) {
        return false;
    }

    const owner = node.getParent();

    if (Node.isPropertyAssignment(owner)) {
        return propertyKeyName(owner) === APP_HOOK_KEY;
    }

    // Extracted: `const configure = (app) => …` or `function configure(app) {…}`,
    // handed to the key as `app: configure` or `{ app }`.
    if (Node.isVariableDeclaration(owner)) {
        return isNamedAppHook(node.getSourceFile(), owner.getName());
    }

    const declared = Node.isFunctionDeclaration(node) ? node.getName() : undefined;

    return declared !== undefined && isNamedAppHook(node.getSourceFile(), declared);
};

/** The generated builder class (`emit-app.ts`). */
const APP_BUILDER_CLASS = "AppBuilder";

/** True when `declaration` lives in the generated `_generated/app.ts`. */
const isGeneratedAppDeclaration = (declaration: Node): boolean => {
    const file = declaration.getSourceFile();

    return file.getBaseNameWithoutExtension() === "app" && file.getDirectory().getBaseName() === "_generated";
};

/**
 * True when `node` is typed as the generated `AppBuilder`, whatever its form:
 * an import, a parameter, a `new`, a call result, or a type parameter
 * constrained to it. A user type that only shares the name is not the builder.
 * Untyped values stay unmatched.
 */
const isAppBuilderType = (node: Node): boolean => {
    const type = node.getType();
    const symbol = (type.getConstraint() ?? type).getSymbol();

    return symbol?.getName() === APP_BUILDER_CLASS && symbol.getDeclarations().some((declaration) => isGeneratedAppDeclaration(declaration));
};

/**
 * True when the identifier `root` names the app factory: it is spelled
 * `defineApp` and is not a local binding of that name, or it is an import of
 * `defineApp` under another name. An import, or a name the file never
 * declares, still counts.
 */
const isAppFactory = (root: Node): boolean => {
    const declarations = root.getSymbol()?.getDeclarations() ?? [];

    // Under another name only when imported from the generated app module: a renamed `defineApp` from any other
    // package is not this one.
    if (
        declarations.some(
            (declaration) =>
                Node.isImportSpecifier(declaration) &&
                declaration.getName() === APP_FACTORY &&
                GENERATED_APP_MODULE.test(declaration.getImportDeclaration().getModuleSpecifierValue()),
        )
    ) {
        return true;
    }

    return (
        root.getText() === APP_FACTORY &&
        declarations.every((declaration) => Node.isImportSpecifier(declaration) || Node.isImportClause(declaration) || isGeneratedAppDeclaration(declaration))
    );
};

/** What `helper` returns: an arrow's expression body, or the value of each `return` that leaves `helper` itself. */
const returnedValues = (helper: Node): Node[] => {
    const body = Node.isArrowFunction(helper) || Node.isFunctionExpression(helper) || Node.isFunctionDeclaration(helper) ? helper.getBody() : undefined;

    if (body === undefined) {
        return [];
    }

    if (!Node.isBlock(body)) {
        return [body];
    }

    return body.getDescendantsOfKind(SyntaxKind.ReturnStatement).flatMap((statement) => {
        const value = statement.getExpression();

        return value !== undefined && isSameNode(returningFunctionOf(value), helper) ? [value] : [];
    });
};

/** True when the identifier `root` is called right here: `root(…)`, not a reference passed along. */
const isCalled = (root: Node): boolean => {
    const parent = root.getParent();

    return Node.isCallExpression(parent) && isSameNode(parent.getExpression(), root);
};

/**
 * What `name` stands for where `scope` binds it: a variable's initializer or, when `root` calls it, the values the
 * helper returns. `undefined` when `scope` does not bind `name`.
 */
const boundValues = (scope: Node, name: string, root: Node): (Node | undefined)[] | undefined => {
    if (!Node.isBlock(scope) && !Node.isSourceFile(scope)) {
        return undefined;
    }

    const declaration = scope
        .getVariableStatements()
        .flatMap((statement) => statement.getDeclarations())
        .find((candidate) => candidate.getName() === name);

    if (declaration !== undefined) {
        const initializer = declaration.getInitializer();

        return isCalled(root) && (Node.isArrowFunction(initializer) || Node.isFunctionExpression(initializer)) ? returnedValues(initializer) : [initializer];
    }

    const helper = isCalled(root) ? scope.getFunction(name) : undefined;

    return helper === undefined ? undefined : returnedValues(helper);
};

/**
 * True when `receiver` denotes the app builder by name: a chain rooted at
 * `defineApp()`, a local variable initialised from one, a call of a local
 * helper whose every return is one, or the parameter of an `app` hook. Typed builders are matched at the call by {@link isAppBuilderType}.
 *
 * The root identifier is resolved the way the language resolves it: the
 * innermost enclosing scope that binds its name decides. A same-named object in
 * a sibling or nested scope is therefore never the builder, which the earlier
 * whole-file name lookup got wrong. A name bound nowhere in the file is not
 * matched here.
 */
const isAppBuilderReceiver = (sourceFile: SourceFile, receiver: Node | undefined, seen: Set<string> = new Set()): boolean => {
    const root = chainRootOf(receiver);

    if (root === undefined || !Node.isIdentifier(root)) {
        return false;
    }

    if (isAppFactory(root)) {
        return true;
    }

    const name = root.getText();

    for (const scope of root.getAncestors()) {
        if (Node.isParametered(scope) && scope.getParameters().some((parameter) => parameter.getName() === name)) {
            return isAppHookFunction(scope);
        }

        const values = boundValues(scope, name, root);

        if (values !== undefined) {
            // By binding, not spelling: a helper's own `builder` is not the outer `builder` that calls it.
            const binding = `${String(scope.getStart())}:${name}`;

            if (seen.has(binding)) {
                return false;
            }

            seen.add(binding);

            // A copy per value: two returns of the same builder variable are not a cycle.
            return values.length > 0 && values.every((value) => isAppBuilderReceiver(sourceFile, value, new Set(seen)));
        }
    }

    return false;
};

/** True when `call` is `<app builder>.<method>(…)`. A bare call of that name, or a method on any other object, is not. */
const isAppBuilderCall = (sourceFile: SourceFile, call: CallExpression, method: string): boolean => {
    const access = memberAccessOf(call.getExpression());

    return access?.member === method && (isAppBuilderReceiver(sourceFile, access.object) || isAppBuilderType(access.object));
};

const isDeliveryAuthorizationCall = (sourceFile: SourceFile, call: CallExpression): boolean => isAppBuilderCall(sourceFile, call, "deliveryAuthorization");

/** True for `<app builder>.scheduler({ instanceName, … })`. The member is checked first, because resolving a receiver walks declarations. */
const isSchedulerInstancesCall = (sourceFile: SourceFile, call: CallExpression): boolean =>
    memberAccessOf(call.getExpression())?.member === "scheduler" &&
    call.getArguments().some((argument) => declaresKey(resolveObjectLiteral(sourceFile, argument), INSTANCE_NAME_KEY)) &&
    isAppBuilderCall(sourceFile, call, "scheduler");

/** The option keys that make each signal call a declaration. */
const SIGNAL_CALLS: ReadonlyMap<string, { keys: ReadonlySet<string>; signal: Exclude<keyof PlatformCodeSignals, "secrets"> }> = new Map([
    ["defineContainer", { keys: EGRESS_POLICY_KEYS, signal: "containerEgressPolicy" }],
    // `defineStep(name, { handler, rollback })` — the compensation
    // `@lunora/workflow` forwards to the host's `step.do`.
    // A hand-written worker hands `createShardDO` the thunk the builder's `.browser(...)` would otherwise emit.
    ["createShardDO", { keys: BROWSER_KEY, signal: "browserConfigured" }],
    ["defineStep", { keys: ROLLBACK_KEY, signal: "workflowRollback" }],
    ["stream", { keys: DURABLE_KEY, signal: "durableStreams" }],
] as const);

/**
 * The signal `call` declares, if any. The callee name is checked first:
 * resolving an argument walks the file's declarations, so doing that for every
 * call made discovery quadratic in file size.
 */
const callSignal = (sourceFile: SourceFile, call: CallExpression): keyof PlatformCodeSignals | undefined => {
    const match = SIGNAL_CALLS.get(calleeName(call));

    if (match === undefined) {
        return undefined;
    }

    return call.getArguments().some((argument) => declaresKey(resolveObjectLiteral(sourceFile, argument), match.keys)) ? match.signal : undefined;
};

/** The signal a call declares by name, or by receiver for the app builder's `.deliveryAuthorization(...)` and `.browser(...)`. */
const declarationSignal = (sourceFile: SourceFile, call: CallExpression): keyof PlatformCodeSignals | undefined => {
    const name = calleeName(call);

    // By the member, not the callee text: `defineApp()["browser"](…)` has the whole element access as its text.
    if (memberAccessOf(call.getExpression())?.member === "browser") {
        // Name check first: resolving the receiver walks declarations, which is quadratic over every call in a large file.
        return isAppBuilderCall(sourceFile, call, "browser") ? "browserConfigured" : undefined;
    }

    if (isSchedulerInstancesCall(sourceFile, call)) {
        return "schedulerInstances";
    }

    return DECLARATION_SIGNALS[name] ?? (isDeliveryAuthorizationCall(sourceFile, call) ? "deliveryAuthorization" : undefined);
};

/** The local names a file's imports bind: `import a, { b as c } from …` and `import * as d from …`. */
const importedNames = (file: SourceFile): Set<string> =>
    new Set(
        file
            .getImportDeclarations()
            .flatMap((declaration) => [
                declaration.getDefaultImport(),
                declaration.getNamespaceImport(),
                ...declaration.getNamedImports().map((specifier) => specifier.getAliasNode() ?? specifier.getNameNode()),
            ])
            .flatMap((node) => (node === undefined ? [] : [node.getText()])),
    );

/**
 * True when the config's top-level `app` hook is imported (`app: configureApp`, `{ app }`), so the builder calls it
 * makes sit in a module this scan does not read. Nothing can be said about them, so they must not read as absent.
 * Only the default-exported config object counts: an `app` key nested in another setting is not the hook.
 */
const isAppHookImported = (configFile: SourceFile): boolean => {
    if (!PROJECT_CONFIG_FILENAMES.includes(configFile.getBaseName())) {
        return false;
    }

    // By runtime key, so a quoted `"app"` or `["app"]` is the hook too: `getProperty` compares source text. The last
    // one wins, as it does at runtime when a key repeats.
    const hook = defaultExportObject(configFile)
        ?.getProperties()
        .findLast(
            (property) => (Node.isPropertyAssignment(property) || Node.isShorthandPropertyAssignment(property)) && propertyKeyName(property) === APP_HOOK_KEY,
        );
    const imported = importedNames(configFile);

    if (Node.isShorthandPropertyAssignment(hook)) {
        return imported.has(APP_HOOK_KEY);
    }

    return Node.isPropertyAssignment(hook) && imported.has(chainRootOf(hook.getInitializer())?.getText() ?? "");
};

/**
 * The `app` hook lives in `lunora.config.*` at the project root, and a worker entry may sit outside `lunora/`
 * too, so the source walk never reaches either. Only the builder calls are read here: the name-only declarations
 * are a `lunora/` concern.
 */
const readOutsideFileSignals = (
    project: Project,
    outsideFile: string,
): Pick<PlatformCodeSignals, "browserConfigured" | "deliveryAuthorization" | "schedulerInstances"> => {
    // Syntax only, in a throwaway Project: a file added to the shared Project after it is built
    // throws the program and its type checker away, and the next refresh would drop it again.
    const configFile =
        project.getSourceFile(outsideFile) ??
        new Project({
            compilerOptions: { allowJs: true },
            skipFileDependencyResolution: true,
            skipLoadingLibFiles: true,
            useInMemoryFileSystem: true,
        }).createSourceFile(outsideFile, readFileSync(outsideFile, "utf8"), { overwrite: true });
    const configCalls = configFile.getDescendantsOfKind(SyntaxKind.CallExpression);

    return {
        browserConfigured:
            isAppHookImported(configFile) ||
            configCalls.some((call) => isAppBuilderCall(configFile, call, "browser") || callSignal(configFile, call) === "browserConfigured"),
        deliveryAuthorization: configCalls.some((call) => isDeliveryAuthorizationCall(configFile, call)),
        schedulerInstances: configCalls.some((call) => isSchedulerInstancesCall(configFile, call)),
    };
};

/**
 * Discover the AST-only platform signals in one pass over the `lunora/`
 * source set, plus the project's `lunora.config.*` for the app hook.
 *
 * `durableStreams` matches any `stream(...)` call — the bare `stream({ … })`
 * form and the builder terminal `.stream(handler, { durable: true })` alike —
 * with a `durable` key in one of its options objects, written inline or
 * {@link resolveObjectLiteral | hoisted into a variable}. Deliberately
 * syntactic: `durable` is not carried in any IR (the emitted registry reads it
 * off the user's own registration object at runtime), so there is nothing else
 * to key on.
 *
 * `workflowRollback` and `containerEgressPolicy` follow the same rule for
 * `defineStep(name, { rollback })` and `defineContainer({ allowedHosts |
 * deniedHosts | interceptHttps })`: neither option reaches an IR (the step and
 * container definitions are read at runtime), and a host that lacks the
 * feature does not run the declaration without it — it fails — so a missed
 * declaration is worse than an over-reported one.
 */
const discoverPlatformSignals = (project: Project, lunoraDirectory: string, projectConfigFile?: string, workerEntry?: string): PlatformCodeSignals => {
    const signals: PlatformCodeSignals = {
        browserConfigured: false,
        containerEgressPolicy: false,
        deliveryAuthorization: false,
        durableStreams: false,
        liveContext: false,
        liveStreams: false,
        schedulerInstances: false,
        secrets: false,
        socketRoutes: false,
        typedWebSockets: false,
        workflowRollback: false,
    };

    for (const filePath of listLunoraSourceFiles(lunoraDirectory)) {
        const sourceFile = project.getSourceFile(filePath) ?? project.addSourceFileAtPath(filePath);

        if (!signals.secrets || !signals.liveContext) {
            // The sibling walk `discoverFeatureUsage` uses for the same job, not
            // a third copy of it: it resolves the handler's context by binding,
            // so `{ ctx: context }` and `{ ctx: { secrets } }` count as much as
            // `ctx.secrets`. Reads spelled any other way used to slip past this
            // gate into exactly the surface-that-throws-on-first-use the
            // `secrets` rating exists to refuse. `ctx.live` gets the same treatment.
            const contextReads = contextPropertiesRead(sourceFile);

            signals.secrets = signals.secrets || contextReads.has("secrets");
            signals.liveContext = signals.liveContext || contextReads.has("live");
        }

        const calls = descendantsOfKind(sourceFile, SyntaxKind.CallExpression);

        for (const call of calls) {
            const signal = callSignal(sourceFile, call) ?? declarationSignal(sourceFile, call);

            if (signal !== undefined) {
                signals[signal] = true;
            }
        }

        // A stream imported under another name (`import { defineLiveStream as stream }`) has no tell in the callee's text, and
        // discovery reads it by import, so the gate must too or a declared stream would slip past the platform verdict.
        signals.liveStreams =
            signals.liveStreams ||
            (sourceFile.getFullText().includes("defineLiveStream") && calls.some((call) => callsServerFactory(call, "defineLiveStream")));

        if (Object.values(signals).every(Boolean)) {
            break;
        }
    }

    // A route is a typed WebSocket too: the capability gate keys on `typedWebSockets`, which rooms also set.
    signals.typedWebSockets = signals.typedWebSockets || signals.socketRoutes;

    for (const outsideFile of new Set([projectConfigFile, workerEntry])) {
        if (
            outsideFile === undefined ||
            !existsSync(outsideFile) ||
            (signals.deliveryAuthorization && signals.browserConfigured && signals.schedulerInstances)
        ) {
            continue;
        }

        const fromFile = readOutsideFileSignals(project, outsideFile);

        signals.browserConfigured = signals.browserConfigured || fromFile.browserConfigured;
        signals.deliveryAuthorization = signals.deliveryAuthorization || fromFile.deliveryAuthorization;
        signals.schedulerInstances = signals.schedulerInstances || fromFile.schedulerInstances;
    }

    return signals;
};

export type { PlatformCodeSignals };
export { discoverPlatformSignals, isAppBuilderReceiver, isAppBuilderType };
