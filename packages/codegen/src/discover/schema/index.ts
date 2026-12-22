import { dirname } from "node:path";

import { LunoraError } from "@lunora/errors";
import type { CallExpression, Node as TsNode, Project, SourceFile } from "ts-morph";
import { Node, SyntaxKind } from "ts-morph";

import { globalVectorIndexMessage } from "../../../../../shared/global-vector-index";
import { diagnosticAt } from "../../diagnostics";
import type { SchemaIR, TableIR, VectorIndexIR } from "../../ir";
import { resolveObjectLiteral } from "../../parse-validator";
import { descendantsOfKind } from "../ast";
import { applyExtensions, parseStandaloneVectorIndexes } from "./internal/extensions";
import type { SchemaChainLink } from "./internal/properties";
import { chainedStringLiteralArgument, exportedDefineSchemaCall, exportedSchemaChain, getBooleanProperty, getStringProperty } from "./internal/properties";
import { siteLocatorFor } from "./internal/sites";
import { parseBaseTables } from "./internal/table-builder";

/** Recognised Cloudflare DO data-residency jurisdictions — the literals a `.jurisdiction("…")` call may carry. */
const JURISDICTIONS = new Set<NonNullable<SchemaIR["jurisdiction"]>>(["eu", "fedramp", "us"]);

/**
 * The `.jurisdiction("…")` call on the exported schema's chain (see {@link exportedSchemaChain}) and
 * its literal, or `undefined` when absent. Throws on an unrecognised literal so a typo fails loudly
 * rather than emitting an invalid jurisdiction.
 */
const jurisdictionOf = (chain: ReadonlyArray<SchemaChainLink>): { call: CallExpression; value: NonNullable<SchemaIR["jurisdiction"]> } | undefined =>
    chainedStringLiteralArgument(chain, "jurisdiction", "jurisdiction", JURISDICTIONS, '"eu", "us", or "fedramp"');

/**
 * Whether that `.jurisdiction("…", { pinAuth: true })` call carries the acknowledgement that DO-backed
 * auth moves into the jurisdiction. Only a literal `true` counts: anything codegen cannot read is not
 * an acknowledgement.
 */
const pinsAuth = (jurisdictionCall: CallExpression | undefined): boolean => {
    const options = jurisdictionCall?.getArguments()[1];

    return options !== undefined && Node.isObjectLiteralExpression(options) && getBooleanProperty(options, "pinAuth") === true;
};

/** Recognised `.rls(...)` mode literals — currently only `"required"`. */
const RLS_MODES = new Set<NonNullable<SchemaIR["rlsMode"]>>(["required"]);

/**
 * The `.rls("required")` link's literal on the exported schema's chain, or `undefined` when absent.
 * Throws on an unrecognised literal so a typo fails loudly rather than silently
 * treating the schema as RLS-unenforced. See {@link chainedStringLiteralArgument}.
 */
const rlsModeOf = (chain: ReadonlyArray<SchemaChainLink>): SchemaIR["rlsMode"] =>
    chainedStringLiteralArgument(chain, "rls", "rls mode", RLS_MODES, '"required"')?.value;

/**
 * The tables a standalone aggregate block names — `defineSchema(tables, vectors, { name:
 * defineAggregateIndex(name, { on: "table", … }) })` — or `undefined` when any entry cannot
 * be read. An unreadable entry could name any table, so the caller then marks every table.
 */
const standaloneAggregateTables = (argument: TsNode): Set<string> | undefined => {
    if (!Node.isObjectLiteralExpression(argument)) {
        return undefined;
    }

    const tables = new Set<string>();

    for (const property of argument.getProperties()) {
        const initializer = Node.isPropertyAssignment(property) ? property.getInitializer() : undefined;

        if (!initializer || !Node.isCallExpression(initializer)) {
            return undefined;
        }

        const callee = initializer.getExpression();
        const options = initializer.getArguments()[1];
        const on = options && Node.isObjectLiteralExpression(options) ? getStringProperty(options, "on") : undefined;

        if (!Node.isIdentifier(callee) || callee.getText() !== "defineAggregateIndex" || on === undefined) {
            return undefined;
        }

        tables.add(on);
    }

    return tables;
};

/**
 * Mark each table a standalone aggregate index names as `aggregateIndexed`, so a `count()`
 * on it is not reported as a scan. An argument that cannot be read marks every table.
 */
const markStandaloneAggregates = (tables: TableIR[], argument: TsNode | undefined): void => {
    if (argument === undefined) {
        return;
    }

    const named = standaloneAggregateTables(argument);

    for (const table of tables) {
        if (named === undefined || named.has(table.name)) {
            table.aggregateIndexed = true;
        }
    }
};

/**
 * Load `<projectRoot>/lunora/schema.ts`, find `defineSchema({...})`, and
 * return a structural IR. Throws if the file or call cannot be found.
 */
const discoverSchema = (project: Project, schemaPath: string, projectRoot?: string): SchemaIR => {
    const file: SourceFile = project.addSourceFileAtPath(schemaPath);

    const defineSchemaCalls = descendantsOfKind(file, SyntaxKind.CallExpression).filter((call) => {
        const callee = call.getExpression();

        return Node.isIdentifier(callee) && callee.getText() === "defineSchema";
    });
    const [firstCall, secondCall] = defineSchemaCalls;

    if (!firstCall) {
        throw new LunoraError("INTERNAL", `defineSchema() not found in ${schemaPath}`);
    }

    // With several, the one the default export is built on: the shard serves that schema, and
    // reading another would describe tables and settings it does not have.
    const defineSchemaCall = secondCall === undefined ? firstCall : exportedDefineSchemaCall(file, defineSchemaCalls);

    if (defineSchemaCall === undefined) {
        throw diagnosticAt(
            secondCall as CallExpression,
            "the file calls defineSchema() more than once, and its default export is not built on one of them through const bindings: export the schema it serves, so codegen reads that one",
        );
    }

    const argument = defineSchemaCall.getArguments()[0];

    if (!argument || !Node.isObjectLiteralExpression(argument)) {
        throw diagnosticAt(defineSchemaCall, "defineSchema() expects an object literal");
    }

    const locate = siteLocatorFor(dirname(schemaPath));
    const tables: TableIR[] = parseBaseTables(argument, locate);

    // Standalone vector indexes live in the optional second argument (Shape B).
    const standaloneArgument = defineSchemaCall.getArguments()[1];
    const standaloneIndexes = Node.isExpression(standaloneArgument) ? resolveObjectLiteral(standaloneArgument) : undefined;
    const standaloneVectorIndexes = standaloneIndexes === undefined ? [] : parseStandaloneVectorIndexes(standaloneIndexes, locate);

    // Merge chained `.extend(...)` extensions, mutating `tables` and collecting
    // their standalone vector indexes.
    const { unresolved: unresolvedExtensions, vectorIndexes: extensionStandaloneVectorIndexes } = applyExtensions(
        defineSchemaCall,
        tables,
        projectRoot,
        locate,
    );

    // Standalone aggregate indexes live in the optional third argument; extension
    // tables are merged above, so they are marked too.
    markStandaloneAggregates(tables, defineSchemaCall.getArguments()[2]);

    // Flatten inline Shape A indexes (hoisted with their owning table) plus Shape B
    // plus extension-contributed standalone vector indexes.
    const vectorIndexes: VectorIndexIR[] = [...tables.flatMap((table) => table.vectorIndexes), ...standaloneVectorIndexes, ...extensionStandaloneVectorIndexes];

    // Same rule as `defineSchema`'s `validateGlobalVectors`, surfaced at generate
    // time: vector sync is a shard write hook, and a `.global()` table's writes
    // never take the shard path, so the index would stay empty.
    const globalTables = new Set(tables.filter((table) => table.shardMode === "global").map((table) => table.name));
    const globalVectorIndex = vectorIndexes.find((index) => globalTables.has(index.table));

    if (globalVectorIndex) {
        throw diagnosticAt(defineSchemaCall, globalVectorIndexMessage(globalVectorIndex.table, globalVectorIndex.name));
    }

    const chain = exportedSchemaChain(defineSchemaCall);
    const jurisdiction = jurisdictionOf(chain);

    return {
        jurisdiction: jurisdiction?.value,
        ...(pinsAuth(jurisdiction?.call) ? { jurisdictionPinsAuth: true as const } : {}),
        rlsMode: rlsModeOf(chain),
        tables,
        ...(unresolvedExtensions ? { unresolvedExtensions: true as const } : {}),
        vectorIndexes,
    };
};

export default discoverSchema;
