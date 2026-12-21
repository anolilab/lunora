import type { AlertsDefinition } from "@lunora/observability";

import type { AlertNotifyLike } from "../../src/alerts-runner";
import type { ShardDOState } from "../../src/shard-do";
import { ShardDO } from "../../src/shard-do";

/**
 * A `ShardDO` the way the generated subclass wires it: a `defineAlerts` definition and a notify facade. A suite adds what it
 * drives (a dispatch, an admin call) in its own subclass.
 */
class DeclaredAlertsShard extends ShardDO {
    private readonly declared: AlertsDefinition | undefined;

    private readonly facade: AlertNotifyLike | undefined;

    public constructor(state: ShardDOState, declared: AlertsDefinition | undefined, facade?: AlertNotifyLike, env: Record<string, unknown> = {}) {
        super(state, env);
        this.declared = declared;
        this.facade = facade;
    }

    // eslint-disable-next-line class-methods-use-this -- override stub; RPCs never dispatch in this test
    public override handleRpc(): Promise<unknown> {
        return Promise.reject(new Error("handleRpc must not run"));
    }

    public start(): Promise<void> {
        return this.ensureShardInit();
    }

    protected override alertsDefinition(): AlertsDefinition | undefined {
        return this.declared;
    }

    protected override alertNotify(): AlertNotifyLike | undefined {
        return this.facade;
    }
}

export default DeclaredAlertsShard;
