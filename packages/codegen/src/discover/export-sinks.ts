import type { AdvisorExportSink } from "@lunora/advisor";
import type { CallExpression, Expression, ObjectLiteralExpression, Project } from "ts-morph";
import { Node, SyntaxKind } from "ts-morph";

import { descendantsOfKind, listSecurityScanFiles, propertyKeyName } from "./ast";

/** The three CDC export-sink factories the runtime ships (plan 170). */
const SINK_FACTORIES = new Set<AdvisorExportSink["factory"]>(["defineExportSink", "r2Sink", "webhookExportSink"]);

/** The initializer of a plain `name: value` property of an object literal, or `undefined` when it is absent or not that form. */
const literalProperty = (object: ObjectLiteralExpression, name: string): Expression | undefined => {
    const property = object.getProperties().find((candidate) => Node.isPropertyAssignment(candidate) && propertyKeyName(candidate) === name);

    return property && Node.isPropertyAssignment(property) ? property.getInitializer() : undefined;
};

/** The factory name of a `<factory>({ … })` call, or `undefined` when the callee is not one of the sink factories. */
const sinkFactoryOf = (call: CallExpression): AdvisorExportSink["factory"] | undefined => {
    const callee = call.getExpression();

    if (!Node.isIdentifier(callee)) {
        return undefined;
    }

    const name = callee.getText() as AdvisorExportSink["factory"];

    return SINK_FACTORIES.has(name) ? name : undefined;
};

/** Static-analysis result for a factory's config argument: which keys are present, which are empty-string literals, whether it was analyzable at all. */
interface ConfigFacts {
    analyzable: boolean;
    emptyKeys: string[];
    presentKeys: string[];
}

/**
 * Read the config object literal's keys. A spread (`{ ...base }`) could supply any
 * required key, so its presence makes the config non-analyzable (the lint then
 * skips rather than false-alarms). A present key whose value is an empty string
 * literal (`url: ""`) is recorded as empty — the lint treats it as missing.
 */
const analyzeConfig = (literal: ObjectLiteralExpression): ConfigFacts => {
    const presentKeys: string[] = [];
    const emptyKeys: string[] = [];

    for (const property of literal.getProperties()) {
        if (Node.isSpreadAssignment(property)) {
            return { analyzable: false, emptyKeys: [], presentKeys: [] };
        }

        if (Node.isPropertyAssignment(property)) {
            const key = propertyKeyName(property);

            presentKeys.push(key);

            const initializer = property.getInitializer();

            if (initializer && Node.isStringLiteral(initializer) && initializer.getLiteralText() === "") {
                emptyKeys.push(key);
            }

            continue;
        }

        if (Node.isShorthandPropertyAssignment(property) || Node.isMethodDeclaration(property) || Node.isGetAccessorDeclaration(property)) {
            presentKeys.push(propertyKeyName(property));
        }
    }

    return { analyzable: true, emptyKeys, presentKeys };
};

/**
 * Discover CDC export-sink constructions (`defineExportSink` / `webhookExportSink`
 * / `r2Sink`) across the security scan set — `lunora/` plus the worker entry,
 * where sinks are actually declared (see {@link listSecurityScanFiles}) — the
 * `export_sink_misconfigured`
 * lint input. Each records which config keys were present (and which were an empty
 * string) so the lint can flag a sink missing a required field. A call whose first
 * argument is not an object literal (a variable, a spread) is recorded as
 * `analyzable: false` so the lint skips it rather than raising a false alarm.
 */
const discoverExportSinks = (project: Project, lunoraDirectory: string): AdvisorExportSink[] => {
    const sinks: AdvisorExportSink[] = [];

    for (const { displayPath, filePath } of listSecurityScanFiles(lunoraDirectory)) {
        const sourceFile = project.getSourceFile(filePath) ?? project.addSourceFileAtPath(filePath);

        for (const call of descendantsOfKind(sourceFile, SyntaxKind.CallExpression)) {
            const factory = sinkFactoryOf(call);

            if (factory === undefined) {
                continue;
            }

            const argument = call.getArguments()[0];
            const facts =
                argument && Node.isObjectLiteralExpression(argument) ? analyzeConfig(argument) : { analyzable: false, emptyKeys: [], presentKeys: [] };

            sinks.push({
                analyzable: facts.analyzable,
                emptyKeys: facts.emptyKeys,
                factory,
                file: displayPath,
                line: call.getStartLineNumber(),
                presentKeys: facts.presentKeys,
            });
        }
    }

    return sinks;
};

/** A `webhookExportSink({ filter: { tables: [...] } })` call whose table list is written out as string literals. */
interface WebhookFilterTables {
    file: string;
    line: number;
    tables: string[];
}

/** The string-literal entries of a webhook sink's `filter.tables`, or `undefined` when it is absent or not a plain literal list. */
const literalFilterTables = (call: CallExpression): string[] | undefined => {
    const config = sinkFactoryOf(call) === "webhookExportSink" ? call.getArguments()[0] : undefined;
    const filter = config && Node.isObjectLiteralExpression(config) ? literalProperty(config, "filter") : undefined;
    const list = filter && Node.isObjectLiteralExpression(filter) ? literalProperty(filter, "tables") : undefined;

    if (!list || !Node.isArrayLiteralExpression(list)) {
        return undefined;
    }

    const entries = list.getElements();

    return entries.every((entry) => Node.isStringLiteral(entry)) ? entries.map((entry) => entry.getLiteralText()) : undefined;
};

/**
 * The literal `filter.tables` of every `webhookExportSink(...)` call. A list codegen cannot read whole (a variable, a
 * spread, a computed entry) is skipped rather than half-read: this feeds a check that fails the build, so it only speaks
 * about names it can see.
 */
const discoverWebhookFilterTables = (project: Project, lunoraDirectory: string): WebhookFilterTables[] => {
    const found: WebhookFilterTables[] = [];

    for (const { displayPath, filePath } of listSecurityScanFiles(lunoraDirectory)) {
        const sourceFile = project.getSourceFile(filePath) ?? project.addSourceFileAtPath(filePath);

        for (const call of descendantsOfKind(sourceFile, SyntaxKind.CallExpression)) {
            const tables = literalFilterTables(call);

            if (tables !== undefined) {
                found.push({ file: displayPath, line: call.getStartLineNumber(), tables });
            }
        }
    }

    return found;
};

export type { WebhookFilterTables };
export { discoverWebhookFilterTables };
export default discoverExportSinks;
