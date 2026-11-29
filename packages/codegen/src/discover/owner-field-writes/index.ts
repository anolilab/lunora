import type { CallExpression, Node as TsNode, ObjectLiteralExpression, ParameterDeclaration, Project } from "ts-morph";
import { Node } from "ts-morph";

import { isArgumentDerived } from "../../argument-taint";
import type { CallSiteScope, FunctionIR, MutatorIR, OwnerFieldWriteIR } from "../../ir";
import { startLineOf } from "../../line-number";
import { bindingKeyName, collectCallRows, findObjectProperty, isConstDeclaration, memberAccessOf, propertyKeyName, unwrapExpression } from "../ast";
import { callSiteScopeOf, completeCallersOf, declarationOf, withCallerVisibility } from "../attribution";
import { denotesContextDatabase, isContextRooted } from "../context-root";
import { facadeWriteOf } from "../write-target";
import type { MutatorImplScope } from "./args-pristine";
import { mutatorImplScopeOf } from "./args-pristine";
import isGuardedWrite from "./guarded-args";
import implTaintOf from "./impl-taint";

/**
 * Ownership / identity columns whose value must come from the server-trusted
 * identity (`ctx.auth` / `ctx.identity`), never from request input. Writing one
 * of these from `args` lets a caller act as another user or tenant — a
 * cross-tenant IDOR. Kept deliberately tight to identity / tenancy columns (not
 * arbitrary foreign keys the caller may legitimately choose) to hold the
 * false-positive rate down; the members are the identity-ish columns that
 * actually appear in the repo's example schemas.
 */
const IDENTITY_FIELDS = new Set<string>([
    "accountId",
    "authorId",
    "createdBy",
    "createdById",
    "organizationId",
    "orgId",
    "ownerId",
    "tenantId",
    "updatedBy",
    "userId",
    "workspaceId",
]);

/**
 * `ctx.db` write surfaces whose document / partial (the object whose identity
 * columns this feeder inspects) is the argument after the table: `insert(table, doc)`,
 * `insertMany(table, rows)` and `insertManyUnsafe(table, rows)` (`rows` an array of documents) take it at
 * `arg[1]`, while `patch(table, id, partial)` and `replace(table, id, doc)` take it at
 * `arg[2]`, after the id.
 */
const IDENTITY_WRITE_METHODS = new Set<string>(["insert", "insertMany", "insertManyUnsafe", "patch", "replace"]);

/**
 * The `ctx.db.<table>.<method>` facade writes whose document carries identity columns. `upsert` carries two, in its
 * `create` and `update` objects, and both are inspected: an `update` can re-own an existing row just as a `create`
 * can own a new one.
 */
const FACADE_IDENTITY_WRITE_METHODS: ReadonlySet<string> = new Set(["insert", "insertMany", "patch", "patchMany", "replace", "upsert", "upsertMany"]);

/** The initializers of `names` in `object`, when it is an object literal: the documents an upsert row or a batch patch writes. */
const propertyInitializers = (object: TsNode | undefined, names: ReadonlyArray<string>): TsNode[] => {
    if (object === undefined || !Node.isObjectLiteralExpression(object)) {
        return [];
    }

    return names.flatMap((name) => {
        const property = findObjectProperty(object, name);
        const initializer = Node.isPropertyAssignment(property) ? property.getInitializer() : undefined;

        return initializer === undefined ? [] : [initializer];
    });
};

/** The object-literal elements of `node` when it is an array literal. */
const arrayElements = (node: TsNode | undefined): TsNode[] => (node !== undefined && Node.isArrayLiteralExpression(node) ? node.getElements() : []);

/**
 * When `node` is a `<ctx>.db.<method>` member access for one of the
 * {@link IDENTITY_WRITE_METHODS}, return the method name; otherwise `undefined`.
 * The `ctx.db` receiver is resolved by symbol (see `denotesContextDatabase`), so a
 * renamed (`(c, args) => c.db.insert(…)`) or destructured
 * (`({ db }, args) => db.insert(…)`, `const { db } = ctx`) ctx still matches.
 */
const contextDatabaseWriteMethod = (node: TsNode): string | undefined => {
    if (!Node.isPropertyAccessExpression(node)) {
        return undefined;
    }

    const method = node.getName();

    return IDENTITY_WRITE_METHODS.has(method) && denotesContextDatabase(node.getExpression()) ? method : undefined;
};

/** A write that may carry identity columns: its method, and the argument(s) holding its document(s). */
interface IdentityWrite {
    documentArguments: TsNode[];
    method: string;
}

/**
 * The document arguments of a facade `ctx.db.<table>.<method>(…)` call. `patch` and `replace` take the id first, so
 * their document is at `arg[1]`; `insert` and `insertMany` take the document at `arg[0]`. `upsert` takes
 * `{ target, create, update }`, and both document objects are returned; `upsertMany` takes `{ target, rows }` of
 * those pairs. `patchMany` takes `[{ id, values }]` or `{ where, values }`, and each `values` is returned.
 */
const facadeDocumentArguments = (method: string, call: CallExpression): TsNode[] => {
    const [first] = call.getArguments();

    if (method === "upsert") {
        return propertyInitializers(first, ["create", "update"]);
    }

    if (method === "upsertMany") {
        return propertyInitializers(first, ["rows"]).flatMap((rows) => arrayElements(rows).flatMap((row) => propertyInitializers(row, ["create", "update"])));
    }

    if (method === "patchMany") {
        const patches = first !== undefined && Node.isArrayLiteralExpression(first) ? arrayElements(first) : [first];

        return patches.flatMap((patch) => propertyInitializers(patch, ["values"]));
    }

    const document = method === "patch" || method === "replace" ? call.getArguments()[1] : first;

    return document === undefined ? [] : [document];
};

/**
 * The identity-bearing write `call` makes, through the by-name `ctx.db.<method>(table, …)` form or the
 * `ctx.db.<table>.<method>(…)` facade (directly or through a `const` alias). `undefined` for any other call.
 */
const identityWriteOf = (call: CallExpression): IdentityWrite | undefined => {
    const callee = call.getExpression();
    const byName = contextDatabaseWriteMethod(callee);

    if (byName !== undefined) {
        // `patch` and `replace` take the table and the id before the document; `insert` takes the table before it.
        const documentIndex = byName === "patch" || byName === "replace" ? 2 : 1;
        const documentArgument = call.getArguments()[documentIndex];

        return documentArgument === undefined ? undefined : { documentArguments: [documentArgument], method: byName };
    }

    const facade = facadeWriteOf(call, FACADE_IDENTITY_WRITE_METHODS);

    // The facade is trusted only when its database is `ctx.db` itself, as the by-name form requires.
    if (facade === undefined || !denotesContextDatabase(facade.database)) {
        return undefined;
    }

    return { documentArguments: facadeDocumentArguments(facade.method, call), method: facade.method };
};

/**
 * The object literals whose identity columns a write's document argument
 * contributes: the argument itself for the single-document writes, and each
 * array element for the batch writes' row lists (`insertManyUnsafe`, and the facade's `insertMany`).
 */
const documentObjectLiterals = (documentArgument: TsNode, method: string): ObjectLiteralExpression[] => {
    if (method !== "insertManyUnsafe" && method !== "insertMany") {
        return Node.isObjectLiteralExpression(documentArgument) ? [documentArgument] : [];
    }

    if (!Node.isArrayLiteralExpression(documentArgument)) {
        return [];
    }

    const objectLiterals: ObjectLiteralExpression[] = [];

    for (const element of documentArgument.getElements()) {
        if (Node.isObjectLiteralExpression(element)) {
            objectLiterals.push(element);
        }
    }

    return objectLiterals;
};

/** The object `node` reads `field` from (`<object>.<field>`, `<object>?.<field>`, `<object>["<field>"]`), unwrapped; else `undefined`. */
const ownerPropertyObject = (node: TsNode, field: string): TsNode | undefined => {
    const access = memberAccessOf(node);

    return access?.member === field ? unwrapExpression(access.object) : undefined;
};

/** Whether `node` is an identifier resolving, by symbol, to `parameter` itself. */
const isParameterReference = (node: TsNode | undefined, parameter: ParameterDeclaration): boolean =>
    Node.isIdentifier(node) && declarationOf(node)?.compilerNode === parameter.compilerNode;

/**
 * Whether `value` resolves to the verified `args[owner]` of a PRISTINE impl
 * parameter `parameter`: `args.<owner>` / `args?.<owner>` / `args["<owner>"]`,
 * the `<owner>` element of the destructured parameter (`(ctx, { userId })`) or
 * of a `const` destructure of it (`const { userId } = args`) — directly or
 * through one `const` alias. `applyOwnerScope` stamps the parsed args BEFORE
 * `server(context, args)` runs, so each of these reads the stamped value.
 *
 * Every identifier is resolved by SYMBOL: a nested closure's own `args`, a
 * shadowing `for` / `catch` / block binding, or anything else merely spelled
 * `args` resolves elsewhere. The column NAME matching `owner` is not enough
 * either: `{ userId: args.targetUserId }` is a genuine act-as-any-user IDOR. A
 * `let` destructure or alias, a nested destructuring, or a rest element falls
 * through as NOT owner-scoped, which fails toward reporting.
 */
const resolvesToOwnerArgument = (value: TsNode, parameter: ParameterDeclaration, ownerField: string, hops = 1): boolean => {
    const object = ownerPropertyObject(value, ownerField);

    if (object !== undefined) {
        return isParameterReference(object, parameter);
    }

    const declaration = Node.isIdentifier(value) ? declarationOf(value) : undefined;

    if (Node.isBindingElement(declaration)) {
        const pattern = declaration.getParent();
        const holder = pattern.getParent();
        const isOwnerElement =
            declaration.getDotDotDotToken() === undefined && bindingKeyName(declaration) === ownerField && Node.isObjectBindingPattern(pattern);

        return (
            isOwnerElement &&
            (holder.compilerNode === parameter.compilerNode ||
                (isConstDeclaration(holder) && isParameterReference(unwrapExpression(holder.getInitializer()), parameter)))
        );
    }

    const initializer = isConstDeclaration(declaration) ? declaration.getInitializer() : undefined;

    return hops > 0 && initializer !== undefined && resolvesToOwnerArgument(initializer, parameter, ownerField, hops - 1);
};

/**
 * The values `value` can actually write: each branch of a (nested) ternary,
 * else `value` itself. The condition only picks a branch — `args.share ?
 * ctx.user.orgId : undefined` can write the caller's own org or nothing, never
 * one the caller names — so taint is judged per branch, not on the test.
 */
const writtenValues = (value: TsNode): TsNode[] => {
    const unwrapped = unwrapExpression(value) ?? value;

    return Node.isConditionalExpression(unwrapped) ? [...writtenValues(unwrapped.getWhenTrue()), ...writtenValues(unwrapped.getWhenFalse())] : [unwrapped];
};

/** Identity columns in one object literal that are written from `args` and not from `ctx`. */
const identityWritesInObjectLiteral = (
    objectLiteral: ObjectLiteralExpression,
    write: { call: CallExpression; method: string; ownerField: string | undefined; relativePath: string; scope: CallSiteScope },
    implScope: MutatorImplScope | undefined,
): OwnerFieldWriteIR[] => {
    const rows: OwnerFieldWriteIR[] = [];
    const taint = implScope === undefined ? undefined : implTaintOf(implScope);

    for (const property of objectLiteral.getProperties()) {
        let name: string | undefined;
        let value: TsNode | undefined;

        if (Node.isPropertyAssignment(property)) {
            name = propertyKeyName(property);
            value = property.getInitializer();
        } else if (Node.isShorthandPropertyAssignment(property)) {
            name = propertyKeyName(property);
            value = property.getNameNode();
        }

        if (name === undefined || value === undefined || !IDENTITY_FIELDS.has(name)) {
            continue;
        }

        // Correct: `userId: ctx.auth.userId`; offending: `userId: args.userId`.
        // Only a value ROOTED in the handler's ctx is server-scoped — merely
        // referencing ctx is not, the rule every other feeder keeps: an identity
        // column `ctx.auth.userId ?? args.userId` is an IDOR whatever its left
        // side is. Outside a mutator impl the root is resolved by
        // `isContextRooted`; inside one, by the impl's own taint model
        // (`ImplTaint`).
        const taintedBranches = writtenValues(value).filter((written) =>
            taint === undefined ? isArgumentDerived(written) && !isContextRooted(written) : taint.isTaintedValue(written, true),
        );
        const isTainted = taintedBranches.length > 0;

        if (isTainted) {
            // Recorded either way — the lint decides what to do with it. Dropping it
            // here would make the feeder the only place that knows the write
            // happened, and the `visibility` stamp is the precedent for annotating
            // rather than discarding.
            //
            // Owner-scoped ONLY when the value is, by symbol, the `args[owner]` the
            // runtime verified: `applyOwnerScope` stamps the parsed args object this
            // export's `defineMutator` `server` impl receives as its 2nd parameter,
            // and nothing else. A write anywhere in that impl, nested closures
            // included, qualifies iff it reads THAT parameter and the impl never
            // rewrites or lets it escape. A helper's or a nested function's own
            // parameters can be filled from anything, so they never qualify.
            const ownerScoped = write.ownerField === name && implScope?.pristine === true && resolvesToOwnerArgument(value, implScope.parameter, name);
            // Guarded only when EVERY branch the write can store is proven: a
            // ternary whose other branch reads an unproven `args` field still leaks it.
            const guarded = taintedBranches.every((written) => isGuardedWrite(write.call, written));

            rows.push({
                field: name,
                file: write.relativePath,
                line: startLineOf(write.call),
                method: write.method,
                scope: write.scope,
                ...(ownerScoped && { ownerScoped: true }),
                ...(guarded && { guarded: true }),
            });
        }
    }

    return rows;
};

/** One finding per column: proven owner-scoped or guarded only when every copy of it is. */
const mergeByField = (rows: OwnerFieldWriteIR[]): OwnerFieldWriteIR[] => {
    const byField = new Map<string, OwnerFieldWriteIR>();

    for (const row of rows) {
        const seen = byField.get(row.field);

        if (seen === undefined) {
            byField.set(row.field, row);
        } else {
            const merged: OwnerFieldWriteIR = { ...seen };

            if (row.ownerScoped !== true) {
                delete merged.ownerScoped;
            }

            if (row.guarded !== true) {
                delete merged.guarded;
            }

            byField.set(row.field, merged);
        }
    }

    return [...byField.values()];
};

/** Identity columns written from `args` by a single `ctx.db` write call. */
const ownerFieldWritesInCall = (call: CallExpression, relativePath: string, ownerFieldOf: (exportName: string) => string | undefined): OwnerFieldWriteIR[] => {
    const identityWrite = identityWriteOf(call);

    if (identityWrite === undefined) {
        return [];
    }

    const { method } = identityWrite;
    const objectLiterals = identityWrite.documentArguments.flatMap((documentArgument) => documentObjectLiterals(documentArgument, method));

    if (objectLiterals.length === 0) {
        return [];
    }

    const scope = callSiteScopeOf(call);
    // The owner a write may be scoped by is its mutator's: the impl it runs in, inline or declared apart.
    const implScope = mutatorImplScopeOf(call);
    const write = { call, method, ownerField: implScope === undefined ? undefined : ownerFieldOf(implScope.mutatorName), relativePath, scope };

    const rows = objectLiterals.flatMap((objectLiteral) => identityWritesInObjectLiteral(objectLiteral, write, implScope));

    // An upsert's `create` and `update` are one write: the same column tainted in both is one finding, proven only
    // when both copies are.
    return method === "upsert" ? mergeByField(rows) : rows;
};

/**
 * Discover `ctx.db` writes (`insert`, `replace`, `patch`, `insertManyUnsafe`) in
 * `lunora/` that set an ownership / identity column — `userId`, `ownerId`,
 * `tenantId`, and the like — from the handler's `args` instead of the
 * server-trusted identity. This is the `owner_field_from_args_not_auth` lint
 * input: the ownership column decides who a row belongs to, so a value taken from
 * request input lets any caller write rows owned by another user or tenant (the
 * act-as-any-user / cross-tenant IDOR vector). A column stamped from `ctx.*`, or
 * set to a fixed literal, is not recorded; only an arg-derived identity write
 * (directly, or through one local `const` hop) reaches here.
 */
const discoverOwnerFieldWrites = (
    project: Project,
    lunoraDirectory: string,
    functions: ReadonlyArray<FunctionIR> = [],
    mutators: ReadonlyArray<MutatorIR> = [],
): OwnerFieldWriteIR[] => {
    // Keyed on file + export because two modules may export the same name.
    const ownerByKey = new Map(mutators.map((entry) => [`${entry.filePath}:${entry.exportName}`, entry.owner]));
    const writes = collectCallRows(project, lunoraDirectory, (call, relativePath) =>
        ownerFieldWritesInCall(call, relativePath, (exportName) => ownerByKey.get(`${relativePath}:${exportName}`)),
    );

    // A write is admin-only when every procedure that reaches it carries platformAdmin.
    const adminByKey = new Map(functions.map((entry) => [`${entry.filePath}:${entry.exportName}`, entry.adminOnly === true]));

    // A channel or socket-facing lifecycle hook is `internal` in the registry, but a connected client triggers it with its own
    // payload. Only `internal*` procedures and the server-dispatched reactor and init hooks, which receive no client payload,
    // earn the trust that drops the finding.
    const functionByKey = new Map(functions.map((entry) => [`${entry.filePath}:${entry.exportName}`, entry]));
    const isServerDispatchedInternal = (caller: (typeof functions)[number] | undefined): boolean =>
        caller?.visibility === "internal" &&
        caller.channel === undefined &&
        (caller.lifecycle === undefined || caller.lifecycle === "reactor" || caller.lifecycle === "init");

    return withCallerVisibility(writes, functions).map((row) => {
        // Admin-only only when every named caller is a platform-admin procedure AND no untracked code reaches it.
        const callers = completeCallersOf(row.scope);
        const adminOnly = callers?.every((exportName) => adminByKey.get(`${row.file}:${exportName}`) === true) === true;
        const trustedInternal =
            row.visibility === "internal" &&
            callers?.every((exportName) => isServerDispatchedInternal(functionByKey.get(`${row.file}:${exportName}`))) === true;

        return {
            ...row,
            ...(adminOnly ? { adminOnly: true as const } : {}),
            ...(trustedInternal ? { trustedInternal: true as const } : {}),
        };
    });
};

export default discoverOwnerFieldWrites;
