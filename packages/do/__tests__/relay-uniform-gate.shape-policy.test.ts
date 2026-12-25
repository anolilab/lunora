import { v } from "@lunora/values";
import { describe, expect, it } from "vitest";

import { composeShapeReadWhere, definePolicies, definePolicy, rls } from "../../server/src/rls/index";
import { defineShape } from "../../server/src/shapes";
import type { ShardDOState } from "../src/shard-do";
import { ShardDO } from "../src/shard-do";

/**
 * A shape's own read policies (`defineShape({ use: [rls(...)] })`) are evaluated by `composeShapeReadWhere` from the
 * plain identity values the emitted `resolveShape` hands it, so a policy `when` that reads `auth.roles` never touches
 * the shape ctx's `ctx.auth` getters. The relay-uniform gate must still treat such a shape as caller-dependent, or a
 * denylist policy (every probe identity takes the permissive branch) would be multicast to the restricted socket.
 */
interface Resolved {
    effectiveWhere?: Record<string, unknown>;
    table: string;
}

interface Identity {
    identity?: Record<string, unknown>;
    ip?: string;
    onCallerRead?: () => void;
    userId?: string;
}

const guard = rls(
    definePolicies([
        definePolicy({
            on: "read",
            table: "docs",
            when: ({ auth }) => (auth.roles.includes("restricted") ? { published: true } : true),
        }),
    ]),
);

const SHAPES = {
    // Denylist policy: anonymous and ordinary callers are unrestricted, only "restricted" narrows.
    docsByDenylist: defineShape({
        args: { room: v.string() },
        table: "docs",
        use: [guard],
        where: (_ctx, args) => {
            return { room: args.room };
        },
    }),
    // Allowlist narrowing in the shape's own where, read through ctx.auth.
    docsByWhere: defineShape({
        args: { room: v.string() },
        table: "docs",
        use: [],
        where: (ctx, args) => {
            const roles = (ctx as { auth: { identity?: { roles?: string[] } } }).auth.identity?.roles ?? [];

            return roles.includes("admin") ? { room: args.room } : { AND: [{ room: args.room }, { published: true }] };
        },
    }),
    // No read policy on the table and a caller-independent where: the multicast optimisation stays on.
    docsPlain: defineShape({
        args: { room: v.string() },
        table: "docs",
        use: [],
        where: (_ctx, args) => {
            return { room: args.room };
        },
    }),
};

type ShapeName = keyof typeof SHAPES;

class GateShard extends ShardDO {
    // eslint-disable-next-line class-methods-use-this -- abstract stub; the gate never dispatches an RPC
    public override handleRpc(): Promise<unknown> {
        return Promise.resolve({});
    }

    public uniform(name: string, args: Record<string, unknown>): boolean {
        return this.isShapeRelayUniform(name, args);
    }

    public resolveFor(name: string, args: Record<string, unknown>, identity: Identity): Resolved | undefined {
        return this.resolveShape(name, args, identity);
    }

    /** Mirrors the body codegen emits for `resolveShape`: ctx readers and the compose call both report caller reads. */
    // eslint-disable-next-line class-methods-use-this -- test fixture mirroring emitted code
    protected override resolveShape(name: string, args: Record<string, unknown>, identity?: Identity): Resolved | undefined {
        const shape = SHAPES[name as ShapeName] as (typeof SHAPES)[ShapeName] | undefined;

        if (shape === undefined) {
            return undefined;
        }

        const ctx = {
            auth: {
                get identity() {
                    identity?.onCallerRead?.();

                    return identity?.identity;
                },
                get userId() {
                    identity?.onCallerRead?.();

                    return identity?.userId ?? null;
                },
            },
        };
        const shapeWhere = shape.compileWhere(ctx, args, {});
        const effectiveWhere = composeShapeReadWhere(shape.rlsRegistry, {
            ctx,
            identity: identity?.identity ?? null,
            onCallerRead: identity?.onCallerRead,
            rlsRequired: false,
            shapeWhere,
            softDeleteField: undefined,
            table: "docs",
            tablePublic: false,
            userId: identity?.userId ?? null,
        });

        return { effectiveWhere, table: "docs" };
    }
}

const makeShard = (): GateShard => {
    const state = { acceptWebSocket() {}, getWebSockets: () => [], id: { name: "room-1" }, storage: { sql: {} } } as unknown as ShardDOState;

    return new GateShard(state, {});
};

describe("relay-uniform gate vs a shape's own read policies", () => {
    it("refuses the multicast for a denylist policy that narrows only specific callers", () => {
        expect.assertions(3);

        const shard = makeShard();

        // The restricted socket's own resolve narrows to published rows...
        expect(
            JSON.stringify(shard.resolveFor("docsByDenylist", { room: "r1" }, { identity: { roles: ["restricted"] }, userId: "u1" })?.effectiveWhere),
        ).toContain("published");
        // ...while the anonymous cohort resolve does not, so one shared delta stream would leak drafts.
        expect(shard.resolveFor("docsByDenylist", { room: "r1" }, {})?.effectiveWhere).toStrictEqual({ room: "r1" });
        expect(shard.uniform("docsByDenylist", { room: "r1" })).toBe(false);
    });

    it("keeps the multicast for a shape with no read policy and a caller-independent where", () => {
        expect.assertions(1);

        expect(makeShard().uniform("docsPlain", { room: "r1" })).toBe(true);
    });

    it("still routes a shape whose where narrows through ctx.auth per socket", () => {
        expect.assertions(1);

        expect(makeShard().uniform("docsByWhere", { room: "r1" })).toBe(false);
    });
});
