import { dirname, relative, sep } from "node:path";

import type { Finding } from "@lunora/advisor";
import type { ExportDeclaration, ExportedDeclarations, Project, SourceFile, Type, VariableDeclaration } from "ts-morph";
import { Node } from "ts-morph";

import { compareCodeUnits } from "../../../../shared/compare-code-units";
import { isBindingName } from "../reserved-words";
import { listLunoraSourceFiles, lunoraRelativePath, unwrapExpression } from "./ast";
import { exportedVariableDeclarationsOf, exportNamesOfDeclaration, isAddressableExportName } from "./attribution";

/**
 * Every type a `lunora/` registration terminates in, mapped to the call that
 * produces it. A binding whose TYPE is one of these is a registration no matter
 * how the value was produced — which is the whole point: the syntactic scan can
 * be fooled by a factory, a resolved type cannot.
 *
 * Every kind here is discovered the same way and drops the same way: each
 * discoverer walks exported variable declarations and `continue`s past anything
 * whose initializer is not literally its own `define*` call, so a factory, an
 * alias, or a separate `export { … }` is skipped in silence
 * (`mutators.ts:153`, `shapes.ts:146`, `workflows.ts:208`, `queues.ts:131`,
 * `agents.ts:144`, `containers.ts:281`, `migrations.ts:132`). #651 reported it
 * for procedures; it was never only procedures.
 *
 * A row may be added ONLY once the kind's identity reaches
 * {@link Registrations}, or every healthy export of it is reported as dropped.
 * That is why crons are absent: `CronJobIR` records a per-job `name` and no
 * exporting binding, so there is nothing to match a `cronJobs()` export
 * against. Deliberately absent too: `RegisteredFunction` (the base interface,
 * never a terminal on its own), `RegisteredDataMigration` and
 * `RegisteredLunoraFunction` (codegen's own emit metadata, not user
 * registrations), and `@lunora/mcp`'s internal `RegisteredTool`.
 *
 * The call is stored whole rather than assembled from a kind because the halves
 * do not always match: `.stream()` hangs off the QUERY builder
 * (`QueryBuilder.stream`), so a dropped stream needs `query.….stream(handler)`.
 * Assembling `${kind}.input(…).${kind}(…)` printed `query.….query(…)` for every
 * kind, which handed an action author a query to paste.
 */
const REGISTRATION_BY_TYPE_NAME = new Map<string, { call: string; file?: string; note?: string; security?: true }>([
    ["AgentDefinition", { call: "defineAgent({ … })", file: "agents" }],
    ["ContainerDefinition", { call: "defineContainer({ … })", file: "containers" }],
    ["QueueDefinition", { call: "defineQueue({ … })", file: "queues", note: "A dropped queue has no caller to fail — its consumer is simply never wired." }],
    ["RegisteredAction", { call: "action.input({ … }).action(handler)" }],
    ["RegisteredInternalAction", { call: "internalAction.input({ … }).action(handler)" }],
    ["RegisteredInternalMutation", { call: "internalMutation.input({ … }).mutation(handler)" }],
    ["RegisteredInternalQuery", { call: "internalQuery.input({ … }).query(handler)" }],
    ["RegisteredInternalStream", { call: "internalQuery.input({ … }).stream(handler)" }],
    [
        "RegisteredLifecycleHook",
        {
            call: "onConnect(handler)",
            note: "Substitute the hook you called: `onConnect`, `onDisconnect` or `onShardInit`. A dropped hook has no caller to fail — it silently never fires.",
        },
    ],
    [
        "RegisteredListener",
        { call: "defineListener(events.<name>, { handler })", note: "A dropped listener has no caller to fail — emits of its event silently never reach it." },
    ],
    ["RegisteredMigration", { call: "defineMigration({ … })", note: "A dropped migration never runs, so `lunora migrate up` reports nothing to do." }],
    ["RegisteredMutation", { call: "mutation.input({ … }).mutation(handler)" }],
    ["RegisteredMutator", { call: "defineMutator({ … })", file: "mutators" }],
    ["RegisteredQuery", { call: "query.input({ … }).query(handler)" }],
    ["RegisteredReactor", { call: "onQueryChange(select, handler)", note: "A dropped reactor has no caller to fail — it silently never runs." }],
    [
        "RegisteredRoom",
        {
            call: "defineRoom({ … })",
            note: "A dropped room has no caller to fail — its whisper topic is never wired to a handler, so joins, messages and broadcasts are silently ignored.",
        },
    ],
    ["RegisteredShape", { call: "defineShape({ … })", file: "shapes" }],
    ["RegisteredStream", { call: "query.input({ … }).stream(handler)" }],
    [
        "RegisteredWebSocket",
        {
            call: "defineWebSocket({ … })",
            note: "A dropped socket route has no caller to fail — its path is never recognised as an upgrade route, so connections fall through to the app router and the handler never runs.",
        },
    ],
    [
        "RegisteredWhisperAuthorizer",
        {
            call: "onWhisper(handler)",
            // The one entry here whose silent failure is a SECURITY failure rather
            // than a dead feature: an undiscovered authorizer leaves the manifest
            // empty, and an empty manifest means allow-all.
            note: "A dropped authorizer has no caller to fail — the whisper topics it was meant to gate silently stay open to every socket on the shard.",
            // Fails open, so its finding is an ERROR that blocks `vite build` and deploy rather than a warning.
            security: true,
        },
    ],
    [
        "SubscriptionDefinition",
        {
            call: "defineSubscription(topic, { … })",
            file: "queues",
            note: "A dropped subscription is never published to — its topic's messages simply never reach it.",
        },
    ],
    ["WorkflowDefinition", { call: "defineWorkflow({ … })", file: "workflows" }],
]);

/**
 * The identities of everything discovery DID register, which is what a dropped
 * export is diffed against.
 *
 * Two sets because the IRs disagree about what they record: procedures,
 * mutators, shapes and migrations carry a `filePath`, so they key precisely.
 * Workflows, queues, agents and containers record only an `exportName` (their
 * `name` is the addressable identity, not a file), so they key on the bare name
 * — which can only ever hide a dropped export that shares a name with a
 * registered one, never invent one.
 */
type Registrations = {
    byName: ReadonlySet<string>;
    byPath: ReadonlySet<string>;
};

/** Whether discovery already registered this export under either keying. */
const isRegistered = ({ byName, byPath }: Registrations, relativePath: string, exportName: string): boolean =>
    byPath.has(`${relativePath}:${exportName}`) || byName.has(exportName);

/** A binding the type checker says is a registered procedure. */
type Registration = { call: string; file?: string; note?: string; security?: true; typeName: string };

/** A registered procedure used to probe whether the checker resolves anything at all. */
type Witness = { declaration: VariableDeclaration; exportName: string; relativePath: string };

/**
 * Whether the checker resolved this type at all.
 *
 * An unresolvable type is `any` — `@lunora/server` not installed, no usable
 * tsconfig, unbuilt project references. That is the one state in which nothing
 * this pass reports means anything, so it is checked rather than assumed away;
 * see {@link typeCheckUnavailable}.
 */
const resolves = (type: Type): boolean => !type.isAny();

/**
 * The registered type `type` is, or `undefined`. An interface that extends one is one too
 * (`interface Gate extends RegisteredWhisperAuthorizer {}`): its own name hides the base, and the
 * value is still the registration at runtime.
 */
const registeredTypeName = (type: Type, seen: Set<Type> = new Set()): string | undefined => {
    if (seen.has(type)) {
        return undefined;
    }

    seen.add(type);

    const name = type.getAliasSymbol()?.getName() ?? type.getSymbol()?.getName();

    if (name !== undefined && REGISTRATION_BY_TYPE_NAME.has(name)) {
        return name;
    }

    for (const base of type.isInterface() ? type.getBaseTypes() : []) {
        const found = registeredTypeName(base, seen);

        if (found !== undefined) {
            return found;
        }
    }

    return undefined;
};

/**
 * The registration of a binding, or `undefined` when it is not one.
 *
 * Resolves through the alias symbol first so a re-exported or locally aliased
 * `RegisteredQuery` still matches.
 *
 * Unresolved types are rejected before the name is read, and that order is the
 * whole point: TypeScript keeps the alias symbol of an unresolved annotation,
 * so `const x: RegisteredQuery<…> = …` in a project with no `@lunora/server`
 * still answers `"RegisteredQuery"` off an `any`. Matching that would be a
 * string comparison against the text the author typed — which a factory fools
 * exactly as easily as the syntactic scan does, and which any unrelated type
 * that happens to be called `RegisteredQuery` trips.
 */
const registrationOf = (node: Node): Registration | undefined => {
    const type = node.getType();

    if (!resolves(type)) {
        return undefined;
    }

    const typeName = registeredTypeName(type);
    const registration = typeName === undefined ? undefined : REGISTRATION_BY_TYPE_NAME.get(typeName);

    return registration === undefined || typeName === undefined ? undefined : { ...registration, typeName };
};

/**
 * Whether this declaration is worth type-checking.
 *
 * `getType()` runs the checker, which is far more expensive than the rest of
 * codegen's syntactic passes, so it is spent only on the shapes that can
 * actually hide a registration: a call the scan did not recognise
 * (`export const x = makeQuery(...)`) or an identifier aliasing one
 * (`export const x = y`). Literals, arrow functions, objects and arrays are
 * skipped without touching the checker.
 */
const mayHideRegistration = (declaration: VariableDeclaration): boolean => {
    const initializer = unwrapExpression(declaration.getInitializer());

    return Node.isCallExpression(initializer) || Node.isIdentifier(initializer) || Node.isPropertyAccessExpression(initializer);
};

/** Why codegen could not see this one, and what to write instead. */
type MissedRegistration = { cause: string; remediation: string };

const INDIRECT_INITIALIZER: MissedRegistration = {
    cause: "codegen recognises a registration only when the initializer is the registering call itself, and this one comes from a factory or an alias",
    remediation: "A factory that returns a registration cannot be read statically — inline it, or export what the factory builds.",
};

/**
 * `defineShape` and friends are read from ONE module each — `lunora/shapes.ts`,
 * `lunora/mutators.ts`, `lunora/workflows.ts`, `lunora/queues.ts`,
 * `lunora/agents.ts`, `lunora/containers.ts` — so the same call in any other
 * file is skipped no matter how directly it is assigned. Reporting the
 * indirection cause here would send the reader to inline a factory that is not
 * the problem, and they would still get nothing.
 */
const wrongFile = (file: string): MissedRegistration => {
    return {
        cause: `codegen reads this kind of registration only from \`lunora/${file}.ts\`, and this is a different module`,
        remediation: `Move it into \`lunora/${file}.ts\` — the declaration itself is fine.`,
    };
};

/**
 * `export { run as "kebab-name" }`: a string-literal export name that is not an
 * identifier. The generated `api.ts` and dispatch table read every registration
 * off the module namespace as `<module>.<name>`, which cannot spell it, so
 * discovery does not register it.
 */
const STRING_EXPORT_NAME: MissedRegistration = {
    cause: "it is exported only under a string name that is not an identifier, which the generated `api.ts` and dispatch table cannot address as `<module>.<name>`",
    remediation: "Export it under an identifier name as well (or instead).",
};

/**
 * The kinds whose name the generated code imports or declares as a binding,
 * or derives a class / binding / deployed name from — so `default` or a
 * reserved word cannot be their name.
 */
const BINDING_NAMED_KINDS = new Set<string>([
    "AgentDefinition",
    "ContainerDefinition",
    "QueueDefinition",
    "RegisteredShape",
    "SubscriptionDefinition",
    "WorkflowDefinition",
]);

/** `export default worker` (or only `export { worker as delete }`) for a kind whose name becomes a class or binding. */
const BINDING_EXPORT_NAME: MissedRegistration = {
    cause: "it is exported only as `default` or under a reserved word, and this kind's name becomes an import binding and a generated class / binding name, where that is a syntax error",
    remediation: "Export it under a plain identifier: `export const <name> = …` (an extra `export default <name>` is fine).",
};

/**
 * `export { gate } from "../src/auth/whisper"` (or an import exported again): discovery reads
 * only declarations made in a `lunora/` file, so a registration that lives elsewhere is never
 * seen, however directly it was assigned where it lives.
 */
const reExportedFrom = (file: string): MissedRegistration => {
    return {
        cause: `it is re-exported from \`${file}\`, and codegen registers only what is declared in a file under \`lunora/\``,
        remediation: "Define it in a file under `lunora/`, or assign it there as shown — a re-export is never followed.",
    };
};

/** Why an exported binding that IS a registration by type was not registered, read off how it is exported. */
const missedCauseOf = (declaration: VariableDeclaration, names: ReadonlyArray<string>, registration: Registration): MissedRegistration => {
    if (!names.some((name) => isAddressableExportName(name))) {
        return STRING_EXPORT_NAME;
    }

    const hasKeyword = declaration.getVariableStatement()?.hasExportKeyword() === true;

    if (BINDING_NAMED_KINDS.has(registration.typeName) && !hasKeyword && !names.some((name) => isBindingName(name))) {
        return BINDING_EXPORT_NAME;
    }

    return INDIRECT_INITIALIZER;
};

const findingFor = (relativePath: string, exportName: string, registration: Registration, line: number, indirection: MissedRegistration): Finding => {
    const { call, file, note, security, typeName } = registration;
    // The wrong module beats every other cause: nothing about how the value was
    // produced matters while codegen is not reading this file for this kind —
    // and telling someone to assign a registration they already assigned
    // directly is how a diagnostic loses trust.
    const misplacedIn = file !== undefined && relativePath !== file ? file : undefined;
    const missed = misplacedIn === undefined ? indirection : wrongFile(misplacedIn);
    const suffix = note === undefined ? missed.remediation : `${note} ${missed.remediation}`;
    // `default` and a string-literal export name are not binding names, so they cannot head a declaration.
    const declaredName = isBindingName(exportName) ? exportName : "<name>";

    return {
        cacheKey: `procedure_not_registered:${relativePath}:${exportName}`,
        categories: ["SCHEMA"],
        description:
            "Codegen registers an export only when its initializer is literally the registering call and the module exports it under an identifier name — by the `export` keyword, a local `export { … }`, or `export default`. Written any other way it exists at runtime but never reaches the generated output — `_generated/api.ts` for a procedure, the lifecycle manifest for a hook or reactor — so a caller cannot address it and a hook never fires.",
        detail: `\`${exportName}\` in \`${relativePath}\` (line ${line.toString()}) has type \`${typeName}\` but was not registered — ${missed.cause}.`,
        facing: "INTERNAL",
        level: security === true ? "ERROR" : "WARN",
        // `file` is the identity `advisor.accept` matches an ERROR on, in the `lunora/<path>.ts` form every static lint emits.
        metadata: { exportName, file: `lunora/${relativePath}.ts`, filePath: relativePath, line, typeName },
        name: "procedure_not_registered",
        remediation: misplacedIn === undefined ? `Assign the registration directly: \`export const ${declaredName} = ${call};\`. ${suffix}` : suffix,
        title: "Procedure exists at runtime but is missing from the generated API",
    };
};

/**
 * Report exported bindings that ARE procedures by type but never made it into
 * `api.ts`.
 *
 * Three separate investigations traced back to the same
 * defect. `export default someProcedure` (now registered), `export const x =
 * factory(...)`, and `defineWorkflow(config)` all produced a function that
 * exists at runtime and is absent from the generated API — with codegen exiting
 * 0 and saying nothing. Each time the error surfaced somewhere else entirely
 * ("Property 'x' does not exist"), often in another package, and read as "you
 * named something wrong" rather than "your function was dropped".
 *
 * This is a type-level check rather than a syntactic one, so it cannot be
 * fooled by the very indirection that causes the bug.
 */
const namedExportFindings = (source: SourceFile, relativePath: string, registrations: Registrations): Finding[] => {
    const findings: Finding[] = [];

    for (const declaration of exportedVariableDeclarationsOf(source)) {
        const names = Node.isIdentifier(declaration.getNameNode()) ? exportNamesOfDeclaration(declaration) : [declaration.getName()];
        // Registered under ANY of its names, it is reachable: a registration kind keeps one name on purpose.
        const isReachable = names.some((name) => isRegistered(registrations, relativePath, name));
        const registration = isReachable || !mayHideRegistration(declaration) ? undefined : registrationOf(declaration);
        const [shown = declaration.getName()] = names;

        if (registration !== undefined) {
            findings.push(findingFor(relativePath, shown, registration, declaration.getStartLineNumber(), missedCauseOf(declaration, names, registration)));
        }
    }

    return findings;
};

/**
 * `export default buildProcedure()` registers only when the initializer is a
 * readable builder chain, so an unresolvable factory behind a default export is
 * dropped exactly like a named one — and would otherwise be the single shape
 * this check could not see.
 */
const defaultExportFindings = (source: SourceFile, relativePath: string, registrations: Registrations): Finding[] => {
    if (isRegistered(registrations, relativePath, "default")) {
        return [];
    }

    const findings: Finding[] = [];

    // `export default run` names a local binding, which `namedExportFindings` covers.
    for (const assignment of source.getExportAssignments().filter((entry) => !entry.isExportEquals() && !Node.isIdentifier(entry.getExpression()))) {
        const registration = registrationOf(assignment.getExpression());

        if (registration !== undefined) {
            findings.push(findingFor(relativePath, "default", registration, assignment.getStartLineNumber(), INDIRECT_INITIALIZER));
        }
    }

    return findings;
};

/**
 * A module's export map, computed once per module per pass: `getExportedDeclarations()` rebuilds the
 * whole map on every call, and the re-export check asks it once per exported name, which made a wide
 * barrel quadratic. Scoped to one pass because a reused Project is refreshed between runs.
 */
type ExportsOf = (source: SourceFile) => ReadonlyMap<string, ExportedDeclarations[]>;

const memoizedExportsOf = (): ExportsOf => {
    const memo = new Map<SourceFile, ReadonlyMap<string, ExportedDeclarations[]>>();

    return (source) => {
        let exports = memo.get(source);

        if (exports === undefined) {
            exports = source.getExportedDeclarations();
            memo.set(source, exports);
        }

        return exports;
    };
};

/** The value an export specifier's name node spells: `kebab-name` for `"kebab-name"`. */
const exportNameText = (node: Node): string => (Node.isStringLiteral(node) ? node.getLiteralValue() : node.getText());

/** `export * from "…"`: `export * as ns from "…"` exports only the namespace binding, not its members. */
const isPlainStarExport = (statement: ExportDeclaration): boolean => statement.isNamespaceExport() && statement.getNamespaceExport() === undefined;

/** The line of the statement that exports `exportName` from `source`: its specifier, else an `export *` or `export default`. */
const exportSiteLine = (source: SourceFile, exportName: string, exportsOf: ExportsOf): number => {
    for (const statement of source.getExportDeclarations()) {
        const named = statement.getNamedExports();

        if (named.some((specifier) => exportNameText(specifier.getAliasNode() ?? specifier.getNameNode()) === exportName)) {
            return statement.getStartLineNumber();
        }
    }

    if (exportName === "default") {
        return source.getExportAssignments()[0]?.getStartLineNumber() ?? 1;
    }

    // The `export *` whose module supplies the name, not merely the first one.
    const stars = source.getExportDeclarations().filter((statement) => isPlainStarExport(statement));
    const supplier =
        stars.find((statement) => {
            const target = statement.getModuleSpecifierSourceFile();

            return target !== undefined && exportsOf(target).has(exportName);
        }) ?? stars[0];

    return supplier?.getStartLineNumber() ?? 1;
};

/** Whether the local binding `name` in `source` comes from an `import type` / `import { type … }`. */
const isTypeOnlyImport = (source: SourceFile, name: string): boolean =>
    source
        .getImportDeclarations()
        .some(
            (statement) =>
                (statement.isTypeOnly() && statement.getDefaultImport()?.getText() === name) ||
                statement
                    .getNamedImports()
                    .some(
                        (specifier) =>
                            (specifier.getAliasNode() ?? specifier.getNameNode()).getText() === name && (statement.isTypeOnly() || specifier.isTypeOnly()),
                    ),
        );

/** A declaration in the module itself shadows every `export *`; anything but a type ships a value. */
const localValueSites = (source: SourceFile, exportName: string, exportsOf: ExportsOf): boolean[] =>
    (exportsOf(source).get(exportName) ?? [])
        .filter(
            (declaration) => declaration.getSourceFile() === source && !Node.isInterfaceDeclaration(declaration) && !Node.isTypeAliasDeclaration(declaration),
        )
        .map(() => false);

/** One entry per `export { … }` naming `exportName`: whether that statement exports only the type. */
const namedExportSites = (source: SourceFile, exportName: string): boolean[] =>
    source.getExportDeclarations().flatMap((statement) =>
        statement
            .getNamedExports()
            .filter((specifier) => exportNameText(specifier.getAliasNode() ?? specifier.getNameNode()) === exportName)
            .map(
                (specifier) =>
                    statement.isTypeOnly() ||
                    specifier.isTypeOnly() ||
                    (!statement.hasModuleSpecifier() && isTypeOnlyImport(source, exportNameText(specifier.getNameNode()))),
            ),
    );

/**
 * Whether every statement that exports `exportName` from `source` exports only its type. The
 * checker resolves `export type { gate }` to the same declaration a value export does, yet no
 * value leaves the module, so there is no registration to drop.
 *
 * Fails closed: a module with no site that settles the question counts as exporting a value.
 */
const isTypeOnlyExport = (source: SourceFile, exportName: string, exportsOf: ExportsOf, visiting: Set<SourceFile> = new Set()): boolean => {
    visiting.add(source);

    const sites = [...localValueSites(source, exportName, exportsOf), ...namedExportSites(source, exportName)];

    // An `export *` counts even beside a named site: TypeScript lets `export type { gate }` shadow
    // it, but the type export is erased and the star still ships the value at runtime. It ships a
    // value only if its module does: `export type *`, or a star over a barrel that itself only
    // `export type`s the name, carries none. A star never carries `default`. A module already on
    // the path is no evidence either way, so it adds no site; one with nothing else left fails closed.
    if (exportName !== "default") {
        for (const statement of source.getExportDeclarations()) {
            const target = isPlainStarExport(statement) ? statement.getModuleSpecifierSourceFile() : undefined;

            if (target !== undefined && !visiting.has(target) && exportsOf(target).has(exportName)) {
                sites.push(statement.isTypeOnly() || isTypeOnlyExport(target, exportName, exportsOf, visiting));
            }
        }
    }

    visiting.delete(source);

    return sites.length > 0 && sites.every(Boolean);
};

/**
 * Codegen's own output under `lunora/_generated/`, judged on the path relative to `lunora/` so a
 * checkout under some other `_generated` directory, or app code in `src/_generated/`, is still read.
 */
const isGeneratedOutput = (lunoraDirectory: string, path: string): boolean => relative(lunoraDirectory, path).split(sep)[0] === "_generated";

/**
 * Registrations a `lunora/` file exports but does not declare: `export { gate } from "…"`,
 * `import { gate } from "…"; export { gate }`, `export * from "…"`. Every walk above reads the
 * file's own declarations, so these were invisible to this check as well as to discovery — and
 * for a whisper authorizer that silence leaves its topics open.
 *
 * A declaration in another discovered `lunora/` file is that file's own pass's business: it is
 * registered there or reported there, so the aggregating re-export is skipped. Codegen's
 * `_generated/` output is skipped too: it holds Durable Object classes, not registrations.
 */
const reExportFindings = (
    source: SourceFile,
    relativePath: string,
    registrations: Registrations,
    walked: ReadonlySet<SourceFile>,
    lunoraDirectory: string,
    exportsOf: ExportsOf,
): Finding[] => {
    const findings: Finding[] = [];

    for (const [exportName, declarations] of exportsOf(source)) {
        // `export default onWhisper(…)` resolves to the exported expression, not a declaration.
        const declaration = declarations.find(
            (candidate) => Node.isVariableDeclaration(candidate) || Node.isBindingElement(candidate) || Node.isExportAssignment(candidate.getParent()),
        );
        const home = declaration?.getSourceFile();

        if (
            declaration === undefined ||
            home === undefined ||
            home === source ||
            walked.has(home) ||
            isGeneratedOutput(lunoraDirectory, home.getFilePath()) ||
            isTypeOnlyExport(source, exportName, exportsOf)
        ) {
            continue;
        }

        const registration = registrationOf(declaration);

        // A bare-name registration (a queue, workflow, agent or container elsewhere) says nothing
        // about this binding; for a check that fails open only an exact path may vouch for it.
        const registered =
            registration?.security === true ? registrations.byPath.has(`${relativePath}:${exportName}`) : isRegistered(registrations, relativePath, exportName);

        if (registration !== undefined && !registered) {
            findings.push(
                findingFor(
                    relativePath,
                    exportName,
                    registration,
                    exportSiteLine(source, exportName, exportsOf),
                    reExportedFrom(relative(dirname(lunoraDirectory), home.getFilePath())),
                ),
            );
        }
    }

    return findings;
};

const fileFindings = (
    source: SourceFile,
    relativePath: string,
    registrations: Registrations,
    walked: ReadonlySet<SourceFile>,
    lunoraDirectory: string,
    exportsOf: ExportsOf,
): Finding[] => [
    ...namedExportFindings(source, relativePath, registrations),
    ...defaultExportFindings(source, relativePath, registrations),
    ...reExportFindings(source, relativePath, registrations, walked, lunoraDirectory, exportsOf),
];

/**
 * The registered exports the checker can be probed against.
 *
 * Deliberately the inverse of the `registered.has(...)` skip in
 * {@link namedExportFindings}: one walk selects the exports this pass reports
 * on, this one selects the exports it can trust, and they must keep keying
 * identically.
 *
 * Only a declaration initialized by a builder TERMINAL counts — a call on a
 * property access, `query.….query(handler)`. Discovery also registers the bare
 * factory form `query({ args, handler })`, but the generated `query` is a
 * non-callable builder object, so that call's type is `any` in a perfectly
 * well-installed project; taking it as a witness reported the toolchain as
 * blind when the truth was that the call itself is broken.
 *
 * Variable statements only. A project whose registrations are ALL `export
 * default` (or arrive via mutators, http routes, or the bare factory form)
 * yields no witness and gets no verdict — which errs toward saying nothing
 * rather than toward a warning nobody can act on.
 */
const registeredDeclarations = (source: SourceFile, relativePath: string, registrations: Registrations): Witness[] =>
    source
        .getVariableStatements()
        .flatMap((entry) => entry.getDeclarations())
        .filter((declaration) => Node.isIdentifier(declaration.getNameNode()))
        .filter((declaration) => exportNamesOfDeclaration(declaration).some((name) => isRegistered(registrations, relativePath, name)))
        .filter((declaration) => {
            const initializer = declaration.getInitializer();

            return initializer !== undefined && Node.isCallExpression(initializer) && Node.isPropertyAccessExpression(initializer.getExpression());
        })
        .map((declaration) => {
            const exportName = exportNamesOfDeclaration(declaration).find((name) => isRegistered(registrations, relativePath, name)) ?? declaration.getName();

            return { declaration, exportName, relativePath };
        });

/**
 * Reported when types don't resolve, so nothing above could have been found.
 *
 * Without it a blind checker prints exactly what a clean project prints, which
 * is the indistinguishability the rest of this pass exists to end — see the
 * incident in {@link namedExportFindings}.
 *
 * Names the witness it failed to read, so "your types don't resolve" is one
 * `tsc` invocation away from being reproduced rather than being taken on faith.
 */
const typeCheckUnavailable = ({ exportName, relativePath }: Witness): Finding => {
    return {
        cacheKey: "procedure_type_check_unavailable",
        categories: ["SCHEMA"],
        description:
            "Codegen cross-checks every export in `lunora/` against its TYPE to catch a procedure the syntactic scan dropped — a factory-assigned export, an alias, a separate `export { … }`. That check needs the type checker to resolve `@lunora/server`; when it cannot, the check reports nothing regardless of what the code does.",
        detail: `Type resolution for \`lunora/\` is unavailable — the registered procedure \`${exportName}\` in \`${relativePath}\` types as \`any\`, as does every other one — so codegen cannot tell you when an export is dropped from \`_generated/api.ts\`. A dropped procedure will surface as \`Property '<name>' does not exist\` at its call site instead.`,
        facing: "INTERNAL",
        level: "WARN",
        metadata: { exportName, filePath: relativePath },
        name: "procedure_type_check_unavailable",
        remediation: `Check what codegen sees: \`${exportName}\` should have a procedure type, not \`any\`. It needs a \`tsconfig.json\` at or above \`lunora/\` — the one codegen finds walking up from there, which is not necessarily the one your editor uses — resolving \`lunorash\` / \`@lunora/server\` to declarations that exist on disk (a workspace dependency has to be built first).`,
        title: "Codegen cannot type-check `lunora/`, so dropped procedures go unreported",
    };
};

const discoverUnregisteredProcedures = (project: Project, lunoraDirectory: string, registrations: Registrations): Finding[] => {
    const findings: Finding[] = [];
    const witnesses: Witness[] = [];
    // Only files the discovery pass already loaded — never add one here, so
    // this stays a read over work that has been done rather than a second
    // parse of the tree.
    const sources = listLunoraSourceFiles(lunoraDirectory).flatMap((filePath) => {
        const source: SourceFile | undefined = project.getSourceFile(filePath);

        return source === undefined ? [] : [{ relativePath: lunoraRelativePath(lunoraDirectory, filePath), source }];
    });
    const walked = new Set(sources.map(({ source }) => source));
    const exportsOf = memoizedExportsOf();

    for (const { relativePath, source } of sources) {
        findings.push(...fileFindings(source, relativePath, registrations, walked, lunoraDirectory, exportsOf));
        witnesses.push(...registeredDeclarations(source, relativePath, registrations));
    }

    // ONE resolving procedure is enough to prove the checker, so `every` walks
    // only until it finds one: a healthy project spends a single `getType()`
    // here, and a blind one spends error-type lookups. Requiring *all* of them
    // to fail — rather than sampling the first — keeps the verdict independent
    // of file order, which is what a partially-resolving project would otherwise
    // make it. No witness at all is not evidence of anything.
    const [first] = witnesses;

    if (first !== undefined && witnesses.every(({ declaration }) => !resolves(declaration.getType()))) {
        findings.push(typeCheckUnavailable(first));
    }

    return findings.toSorted((a, b) => compareCodeUnits(a.cacheKey, b.cacheKey));
};

export default discoverUnregisteredProcedures;
