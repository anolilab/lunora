import type { CallExpression, Node as TsNode, Project } from "ts-morph";
import { Node } from "ts-morph";

import type { RlsProcedureIR } from "../../ir";
import { declarationLineOf, flatMapLunoraSources, stringPropertyOf } from "../ast";
import { exportedNameOf, exportedVariableDeclarationsOf } from "../attribution";
import { tablesAccessedIn } from "../database-calls";
import { classifyProcedureCall } from "../functions/classify-procedure-call";
import { rlsCallsInChain, startsAtImportedBuilder } from "./internal/chain";
import policyObjectLiterals from "./internal/policies";

/**
 * Extract the string-literal `table` property values of the policies an
 * `rls(...)` call declares (see `policyObjectLiterals` for the accepted shapes).
 *
 * When the policies cannot be enumerated statically (a function call, an imported
 * list), returns `[]` (conservative: `usesRls` is still `true` but table names are
 * unknown).
 */
const extractPolicyTables = (rlsCall: CallExpression): string[] =>
    policyObjectLiterals(rlsCall).flatMap(({ object }) => stringPropertyOf(object, "table") ?? []);

/**
 * Lint view of a builder chain: whether it carries any `.use(rls(...))` and the
 * statically-readable table names from those `rls(policies)` arguments.
 */
const rlsFromBuilderChain = (receiver: TsNode): { rlsTables: string[]; usesRls: boolean } => {
    const calls = rlsCallsInChain(receiver);

    return { rlsTables: calls.flatMap((call) => extractPolicyTables(call)), usesRls: calls.length > 0 };
};

/**
 * Read-access call sites: `ctx.db.query("table")` / `db.query("table")`,
 * `ctx.db.findMany("table", ...)` / `db.findMany("table", ...)`, and the same
 * for `findFirst` / `findFirstOrThrow` / `findUnique` / `exists` / `get` / `explain` (an RLS-gated read that returns a
 * plan, not rows), and the analytical reads (`count` / `aggregate` / `groupBy` / `rank` / `rankBefore` / `rankPage`),
 * which RLS scopes the same way. These are the public `DatabaseWriter` and facade read entry points that RLS wraps.
 * `upsert` / `upsertMany` read before they write, so they are in both sets.
 */
const READ_METHODS = new Set([
    "aggregate",
    "count",
    "exists",
    "explain",
    "findFirst",
    "findFirstOrThrow",
    "findMany",
    "findUnique",
    "get",
    "groupBy",
    "query",
    "rank",
    "rankBefore",
    "rankPage",
    "upsert",
    "upsertMany",
]);

/**
 * Write-access call sites: `ctx.db.insert("table", ...)` / `db.insert(...)`,
 * and `patch` / `replace` / `delete` (id-based, table isn't always a literal —
 * we capture the first string-literal argument when present). The batch forms
 * (`insertMany("table", …)`, `deleteMany`/`patchMany`) write through the same
 * paths, so they count as writes too — otherwise a procedure that writes a
 * policy-gated table ONLY via a batch method would slip past the
 * `rls-uncovered-table` advisor.
 */
const WRITE_METHODS = new Set([
    "delete",
    "deleteAll",
    "deleteMany",
    "deleteWhere",
    "hardDelete",
    "insert",
    "insertMany",
    "insertManyUnsafe",
    "patch",
    "patchIf",
    "patchMany",
    "patchWhere",
    "replace",
    "restore",
    "upsert",
    "upsertMany",
]);

const procedureIrFromDeclaration = (declaration: TsNode, relativePath: string): RlsProcedureIR | undefined => {
    if (!Node.isVariableDeclaration(declaration)) {
        return undefined;
    }

    const initializer = declaration.getInitializer();

    if (!initializer || !Node.isCallExpression(initializer)) {
        return undefined;
    }

    const classified = classifyProcedureCall(initializer);

    if (!classified) {
        return undefined;
    }

    const chain = classified.receiver ? rlsFromBuilderChain(classified.receiver) : { rlsTables: [], usesRls: false };
    const { tablesRead, tablesWritten } = tablesAccessedIn(declaration, READ_METHODS, WRITE_METHODS);

    return {
        exportName: exportedNameOf(declaration) ?? declaration.getName(),
        file: relativePath,
        line: declarationLineOf(declaration),
        rlsTables: chain.rlsTables,
        tablesRead,
        tablesWritten,
        usesRls: chain.usesRls,
        ...(!chain.usesRls && classified.receiver !== undefined && startsAtImportedBuilder(classified.receiver) ? { rlsUnresolved: true } : {}),
        visibility: classified.visibility,
    };
};

/**
 * Discover RLS usage for every exported Lunora procedure under the lunora source
 * directory. For each procedure, records whether its builder chain includes
 * `.use(rls(...))`, which tables the `rls(policies)` argument names, and which
 * tables the procedure reads/writes through `ctx.db`.
 *
 * Only functions registered via the **builder** form (`c.use(...).query(...)`)
 * can carry `.use(rls(...))`; the bare-factory form (`query({ handler })`) never
 * has a builder chain, so those procedures are always `usesRls: false` with empty
 * `rlsTables`. Both forms are still included so the lint can flag bare-factory
 * procedures that touch policy-covered tables.
 */
const discoverRlsProcedures = (project: Project, lunoraDirectory: string): RlsProcedureIR[] =>
    flatMapLunoraSources(project, lunoraDirectory, (sourceFile, relativePath) =>
        exportedVariableDeclarationsOf(sourceFile).flatMap((declaration) => procedureIrFromDeclaration(declaration, relativePath) ?? []),
    );

export default discoverRlsProcedures;
