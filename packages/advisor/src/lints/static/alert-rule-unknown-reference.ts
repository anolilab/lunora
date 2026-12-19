import emit from "../../finding";
import type { Finding, Lint } from "../../types";
import { declarationSiteFields } from "../helpers";

/**
 * Flags an alert rule that names something the app does not have: a function path no registered
 * function matches, a channel `defineAlerts` does not declare, or (for the channels themselves) no
 * `lunora/notify.ts` to send through.
 *
 * Each is a rule that can never do its job and says nothing about it. A scoped metric rule watching a
 * path that does not exist counts zero calls and stays quiet forever; a rule listing an undeclared channel
 * is refused when the app loads; a channel with no notify config fails on every delivery and is parked.
 *
 * Runs only when the codegen feeder supplied `context.alerts`; a runtime caller flags nothing.
 */
const alertRuleUnknownReference: Lint = {
    categories: ["SCHEMA"],
    description:
        "An alert rule references a function path or channel the app does not declare, or the app declares alert channels without `lunora/notify.ts`. Such a rule never fires, or its delivery fails and is parked.",
    facing: "INTERNAL",
    level: "WARN",
    name: "alert_rule_unknown_reference",
    remediation:
        "Scope the rule to a registered `<file>:<function>` path (or drop `path` to watch every function), list only channels declared in `defineAlerts({ channels })`, and add `lunora/notify.ts` with the chat or webhook configuration the channels send through.",
    run: (context) => {
        const { alerts } = context;

        if (alerts === undefined) {
            return [];
        }

        const known = new Set(alerts.functionPaths);
        const declared = alerts.channels === undefined ? undefined : new Set(alerts.channels);
        const findings: Finding[] = [];

        const report = (cacheKey: string, detail: string, line: number): void => {
            findings.push(emit(alertRuleUnknownReference, { cacheKey, detail, metadata: { ...declarationSiteFields({ file: alerts.file, line }) } }));
        };

        if (!alerts.hasNotify && alerts.channels !== undefined && alerts.channels.length > 0) {
            report(
                "alert_rule_unknown_reference:notify",
                "`defineAlerts` declares channels but the app has no `lunora/notify.ts`, so every alert delivery fails and is parked.",
                1,
            );
        }

        for (const rule of alerts.rules) {
            if (rule.path !== undefined && !known.has(rule.path)) {
                report(
                    `alert_rule_unknown_reference:${rule.name}:path`,
                    `Alert rule "${rule.name}" is scoped to "${rule.path}", but no registered function has that path, so the rule counts nothing and never fires.`,
                    rule.line,
                );
            }

            for (const channel of rule.channels ?? []) {
                if (declared !== undefined && !declared.has(channel)) {
                    report(
                        `alert_rule_unknown_reference:${rule.name}:channel:${channel}`,
                        `Alert rule "${rule.name}" lists the channel "${channel}", which \`defineAlerts\` does not declare.`,
                        rule.line,
                    );
                }
            }
        }

        return findings;
    },
    source: "static",
    title: "Alert rule references an unknown function or channel",
};

export default alertRuleUnknownReference;
