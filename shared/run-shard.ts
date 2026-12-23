/**
 * The params an agent run starts with, its shard set from `shardKey` alone. Every
 * run-start boundary passes its input through here: `ctx.agents`, `agentAsTool`, inbound
 * email and channels, and a scheduled agent job. The input is untrusted at most of them:
 * an app mutation forwarding a client's args, an `onEmail` mapper over an
 * attacker-written email, a channel webhook mapper, a scheduled job whose args came from
 * a public mutation. A `shardKey` in it would point the run's tools — dispatched with the
 * admin bearer, past the per-shard authorization gate — at another tenant's shard. Only
 * the boundary's own trusted shard is kept (the starting shard DO, the parent run, the
 * scheduler record, the app's `resolveShard` hook); `undefined` means the default shard.
 */
const withRunShard = <Params extends object>(input: Params, shardKey: string | undefined): Params & { shardKey?: string } => {
    // Untyped on purpose: an inbound mapper's run type has no `shardKey`, which is exactly
    // the key a forged input smuggles in at runtime.
    const params: Record<string, unknown> = { ...(input as Record<string, unknown>) };

    delete params["shardKey"];

    if (shardKey !== undefined) {
        params["shardKey"] = shardKey;
    }

    return params as Params & { shardKey?: string };
};

/**
 * The params an agent run starts with, its owner set from `owner` alone. Applied where the run's
 * input may be a client's: `ctx.agents` and a scheduled agent job. A sub-agent (`agentAsTool`)
 * inherits its parent run's owner, and an inbound email or channel run takes the owner the app's
 * mapper derived from the verified sender, so those boundaries set it themselves. The owner is the
 * identity every dispatch of the run carries: the thread gate in `agentEnsureThread`, the
 * history and memory reads, and each tool's `ctx.auth.userId`. So, like the shard, a value
 * in the input is dropped, since the input may be a client's, and only the boundary's own
 * verified caller (or an owner the server code chose explicitly) is kept; `undefined`
 * leaves the run ownerless.
 */
const withRunOwner = <Params extends object>(input: Params, owner: string | undefined): Params & { owner?: string } => {
    const params: Record<string, unknown> = { ...(input as Record<string, unknown>) };

    delete params["owner"];

    if (owner !== undefined && owner.length > 0) {
        params["owner"] = owner;
    }

    return params as Params & { owner?: string };
};

export { withRunOwner, withRunShard };
