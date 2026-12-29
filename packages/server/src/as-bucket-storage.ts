/**
 * The runtime counterpart `_generated/shard.ts` imports to wrap `ctx.storage`.
 *
 * The implementation lives in `shared/as-bucket-storage.ts` because
 * `@lunora/runtime` needs the same tagging to build `ctx.storage` for an HTTP
 * action, and runtime must not gain a dependency on this package.
 */
export { asBucketStorage as default } from "../../../shared/as-bucket-storage";
