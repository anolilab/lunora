import type { ShardDOState } from "../../src/shard-do";
import { ShardDO } from "../../src/shard-do";
import type createSqliteExec from "./node-sqlite";

/** Counts authoritative executions of the custom mutator `messages:sendMutator`, so a skip or halt is observable. */
class CountingMutatorShard extends ShardDO {
    public runs = 0;

    public override handleRpc(): Promise<unknown> {
        // Mirror the codegen subclass: a mutation commits its replay bookkeeping
        // (dedup row + watermark advance) INSIDE its own transaction.
        return this.runInTransaction(() => {
            this.runs += 1;

            const result = { runs: this.runs };

            this.commitMutationBookkeeping(result);

            return result;
        });
    }

    // eslint-disable-next-line class-methods-use-this -- test stub override: classifies by `functionPath` alone, no instance state.
    protected override isCustomMutator(functionPath: string): boolean {
        return functionPath === "messages:sendMutator";
    }
}

const makeState = (database: ReturnType<typeof createSqliteExec>): ShardDOState => {
    return {
        acceptWebSocket() {},
        getWebSockets() {
            return [];
        },
        storage: { sql: database.sql as unknown as ShardDOState["storage"]["sql"] },
    };
};

export { CountingMutatorShard, makeState };
