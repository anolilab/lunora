/**
 * Make the standalone scaffold in the working directory servable by `--target node`: the template also binds two Durable Objects
 * only Cloudflare has (the shard registry and the admin-token revocations), which that target refuses on any runtime.
 */
import { editFile } from "./edit-file.mjs";

const removeAll = (path, patterns) =>
    editFile(
        path,
        patterns.map((pattern) => [pattern, ""]),
    );

removeAll("wrangler.jsonc", [
    /\{\s*"name": "SHARD_REGISTRY",\s*"class_name": "ShardRegistryDO"\s*\},?/u,
    /\{\s*"name": "ADMIN_REVOCATIONS",\s*"class_name": "AdminRevocationDO"\s*\},?/u,
    /,\s*"ShardRegistryDO"(?=\s*\])/u,
    /\{\s*"tag": "v2",\s*"new_sqlite_classes": \[\s*"AdminRevocationDO"\s*\]\s*\},?/u,
]);
removeAll("src/server.ts", [
    /^ {4}\.adminRevocations\(.*\n/mu,
    /^ {4}\.shardRegistry\(.*\n/mu,
    /^export \{ ShardRegistryDO \}.*\n/mu,
    /^export \{ AdminRevocationDO \}.*\n/mu,
]);
