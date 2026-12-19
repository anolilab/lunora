/**
 * The alert-rules declaration the `alert_rule_unknown_reference` lint reads, produced by the codegen
 * feeder from `lunora/alerts.ts`. Absent for runtime callers, where the lint finds nothing.
 */

/** One rule, with only what a reference check needs. */
export interface AdvisorAlertRule {
    /** Channel names the rule lists, when it lists any. */
    channels?: string[];
    /** 1-based line of the rule. */
    line: number;
    name: string;
    /** The `<file>:<function>` path a metric rule is scoped to. */
    path?: string;
}

/** The app's `defineAlerts` declaration. */
export interface AdvisorAlerts {
    /** The declared channel names, or `undefined` when they are not a static literal, so no channel is claimed missing. */
    channels: string[] | undefined;
    /** Lunora-relative file, without `.ts`. */
    file: string;
    /** Every `<file>:<function>` path the app registers, which a scoped rule must name one of. */
    functionPaths: string[];
    /** Whether the app declares `lunora/notify.ts`, which every alert channel sends through. */
    hasNotify: boolean;
    rules: AdvisorAlertRule[];
}
