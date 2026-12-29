import type { CallExpression, Node as TsNode, Project, SourceFile, VariableDeclaration } from "ts-morph";
import { Node, SyntaxKind } from "ts-morph";

import { suppressionRuleOf } from "../advisor-suppressions";
import type { ProcedureMiddlewareIR } from "../ir";
import { argumentNames, procedureArgumentObjects } from "../procedure-argument-objects";
import { declarationLineOf, descendantsOfKind, findObjectProperty, listLunoraSourceFiles, lunoraRelativePath } from "./ast";
import { exportedNameOf, exportedVariableDeclarationsOf } from "./attribution";
import { builderChainSteps, resolveUseArgumentCall } from "./builder-chain";
import { calleeName } from "./callee";
import { contextSurfaceNodesIn, contextSurfacePathOf, isContextIdentifier } from "./context-root";
import { isDatabaseAccessor } from "./database-calls";
import { chainCarriesServerMarker, classifyProcedureCall } from "./functions/classify-procedure-call";
import { facadeWriteOf } from "./write-target";

/**
 * Middleware factory names mapped to the protection flag they set. Matched by the
 * callee name of a `.use(factory(...))` argument (bare identifier or property
 * access), mirroring how the RLS feeder matches `rls(...)` — by name, not import
 * origin, so degraded type info doesn't blind the lint.
 *
 * `verifyTurnstile` is deliberately ABSENT. It is `@lunora/auth`'s async verdict
 * FUNCTION (`(options) => Promise<TurnstileVerifyResult>`), not a middleware:
 * `.use(verifyTurnstile({...}))` puts a Promise in the middleware chain and
 * verifies nothing. Counting it as protection cleared
 * `user_creating_mutation_without_captcha` for a procedure that has no captcha
 * check at all. The `.use()`-able guard is `verifyTurnstileMiddleware`.
 */
const MIDDLEWARE_FLAGS: Record<string, "usesCaptcha" | "usesEmailGate" | "usesMask" | "usesRateLimit" | "usesRls"> = {
    dbRateLimit: "usesRateLimit",
    emailGateMiddleware: "usesEmailGate",
    mask: "usesMask",
    rateLimit: "usesRateLimit",
    rls: "usesRls",
    verifyTurnstileMiddleware: "usesCaptcha",
};

/** Terminal words that mark a table as user/session-creating (captcha-expected). */
const USER_TABLE_WORDS: ReadonlySet<string> = new Set(["account", "credential", "member", "passkey", "session", "user"]);

/**
 * Split a table name into its camelCase / snake_case / kebab-case words, lowercased
 * (`"userPreferences"` -> `["user", "preferences"]`, `"account_credentials"` ->
 * `["account", "credentials"]`).
 */
const wordsOf = (name: string): string[] =>
    name
        .replaceAll(/[-_]/gu, " ")
        .replaceAll(/([a-z0-9])([A-Z])/gu, "$1 $2")
        .split(" ")
        .filter(Boolean)
        .map((word) => word.toLowerCase());

/**
 * True when a table name's TERMINAL word is (a singular or simple plural of) one of
 * {@link USER_TABLE_WORDS} — `"users"` and `"account_credentials"` match,
 * `"userPreferences"` and `"sessionReplay"` do not, because `user`/`session` sit
 * there as a modifier on a different terminal word, not naming the table itself.
 * Mirrors the terminal-word matching in {@link isEmailArgumentName} rather than a
 * bare substring test, which the modifier cases used to false-positive on.
 */
const isUserTableName = (name: string): boolean => {
    const words = wordsOf(name);
    const last = words.at(-1);

    if (!last) {
        return false;
    }

    const singular = last.endsWith("s") ? last.slice(0, -1) : last;

    return USER_TABLE_WORDS.has(last) || USER_TABLE_WORDS.has(singular);
};

/**
 * True for an argument name that carries an email **address**.
 *
 * Separators are folded away and the name is matched on its terminal word, so
 * `email`, `e_mail`, `userEmail`, `billing_contact_email` and `emailAddress` all
 * count, while `emailVerified`, `emailOptIn` and `emailTemplateId` — which hold a
 * flag or an id, not an address `emailGateMiddleware` could select — do not.
 * Folding first (rather than one regex) keeps snake_case, kebab-case and
 * camelCase on the same path without a nested quantifier.
 */
const isEmailArgumentName = (name: string): boolean => {
    const folded = name.replaceAll(/[^a-z0-9]/giu, "").toLowerCase();

    return folded.endsWith("email") || folded.endsWith("emailaddress");
};

/**
 * Whether the procedure declares an email-shaped argument, or `undefined` when
 * its argument list can't be read statically (`.input(sharedSchema)`, a spread,
 * or a factory whose `args` comes from a variable).
 *
 * Tri-state on purpose. This feeds `signup_mutation_without_disposable_gating`,
 * which skips a procedure known to take no email — so collapsing "unreadable"
 * into `false` would silently clear the lint on a registration that may well
 * expose one. Unknown stays unknown and the lint keeps firing.
 */
const declaresEmailArgument = (call: CallExpression, receiver: TsNode | undefined): boolean | undefined => {
    const { objects, opaque } = procedureArgumentObjects(call, receiver);

    // A definite hit wins over opacity: finding the argument is enough, whatever
    // else the declaration hides.
    if (argumentNames(objects).some((name) => isEmailArgumentName(name))) {
        return true;
    }

    return opaque ? undefined : false;
};

/** The set of protections a builder chain carries. */
interface Protections {
    usesAuthorize: boolean;
    usesCaptcha: boolean;
    usesEmailGate: boolean;
    usesMask: boolean;
    usesRateLimit: boolean;
    usesRls: boolean;
}

/**
 * Fold a `protectPublic({ rateLimit, captcha })` bundle into the protection flags
 * it sets by reading which keys its object-literal argument declares — the bundle
 * composes `rateLimit` + `captcha`, so a present (non-`undefined`) key counts
 * exactly as the standalone `.use(rateLimit(...))` / `.use(verifyTurnstileMiddleware(...))`
 * step would.
 *
 * A non-object-literal argument (e.g. a spread variable `protectPublic(cfg)`) is
 * statically opaque — we can't see which guards it carries. The abuse lints this
 * feeds are fail-CLOSED, so we assume NEITHER guard is present rather than clear a
 * possibly-unprotected public procedure; a developer who genuinely guards via a
 * variable can suppress the resulting advisory.
 */
const protectPublicFlags = (call: CallExpression): { usesCaptcha: boolean; usesRateLimit: boolean } => {
    const argument = call.getArguments()[0];

    if (!argument || !Node.isObjectLiteralExpression(argument)) {
        return { usesCaptcha: false, usesRateLimit: false };
    }

    return { usesCaptcha: Boolean(findObjectProperty(argument, "captcha")), usesRateLimit: Boolean(findObjectProperty(argument, "rateLimit")) };
};

/** The protections a single `.use(...)` step installs (all `false` when it matches none). */
const NO_PROTECTIONS: Protections = { usesAuthorize: false, usesCaptcha: false, usesEmailGate: false, usesMask: false, usesRateLimit: false, usesRls: false };

/**
 * The protections a single `.use(arg)` step installs. `arg` is resolved to its
 * factory call ({@link resolveUseArgumentCall}, so a `const`-aliased
 * `.use(rateLimitByOwner)` counts), then matched against the `protectPublic({...})`
 * bundle or the individual factories in {@link MIDDLEWARE_FLAGS}.
 */
const useStepProtections = (useArgument: TsNode): Protections => {
    const argument = resolveUseArgumentCall(useArgument);
    const name = argument ? calleeName(argument.getExpression()) : undefined;

    if (argument && name === "protectPublic") {
        const bundle = protectPublicFlags(argument);

        return { ...NO_PROTECTIONS, usesCaptcha: bundle.usesCaptcha, usesRateLimit: bundle.usesRateLimit };
    }

    if (name !== undefined && name in MIDDLEWARE_FLAGS) {
        return { ...NO_PROTECTIONS, [MIDDLEWARE_FLAGS[name] as keyof Protections]: true };
    }

    return NO_PROTECTIONS;
};

/**
 * Walk a builder chain leftward from `receiver` collecting the protective
 * middlewares its `.use(...)` steps install. Recognises the individual factories
 * in {@link MIDDLEWARE_FLAGS}, unwraps a `protectPublic({...})` bundle, and
 * resolves a `const`-aliased middleware (`.use(rateLimitByOwner)`) to its factory.
 */
const protectionsInChain = (receiver: TsNode): Protections => {
    const protections: Protections = { ...NO_PROTECTIONS };

    for (const step of builderChainSteps(receiver)) {
        const useArgument = step.name === "use" ? step.call.getArguments()[0] : undefined;

        if (!useArgument) {
            continue;
        }

        const installed = useStepProtections(useArgument);

        protections.usesCaptcha ||= installed.usesCaptcha;
        protections.usesEmailGate ||= installed.usesEmailGate;
        protections.usesMask ||= installed.usesMask;
        protections.usesRateLimit ||= installed.usesRateLimit;
        protections.usesRls ||= installed.usesRls;
    }

    return protections;
};

/** `ctx.db` by-name write methods that create/replace a row wholesale — the ones a user/session-creating write can arrive through. */
const USER_TABLE_INSERT_METHODS: ReadonlySet<string> = new Set(["insert", "insertMany", "insertManyUnsafe", "replace"]);

/** The `ctx.db.<table>.<method>` facade writes that create/replace a row wholesale. */
const FACADE_USER_TABLE_INSERT_METHODS: ReadonlySet<string> = new Set(["insert", "insertMany", "replace", "upsert", "upsertMany"]);

/** True when `call` is a by-name `ctx.db.insert("table", …)` / `db.insertMany("table", …)` / … write into a user-shaped table. */
const isByNameUserTableInsert = (call: CallExpression): boolean => {
    const callee = call.getExpression();

    if (!Node.isPropertyAccessExpression(callee) || !USER_TABLE_INSERT_METHODS.has(callee.getName())) {
        return false;
    }

    const receiver = callee.getExpression();
    const onDatabase = isDatabaseAccessor(receiver);

    if (!onDatabase) {
        return false;
    }

    const tableArgument = call.getArguments()[0];

    // A no-substitution template literal (`` `users` ``) is a usable table-name
    // argument too, not just a string literal — both expose `getLiteralText()`.
    // Missing this let `ctx.db.insert(\`users\`, row)` read as `writesUserTable:
    // false`, clearing the security feeders as if the write wasn't there.
    if (!tableArgument || !(Node.isStringLiteral(tableArgument) || Node.isNoSubstitutionTemplateLiteral(tableArgument))) {
        return false;
    }

    return isUserTableName(tableArgument.getLiteralText());
};

/** True when `call` writes a user-shaped table, by name or through the `ctx.db.<table>` facade. */
const isUserTableInsert = (call: CallExpression): boolean => {
    if (isByNameUserTableInsert(call)) {
        return true;
    }

    const facade = facadeWriteOf(call, FACADE_USER_TABLE_INSERT_METHODS);

    return facade !== undefined && isUserTableName(facade.table);
};

/** Method names that dispatch privileged, billable async work (fan-out surfaces). */
const FANOUT_METHODS = new Set(["create", "publish", "publishBatch", "runAfter", "runAt", "send", "sendBatch"]);

/** `ctx.<surface>` accessors those fan-out methods dispatch through. */
const FANOUT_SURFACES = new Set(["queues", "scheduler", "topics", "workflows"]);

/** Whether `node` is `ctx.<surface>` itself, or a destructured or aliased `ctx.<surface>` (`const { events } = ctx`). */
const isContextSurface = (node: TsNode, surface: string): boolean => {
    if (Node.isPropertyAccessExpression(node) && node.getName() === surface && isContextIdentifier(node.getExpression())) {
        return true;
    }

    const path = contextSurfacePathOf(node);

    return path?.length === 1 && path[0] === surface;
};

/**
 * True when `call` is a privileged fan-out dispatch — `ctx.events.emit(...)`, or a
 * {@link FANOUT_METHODS} call whose receiver chain roots at `ctx.scheduler` / `ctx.queues` /
 * `ctx.topics` / `ctx.workflows` (`ctx.scheduler.runAfter(...)`,
 * `ctx.queues.<name>.send(...)`, `ctx.topics.<name>.publish(...)`,
 * `ctx.workflows.<name>.create(...)`). Anchoring to the `ctx.<surface>` root — not
 * just the method name — keeps generic `.create`/`.send` calls on unrelated
 * objects from matching.
 */
const isFanOutCall = (call: CallExpression): boolean => {
    const callee = call.getExpression();
    const calleePath = contextSurfacePathOf(callee);

    // The emit method reached any other way: `ctx.events["emit"]`, `const { emit } = ctx.events`.
    if (calleePath?.length === 2 && calleePath[0] === "events" && calleePath[1] === "emit") {
        return true;
    }

    if (!Node.isPropertyAccessExpression(callee)) {
        return false;
    }

    // `ctx.events.emit` schedules one job per listener of the event. Matched on its own surface
    // only, since `emit` is a common method name on unrelated objects.
    if (callee.getName() === "emit") {
        return isContextSurface(callee.getExpression(), "events");
    }

    if (!FANOUT_METHODS.has(callee.getName())) {
        return false;
    }

    let node: TsNode = callee.getExpression();

    while (Node.isCallExpression(node) || Node.isElementAccessExpression(node) || Node.isPropertyAccessExpression(node)) {
        if (Node.isPropertyAccessExpression(node) && FANOUT_SURFACES.has(node.getName()) && isContextIdentifier(node.getExpression())) {
            return true;
        }

        node = node.getExpression();
    }

    // A destructured or aliased surface (`const { topics } = ctx; topics.publish(…)`).
    const surface = contextSurfacePathOf(node);

    return surface?.length === 1 && FANOUT_SURFACES.has(surface[0] ?? "");
};

/** True when `call` is a `ctx.db.insertManyUnsafe(...)` / `db.insertManyUnsafe(...)` — the validator/trigger-bypassing bulk insert. */
const isUnsafeInsert = (call: CallExpression): boolean => {
    const callee = call.getExpression();

    if (!Node.isPropertyAccessExpression(callee) || callee.getName() !== "insertManyUnsafe") {
        return false;
    }

    const receiver = callee.getExpression();

    return isDatabaseAccessor(receiver);
};

/** AI SDK text/object generation helpers (re-exported from `@lunora/ai`) that accept a `maxOutputTokens` bound. */
const AI_GENERATION_CALLEES = new Set(["generateObject", "generateText", "streamObject", "streamText"]);

/** True when `call` is any AI generation helper, bounded or not. */
const isAiGeneration = (call: CallExpression): boolean => {
    const callee = calleeName(call.getExpression());

    return callee !== undefined && AI_GENERATION_CALLEES.has(callee);
};

/**
 * True when `call` is an AI generation helper ({@link AI_GENERATION_CALLEES})
 * invoked with an object-literal config that declares no `maxOutputTokens` key —
 * an unbounded generation. A non-object-literal config (statically opaque) is NOT
 * flagged: we can't see whether it carries a bound, so this fails open to avoid a
 * false positive on a hoisted-config call. A literal carrying a spread
 * (`{ ...shared, prompt }`) is opaque the same way — the bound may come from the
 * spread source — so it fails open too, matching the sibling config readers.
 */
const isUnboundedAiGeneration = (call: CallExpression): boolean => {
    const name = calleeName(call.getExpression());

    if (name === undefined || !AI_GENERATION_CALLEES.has(name)) {
        return false;
    }

    const argument = call.getArguments()[0];

    if (!argument || !Node.isObjectLiteralExpression(argument)) {
        return false;
    }

    // A spread makes the literal opaque — `maxOutputTokens` could be set by the
    // spread source, so fail open rather than flag a false positive.
    if (argument.getProperties().some((property) => Node.isSpreadAssignment(property))) {
        return false;
    }

    return !findObjectProperty(argument, "maxOutputTokens");
};

/** `ctx.*` members that emit a structured observability event. */
const EVENT_MEMBERS: ReadonlySet<string> = new Set(["log", "span", "trace"]);

/** `ctx.*` members that reach a model. */
const AI_MEMBERS: ReadonlySet<string> = new Set(["ai"]);

/** `ctx.*` members that send mail. */
const MAIL_MEMBERS: ReadonlySet<string> = new Set(["email", "mail"]);

/** `ctx.*` members that reach the outside world and can therefore fail in ways worth catching. */
const OUTBOUND_MEMBERS: ReadonlySet<string> = new Set(["ai", "browser", "fetch", "mail", "notify", "queues", "sql", "storage", "topics", "workflows"]);

/** True when any `ctx.<member>` in `declaration` is one of `members`. */
const referencesContextMember = (declaration: TsNode, members: ReadonlySet<string>): boolean =>
    [...members].some((member) => contextSurfaceNodesIn(declaration, member).length > 0);

/** Syntax kinds that bound "the same function" for the enclosing-`try` walk below — climbing stops here. */
const FUNCTION_BOUNDARY_KINDS: ReadonlySet<SyntaxKind> = new Set([
    SyntaxKind.ArrowFunction,
    SyntaxKind.FunctionDeclaration,
    SyntaxKind.FunctionExpression,
    SyntaxKind.GetAccessor,
    SyntaxKind.MethodDeclaration,
    SyntaxKind.SetAccessor,
]);

/** Array methods whose callback runs synchronously, within the caller's dynamic extent — safe to climb through. */
const SYNC_ITERATION_METHODS: ReadonlySet<string> = new Set(["every", "filter", "flatMap", "forEach", "map", "some"]);

/** `Promise` combinators whose executor(s) run synchronously, within the caller's dynamic extent — safe to climb through. */
const SYNC_PROMISE_COMBINATORS: ReadonlySet<string> = new Set(["all", "allSettled", "race"]);

/**
 * When the enclosing-`try` climb in {@link hasEnclosingTry} hits a function
 * boundary, decide whether that boundary is itself a callback argument that
 * runs *synchronously* within its caller's dynamic extent — `.map`/`.forEach`/
 * `.filter`/`.flatMap`/`.some`/`.every`, or a `Promise.all`/`allSettled`/`race`
 * combinator. If so, the call site inside it is still covered by a `try` that
 * wraps the caller, so climbing should resume from that call rather than
 * stopping. Returns the call to resume from, or `undefined` when `boundary`
 * isn't such an argument — e.g. it is a deferred callback (`setTimeout`,
 * `queueMicrotask`, an event listener, a stored/returned function) that does
 * NOT run inside the try's dynamic extent, so it must still stop the climb.
 */
const syncIterationCallToResumeFrom = (boundary: TsNode): CallExpression | undefined => {
    const parent = boundary.getParent();

    if (!parent || !Node.isCallExpression(parent) || !parent.getArguments().includes(boundary)) {
        return undefined;
    }

    const callee = parent.getExpression();

    if (!Node.isPropertyAccessExpression(callee)) {
        return undefined;
    }

    const methodName = callee.getName();

    if (SYNC_ITERATION_METHODS.has(methodName)) {
        return parent;
    }

    const receiver = callee.getExpression();

    if (Node.isIdentifier(receiver) && receiver.getText() === "Promise" && SYNC_PROMISE_COMBINATORS.has(methodName)) {
        return parent;
    }

    return undefined;
};

/**
 * True when `call` sits inside a `try` block WITHIN the same function — climbing
 * stops at the nearest enclosing function boundary, so a `try` wrapping a
 * different, outer function (e.g. one that merely invokes a callback containing
 * `call`) does not count. This is what makes an unrelated `try` elsewhere in the
 * handler stop clearing a genuinely-unguarded outbound call.
 *
 * The one exception: a boundary that is itself a synchronous-iteration callback
 * (`items.map((i) => ...)`, `Promise.all(items.map(...))`, etc.) doesn't escape
 * the try's dynamic extent, so {@link syncIterationCallToResumeFrom} resumes the
 * climb from the enclosing call instead of stopping there.
 */
const hasEnclosingTry = (call: TsNode): boolean => {
    let current: TsNode | undefined = call.getParent();

    while (current) {
        // A `try`/`finally` with no `catch` still propagates the rejection.
        if (Node.isTryStatement(current) && current.getCatchClause() !== undefined) {
            const tryBlock = current.getTryBlock();

            if (call.getPos() >= tryBlock.getPos() && call.getEnd() <= tryBlock.getEnd()) {
                return true;
            }
        }

        if (FUNCTION_BOUNDARY_KINDS.has(current.getKind())) {
            const resumeFrom = syncIterationCallToResumeFrom(current);

            if (!resumeFrom) {
                return false;
            }

            current = resumeFrom;
            continue;
        }

        current = current.getParent();
    }

    return false;
};

/**
 * True when `call` runs inside a `Promise.allSettled(...)` fan-out: `allSettled`
 * records each rejection instead of propagating it, so one failed call cannot
 * fail the action. `Promise.allSettled(items.map(async (i) => ctx.storage.delete(i)))`
 * is the shape. The call must sit under the combinator's own argument.
 */
const isAllSettledFanout = (call: CallExpression): boolean => {
    let current: TsNode | undefined = call.getParent();

    while (current !== undefined) {
        if (Node.isCallExpression(current) && current.getExpression().getText() === "Promise.allSettled") {
            return true;
        }

        if (FUNCTION_BOUNDARY_KINDS.has(current.getKind())) {
            // A callback is part of the fan-out only when it runs synchronously
            // inside the iteration (`items.map(...)`). A deferred one (`setTimeout`,
            // an event listener) can settle after `allSettled` has returned, so the
            // walk stops there.
            current = syncIterationCallToResumeFrom(current);

            if (current === undefined) {
                return false;
            }

            continue;
        }

        current = current.getParent();
    }

    return false;
};

/**
 * True when `call` sits in a callback handed to a guard helper: a function whose
 * own body wraps a call to one of its parameters in a `try` whose `catch` rethrows.
 * `withDependency("mail", () => ctx.mail.send(…))` is the shape. The try lives in the
 * helper, not in the procedure, so the procedure's own body never shows it.
 *
 * The helper is resolved through its symbol, so an imported helper counts too. A
 * helper that swallows the error, or never calls the callback inside its try, does
 * not qualify.
 */
const isGuardHelperArgument = (call: CallExpression): boolean => {
    const callback = call.getFirstAncestor((node) => Node.isArrowFunction(node) || Node.isFunctionExpression(node));
    const helperCall = callback?.getParent();

    if (!callback || !Node.isCallExpression(helperCall) || !helperCall.getArguments().includes(callback)) {
        return false;
    }

    const callee = helperCall.getExpression();

    if (!Node.isIdentifier(callee)) {
        return false;
    }

    const symbol = callee.getSymbol();
    const declaration = symbol?.getAliasedSymbol()?.getValueDeclaration() ?? symbol?.getValueDeclaration();
    const helper = Node.isVariableDeclaration(declaration) ? declaration.getInitializer() : declaration;

    if (!Node.isArrowFunction(helper) && !Node.isFunctionExpression(helper) && !Node.isFunctionDeclaration(helper)) {
        return false;
    }

    // The callback is bound to the helper parameter at its own argument position,
    // and only that parameter counts. Naming some other parameter would take an
    // unrelated function's try block for the guard.
    const position = helperCall.getArguments().indexOf(callback);
    const boundName = helper.getParameters()[position]?.getName();

    if (boundName === undefined) {
        return false;
    }

    return helper.getDescendantsOfKind(SyntaxKind.TryStatement).some((tryStatement) => {
        // Only an awaited call is a guard: an unawaited one returns its promise past
        // the try, so its rejection is never caught there.
        const invokesParameter = tryStatement
            .getTryBlock()
            .getDescendantsOfKind(SyntaxKind.CallExpression)
            .some((inner) => {
                const invoked = inner.getExpression();

                return Node.isIdentifier(invoked) && invoked.getText() === boundName && Node.isAwaitExpression(inner.getParent());
            });
        const catchClause = tryStatement.getCatchClause();

        return invokesParameter && catchClause !== undefined && catchClause.getDescendantsOfKind(SyntaxKind.ThrowStatement).length > 0;
    });
};

/** True when `call` is the receiver of a `.catch(...)` — directly, or at the end of a `.then(...)`/`.finally(...)` chain. */
const isCatchGuarded = (call: CallExpression): boolean => {
    let node: TsNode = call;

    for (;;) {
        const parent = node.getParent();

        if (!Node.isPropertyAccessExpression(parent) || parent.getExpression() !== node) {
            return false;
        }

        if (parent.getName() === "catch") {
            return true;
        }

        if (parent.getName() !== "then" && parent.getName() !== "finally") {
            return false;
        }

        const grandparent = parent.getParent();

        if (!Node.isCallExpression(grandparent) || grandparent.getExpression() !== parent) {
            return false;
        }

        node = grandparent;
    }
};

/**
 * Resolve `access` (a `ctx.<member>` property access) to the call expression it
 * is directly invoked through — `ctx.fetch(...)` resolves `ctx.fetch` itself;
 * `ctx.mail.send(...)` resolves `ctx.mail` by walking the fluent chain one more
 * property-access hop. Returns `undefined` when `access` is referenced without
 * ever being called (e.g. `const m = ctx.mail;`) — nothing to guard there.
 */
const outboundCallSite = (access: TsNode): CallExpression | undefined => {
    let node: TsNode = access;

    for (;;) {
        const parent = node.getParent();

        if (Node.isPropertyAccessExpression(parent) && parent.getExpression() === node) {
            node = parent;
            continue;
        }

        return Node.isCallExpression(parent) && parent.getExpression() === node ? parent : undefined;
    }
};

/**
 * Per-outbound-call-site error-handling facts: `reachesOutbound` is `true` when
 * `declaration` invokes at least one `ctx.<OUTBOUND_MEMBERS>` surface;
 * `handlesErrors` is `true` only when EVERY such call site is guarded — wrapped in
 * a `try` within the same function, or the receiver of a `.catch(...)`.
 *
 * Replaces a whole-declaration "is there a `try` anywhere" scan, which a
 * `.catch()`-only handler failed (zero `TryStatement` nodes) and an unrelated
 * `try` elsewhere in the body passed (clearing a genuinely-unguarded call).
 */
const outboundErrorHandlingFacts = (declaration: TsNode): { handlesErrors: boolean; reachesOutbound: boolean } => {
    let reachesOutbound = false;
    let allGuarded = true;

    for (const access of [...OUTBOUND_MEMBERS].flatMap((member) => contextSurfaceNodesIn(declaration, member))) {
        const call = outboundCallSite(access);

        if (!call) {
            continue;
        }

        reachesOutbound = true;

        if (!hasEnclosingTry(call) && !isCatchGuarded(call) && !isGuardHelperArgument(call) && !isAllSettledFanout(call)) {
            allGuarded = false;
        }
    }

    return { handlesErrors: reachesOutbound && allGuarded, reachesOutbound };
};

/**
 * True when the body throws a bare `new Error(...)`.
 *
 * A bare `Error` crosses the RPC boundary as an opaque string: the client cannot
 * branch on it and the Studio cannot group it. `LunoraError` (and anything else
 * constructed from the error catalog) carries a stable code, so only the
 * unqualified builtin counts here — a subclass or a catalog helper does not.
 */
const throwsBareError = (declaration: TsNode): boolean =>
    descendantsOfKind(declaration, SyntaxKind.ThrowStatement).some((statement) => {
        const thrown = statement.getExpression();

        if (!Node.isNewExpression(thrown)) {
            return false;
        }

        const callee = thrown.getExpression();

        return Node.isIdentifier(callee) && callee.getText() === "Error";
    });

/**
 * The opt-out directive, with an optional trailing reason:
 *
 * ```ts
 * // lunora-advisor-exempt -- legacy endpoint, replaced by v2 in Q3
 * export const legacy = mutation({ ... });
 * ```
 *
 * A leading comment rather than a config list: it sits next to the code it
 * excuses, survives a file move, and shows up in the diff of whoever removes the
 * handler. The reason is captured into the artifact so an exemption has to be
 * argued in review rather than added silently.
 */
const EXEMPT_DIRECTIVE = "lunora-advisor-exempt";

/** Leading comment punctuation and indentation on one line of a comment block. */
const COMMENT_PREFIX = /^[\s*/]+/u;

/** A character that would make the directive part of a longer word. */
const WORD_CHARACTER = /[\w-]/u;

/**
 * Read the exemption directive off a declaration's leading comments.
 *
 * Matched line-by-line with plain string operations rather than one regex: the
 * pattern this replaced was flagged for super-linear backtracking (adjacent
 * optional whitespace runs), which would have let a crafted comment stall
 * codegen. Scanning is linear in the comment length.
 *
 * The directive must *start* a comment line and must not be a prefix of a longer
 * token. Without both rules, prose about the directive opts a procedure out —
 * "Do NOT add lunora-advisor-exempt here" and "lunora-advisor-exempt-later" both
 * used to exempt the handler, silently, and `compareToBaseline` skips exempt
 * rows, so every later regression on it (security lints included) went unseen.
 */
const exemptionOf = (declaration: VariableDeclaration): { exempt: boolean; exemptReason: string } => {
    // The directive sits above `export const ...`, i.e. on the statement, not the declarator.
    const statement = declaration.getFirstAncestorByKind(SyntaxKind.VariableStatement);
    const comments = (statement ?? declaration)
        .getLeadingCommentRanges()
        .map((range) => range.getText())
        .join("\n");

    for (const line of comments.split("\n")) {
        const body = line.replace(COMMENT_PREFIX, "");

        if (!body.startsWith(EXEMPT_DIRECTIVE)) {
            continue;
        }

        const rest = body.slice(EXEMPT_DIRECTIVE.length);

        if (WORD_CHARACTER.test(rest.charAt(0))) {
            continue;
        }

        // A rule-scoped `//` directive is an inline finding suppression (advisor-suppressions.ts), not a procedure
        // exemption. That pass reads only `//` lines, so a block or JSDoc directive keeps the exemption meaning.
        if (line.trimStart().startsWith("//") && suppressionRuleOf(rest) !== undefined) {
            continue;
        }

        const separator = rest.indexOf("--");
        // Stop at `*` so a directive inside a block comment cannot swallow its
        // closing delimiter into the reason.
        const reason = separator === -1 ? "" : (rest.slice(separator + 2).split("*")[0] ?? "");

        return { exempt: true, exemptReason: reason.trim() };
    }

    return { exempt: false, exemptReason: "" };
};

/**
 * The `handler` argument node of a procedure registration call — the config
 * object's `handler` key for the bare-factory form (`mutation({ handler })`), or
 * the sole argument to the terminal builder-chain call (`.mutation(handler)`).
 * `undefined` when the shape doesn't match either (e.g. no `handler` key).
 *
 * The config object's `handler` key can be written three ways — an explicit
 * assignment (`{ handler: fn }`), a shorthand property (`{ handler }`), or an
 * object-literal method (`{ handler() { ... } }`) — and all three are readable
 * in the same file, so all three resolve here rather than only the first.
 */
const handlerArgumentOf = (initializer: CallExpression): TsNode | undefined => {
    const [firstArgument] = initializer.getArguments();

    if (!firstArgument) {
        return undefined;
    }

    if (Node.isObjectLiteralExpression(firstArgument)) {
        const handlerProperty = findObjectProperty(firstArgument, "handler");

        if (!handlerProperty) {
            return undefined;
        }

        if (Node.isPropertyAssignment(handlerProperty)) {
            return handlerProperty.getInitializer();
        }

        // `{ handler }` — the name node resolves through the same same-file
        // identifier lookup `analyzableBehaviourRoot` already does below.
        if (Node.isShorthandPropertyAssignment(handlerProperty)) {
            return handlerProperty.getNameNode();
        }

        // `{ handler() { ... } }` — the method itself is the analyzable body.
        return Node.isMethodDeclaration(handlerProperty) ? handlerProperty : undefined;
    }

    return firstArgument;
};

/**
 * Resolve a procedure's handler to the node whose body the behavioural facts
 * should be read from, or `undefined` when it can't be read statically.
 *
 * An inline function expression/arrow IS the analyzable body — scanning the whole
 * `declaration` (which already contains it) is unchanged from before. A same-file
 * identifier handler (`handler: createHandler`) is resolved to its declaration by
 * NAME, the same idiom {@link resolveUseArgumentCall} uses for a `.use(...)`
 * alias: a `const`/`function` initialized to a function expression/arrow resolves
 * and stays analyzable. An imported identifier, a call expression, or anything
 * else is genuinely cross-file or opaque and returns `undefined` — the caller
 * then leaves every behavioural fact `undefined` rather than silently reporting
 * "no writes, no fan-out, no events" for a handler nothing was actually read.
 */
const analyzableBehaviourRoot = (declaration: VariableDeclaration, initializer: CallExpression): TsNode | undefined => {
    const handlerArgument = handlerArgumentOf(initializer);

    if (!handlerArgument) {
        return undefined;
    }

    if (Node.isArrowFunction(handlerArgument) || Node.isFunctionExpression(handlerArgument) || Node.isMethodDeclaration(handlerArgument)) {
        return declaration;
    }

    if (!Node.isIdentifier(handlerArgument)) {
        return undefined;
    }

    const sourceFile = handlerArgument.getSourceFile();
    const name = handlerArgument.getText();
    const variableInitializer = sourceFile.getVariableDeclaration(name)?.getInitializer();

    if (variableInitializer && (Node.isArrowFunction(variableInitializer) || Node.isFunctionExpression(variableInitializer))) {
        return variableInitializer;
    }

    return sourceFile.getFunction(name);
};

/** Behavioural facts read from the procedure declaration body. */
const behaviourOf = (
    declaration: TsNode,
): {
    callsMail: boolean;
    emitsEvent: boolean;
    fanOut: boolean;
    handlesErrors: boolean;
    reachesOutbound: boolean;
    runsAiGeneration: boolean;
    throwsBareError: boolean;
    unboundedAiGeneration: boolean;
    usesInsertManyUnsafe: boolean;
    writesUserTable: boolean;
} => {
    let fanOut = false;
    let runsAiGeneration = false;
    let unboundedAiGeneration = false;
    let usesInsertManyUnsafe = false;
    let writesUserTable = false;

    for (const call of descendantsOfKind(declaration, SyntaxKind.CallExpression)) {
        if (isUserTableInsert(call)) {
            writesUserTable = true;
        }

        if (isFanOutCall(call)) {
            fanOut = true;
        }

        if (isUnsafeInsert(call)) {
            usesInsertManyUnsafe = true;
        }

        if (isAiGeneration(call)) {
            runsAiGeneration = true;
        }

        if (isUnboundedAiGeneration(call)) {
            unboundedAiGeneration = true;
        }

        if (writesUserTable && fanOut && usesInsertManyUnsafe && unboundedAiGeneration) {
            break;
        }
    }

    const { handlesErrors, reachesOutbound } = outboundErrorHandlingFacts(declaration);

    return {
        callsMail: referencesContextMember(declaration, MAIL_MEMBERS),
        emitsEvent: referencesContextMember(declaration, EVENT_MEMBERS),
        fanOut,
        handlesErrors,
        reachesOutbound,
        runsAiGeneration: runsAiGeneration || referencesContextMember(declaration, AI_MEMBERS),
        throwsBareError: throwsBareError(declaration),
        unboundedAiGeneration,
        usesInsertManyUnsafe,
        writesUserTable,
    };
};

/** Build the {@link ProcedureMiddlewareIR} for one exported declaration, or `undefined` when it isn't a procedure. */
const middlewareIrFromDeclaration = (declaration: VariableDeclaration, relativePath: string): ProcedureMiddlewareIR | undefined => {
    const initializer = declaration.getInitializer();

    if (!initializer || !Node.isCallExpression(initializer)) {
        return undefined;
    }

    const classified = classifyProcedureCall(initializer);

    if (!classified || (classified.kind !== "query" && classified.kind !== "mutation" && classified.kind !== "action")) {
        return undefined;
    }

    // `authorize` is read at chain level, so a shared builder imported from another module counts. It is matched by
    // import origin, not name: a local helper with the same name must not clear the CAPTCHA lint. `platformAdmin` is a
    // permission gate too, and `adminOnly` already carries the same import-origin match for it.
    const protections = classified.receiver
        ? {
              ...protectionsInChain(classified.receiver),
              usesAuthorize: classified.adminOnly === true || chainCarriesServerMarker(classified.receiver, "authorize"),
          }
        : NO_PROTECTIONS;

    const behaviourRoot = analyzableBehaviourRoot(declaration, initializer);

    // Every key of both fact bags is an IR field, so spreading keeps this in step
    // automatically when either gains one. `behaviourRoot === undefined` (a
    // genuinely cross-file handler) spreads nothing, leaving every behavioural
    // fact `undefined` rather than a false "not observed".
    return {
        ...(behaviourRoot ? behaviourOf(behaviourRoot) : {}),
        ...exemptionOf(declaration),
        ...protections,
        analyzableBody: behaviourRoot !== undefined,
        exportName: exportedNameOf(declaration) ?? declaration.getName(),
        file: relativePath,
        hasEmailArg: declaresEmailArgument(initializer, classified.receiver),
        kind: classified.kind,
        line: declarationLineOf(declaration),
        visibility: classified.visibility,
    };
};

/** Per-procedure middleware/behaviour snapshots across one source file. */
const middlewareInSourceFile = (sourceFile: SourceFile, relativePath: string): ProcedureMiddlewareIR[] => {
    const found: ProcedureMiddlewareIR[] = [];

    for (const declaration of exportedVariableDeclarationsOf(sourceFile)) {
        const ir = middlewareIrFromDeclaration(declaration, relativePath);

        if (ir) {
            found.push(ir);
        }
    }

    return found;
};

/**
 * Discover, per exported query/mutation/action under the lunora source directory,
 * which protective middlewares (`rateLimit`, `verifyTurnstileMiddleware`/captcha, `rls`,
 * `mask` — plus the `protectPublic` bundle) its builder chain installs and whether
 * its handler writes a user/session table or sends mail. Feeds the
 * `public_mutation_without_ratelimit` and `user_creating_mutation_without_captcha`
 * lints. The bare-factory form (`mutation({ handler })`) has no builder chain, so
 * those procedures carry no protections — exactly what the lints flag.
 *
 * Best-effort: middleware is matched by callee NAME (not import origin), so a local
 * no-op `rateLimit`/`rls`/`verifyTurnstileMiddleware` shadowing the real `@lunora` factory
 * would be counted as protection. The trade-off favours recall under degraded type
 * info; a `protectPublic()` call with a non-literal (statically opaque) config is
 * treated as carrying NEITHER guard so the abuse lints fail closed rather than
 * clear a possibly-unprotected public procedure.
 */
const discoverProcedureMiddleware = (project: Project, lunoraDirectory: string): ProcedureMiddlewareIR[] => {
    const procedures: ProcedureMiddlewareIR[] = [];

    for (const filePath of listLunoraSourceFiles(lunoraDirectory)) {
        const sourceFile = project.getSourceFile(filePath) ?? project.addSourceFileAtPath(filePath);

        procedures.push(...middlewareInSourceFile(sourceFile, lunoraRelativePath(lunoraDirectory, filePath)));
    }

    return procedures;
};

export default discoverProcedureMiddleware;
