/** The `--remote-data` session a dev host reports to the studio, see {@link StudioHtmlConfig.remoteData}. */
export interface StudioRemoteData {
    readonly environment: string;
    /** Whether mutations write the deployed environment; `false` for a read-only session. */
    readonly writable: boolean;
}

/** Config injected into the studio document before the bundle loads. */
export interface StudioHtmlConfig {
    /** Admin token sent with admin requests; omitted (and not injected) when unset. */
    readonly adminToken?: string;

    /**
     * The host mounts `/__lunora/advisor-procedures`, so the Advisors Health tab can
     * score. Injected as `window.__LUNORA_ADVISOR_PROCEDURES__`. A separate flag from
     * {@link StudioHtmlConfig.schemaEditable}: a host can serve the schema editor
     * without this route, and the tab would then fetch a page that is not there.
     */
    readonly advisorProcedures?: boolean;

    /** Router basepath the studio mounts under (e.g. `/__lunora`, or `/` for a root server). */
    readonly basePath: string;

    /**
     * Make the data browser editable (insert/edit/delete rows). Injected as
     * `window.__LUNORA_DATA_EDITABLE__` for the bundle to read. The loopback-only
     * dev hosts (the Vite `/__lunora` route, the CLI studio server) set this so a
     * developer can edit; a static deploy leaves it off (read-only) by default.
     */
    readonly dataEditable?: boolean;

    /**
     * Set while a `lunora dev --remote-data <env>` session runs: shard rows are the deployed environment's, and the
     * studio shows a banner naming it and whether writes reach it. Injected as `window.__LUNORA_REMOTE_DATA__`.
     */
    readonly remoteData?: StudioRemoteData;

    /**
     * Whether the project's Lunora agent skills ("rules") are installed. Injected
     * as `window.__LUNORA_RULES_INSTALLED__` **only when `false`**, so the studio
     * shows a "rules not installed" banner on the loopback dev hosts (which detect
     * it) and stays quiet on a static deploy (which leaves it unset).
     */
    readonly rulesInstalled?: boolean;

    /**
     * Enable the function runner's "Run as identity" tool (execute a function as a
     * chosen user to test auth/RLS). Injected as `window.__LUNORA_RUN_AS_IDENTITY__`.
     * Like {@link StudioHtmlConfig.dataEditable}, only the loopback-only dev hosts set
     * this — forging an identity is a developer-only affordance; a static deploy
     * leaves it off so the control never renders.
     */
    readonly runAsIdentity?: boolean;

    /**
     * Enable the visual schema editor (add table / column / index, written back to
     * `lunora/schema.ts` + codegen). Injected as `window.__LUNORA_SCHEMA_EDITABLE__`.
     * Like {@link StudioHtmlConfig.dataEditable}, only the loopback-only dev hosts
     * set this — editing source + running codegen needs the project's filesystem and
     * toolchain, so a static deploy leaves it off and the diagram stays read-only.
     */
    readonly schemaEditable?: boolean;
    /** URL the studio bundle is served from (absolute, host-relative). */
    readonly scriptSrc: string;
    /** URL the compiled stylesheet is served from (absolute, host-relative). */
    readonly styleHref: string;
}

/** Minimal logger surface both Vite's `Logger` and the CLI's logger satisfy. */
export interface WarnLogger {
    error?: (message: string) => void;
    warnOnce?: (message: string) => void;
}

/** Prebuilt studio asset bytes, resolved from `@lunora/studio`'s dist. */
export interface StudioAssets {
    readonly script: Buffer;
    readonly styles: Buffer;
}
