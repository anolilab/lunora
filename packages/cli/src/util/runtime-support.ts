/**
 * The oldest runtimes Lunora supports, for the CLI and for a self-hosted server alike. `lunora doctor` checks Bun's, since Bun does
 * not enforce `engines`, and CI runs the suites on it as well as on the release the generated image uses.
 */
const MINIMUM_BUN_VERSION = "1.4.5";

/** Also the lower bound of this package's own `engines.node`. */
const MINIMUM_NODE_VERSION = "22.15.0";

export { MINIMUM_BUN_VERSION, MINIMUM_NODE_VERSION };
