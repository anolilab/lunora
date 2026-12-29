/** Re-exports `@lunora/config`'s wrangler validator under the names the CLI uses. */
export type {
    WranglerProjectValidationOptions as WranglerValidationOptions,
    WranglerValidationReport,
    WranglerProjectValidationResult as WranglerValidationResult,
} from "@lunora/config/cloudflare";
export { REQUIRED_COMPATIBILITY_DATE, REQUIRED_FLAG, validateWranglerProject as validateWrangler, validateWranglerConfig } from "@lunora/config/cloudflare";
