import type { ShardDOState } from "../../src/shard-do";
import type createSqliteExec from "./node-sqlite";

/** A socketless `ShardDO` state over a `node:sqlite` database. */
const makeState = (database: ReturnType<typeof createSqliteExec>): ShardDOState => {
    return {
        acceptWebSocket() {},
        getWebSockets() {
            return [];
        },
        storage: { sql: database.sql as unknown as ShardDOState["storage"]["sql"] },
    };
};

export default makeState;
