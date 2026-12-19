import { existsSync } from "node:fs";
import { join } from "node:path";

import type { AdvisorAlerts } from "@lunora/advisor";
import type { Node as TsNode, Project } from "ts-morph";
import { Node } from "ts-morph";

import { defaultExportExpression, propertyInitializer, unwrapExpression } from "./ast";
import { staticPropertyName } from "./property-name";

/** The only file an app declares its alert rules in. */
const ALERTS_FILENAME = "alerts.ts";

/** What {@link discoverAlerts} reads; the function paths and notify presence are the caller's to add. */
type DiscoveredAlerts = Omit<AdvisorAlerts, "functionPaths" | "hasNotify">;

const stringOf = (node: TsNode | undefined): string | undefined => {
    const value = unwrapExpression(node);

    return value !== undefined && (Node.isStringLiteral(value) || Node.isNoSubstitutionTemplateLiteral(value)) ? value.getLiteralText() : undefined;
};

const channelKinds = (node: TsNode | undefined): DiscoveredAlerts["channels"] => {
    const channels = unwrapExpression(node);

    if (channels === undefined || !Node.isObjectLiteralExpression(channels)) {
        return [];
    }

    return channels.getProperties().flatMap((property) => {
        if (!Node.isPropertyAssignment(property)) {
            return [];
        }

        const name = staticPropertyName(property.getNameNode());
        const kind = stringOf(propertyInitializer(unwrapExpression(property.getInitializer()), "kind"));

        return name !== undefined && (kind === "chat" || kind === "webhook") ? [{ kind, name }] : [];
    });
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
 * `undefined` when the file is absent. Metadata only, like `discoverNotifyChannels`: it feeds the advisor,
 * while the shard imports the real module, so anything not a static literal (a spread, a computed rule) is
 * left out rather than guessed at.
 */
const discoverAlerts = (project: Project, lunoraDirectory: string): DiscoveredAlerts | undefined => {
    const alertsPath = join(lunoraDirectory, ALERTS_FILENAME);

    if (!existsSync(alertsPath)) {
        return undefined;
    }

    const source = project.getSourceFile(alertsPath) ?? project.addSourceFileAtPath(alertsPath);
    const exported = defaultExportExpression(source);
    const config = exported !== undefined && Node.isCallExpression(exported) ? unwrapExpression(exported.getArguments()[0]) : undefined;
    const listed = unwrapExpression(propertyInitializer(config, "rules"));
    const rules = listed !== undefined && Node.isArrayLiteralExpression(listed) ? listed.getElements().flatMap((element) => ruleOf(element) ?? []) : [];

    return { channels: channelKinds(propertyInitializer(config, "channels")), file: "alerts", rules };
};

export { ALERTS_FILENAME, discoverAlerts };
