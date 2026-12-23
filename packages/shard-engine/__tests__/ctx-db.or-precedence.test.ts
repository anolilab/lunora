import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { DatabaseWriterLike, SchemaLike, SqlExec } from "../src/ctx-db";
import { createShardCtxDb as createShardContextDatabase, runShardMigrations, selectShapeMembers, selectShapeRows } from "../src/ctx-db";
import { whereFilter } from "../src/reader-where-filter";
import createSqliteExec from "./_helpers/node-sqlite";

/**
 * A compiled `where` whose top node is an `OR` must stay one predicate wherever it is spliced next to another clause.
 *
 * SQL `AND` binds tighter than `OR`, so `guard AND (a) OR (b)` runs as `(guard AND a) OR b`: the guard binds only
 * the first branch. Every case below uses a two-branch `OR` whose SECOND branch matches a row the guard must
 * exclude, next to a control that has no `OR` and passes either way. The guards: a relation's correlation, the
 * conditional-write row id, the keyset range and cursor, the soft-delete scope, a search `.eq()` filter, the geo
 * cell, and a shape's id set.
 */

let harness: ReturnType<typeof createSqliteExec>;

const optionalNumber = { _meta: { inner: { kind: "number" } }, kind: "optional" };

const schema: SchemaLike = {
    tables: {
        docs: {
            indexes: [],
            searchIndexes: [{ field: "body", filterFields: ["channel"], name: "by_body" }],
            shape: { body: { kind: "string" }, channel: { kind: "string" }, ownerId: { kind: "string" } },
        },
        notes: {
            indexes: [{ fields: ["orgId"], name: "by_org" }],
            shape: { isPublic: { kind: "boolean" }, orgId: { kind: "string" }, ownerId: { kind: "string" } },
        },
        places: {
            geoIndexes: [{ field: "location", name: "by_location" }],
            indexes: [],
            shape: { location: { kind: "geoPoint" }, ownerId: { kind: "string" } },
        },
        projects: {
            indexes: [],
            relationMap: { tasks: { field: "projectId", kind: "many", references: "_id", table: "tasks" } },
            shape: { isPublic: { kind: "boolean" }, ownerId: { kind: "string" } },
        },
        ranked: {
            indexes: [{ fields: ["priority"], name: "by_priority" }],
            shape: { deletedAt: optionalNumber, ownerId: { kind: "string" }, priority: optionalNumber },
            softDeleteMode: { field: "deletedAt" },
        },
        tasks: {
            indexes: [],
            relationMap: { project: { field: "projectId", kind: "one", references: "_id", table: "projects" } },
            shape: { projectId: { kind: "string" }, title: { kind: "string" } },
        },
    },
} as unknown as SchemaLike;

const makeWriter = (options: { relationExistsPushDown?: "always" | "never"; sql?: SqlExec } = {}): DatabaseWriterLike => {
    runShardMigrations(harness.sql, schema);

    let now = 1_700_000_000_000;

    return createShardContextDatabase({
        clock: () => {
            now += 1;

            return now;
        },
        relationExistsPushDown: options.relationExistsPushDown,
        schema,
        sql: options.sql ?? harness.sql,
    });
};

const byText = (left: string, right: string): number => left.localeCompare(right);

const ids = (rows: ReadonlyArray<Record<string, unknown>>): string[] => rows.map((row) => String(row["_id"])).toSorted(byText);

const insert = async (writer: DatabaseWriterLike, table: string, document: Record<string, unknown>): Promise<void> => {
    await writer.insert(table, document, { allowExplicitId: true });
};

describe("a top-level OR spliced next to another clause", () => {
    beforeEach(() => {
        harness = createSqliteExec();
    });

    afterEach(() => {
        harness.close();
    });

    describe("relation EXISTS push-down: correlation AND <child where>", () => {
        // alice's private project, bob's private project, carol's public one; one task in each.
        const seed = async (writer: DatabaseWriterLike): Promise<void> => {
            await insert(writer, "projects", { _id: "p_alice", isPublic: false, ownerId: "alice" });
            await insert(writer, "projects", { _id: "p_bob", isPublic: false, ownerId: "bob" });
            await insert(writer, "projects", { _id: "p_pub", isPublic: true, ownerId: "carol" });
            await insert(writer, "tasks", { _id: "t_alice", projectId: "p_alice", title: "alice" });
            await insert(writer, "tasks", { _id: "t_bob", projectId: "p_bob", title: "bob" });
            await insert(writer, "tasks", { _id: "t_pub", projectId: "p_pub", title: "public" });
        };

        const visibleTasks = { project: { is: { OR: [{ ownerId: "alice" }, { isPublic: true }] } } };

        it("control: the semijoin path answers the OR per parent row", async () => {
            expect.assertions(1);

            const writer = makeWriter({ relationExistsPushDown: "never" });

            await seed(writer);

            await expect(writer.findMany("tasks", { where: visibleTasks }).then((page) => ids(page.page))).resolves.toStrictEqual(["t_alice", "t_pub"]);
        });

        it("keeps every OR branch correlated to its own parent row", async () => {
            expect.assertions(1);

            const writer = makeWriter({ relationExistsPushDown: "always" });

            await seed(writer);

            // Uncorrelated, `isPublic = true` holds for p_pub whatever the parent, and t_bob came back.
            await expect(writer.findMany("tasks", { where: visibleTasks }).then((page) => ids(page.page))).resolves.toStrictEqual(["t_alice", "t_pub"]);
        });

        it("keeps a to-many `some` OR correlated too", async () => {
            expect.assertions(1);

            const writer = makeWriter({ relationExistsPushDown: "always" });

            await seed(writer);

            const where = { tasks: { some: { OR: [{ title: "alice" }, { title: "public" }] } } };

            await expect(writer.findMany("projects", { where }).then((page) => ids(page.page))).resolves.toStrictEqual(["p_alice", "p_pub"]);
        });
    });

    describe("patchIf: id = ? AND <where>", () => {
        const seed = async (writer: DatabaseWriterLike): Promise<void> => {
            await insert(writer, "notes", { _id: "n_alice", isPublic: false, orgId: "orgA", ownerId: "alice" });
            await insert(writer, "notes", { _id: "n_bob", isPublic: false, orgId: "orgB", ownerId: "bob" });
        };

        it("control: a plain non-matching condition does not apply", async () => {
            expect.assertions(1);

            const writer = makeWriter();

            await seed(writer);

            await expect(writer.patchIf!("notes", "n_bob", { patch: { isPublic: true }, where: { ownerId: "alice" } })).resolves.toMatchObject({
                applied: false,
            });
        });

        it("does not apply when no OR branch matches the target row", async () => {
            expect.assertions(2);

            const writer = makeWriter();

            await seed(writer);

            // The second branch matches n_alice, not n_bob; it must not satisfy the check on n_bob.
            const result = await writer.patchIf!("notes", "n_bob", { patch: { isPublic: true }, where: { OR: [{ ownerId: "nobody" }, { ownerId: "alice" }] } });

            expect(result).toMatchObject({ applied: false });
            await expect(writer.get("notes", "n_bob")).resolves.toMatchObject({ isPublic: false });
        });
    });

    describe("keyset scan: <range> AND <scope>", () => {
        const seedNotes = async (writer: DatabaseWriterLike): Promise<void> => {
            await insert(writer, "notes", { _id: "n_a_alice", isPublic: false, orgId: "orgA", ownerId: "alice" });
            await insert(writer, "notes", { _id: "n_b_private", isPublic: false, orgId: "orgB", ownerId: "bob" });
            await insert(writer, "notes", { _id: "n_b_public", isPublic: true, orgId: "orgB", ownerId: "bob" });
        };

        const aliceOrPublic = (): ReturnType<typeof whereFilter> =>
            whereFilter({ OR: [{ ownerId: "alice" }, { isPublic: true }] }, (row) => row["ownerId"] === "alice" || row["isPublic"] === true);

        it("control: withIndex(orgA) alone stays inside orgA", async () => {
            expect.assertions(1);

            const writer = makeWriter();

            await seedNotes(writer);

            await expect(
                writer
                    .query("notes")
                    .withIndex("by_org", (q) => q.eq("orgId", "orgA"))
                    .collect()
                    .then(ids),
            ).resolves.toStrictEqual(["n_a_alice"]);
        });

        it("keeps the index range on every branch of a pushed OR filter", async () => {
            expect.assertions(1);

            const writer = makeWriter();

            await seedNotes(writer);

            await expect(
                writer
                    .query("notes")
                    .withIndex("by_org", (q) => q.eq("orgId", "orgA"))
                    .filter(aliceOrPublic())
                    .collect()
                    .then(ids),
            ).resolves.toStrictEqual(["n_a_alice"]);
        });

        it("keeps the cursor on every branch, so paging under an OR filter terminates without repeats", async () => {
            expect.assertions(1);

            const writer = makeWriter();

            await seedNotes(writer);
            await insert(writer, "notes", { _id: "n_c_public", isPublic: true, orgId: "orgC", ownerId: "carol" });

            const seen: string[] = [];
            let cursor: null | string = null;

            for (let index = 0; index < 8; index += 1) {
                // eslint-disable-next-line no-await-in-loop -- each page needs the previous page's cursor
                const page = await writer.query("notes").filter(aliceOrPublic()).paginate({ cursor, numItems: 1 });

                seen.push(...ids(page.page));

                if (page.isDone) {
                    seen.push("<done>");

                    break;
                }

                cursor = page.continueCursor;
            }

            expect(seen).toStrictEqual(["n_a_alice", "n_b_public", "n_c_public", "<done>"]);
        });

        const seedRanked = async (writer: DatabaseWriterLike): Promise<void> => {
            await insert(writer, "ranked", { _id: "r1", ownerId: "alice", priority: 1 });
            await insert(writer, "ranked", { _id: "r2", ownerId: "alice", priority: 2 });
            await insert(writer, "ranked", { _id: "r3", ownerId: "alice", priority: 3 });
            await writer.delete("ranked", "r2");
        };

        it("control: collect() over a nullable leading index key hides the soft-deleted row", async () => {
            expect.assertions(1);

            const writer = makeWriter();

            await seedRanked(writer);

            await expect(writer.query("ranked").withIndex("by_priority").collect().then(ids)).resolves.toStrictEqual(["r1", "r3"]);
        });

        it("keeps the soft-delete scope on every branch of a nullable key's page-2 seek", async () => {
            expect.assertions(1);

            const writer = makeWriter();

            await seedRanked(writer);

            // Past page 1 the seek on a nullable key is a top-level OR; the soft-delete scope must bind all of it.
            const first = await writer.query("ranked").withIndex("by_priority").paginate({ cursor: null, numItems: 1 });
            const second = await writer.query("ranked").withIndex("by_priority").paginate({ cursor: first.continueCursor, numItems: 5 });

            expect([...ids(first.page), ...ids(second.page)]).toStrictEqual(["r1", "r3"]);
        });
    });

    describe("search: <.eq() filters> AND <scope>", () => {
        const seed = async (writer: DatabaseWriterLike): Promise<void> => {
            await insert(writer, "docs", { _id: "d_x_alice", body: "shared term", channel: "x", ownerId: "alice" });
            await insert(writer, "docs", { _id: "d_y_bob", body: "shared term", channel: "y", ownerId: "bob" });
        };

        const aliceOrBob = (): ReturnType<typeof whereFilter> =>
            whereFilter({ OR: [{ ownerId: "alice" }, { ownerId: "bob" }] }, (row) => row["ownerId"] === "alice" || row["ownerId"] === "bob");

        const run = (writer: DatabaseWriterLike, withOrFilter: boolean): Promise<string[]> => {
            const query = writer.query("docs").withSearchIndex("by_body", (q) => q.search("body", "shared").eq("channel", "x"));

            return (withOrFilter ? query.filter(aliceOrBob()) : query).collect().then(ids);
        };

        it("control: the .eq() filter alone narrows to its channel", async () => {
            expect.assertions(1);

            const writer = makeWriter();

            await seed(writer);

            await expect(run(writer, false)).resolves.toStrictEqual(["d_x_alice"]);
        });

        it("keeps the .eq() filter on every branch of a pushed OR filter", async () => {
            expect.assertions(1);

            const writer = makeWriter();

            await seed(writer);

            await expect(run(writer, true)).resolves.toStrictEqual(["d_x_alice"]);
        });
    });

    describe("geo: <cell prefixes> AND <scope>", () => {
        const TIMES_SQUARE = { lat: 40.758, lng: -73.9855 };
        const LOS_ANGELES = { lat: 34.0522, lng: -118.2437 };

        /** Run a `.near()` read under `filter`; return the rows it answers and the ids its candidate SQL admits. */
        const readNear = async (
            where: Record<string, unknown>,
            matches: (row: Record<string, unknown>) => boolean,
        ): Promise<{ admitted: string[]; results: string[] }> => {
            // The in-memory distance refine drops a far row the SQL admitted, so read the candidate statement itself.
            const statements: { params: unknown[]; text: string }[] = [];
            const recording: SqlExec = {
                exec: (query: string, ...params: unknown[]) => {
                    statements.push({ params, text: query });

                    return harness.sql.exec(query, ...params);
                },
            };
            const writer = makeWriter({ sql: recording });

            await insert(writer, "places", { _id: "near_alice", location: TIMES_SQUARE, ownerId: "alice" });
            await insert(writer, "places", { _id: "far_bob", location: LOS_ANGELES, ownerId: "bob" });

            const results = await writer
                .query("places")
                .withGeoIndex("by_location", (q) => q.near(TIMES_SQUARE, 1000))
                .filter(whereFilter(where, matches))
                .collect();

            const candidates = statements.filter((statement) => statement.text.includes("JOIN") && statement.text.includes("__geohash__"));
            const admitted = candidates.flatMap((statement) => harness.raw(statement.text, ...statement.params).map((row) => String(row["id"])));

            return { admitted: [...new Set(admitted)].toSorted(byText), results: ids(results) };
        };

        it("control: a plain pushed filter keeps the candidates inside the geo cell", async () => {
            expect.assertions(1);

            await expect(readNear({ ownerId: "bob" }, (row) => row["ownerId"] === "bob")).resolves.toStrictEqual({ admitted: [], results: [] });
        });

        it("keeps the geo cell on every branch of a pushed OR filter", async () => {
            expect.assertions(1);

            // Uncorrelated, `ownerId = 'bob'` admitted the row 3,900 km outside the cell.
            await expect(
                readNear({ OR: [{ ownerId: "alice" }, { ownerId: "bob" }] }, (row) => row["ownerId"] === "alice" || row["ownerId"] === "bob"),
            ).resolves.toStrictEqual({ admitted: ["near_alice"], results: ["near_alice"] });
        });
    });

    describe("shapes: id IN (...) AND <where>", () => {
        const seed = async (writer: DatabaseWriterLike): Promise<void> => {
            await insert(writer, "notes", { _id: "n_alice", isPublic: false, orgId: "orgA", ownerId: "alice" });
            await insert(writer, "notes", { _id: "n_bob", isPublic: false, orgId: "orgB", ownerId: "bob" });
        };

        it("control: the seed snapshot answers the OR over the whole table", async () => {
            expect.assertions(1);

            await seed(makeWriter());

            const rows = selectShapeRows(harness.sql, "notes", { OR: [{ ownerId: "alice" }, { ownerId: "bob" }] });

            expect(rows.map((row) => row.id).toSorted(byText)).toStrictEqual(["n_alice", "n_bob"]);
        });

        it("keeps the id set on every branch of an OR shape predicate", async () => {
            expect.assertions(1);

            await seed(makeWriter());

            // Asked about n_alice only; n_bob matches the second branch but is outside the id set.
            const members = selectShapeMembers(harness.sql, "notes", { OR: [{ ownerId: "alice" }, { ownerId: "bob" }] }, ["n_alice"]);

            expect([...members.keys()]).toStrictEqual(["n_alice"]);
        });
    });
});
