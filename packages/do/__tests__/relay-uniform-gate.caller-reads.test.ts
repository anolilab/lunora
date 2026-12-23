import { describe, expect, it } from "vitest";

import type { ShardDOState } from "../src/shard-do";
import { ShardDO } from "../src/shard-do";

/**
 * The relay-uniform gate decides a shape may be multicast under the anonymous identity when three probe
 * identities resolve to the same `effectiveWhere`. A `where` that narrows only for SPECIFIC callers (a denylist, a
 * literal claim check) resolves the same for all three, so what the gate must see is that the resolve READ the
 * caller. The emitted shape ctx reports each such read through `SubscriptionIdentity.onCallerRead`.
 */
interface Resolved {
    effectiveWhere?: Record<string, unknown>;
    table: string;
}

const BLOCKED = new Set(["user_blocked"]);

class GateShard extends ShardDO {
    // eslint-disable-next-line class-methods-use-this -- abstract stub; the gate never dispatches an RPC
    public override handleRpc(): Promise<unknown> {
        return Promise.resolve({});
    }

    public uniform(name: string, args: Record<string, unknown>): boolean {
        return this.isShapeRelayUniform(name, args);
    }

    /** What a socket with `userId` would replicate, i.e. what the emitted `resolveShape` returns for it. */
    public resolveFor(name: string, args: Record<string, unknown>, userId: string | undefined): Resolved | undefined {
        return this.resolveShape(name, args, userId === undefined ? {} : { userId });
    }

    // eslint-disable-next-line class-methods-use-this -- test fixture: a pure name→shape lookup, as the emitted override evaluates `where(ctx, args)`
    protected override resolveShape(
        name: string,
        args: Record<string, unknown>,
        identity?: { onCallerRead?: () => void; userId?: string },
    ): Resolved | undefined {
        // What the emitted ctx's `readUserId` does on every `ctx.auth.userId` read.
        const readUserId = (): string | undefined => {
            identity?.onCallerRead?.();

            return identity?.userId;
        };

        switch (name) {
            // `where: (ctx, { roomId }) => ({ roomId, ownerId: ctx.auth.userId })`
            case "myRoom": {
                return { effectiveWhere: { ownerId: readUserId(), roomId: args["roomId"] }, table: "messages" };
            }
            // `where: (ctx, { roomId }) => ({ roomId })`: never reads the caller.
            case "plainRoom": {
                return { effectiveWhere: { roomId: args["roomId"] }, table: "messages" };
            }
            // `where: (ctx, { roomId }) => BLOCKED.has(ctx.auth.userId) ? deny() : { roomId }`
            case "roomUnlessBlocked": {
                return BLOCKED.has(readUserId() ?? "")
                    ? { effectiveWhere: { OR: [] }, table: "messages" }
                    : { effectiveWhere: { roomId: args["roomId"] }, table: "messages" };
            }
            default: {
                return undefined;
            }
        }
    }
}

const makeShard = (): GateShard => {
    const state = { acceptWebSocket() {}, getWebSockets: () => [], id: { name: "room-1" }, storage: { sql: {} } } as unknown as ShardDOState;

    return new GateShard(state, {});
};

describe("relay-uniform gate vs caller-specific narrowing", () => {
    it("cONTROL: a shape scoped to the caller is not relay-uniform", () => {
        expect.assertions(1);

        expect(makeShard().uniform("myRoom", { roomId: "r1" })).toBe(false);
    });

    it("a shape that denies one specific user is not relay-uniform", () => {
        expect.assertions(2);

        const shard = makeShard();

        // The blocked user's own resolve is a denial — what it would replicate locally.
        expect(shard.resolveFor("roomUnlessBlocked", { roomId: "r1" }, "user_blocked")?.effectiveWhere).toStrictEqual({ OR: [] });
        // So one cohort delta (computed under the anonymous multicast identity) is NOT correct for every subscriber.
        expect(shard.uniform("roomUnlessBlocked", { roomId: "r1" })).toBe(false);
    });

    it("cONTROL: a shape that never reads the caller is still relay-uniform", () => {
        expect.assertions(1);

        expect(makeShard().uniform("plainRoom", { roomId: "r1" })).toBe(true);
    });
});
