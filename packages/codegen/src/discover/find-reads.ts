import type { CallExpression, Node as TsNode, ObjectLiteralExpression, Project } from "ts-morph";
import { Node } from "ts-morph";

import type { FindReadIR } from "../ir";
import { collectCallRows, findObjectProperty, isConstDeclaration, propertyInitializer, propertyKeyName, unwrapExpression } from "./ast";
import { isDatabaseAccessor, readTargetOf } from "./database-calls";

/**
 * The list reads whose sort an index can serve. `findUnique` belongs here too: it
 * takes an ordinary `where` and reads up to two rows in creation order to assert
 * there is only one, which a prefix index answers without sorting every match.
 */
const ORDERED_METHODS = new Set(["findFirst", "findFirstOrThrow", "findMany", "findUnique"]);

/** `where` keys that combine predicates rather than name a field. */
const WHERE_COMBINATORS = new Set(["AND", "NOT", "OR"]);

/**
 * Whether `node` is an object literal whose every member is a plain `key: value`
 * with a literal key: a spread, shorthand, method or computed key could supply or
 * override a property the feeder reads by name.
 */
const isLiteralKeyedObject = (node: TsNode | undefined): node is ObjectLiteralExpression =>
    Node.isObjectLiteralExpression(node) &&
    node.getProperties().every((property) => Node.isPropertyAssignment(property) && !Node.isComputedPropertyName(property.getNameNode()));

/**
 * Whether a `where` value pins its field: anything but an operator object other
 * than a lone `{ eq }` (long or shorthand). An operator object the feeder cannot
 * read member by member, such as a spread, could hold that `eq`, so it counts as pinned.
 */
const pinsField = (value: TsNode | undefined): boolean => {
    const unwrapped = unwrapExpression(value);

    if (!Node.isObjectLiteralExpression(unwrapped)) {
        return true;
    }

    const operators = unwrapped.getProperties().map((operator) => {
        if (Node.isShorthandPropertyAssignment(operator)) {
            return operator.getName();
        }

        return Node.isPropertyAssignment(operator) && !Node.isComputedPropertyName(operator.getNameNode()) ? propertyKeyName(operator) : undefined;
    });

    return operators.includes(undefined) || (operators.length === 1 && operators[0] === "eq");
};

/** The fields a `where` object pins by equality, or `undefined` when it cannot be read field by field. */
const pinnedFieldsOf = (value: TsNode | undefined): string[] | undefined => {
    const where = unwrapExpression(value);

    if (!Node.isObjectLiteralExpression(where)) {
        return undefined;
    }

    const pinned: string[] = [];

    for (const property of where.getProperties()) {
        const shorthand = Node.isShorthandPropertyAssignment(property);

        if (!shorthand && (!Node.isPropertyAssignment(property) || Node.isComputedPropertyName(property.getNameNode()))) {
            return undefined;
        }

        const field = shorthand ? property.getName() : propertyKeyName(property);

        // A combinator's fields still reach the SQL `WHERE`, so they could pin an index the read walks.
        if (WHERE_COMBINATORS.has(field)) {
            return undefined;
        }

        if (shorthand || pinsField(property.getInitializer())) {
            pinned.push(field);
        }
    }

    return pinned;
};

/** Whether `orderBy` leaves creation order in place, or `undefined` when it is not a literal list of literal keys. */
const isCreationOrdered = (value: TsNode | undefined, pinned: ReadonlyArray<string>): boolean | undefined => {
    const orderBy = unwrapExpression(value);

    if (!Node.isArrayLiteralExpression(orderBy)) {
        return undefined;
    }

    const keys: string[] = [];

    for (const element of orderBy.getElements()) {
        const entry = unwrapExpression(element);

        if (!Node.isObjectLiteralExpression(entry)) {
            return undefined;
        }

        for (const property of entry.getProperties()) {
            if (!Node.isPropertyAssignment(property) || Node.isComputedPropertyName(property.getNameNode())) {
                return undefined;
            }

            keys.push(propertyKeyName(property));
        }
    }

    return keys.every((key) => key === "_creationTime" || pinned.includes(key));
};

/** A `findMany` / `findFirst` / `findFirstOrThrow` / `findUnique` read from its options object. */
const listReadOf = (read: Omit<FindReadIR, "creationOrdered" | "pinned">, value: TsNode | undefined): FindReadIR => {
    const options = unwrapExpression(value);

    if (options === undefined) {
        return { ...read, creationOrdered: true, pinned: [] };
    }

    if (!isLiteralKeyedObject(options)) {
        return read;
    }

    const pinned = findObjectProperty(options, "where") === undefined ? [] : pinnedFieldsOf(propertyInitializer(options, "where"));

    if (pinned === undefined) {
        return read;
    }

    return {
        ...read,
        creationOrdered: findObjectProperty(options, "orderBy") === undefined || isCreationOrdered(propertyInitializer(options, "orderBy"), pinned),
        pinned,
    };
};

/** The fields an `upsert`'s `target` names (one string or a list of them), or `undefined` when they are not literals. */
const upsertTargetOf = (value: TsNode | undefined): string[] | undefined => {
    const options = unwrapExpression(value);

    if (!isLiteralKeyedObject(options)) {
        return undefined;
    }

    const target = unwrapExpression(propertyInitializer(options, "target"));

    if (Node.isStringLiteral(target)) {
        return [target.getLiteralText()];
    }

    if (!Node.isArrayLiteralExpression(target)) {
        return undefined;
    }

    const fields = target.getElements().map((element) => unwrapExpression(element));

    return fields.every((field) => Node.isStringLiteral(field)) ? fields.map((field) => field.getLiteralText()) : undefined;
};

/**
 * The table a facade receiver names: `ctx.db.<table>` itself, or a `const` bound
 * to it (`const t = ctx.db.feedback; t.findMany(…)`). Followed by symbol, one hop,
 * and only through `const`, which cannot be repointed after its initializer ran.
 */
const facadeTableOf = (receiver: TsNode): string | undefined => {
    const accessor = Node.isIdentifier(receiver)
        ? unwrapExpression(
              receiver
                  .getSymbol()
                  ?.getDeclarations()
                  .find((declaration) => isConstDeclaration(declaration))
                  ?.getInitializer(),
          )
        : receiver;

    return Node.isPropertyAccessExpression(accessor) && isDatabaseAccessor(accessor.getExpression()) ? accessor.getName() : undefined;
};

/** The fields an `exists(where?)` pins; with no `where` it reads the whole table, pinning nothing. */
const existsPinsOf = (where: TsNode | undefined): string[] | undefined => (where === undefined ? [] : pinnedFieldsOf(where));

/**
 * One read that names no index. Besides the list reads, the facade's `exists(where)`
 * and `upsert({ target })` look their row up with a creation-ordered `findFirst`
 * over that `where` / those `target` fields, so they walk the same index.
 */
const findReadOf = (call: CallExpression, file: string): FindReadIR | undefined => {
    const callee = call.getExpression();

    if (!Node.isPropertyAccessExpression(callee)) {
        return undefined;
    }

    const method = callee.getName();
    const line = call.getStartLineNumber();

    const target = ORDERED_METHODS.has(method) ? readTargetOf(call) : undefined;

    if (target !== undefined) {
        return listReadOf({ file, line, table: target.table }, target.options);
    }

    const table = facadeTableOf(callee.getExpression());
    const [argument] = call.getArguments();

    if (table === undefined) {
        return undefined;
    }

    if (ORDERED_METHODS.has(method)) {
        return listReadOf({ file, line, table }, argument);
    }

    if (method !== "exists" && method !== "upsert") {
        return undefined;
    }

    const read = { file, line, table };
    const pinned = method === "upsert" ? upsertTargetOf(argument) : existsPinsOf(argument);

    return pinned === undefined ? read : { ...read, creationOrdered: true, pinned };
};

/**
 * Discover every `ctx.db` read that names no index but sorts — `findMany` /
 * `findFirst` / `findFirstOrThrow` / `findUnique`, and the facade's `exists` / `upsert` — under the
 * lunora source directory: the `duplicate_index` input that keeps a prefix index
 * a creation-ordered read walks in order. Every call site counts, helpers
 * included, because which index a read can use does not depend on who calls it.
 * A table accessor held in a `const` (`const t = ctx.db.feedback`) is followed
 * one hop; one passed in as a parameter is not.
 */
const discoverFindReads = (project: Project, lunoraDirectory: string): FindReadIR[] => collectCallRows(project, lunoraDirectory, findReadOf);

export default discoverFindReads;
