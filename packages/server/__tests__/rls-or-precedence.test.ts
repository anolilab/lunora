/**
 * `rls()` over the real shard ctx-db when a pushed predicate's top node is an `OR`.
 *
 * The shard engine splices compiled predicates next to other clauses: a relation's correlation inside an
 * `EXISTS (...)`, a keyset scan's range and cursor next to the soft-delete scope and the pushed policy. SQL `AND`
 * binds tighter than `OR`, so a bare `(a) OR (b)` there runs as `(guard AND a) OR b`. Under a read policy that
 * turned into rows the policy denies (the relation case), soft-deleted rows past page 1, rows outside the
 * `.withIndex()` range, and pagination that never ends. Each case has a control without the `OR` that passes
 * either way.
 */
import { DatabaseSync } from "node:sqlite";

import type { SqlExec } from "@lunora/shard-engine";
import { createShardCtxDb, runShardMigrations } from "@lunora/shard-engine";
import { v } from "@lunora/values";
import { describe, expect, it } from "vitest";

import type { Middleware, Policy } from "../src/index";
import { definePolicy, initLunora, rls } from "../src/index";
import { defineSchema, defineTable } from "../src/schema";

interface TestContext {
    auth: { getIdentity: () => Promise<Record<string, unknown>>; userId: string };
    db: any;
}

interface Page {
    continueCursor: string;
    isDone: boolean;
    page: { _id: string }[];
}

const lunora = initLunora.dataModel<Record<string, never>>().create();

const rlsForTest = (policies: ReadonlyArray<Policy<TestContext>>): Middleware<any, any> =>
    (rls as unknown as (p: ReadonlyArray<Policy<TestContext>>) => Middleware<any, any>)(policies);

const nodeSqlExec = (): SqlExec => {
    const database = new DatabaseSync(":memory:");

    return {
        exec: <Row>(query: string, ...params: unknown[]) => {
            const rows = database.prepare(query).all(...(params as never[])) as Row[];

            return { one: () => rows[0] as Row, [Symbol.iterator]: () => rows[Symbol.iterator](), toArray: () => rows };
        },
    };
};

const asUser = async <T>(writer: unknown, userId: string, policies: ReadonlyArray<Policy<TestContext>>, body: (db: any) => Promise<T>): Promise<T> =>
    lunora.query
        .use(rlsForTest(policies))
        .query(async ({ ctx }) => body((ctx as unknown as TestContext).db))
        .handler(
            {
                auth: {
                    getIdentity: async () => {
                        return { roles: [], userId };
                    },
                    userId,
                },
                db: writer,
            } satisfies TestContext,
            {},
        );

const idsOf = (rows: ReadonlyArray<{ _id: string }>): string[] => rows.map((row) => row._id).toSorted((left, right) => left.localeCompare(right));

describe("rls() with a relation policy whose child predicate is a top-level OR", () => {
    const schema = defineSchema({
        projects: defineTable({ isPublic: v.boolean(), ownerId: v.string() }).relations((r) => {
            return { tasks: r.many("tasks", { field: "projectId" }) };
        }),
        tasks: defineTable({ projectId: v.id("projects"), title: v.string() }).relations((r) => {
            return { project: r.one("projects", { field: "projectId" }) };
        }),
    });

    type Mode = { maxRelationKeys?: number; relationExistsPushDown?: "always" | "auto" | "never" };

    // alice's private project, bob's private project, carol's public one; one task in each.
    const setup = async (mode: Mode, extraPublicProjects = 0): Promise<unknown> => {
        const sql = nodeSqlExec();

        runShardMigrations(sql, schema as never);

        const writer: any = createShardCtxDb({ clock: () => 1_700_000_000_000, schema: schema as never, sql, ...mode });

        await writer.insert("projects", { _id: "p_alice", isPublic: false, ownerId: "alice" }, { allowExplicitId: true });
        await writer.insert("projects", { _id: "p_bob", isPublic: false, ownerId: "bob" }, { allowExplicitId: true });
        await writer.insert("projects", { _id: "p_pub", isPublic: true, ownerId: "carol" }, { allowExplicitId: true });

        for (let index = 0; index < extraPublicProjects; index += 1) {
            // eslint-disable-next-line no-await-in-loop -- seeding, order irrelevant
            await writer.insert("projects", { _id: `p_pub_${String(index)}`, isPublic: true, ownerId: "carol" }, { allowExplicitId: true });
        }

        await writer.insert("tasks", { _id: "t_alice", projectId: "p_alice", title: "alice's" }, { allowExplicitId: true });
        await writer.insert("tasks", { _id: "t_bob", projectId: "p_bob", title: "bob's private" }, { allowExplicitId: true });
        await writer.insert("tasks", { _id: "t_pub", projectId: "p_pub", title: "public" }, { allowExplicitId: true });

        return writer;
    };

    const projectsRead = definePolicy<TestContext>({ on: "read", table: "projects", when: () => true });

    // alice may read tasks in her own project or in a public one.
    const ownOrPublicProject = definePolicy<TestContext>({
        on: "read",
        table: "tasks",
        when: ({ auth }) => {
            return { project: { is: { OR: [{ ownerId: auth.userId }, { isPublic: true }] } } };
        },
    });

    const ownProjectOnly = definePolicy<TestContext>({
        on: "read",
        table: "tasks",
        when: ({ auth }) => {
            return { project: { is: { ownerId: auth.userId } } };
        },
    });

    // "A task is visible when its project is", under two ordinary grants on projects: the grants OR together.
    const projectsOwn = definePolicy<TestContext>({
        on: "read",
        table: "projects",
        when: ({ auth }) => {
            return { ownerId: auth.userId };
        },
    });
    const projectsPublic = definePolicy<TestContext>({
        on: "read",
        table: "projects",
        when: () => {
            return { isPublic: true };
        },
    });
    const inheritProject = definePolicy<TestContext>({
        on: "read",
        table: "tasks",
        when: () => {
            return { project: { is: {} } };
        },
    });

    const visibleTasks = async (writer: unknown, policies: ReadonlyArray<Policy<TestContext>>): Promise<string[]> =>
        asUser(writer, "alice", policies, async (db) => idsOf(((await db.findMany("tasks", {})) as Page).page));

    it("control: the semijoin path hides bob's private task", async () => {
        expect.assertions(1);
        await expect(visibleTasks(await setup({ relationExistsPushDown: "never" }), [projectsRead, ownOrPublicProject])).resolves.toStrictEqual([
            "t_alice",
            "t_pub",
        ]);
    });

    it("control: EXISTS push-down with an OR-free policy hides bob's private task", async () => {
        expect.assertions(1);
        await expect(visibleTasks(await setup({ relationExistsPushDown: "always" }), [projectsRead, ownProjectOnly])).resolves.toStrictEqual(["t_alice"]);
    });

    it("hides bob's private task under EXISTS push-down", async () => {
        expect.assertions(1);
        await expect(visibleTasks(await setup({ relationExistsPushDown: "always" }), [projectsRead, ownOrPublicProject])).resolves.toStrictEqual([
            "t_alice",
            "t_pub",
        ]);
    });

    it("hides bob's private task when auto escalates to EXISTS past maxRelationKeys", async () => {
        expect.assertions(1);
        await expect(visibleTasks(await setup({ maxRelationKeys: 1 }), [projectsRead, ownOrPublicProject])).resolves.toStrictEqual(["t_alice", "t_pub"]);
    });

    it("hides bob's private task under the default configuration once the key set passes 5,000", async () => {
        expect.assertions(1);
        await expect(visibleTasks(await setup({}, 5001), [projectsRead, ownOrPublicProject])).resolves.toStrictEqual(["t_alice", "t_pub"]);
    }, 120_000);

    it("does not return bob's private task from findFirst by id", async () => {
        expect.assertions(1);

        const writer = await setup({ relationExistsPushDown: "always" });

        await expect(
            asUser(writer, "alice", [projectsRead, ownOrPublicProject], async (db) => db.findFirst("tasks", { where: { _id: "t_bob" } })),
        ).resolves.toBeNull();
    });

    it("control: the semijoin path hides bob's task under an inherited policy with two project grants", async () => {
        expect.assertions(1);
        await expect(visibleTasks(await setup({ relationExistsPushDown: "never" }), [projectsOwn, projectsPublic, inheritProject])).resolves.toStrictEqual([
            "t_alice",
            "t_pub",
        ]);
    });

    it("hides bob's task under an inherited policy with two project grants and EXISTS push-down", async () => {
        expect.assertions(1);
        await expect(visibleTasks(await setup({ relationExistsPushDown: "always" }), [projectsOwn, projectsPublic, inheritProject])).resolves.toStrictEqual([
            "t_alice",
            "t_pub",
        ]);
    });

    // A to-many `some` with an OR: projects are visible when they hold a task alice may see.
    const tasksAll = definePolicy<TestContext>({ on: "read", table: "tasks", when: () => true });
    const projectsBySomeTask = definePolicy<TestContext>({
        on: "read",
        table: "projects",
        when: () => {
            return { tasks: { some: { OR: [{ title: "alice's" }, { title: "public" }] } } };
        },
    });

    const visibleProjects = async (mode: Mode): Promise<string[]> =>
        asUser(await setup(mode), "alice", [tasksAll, projectsBySomeTask], async (db) => idsOf(((await db.findMany("projects", {})) as Page).page));

    it("control: the semijoin path hides bob's project under a to-many some OR", async () => {
        expect.assertions(1);
        await expect(visibleProjects({ relationExistsPushDown: "never" })).resolves.toStrictEqual(["p_alice", "p_pub"]);
    });

    it("hides bob's project under a to-many some OR and EXISTS push-down", async () => {
        expect.assertions(1);
        await expect(visibleProjects({ relationExistsPushDown: "always" })).resolves.toStrictEqual(["p_alice", "p_pub"]);
    });
});

describe("rls() over the fluent reader's keyset scan", () => {
    const schema = defineSchema({
        notes: defineTable({ isPublic: v.boolean(), orgId: v.string(), ownerId: v.string() }).index("by_org", ["orgId"]),
        ranked: defineTable({ ownerId: v.string(), priority: v.optional(v.number()) })
            .softDelete()
            .index("by_priority", ["priority"]),
    });

    const setup = async (): Promise<any> => {
        const sql = nodeSqlExec();

        runShardMigrations(sql, schema as never);

        let now = 1_700_000_000_000;
        const writer: any = createShardCtxDb({
            clock: () => {
                now += 1;

                return now;
            },
            schema: schema as never,
            sql,
        });

        // org A: alice's private note. org B: bob's private note and bob's public note.
        await writer.insert("notes", { _id: "n_a_alice", isPublic: false, orgId: "orgA", ownerId: "alice" }, { allowExplicitId: true });
        await writer.insert("notes", { _id: "n_b_private", isPublic: false, orgId: "orgB", ownerId: "bob" }, { allowExplicitId: true });
        await writer.insert("notes", { _id: "n_b_public", isPublic: true, orgId: "orgB", ownerId: "bob" }, { allowExplicitId: true });

        await writer.insert("ranked", { _id: "r1", ownerId: "alice", priority: 1 }, { allowExplicitId: true });
        await writer.insert("ranked", { _id: "r2", ownerId: "alice", priority: 2 }, { allowExplicitId: true });
        await writer.insert("ranked", { _id: "r3", ownerId: "alice", priority: 3 }, { allowExplicitId: true });
        await writer.delete("ranked", "r2");

        return writer;
    };

    const ownNotes = definePolicy<TestContext>({
        on: "read",
        table: "notes",
        when: ({ auth }) => {
            return { ownerId: auth.userId };
        },
    });
    const publicNotes = definePolicy<TestContext>({
        on: "read",
        table: "notes",
        when: () => {
            return { isPublic: true };
        },
    });
    const ownRanked = definePolicy<TestContext>({
        on: "read",
        table: "ranked",
        when: ({ auth }) => {
            return { ownerId: auth.userId };
        },
    });

    const inOrgA = (q: any): unknown => q.eq("orgId", "orgA");

    it("control: one policy keeps withIndex(orgA) inside orgA", async () => {
        expect.assertions(1);

        const writer = await setup();

        await expect(
            asUser(writer, "alice", [ownNotes], async (db) => idsOf(await db.query("notes").withIndex("by_org", inOrgA).collect())),
        ).resolves.toStrictEqual(["n_a_alice"]);
    });

    it("keeps withIndex(orgA) inside orgA under two grant policies", async () => {
        expect.assertions(1);

        const writer = await setup();

        await expect(
            asUser(writer, "alice", [ownNotes, publicNotes], async (db) => idsOf(await db.query("notes").withIndex("by_org", inOrgA).collect())),
        ).resolves.toStrictEqual(["n_a_alice"]);
    });

    it("pages one row at a time under two grant policies and terminates without repeats", async () => {
        expect.assertions(1);

        const writer = await setup();

        await writer.insert("notes", { _id: "n_c_public", isPublic: true, orgId: "orgC", ownerId: "carol" }, { allowExplicitId: true });

        const seen = await asUser(writer, "alice", [ownNotes, publicNotes], async (db) => {
            const ids: string[] = [];
            let cursor: null | string = null;

            for (let index = 0; index < 8; index += 1) {
                // eslint-disable-next-line no-await-in-loop -- each page needs the previous page's cursor
                const page = (await db.query("notes").paginate({ cursor, numItems: 1 })) as Page;

                ids.push(...idsOf(page.page));

                if (page.isDone) {
                    ids.push("<done>");

                    break;
                }

                cursor = page.continueCursor;
            }

            return ids;
        });

        expect(seen).toStrictEqual(["n_a_alice", "n_b_public", "n_c_public", "<done>"]);
    });

    it("control: collect() over a nullable leading index key hides the soft-deleted row", async () => {
        expect.assertions(1);

        const writer = await setup();

        await expect(
            asUser(writer, "alice", [ownRanked], async (db) => idsOf(await db.query("ranked").withIndex("by_priority").collect())),
        ).resolves.toStrictEqual(["r1", "r3"]);
    });

    it("hides the soft-deleted row on page 2 over a nullable leading index key", async () => {
        expect.assertions(1);

        const writer = await setup();

        const all = await asUser(writer, "alice", [ownRanked], async (db) => {
            const first = (await db.query("ranked").withIndex("by_priority").paginate({ cursor: null, numItems: 1 })) as Page;
            const second = (await db.query("ranked").withIndex("by_priority").paginate({ cursor: first.continueCursor, numItems: 5 })) as Page;

            return [...idsOf(first.page), ...idsOf(second.page)];
        });

        expect(all).toStrictEqual(["r1", "r3"]);
    });
});
