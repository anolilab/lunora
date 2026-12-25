/**
 * Shapes honour table RLS read policies (the local-first partial-replication
 * security gap).
 *
 * A `defineShape` replicates a table partition to a client but runs NO
 * procedure, so the `.use(rls(...))` middleware never fires. A shape therefore
 * names its own guards (`defineShape({ use: [rls(...)] })`), whose read policies
 * are AND-merged into its predicate at resolve time. These tests pin both
 * halves: the registry build (policy discovery + per-tag role scoping) and the
 * compose (AND-merge, unrestricted pass-through, and fail-closed parity with a
 * `.rls("required")` schema) — plus, at the bottom, that the scope really is
 * per-shape and not project-wide.
 */
import { describe, expect, it } from "vitest";

import {
    assertShapesDeclareReadPolicies,
    buildRlsReadRegistry,
    composeShapeReadWhere,
    definePermission,
    definePolicies,
    definePolicy,
    defineRole,
    defineShape,
    initLunora,
    rls,
} from "../src/index";

const builders = initLunora.dataModel<unknown>().create();

/** A registered query carrying the given read policies (+ roles) on `fn.rls`. */
const guardedQuery = (policies: Parameters<typeof rls>[0], options?: Parameters<typeof rls>[1]) =>
    (builders.query as unknown as { use: (m: unknown) => { query: (h: () => unknown) => unknown } }).use(rls(policies, options)).query(() => null);

describe("buildRlsReadRegistry", () => {
    it("hoists a procedure's read policies onto fn.rls and groups them by table", () => {
        expect.assertions(2);

        const readDocs = definePolicy({
            on: "read",
            table: "docs",
            when: ({ auth }) => {
                return { ownerId: auth.userId };
            },
        });
        const fn = guardedQuery(definePolicies([readDocs]));

        expect((fn as { rls?: unknown }).rls).toBeDefined();

        const registry = buildRlsReadRegistry([fn]);

        expect(registry.byTable.get("docs")).toHaveLength(1);
    });

    it("ignores non-read policies and folds a shared rls() middleware once", () => {
        expect.assertions(3);

        const readDocs = definePolicy({ on: "read", table: "docs", when: () => true });
        const writeDocs = definePolicy({ on: "insert", table: "docs", when: () => true });
        // One shared `rls(...)` middleware reused by two procedures — the same tag
        // reference, so the registry folds it to a single read-policy group.
        const guard = rls(definePolicies([readDocs, writeDocs]));
        const use = (middleware: unknown) =>
            (builders.query as unknown as { use: (m: unknown) => { query: (h: () => unknown) => unknown } }).use(middleware).query(() => null);
        const registry = buildRlsReadRegistry([use(guard), use(guard)]);

        const groups = registry.byTable.get("docs");

        expect(groups).toHaveLength(1);
        // The write policy never lands in the read registry.
        expect(groups?.[0]?.policies).toHaveLength(1);
        expect(groups?.[0]?.policies?.[0]?.on).toBe("read");
    });

    it("scopes auth.can(...) to each tag's roles — a permission on another middleware can't satisfy a policy", () => {
        expect.assertions(2);

        const secret = definePermission("docs:read-all");
        // `guardedDocs` checks `auth.can(secret)` but registers NO role that grants
        // it, so under its own scope no caller can pass.
        const readDocs = definePolicy({
            on: "read",
            table: "docs",
            when: ({ auth }) => (auth.can(secret) ? true : { ownerId: auth.userId }),
        });
        const guardedDocs = guardedQuery(definePolicies([readDocs]));

        // A SEPARATE middleware on an unrelated table grants `secret` to "admin".
        // Pre-fix this leaked into the global role map and satisfied `readDocs`.
        const readNotes = definePolicy({ on: "read", table: "notes", when: () => true });
        const admin = defineRole("admin", { permissions: [secret] });
        const guardedNotes = guardedQuery(definePolicies([readNotes]), { roles: [admin] });

        const registry = buildRlsReadRegistry([guardedDocs, guardedNotes]);

        const asAdmin = composeShapeReadWhere(registry, {
            ctx: {},
            // Roles arrive as a claim on the verified identity — the same source
            // the request path reads. There is no separate `roles` field to set.
            identity: { roles: ["admin"] },
            rlsRequired: true,
            shapeWhere: { channelId: "c1" },
            table: "docs",
            tablePublic: false,
            userId: "u1",
        });

        // `docs`'s policy never granted `secret` under its own roles, so the admin
        // is scoped to their own rows — the cross-middleware permission is ignored.
        expect(asAdmin).toStrictEqual({ AND: [{ ownerId: "u1" }, { channelId: "c1" }] });

        // The `notes` shape, whose own middleware DOES grant the role, stays open.
        const notesAsAdmin = composeShapeReadWhere(registry, {
            ctx: {},
            identity: { roles: ["admin"] },
            rlsRequired: true,
            shapeWhere: { channelId: "c1" },
            table: "notes",
            tablePublic: false,
            userId: "u1",
        });

        expect(notesAsAdmin).toStrictEqual({ channelId: "c1" });
    });
});

describe("composeShapeReadWhere", () => {
    const shapeWhere = { channelId: "c1" };

    it("reports a caller read only when the table has a read policy, whose verdict depends on the caller", () => {
        expect.assertions(3);

        const readDocs = definePolicy({ on: "read", table: "docs", when: () => true });
        const registry = buildRlsReadRegistry([guardedQuery(definePolicies([readDocs]))]);
        const reads: string[] = [];
        const compose = (table: string, rlsRequired: boolean): void => {
            composeShapeReadWhere(registry, {
                ctx: {},
                identity: null,
                onCallerRead: () => reads.push(table),
                rlsRequired,
                shapeWhere,
                table,
                tablePublic: false,
                userId: null,
            });
        };

        compose("docs", false);

        expect(reads).toStrictEqual(["docs"]);

        // No policy on the table: the where is the shape's own, the same for every caller, under either schema mode.
        compose("notes", false);
        compose("notes", true);

        expect(reads).toStrictEqual(["docs"]);
        expect(registry.byTable.has("notes")).toBe(false);
    });

    it("aND-merges the read base-where with the shape predicate", () => {
        expect.assertions(1);

        const readDocs = definePolicy({
            on: "read",
            table: "docs",
            when: ({ auth }) => {
                return { ownerId: auth.userId };
            },
        });
        const registry = buildRlsReadRegistry([guardedQuery(definePolicies([readDocs]))]);

        const effective = composeShapeReadWhere(registry, {
            ctx: {},
            identity: null,
            rlsRequired: false,
            shapeWhere,
            table: "docs",
            tablePublic: false,
            userId: "u1",
        });

        expect(effective).toStrictEqual({ AND: [{ ownerId: "u1" }, shapeWhere] });
    });

    it("returns the shape predicate unchanged when a read policy grants the whole table (`true`)", () => {
        expect.assertions(1);

        const readDocs = definePolicy({ on: "read", table: "docs", when: () => true });
        const registry = buildRlsReadRegistry([guardedQuery(definePolicies([readDocs]))]);

        const effective = composeShapeReadWhere(registry, {
            ctx: {},
            identity: null,
            rlsRequired: false,
            shapeWhere,
            table: "docs",
            tablePublic: false,
            userId: "u1",
        });

        expect(effective).toStrictEqual(shapeWhere);
    });

    it("returns the shape predicate unchanged for a table with no read policy under a non-required schema", () => {
        expect.assertions(1);

        const registry = buildRlsReadRegistry([]);

        const effective = composeShapeReadWhere(registry, {
            ctx: {},
            identity: null,
            rlsRequired: false,
            shapeWhere,
            table: "docs",
            tablePublic: false,
            userId: "u1",
        });

        expect(effective).toStrictEqual(shapeWhere);
    });

    it('fails closed (replicates nothing) for a protected, policy-less table under .rls("required")', () => {
        expect.assertions(1);

        const registry = buildRlsReadRegistry([]);

        const effective = composeShapeReadWhere(registry, {
            ctx: {},
            identity: null,
            rlsRequired: true,
            shapeWhere,
            table: "docs",
            tablePublic: false,
            userId: "u1",
        });

        // `{ OR: [] }` is the vacuously-false sentinel — a `.public()` table or a
        // policied table would not hit this branch.
        expect(effective).toStrictEqual({ OR: [] });
    });

    it('passes a .public() table through under .rls("required") even with no policy', () => {
        expect.assertions(1);

        const registry = buildRlsReadRegistry([]);

        const effective = composeShapeReadWhere(registry, {
            ctx: {},
            identity: null,
            rlsRequired: true,
            shapeWhere,
            table: "docs",
            tablePublic: true,
            userId: "u1",
        });

        expect(effective).toStrictEqual(shapeWhere);
    });

    it("resolves auth.can(...) against the request's roles exactly like the request path", () => {
        expect.assertions(2);

        const readAll = definePermission("docs:read-all");
        const admin = defineRole("admin", { permissions: [readAll] });
        const readDocs = definePolicy({
            on: "read",
            table: "docs",
            // Admins see everything; everyone else only their own rows.
            when: ({ auth }) => (auth.can(readAll) ? true : { ownerId: auth.userId }),
        });
        const registry = buildRlsReadRegistry([guardedQuery(definePolicies([readDocs]), { roles: [admin] })]);

        const asAdmin = composeShapeReadWhere(registry, {
            ctx: {},
            identity: { roles: ["admin"] },
            rlsRequired: true,
            shapeWhere,
            table: "docs",
            tablePublic: false,
            userId: "u1",
        });

        // Admin's `true` predicate → unrestricted → shape where unchanged.
        expect(asAdmin).toStrictEqual(shapeWhere);

        const asUser = composeShapeReadWhere(registry, {
            ctx: {},
            identity: null,
            rlsRequired: true,
            shapeWhere,
            table: "docs",
            tablePublic: false,
            userId: "u1",
        });

        expect(asUser).toStrictEqual({ AND: [{ ownerId: "u1" }, shapeWhere] });
    });
});

/**
 * A shape's read policies are the ones IT declares, not the project's.
 *
 * The registry intersects its groups, so a registry folded from every registered
 * function would make a shape's filter depend on procedures that never run
 * alongside it — an unrelated listing's restriction would narrow the shape.
 */
describe("defineShape — RLS scope is the shape's own use() guards", () => {
    const tenantDocs = definePolicy({
        on: "read",
        table: "docs",
        when: ({ auth }) => {
            return { ownerId: auth.userId };
        },
    });
    const request = { ctx: {}, identity: null, rlsRequired: false, shapeWhere: {}, table: "docs", tablePublic: false, userId: "u1" } as const;

    it("keeps a shape's filter to its own guards when an unrelated procedure declares another read policy", () => {
        expect.assertions(2);

        const unarchived = definePolicy({
            on: "read",
            table: "docs",
            when: () => {
                return { archived: false };
            },
        });

        const tenantGuard = rls(definePolicies([tenantDocs]));
        const shape = defineShape({
            table: "docs",
            use: [tenantGuard],
            where: () => {
                return {};
            },
        });

        // The project ALSO registers a listing with its own restriction. Folding
        // both into one registry would impose it on the shape.
        const projectWide = buildRlsReadRegistry([guardedQuery(definePolicies([tenantDocs])), guardedQuery(definePolicies([unarchived]))]);

        expect(composeShapeReadWhere(projectWide, request)).toStrictEqual({ AND: [{ ownerId: "u1" }, { archived: false }] });

        expect(composeShapeReadWhere(shape.rlsRegistry, request)).toStrictEqual({ ownerId: "u1" });
    });

    it("composes several declared guards, and ignores non-rls middlewares in the list", () => {
        expect.assertions(1);

        const noop = async ({ next }: { next: () => Promise<unknown> }) => next();
        const shape = defineShape({
            table: "docs",
            use: [rls(definePolicies([tenantDocs])), noop as never],
            where: () => {
                return { archived: false };
            },
        });

        expect(composeShapeReadWhere(shape.rlsRegistry, { ...request, shapeWhere: { archived: false } })).toStrictEqual({
            AND: [{ ownerId: "u1" }, { archived: false }],
        });
    });

    it("replicates nothing under .rls('required') when a shape declares no guard for a protected table", () => {
        expect.assertions(1);

        const shape = defineShape({
            table: "docs",
            where: () => {
                return {};
            },
        });

        expect(composeShapeReadWhere(shape.rlsRegistry, { ...request, rlsRequired: true })).toStrictEqual({ OR: [] });
    });
});

/**
 * Several guards on one shape intersect, exactly like `.use(rls(...))` steps on
 * a query: the shape must never replicate a row the equivalent query hides.
 */
describe("defineShape — several use() guards intersect", () => {
    const tenantDocs = definePolicy({
        on: "read",
        table: "docs",
        when: ({ auth }) => {
            return { tenantId: (auth.identity as null | { tenantId?: string })?.tenantId };
        },
    });
    const ownDocs = definePolicy({
        on: "read",
        table: "docs",
        when: ({ auth }) => {
            return { ownerId: auth.userId };
        },
    });
    const anyDoc = definePolicy({ on: "read", table: "docs", when: () => true });
    const abstain = definePolicy({ on: "read", table: "docs", when: () => undefined });

    const request = { ctx: {}, identity: { tenantId: "t1" }, rlsRequired: false, shapeWhere: {}, table: "docs", tablePublic: false, userId: "u1" } as const;
    const shapeOf = (...policies: ReadonlyArray<typeof anyDoc>) =>
        defineShape({
            table: "docs",
            use: policies.map((policy) => rls(definePolicies([policy]))),
            where: () => {
                return {};
            },
        });

    it("keeps a restricting guard's filter when a sibling guard allows everything", () => {
        expect.assertions(1);

        expect(composeShapeReadWhere(shapeOf(anyDoc, tenantDocs).rlsRegistry, request)).toStrictEqual({ tenantId: "t1" });
    });

    it("intersects two restricting guards", () => {
        expect.assertions(1);

        expect(composeShapeReadWhere(shapeOf(tenantDocs, ownDocs).rlsRegistry, request)).toStrictEqual({
            AND: [{ tenantId: "t1" }, { ownerId: "u1" }],
        });
    });

    it("replicates nothing when one guard denies, whatever the other grants", () => {
        expect.assertions(1);

        expect(composeShapeReadWhere(shapeOf(abstain, anyDoc).rlsRegistry, request)).toStrictEqual({ OR: [] });
    });

    it("stays unrestricted when every guard allows everything", () => {
        expect.assertions(1);

        expect(composeShapeReadWhere(shapeOf(anyDoc, definePolicy({ on: "read", table: "docs", when: () => true })).rlsRegistry, request)).toStrictEqual({});
    });

    it("leaves a single guard's predicate unchanged", () => {
        expect.assertions(1);

        expect(composeShapeReadWhere(shapeOf(tenantDocs).rlsRegistry, request)).toStrictEqual({ tenantId: "t1" });
    });
});

/**
 * The OTHER direction of that scoping: a shape that declares no `use` at all.
 *
 * Under `.rls("required")` it denies, which is safe. Under the opt-in default it
 * replicates on its own `where` alone — so an app whose `messages` table is
 * tenant-scoped on every query, and whose shape only narrows to a channel, went
 * from `{ AND: [{ channelId }, { tenantId }] }` to `{ channelId }` with no error
 * and no diagnostic. `assertShapesDeclareReadPolicies` is what makes that loud:
 * codegen stamps it into the generated shard with the tables the project's
 * `rls()` chains govern on read, and it refuses to boot.
 */
describe("assertShapesDeclareReadPolicies", () => {
    const tenantMessages = definePolicy({
        on: "read",
        table: "messages",
        when: ({ auth }) => {
            return { tenantId: (auth.identity as null | { tenantId?: string })?.tenantId };
        },
    });

    const channelMessages = defineShape({
        table: "messages",
        where: () => {
            return { channelId: "c1" };
        },
    });

    it("a guard-less shape on a governed table replicates unfiltered — and is refused at boot", () => {
        expect.assertions(3);

        // The fail-open, concretely: the project's tenant policy exists (a query
        // declares it), the shape declares no `use`, and what replicates is the
        // channel filter alone — every tenant's messages in that channel.
        const composed = composeShapeReadWhere(channelMessages.rlsRegistry, {
            ctx: {},
            identity: { tenantId: "t1" },
            rlsRequired: false,
            shapeWhere: { channelId: "c1" },
            table: "messages",
            tablePublic: false,
            userId: "u1",
        });

        expect(composed).toStrictEqual({ channelId: "c1" });

        // The equivalent query IS tenant-scoped, which is the asymmetry.
        const viaQuery = buildRlsReadRegistry([guardedQuery(definePolicies([tenantMessages]))]);

        expect(
            composeShapeReadWhere(viaQuery, {
                ctx: {},
                identity: { tenantId: "t1" },
                rlsRequired: false,
                shapeWhere: { channelId: "c1" },
                table: "messages",
                tablePublic: false,
                userId: "u1",
            }),
        ).toStrictEqual({ AND: [{ tenantId: "t1" }, { channelId: "c1" }] });

        expect(() => {
            assertShapesDeclareReadPolicies({ channelMessages }, ["messages"], false);
        }).toThrow(/"channelMessages" \(table "messages"\)/u);
    });

    it("accepts a shape that names its guards, and `use: []` as the explicit acknowledgement", () => {
        expect.assertions(2);

        const guarded = defineShape({
            table: "messages",
            use: [rls(definePolicies([tenantMessages]))],
            where: () => {
                return { channelId: "c1" };
            },
        });
        const acknowledged = defineShape({
            table: "messages",
            use: [],
            where: () => {
                return { channelId: "c1" };
            },
        });

        expect(() => {
            assertShapesDeclareReadPolicies({ guarded }, ["messages"], false);
        }).not.toThrow();

        expect(() => {
            assertShapesDeclareReadPolicies({ acknowledged }, ["messages"], false);
        }).not.toThrow();
    });

    /**
     * A non-empty `use` used to satisfy the check on its own, which is the same
     * fail-open one level down: what the list has to produce is a READ-policy
     * group for THIS shape's table. A guard for a different table, or a plain
     * authorization middleware a shape cannot even run, produces none — so the
     * shape replicates on its own `where` alone, exactly as if `use` were absent.
     */
    it("refuses a `use` list whose guards declare no read policy for the shape's own table", () => {
        expect.assertions(2);

        const otherTable = defineShape({
            table: "messages",
            use: [rls(definePolicies([definePolicy({ on: "read", table: "notes", when: () => true })]))],
            where: () => {
                return { channelId: "c1" };
            },
        });
        const notRls = defineShape({
            table: "messages",
            use: [({ next }) => next()],
            where: () => {
                return { channelId: "c1" };
            },
        });

        expect(() => {
            assertShapesDeclareReadPolicies({ otherTable }, ["messages"], false);
        }).toThrow(/"otherTable" \(table "messages"\)/u);

        expect(() => {
            assertShapesDeclareReadPolicies({ notRls }, ["messages"], false);
        }).toThrow(/"notRls" \(table "messages"\)/u);
    });

    it("stays quiet for an ungoverned table, and under .rls('required') where the omission already denies", () => {
        expect.assertions(2);

        expect(() => {
            assertShapesDeclareReadPolicies({ channelMessages }, ["notes"], false);
        }).not.toThrow();

        expect(() => {
            assertShapesDeclareReadPolicies({ channelMessages }, ["messages"], true);
        }).not.toThrow();
    });
});

describe("composeShapeReadWhere on a .softDelete() table", () => {
    const request = {
        ctx: {},
        identity: null,
        rlsRequired: false,
        shapeWhere: { ownerId: "u1" },
        table: "notes",
        tablePublic: false,
        userId: "u1",
    };

    it("aNDs the live-row scope into the shape's membership", () => {
        expect.assertions(1);

        const effective = composeShapeReadWhere(buildRlsReadRegistry([]), { ...request, softDeleteField: "deletedAt" });

        expect(effective).toStrictEqual({ AND: [{ ownerId: "u1" }, { deletedAt: { isNull: true } }] });
    });

    it("scopes behind the read policy too", () => {
        expect.assertions(1);

        const readNotes = definePolicy({
            on: "read",
            table: "notes",
            when: ({ auth }) => {
                return { tenant: auth.userId };
            },
        });
        const registry = buildRlsReadRegistry([guardedQuery(definePolicies([readNotes]))]);

        expect(composeShapeReadWhere(registry, { ...request, softDeleteField: "deletedAt" })).toStrictEqual({
            AND: [{ AND: [{ tenant: "u1" }, { ownerId: "u1" }] }, { deletedAt: { isNull: true } }],
        });
    });

    it("cONTROL: a table with no soft-delete marker is composed unchanged", () => {
        expect.assertions(1);

        expect(composeShapeReadWhere(buildRlsReadRegistry([]), request)).toStrictEqual({ ownerId: "u1" });
    });
});
