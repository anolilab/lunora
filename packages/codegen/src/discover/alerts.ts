import { join } from "node:path";

import type { AdvisorAlerts } from "@lunora/advisor";
import type { CallExpression, Node as TsNode, Project } from "ts-morph";
import { Node } from "ts-morph";

import { isObservabilityModule } from "../module-specifiers";
import {
    declaredCallOf,
    declaresRootModule,
    defaultExportDeclaration,
    findObjectProperty,
    lunoraRelativePath,
    propertyInitializer,
    unwrapExpression,
} from "./ast";
import { callsPackageFactory } from "./callee";
import { staticPropertyName } from "./property-name";

/** The only file an app declares its alert rules in. */
const ALERTS_FILENAME = "alerts.ts";

/** What {@link discoverAlerts} reads; the function paths and notify presence are the caller's to add. */
type DiscoveredAlerts = Omit<AdvisorAlerts, "functionPaths" | "hasNotify">;

const stringOf = (node: TsNode | undefined): string | undefined => {
    const value = unwrapExpression(node);

    return value !== undefined && (Node.isStringLiteral(value) || Node.isNoSubstitutionTemplateLiteral(value)) ? value.getLiteralText() : undefined;
};

/**
 * Whether `call` is `@lunora/observability`'s `defineAlerts`, proven by its import (an alias, a namespace member
 * and a re-export through the app's own module count). A function of that name declared or imported from anywhere
 * else is no declaration, and wiring it would hand the shard a value that is not an `AlertsDefinition`.
 */
const isDefineAlertsCall = (call: CallExpression): boolean => callsPackageFactory(call, "defineAlerts", isObservabilityModule, { followReexports: true });

/** The `defineAlerts(...)` call a module's default export is, if it is one. */
const defineAlertsCallOf = (project: Project, alertsPath: string): CallExpression | undefined => {
    const source = project.getSourceFile(alertsPath) ?? project.addSourceFileAtPath(alertsPath);
    // However the default export is written: `export default`, `export { x as default }`, through a `const` or an import.
    const call = declaredCallOf(defaultExportDeclaration(source));

    return call !== undefined && isDefineAlertsCall(call) ? call : undefined;
};

/**
 * The `defineAlerts(...)` call the project declares its alert rules with: `lunora/alerts.ts` exists, is not
 * excluded by `codegen.exclude`, and its default export is that call. The one gate behind both
 * {@link declaresAlerts} (what is wired) and {@link discoverAlerts} (what the advisor reads), so the two cannot disagree.
 */
const declaredAlertsCall = (project: Project, lunoraDirectory: string): CallExpression | undefined =>
    declaresRootModule(lunoraDirectory, ALERTS_FILENAME) ? defineAlertsCallOf(project, join(lunoraDirectory, ALERTS_FILENAME)) : undefined;

/**
 * Whether the project declares alert rules (see {@link declaredAlertsCall}). A module that only shares the
 * name (an app's own `alerts` queries and mutations, with no default export) is not wired: the shard
 * imports the default export as the declaration.
 */
const declaresAlerts = (project: Project, lunoraDirectory: string): boolean => declaredAlertsCall(project, lunoraDirectory) !== undefined;

/**
 * The channel names the config declares, or `undefined` when they cannot be read statically (a spread, a
 * computed key, `channels` passed as a variable): the lint then makes no claim about which channels exist.
 */
const channelNames = (config: TsNode | undefined): string[] | undefined => {
    if (config === undefined || !Node.isObjectLiteralExpression(config)) {
        return undefined;
    }

    const property = findObjectProperty(config, "channels");
    const decided = property?.getStart() ?? -1;

    // A spread (or a computed key) written after `channels`, or anywhere when there is none, can supply or replace them.
    for (const entry of config.getProperties()) {
        const overrides = Node.isSpreadAssignment(entry) || staticPropertyName(entry.getNameNode()) === undefined;

        if (overrides && entry.getStart() > decided) {
            return undefined;
        }
    }

    if (property === undefined) {
        return [];
    }

    const channels = Node.isPropertyAssignment(property) ? unwrapExpression(property.getInitializer()) : undefined;

    if (channels === undefined || !Node.isObjectLiteralExpression(channels)) {
        return undefined;
    }

    const names: string[] = [];

    for (const entry of channels.getProperties()) {
        const name = Node.isPropertyAssignment(entry) || Node.isShorthandPropertyAssignment(entry) ? staticPropertyName(entry.getNameNode()) : undefined;

        if (name === undefined) {
            return undefined;
        }

        names.push(name);
    }

    return names;
};

const ruleOf = (node: TsNode): DiscoveredAlerts["rules"][number] | undefined => {
    const rule = unwrapExpression(node);

    if (rule === undefined || !Node.isObjectLiteralExpression(rule)) {
        return undefined;
    }

    const name = stringOf(propertyInitializer(rule, "name"));

    if (name === undefined) {
        return undefined;
    }

    const path = stringOf(propertyInitializer(rule, "path"));
    const listed = unwrapExpression(propertyInitializer(rule, "channels"));
    const channels =
        listed !== undefined && Node.isArrayLiteralExpression(listed) ? listed.getElements().flatMap((element) => stringOf(element) ?? []) : undefined;

    return { ...(channels === undefined ? {} : { channels }), line: rule.getStartLineNumber(), name, ...(path === undefined ? {} : { path }) };
};

/**
 * Read the rules and channels the project declares in `lunora/alerts.ts` (`defineAlerts({...})`), or
 * `undefined` when the project declares none (see {@link declaresAlerts}). Metadata only, like
 * `discoverNotifyChannels`: it feeds the advisor, while the shard imports the real module, so a rule that
 * is not a static literal (a spread, a computed entry) is left out rather than guessed at.
 */
const discoverAlerts = (project: Project, lunoraDirectory: string): DiscoveredAlerts | undefined => {
    const call = declaredAlertsCall(project, lunoraDirectory);

    if (call === undefined) {
        return undefined;
    }

    const config = unwrapExpression(call.getArguments()[0]);
    const listed = unwrapExpression(propertyInitializer(config, "rules"));
    const rules = listed !== undefined && Node.isArrayLiteralExpression(listed) ? listed.getElements().flatMap((element) => ruleOf(element) ?? []) : [];

    // The file that holds the declaration, which is not `alerts.ts` when that only re-exports it: the rule lines are read from it.
    const file = lunoraRelativePath(lunoraDirectory, call.getSourceFile().getFilePath());

    return { channels: channelNames(config), file, rules };
};

export { ALERTS_FILENAME, declaresAlerts, discoverAlerts };
