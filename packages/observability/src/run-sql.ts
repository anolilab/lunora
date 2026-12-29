/** SQL NULL is the bind for an absent column; the codebase otherwise avoids `null`. */
// eslint-disable-next-line unicorn/no-null -- the value is the bind for an absent column
const SQL_NULL = null;

export { SQL_NULL };
export { runSql } from "@lunora/shard-engine";
