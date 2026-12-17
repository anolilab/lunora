/**
 * The worker variables `lunora dev --remote-data <env>` sets (plan 798): the CLI writes them into the session's temp
 * wrangler config, and a shard that finds them follows the deployed shard of its own name read-only.
 */

/** The loopback proxy URL a shard posts follow frames to; its presence is what turns the mode on. */
const REMOTE_DATA_PROXY_VAR = "LUNORA_REMOTE_DATA_PROXY";

/** The per-session key the proxy checks, so no other local process can read deployed rows through it. */
const REMOTE_DATA_KEY_VAR = "LUNORA_REMOTE_DATA_KEY";

/** The environment the session follows, for messages and log lines only. */
const REMOTE_DATA_ENVIRONMENT_VAR = "LUNORA_REMOTE_DATA_ENV";

export { REMOTE_DATA_ENVIRONMENT_VAR, REMOTE_DATA_KEY_VAR, REMOTE_DATA_PROXY_VAR };
