/**
 * `ctx.db` call shapes the feeders read: which receiver is the database, the
 * table and options a read addresses, and the tables a procedure touches. The
 * receiver goes through the shared ctx resolver (`context-root`), so a renamed
 * or destructured ctx reaches the same calls.
 */
import type { CallExpression, Node as TsNode } from "ts-morph";
import { Node, SyntaxKind } from "ts-morph";

import { descendantsOfKind } from "./ast";
import { denotesContextDatabase } from "./context-root";

/**
 * True when `receiver` is the database accessor: anything named `db` by
 * shape (`ctx.db`, `this.db`, a bare `db`, as every feeder has always matched
 * it), or a binding resolving to `ctx.db` under another name
 * (`const database = ctx.db`).
 */
const isDatabaseAccessor = (receiver: TsNode): boolean =>
    (Node.isPropertyAccessExpression(receiver) && receiver.getName() === "db") ||
    (Node.isIdentifier(receiver) && receiver.getText() === "db") ||
    denotesContextDatabase(receiver);

/** Whether `call` is `<database>.<method>(...)` for a method in `methods`. */
const isDatabaseMethodCall = (call: CallExpression, methods: ReadonlySet<string> | string): boolean => {
    const callee = call.getExpression();

    if (!Node.isPropertyAccessExpression(callee)) {
        return false;
    }

    const name = callee.getName();

    return (typeof methods === "string" ? name === methods : methods.has(name)) && isDatabaseAccessor(callee.getExpression());
};

/**
 * List reads whose options object the `ctx.db` read feeders inspect. Only
 * `findMany` / `findFirst` / `findFirstOrThrow` / `findUnique` take an options
 * object — the by-id `get` is id-only and the fluent `query(...)` reader carries
 * no options object, so both are excluded.
 *
 * `findUnique` takes an ordinary `where` and reads up to two rows in creation order to assert
 * there is only one, so an index can serve its sort as it does the other list reads'.
 *
 * A read method missing from this set is INVISIBLE to every feeder that reads
 * through `readTargetOf` — the soft-delete, relation-load and find-read analyses — so adding
 * one to the facade means adding it here in the same change. `explain` is left out on purpose: it takes
 * no `with`/`select` and returns a plan rather than rows, so neither analysis has anything to learn from it.
 */
const READ_METHODS = new Set(["findFirst", "findFirstOrThrow", "findMany", "findUnique"]);

/**
 * The `(table, options)` a `ctx.db` list read addresses, or `undefined` when the
 * call isn't one. Matched by receiver **shape** (not import origin), fail-closed,
 * in both surface forms Lunora exposes. Facade form
 * `ctx.db.<table>.findMany(options?)` — the form real app code writes — puts the
 * table in the receiver's property name and the options object at argument 0.
 * Table-arg form `ctx.db.findMany("table", options?)` puts the table in the
 * string-literal argument 0 and the options object at argument 1. `table` is `""`
 * when the table-arg form's first argument isn't a string literal (a dynamic
 * table — not lintable).
 */
const readTargetOf = (call: CallExpression): { options: TsNode | undefined; table: string } | undefined => {
    const callee = call.getExpression();

    if (!Node.isPropertyAccessExpression(callee) || !READ_METHODS.has(callee.getName())) {
        return undefined;
    }

    const receiver = callee.getExpression();

    // Table-arg form: the receiver is `ctx.db` (property named `db`) or a bare `db`.
    if (isDatabaseAccessor(receiver)) {
        // eslint-disable-next-line @typescript-eslint/no-use-before-define -- the table reader sits with the other per-call helpers below
        return { options: call.getArguments()[1], table: tableArgumentOf(call) };
    }

    // Facade form: the receiver is `ctx.db.<table>` (or `db.<table>`) — its inner
    // expression is the `db` accessor and its own name is the table.
    if (Node.isPropertyAccessExpression(receiver) && isDatabaseAccessor(receiver.getExpression())) {
        return { options: call.getArguments()[0], table: receiver.getName() };
    }

    return undefined;
};

/** String-literal first argument of a `ctx.db.<method>("table", ...)` call, or `""` when the argument is not a string literal (dynamic table — not lintable). */
const tableArgumentOf = (call: CallExpression): string => {
    const argument = call.getArguments()[0];

    return argument && Node.isStringLiteral(argument) ? argument.getLiteralText() : "";
};

/**
 * The table a `methodSet` call on the database addresses: the string-literal first argument of
 * `ctx.db.<method>("table", ...)` (`""` when it is not a literal), or the receiver's name in the
 * facade form `ctx.db.<table>.<method>(...)`. `undefined` when the call is neither.
 */
const accessedTableOf = (call: CallExpression, methodSet: ReadonlySet<string>): string | undefined => {
    const callee = call.getExpression();

    if (!Node.isPropertyAccessExpression(callee) || !methodSet.has(callee.getName())) {
        return undefined;
    }

    const receiver = callee.getExpression();

    if (isDatabaseAccessor(receiver)) {
        return tableArgumentOf(call);
    }

    return Node.isPropertyAccessExpression(receiver) && isDatabaseAccessor(receiver.getExpression()) ? receiver.getName() : undefined;
};

/**
 * Discover the set of tables read and written inside the lexical scope of the
 * exported procedure binding (including helper closures in the body), against
 * the caller's read/write method sets.
 */
const tablesAccessedIn = (
    declaration: TsNode,
    readMethods: ReadonlySet<string>,
    writeMethods: ReadonlySet<string>,
): { tablesRead: string[]; tablesWritten: string[] } => {
    const tablesRead = new Set<string>();
    const tablesWritten = new Set<string>();

    for (const call of descendantsOfKind(declaration, SyntaxKind.CallExpression)) {
        // A method in both sets (an upsert reads, then writes) is recorded as both.
        const read = accessedTableOf(call, readMethods);
        const written = accessedTableOf(call, writeMethods);

        if (read) {
            tablesRead.add(read);
        }

        if (written) {
            tablesWritten.add(written);
        }
    }

    return { tablesRead: [...tablesRead], tablesWritten: [...tablesWritten] };
};

export { isDatabaseAccessor, isDatabaseMethodCall, READ_METHODS, readTargetOf, tablesAccessedIn };
