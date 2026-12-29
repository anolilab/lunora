/**
 * The oldest Bun release Lunora supports, for the CLI and for a self-hosted server alike. This is the one place that states it:
 * `lunora doctor` checks it, the generated server's manifest declares it, and CI runs the suites on it as well as on the release
 * the generated image uses.
 */
const MINIMUM_BUN_VERSION = "1.4.5";

export default MINIMUM_BUN_VERSION;
