import type { DatabaseWriterLike, SchemaLike, ValidatorLike } from "@lunora/shard-engine";
import type { SqlExec } from "@lunora/sql-store";
import { runSqlGlobalTableMigrations } from "@lunora/sql-store";
import { expect } from "vitest";

import { createHyperdriveGlobalCtxDb } from "../../src/global";
import type { Target } from "./rename-race";

/**
 * What `.renamedFrom()` promises a `.global()` table on a real engine: the rows, their values, their indexes and their
 * unique constraints come along, nothing is overwritten, and a database is left as if the new names had always been used.
 */
interface ColumnOptions {
    nullable?: boolean;
    renamedFrom?: string;
    unique?: boolean;
}

const column = (kind: string, { nullable = false, ...rest }: ColumnOptions = {}): ValidatorLike => {
    return { _meta: { column: { notNull: !nullable, ...rest } }, kind };
};

interface TableOptions {
    indexes?: { fields: string[]; name: string; unique?: boolean }[];
    renamedFromTable?: string;
}

const tableOf = (shape: Record<string, ValidatorLike>, { indexes = [], ...rest }: TableOptions = {}) => {
    return { indexes, shape, shardMode: { kind: "global" }, ...rest };
};

const schemaOf = (tables: Record<string, ReturnType<typeof tableOf>>): SchemaLike => ({ tables }) as unknown as SchemaLike;

const provision = async (target: Target, schema: SchemaLike, exec: SqlExec = target.exec): Promise<void> =>
    runSqlGlobalTableMigrations(exec, schema, target.dialect);

const writerOf = (target: Target, schema: SchemaLike): DatabaseWriterLike =>
    createHyperdriveGlobalCtxDb({ engine: target.dialect.name === "postgres" ? "postgres" : "mysql", exec: target.exec, schema });

const rowsOf = async (target: Target, table: string): Promise<Record<string, unknown>[]> => {
    const rows = await target.query(`SELECT * FROM ${target.quote(table)} ORDER BY id`);

    return rows.map((row) => {
        return { ...row };
    });
};

const namesOf = (rows: Record<string, unknown>[]): string[] => rows.map((row) => String(row["name"])).toSorted((left, right) => (left < right ? -1 : 1));

/** The table's index names, without the primary key's, which each engine names its own way. */
const indexesOf = async (target: Target, table: string): Promise<string[]> => {
    const rows = await target.query(
        target.dialect.name === "postgres"
            ? `SELECT indexname AS name FROM pg_indexes WHERE schemaname = current_schema() AND tablename = '${table}' AND indexname NOT LIKE '%_pkey%'`
            : `SELECT DISTINCT index_name AS name FROM information_schema.statistics WHERE table_schema = DATABASE() AND table_name = '${table}' AND index_name <> 'PRIMARY'`,
    );

    // The default-order index exists on Postgres only.
    return namesOf(rows).filter((name) => !name.endsWith("__by_creation"));
};

const columnsOf = async (target: Target, table: string): Promise<string[]> =>
    namesOf(
        await target.query(
            `SELECT column_name AS name FROM information_schema.columns WHERE table_schema = ${target.dialect.name === "postgres" ? "current_schema()" : "DATABASE()"} AND table_name = '${table}'`,
        ),
    );

const post = (table: string, names: { handle: string; headline: string; remark: string }, renamedFromTable?: string): SchemaLike => {
    const from = (name: string, old: string): ColumnOptions => (name === old ? {} : { renamedFrom: old });

    return schemaOf({
        [table]: tableOf(
            {
                code: column("string"),
                [names.handle]: column("string", { unique: true, ...from(names.handle, "slug") }),
                [names.headline]: column("string", from(names.headline, "title")),
                [names.remark]: column("string", { nullable: true, ...from(names.remark, "note") }),
                views: column("number"),
            },
            {
                indexes: [
                    { fields: [names.headline, "views"], name: "by_text" },
                    { fields: ["code"], name: "by_code", unique: true },
                ],
                ...(renamedFromTable === undefined ? {} : { renamedFromTable }),
            },
        ),
    });
};

const OLD = { handle: "slug", headline: "title", remark: "note" };
const NEW = { handle: "handle", headline: "headline", remark: "remark" };
const before = post("posts", OLD);

const seedPosts = async (target: Target): Promise<Record<string, unknown>[]> => {
    await provision(target, before);

    const writer = writerOf(target, before);

    for (const row of [
        { _id: "a", code: "c1", note: "first", slug: "s1", title: "Älpha 🚀", views: 1 },
        { _id: "b", code: "c2", note: null, slug: "s2", title: "", views: 0 },
        { _id: "c", code: "c3", note: null, slug: "S1", title: "title", views: -3 },
    ]) {
        // eslint-disable-next-line no-await-in-loop -- one row at a time, in order.
        await writer.insert("posts", row, { allowExplicitId: true });
    }

    return rowsOf(target, "posts");
};

const renamedKeys = (rows: Record<string, unknown>[]): Record<string, unknown>[] => {
    const names: Record<string, string> = { note: "remark", slug: "handle", title: "headline" };

    return rows.map((row) => Object.fromEntries(Object.entries(row).map(([key, value]) => [names[key] ?? key, value])));
};

const carriesEverythingOver = async (target: Target, table: string, columns: boolean): Promise<void> => {
    const seeded = await seedPosts(target);
    const names = columns ? NEW : OLD;
    const schema = post(table, names, table === "posts" ? undefined : "posts");

    await provision(target, schema);

    const moved = await rowsOf(target, table);

    expect(moved).toHaveLength(3);
    expect(moved).toStrictEqual(columns ? renamedKeys(seeded) : seeded);
    // Nothing is left under the old names: `posts` is gone, or holds exactly the columns its rows show.
    await expect(columnsOf(target, "posts")).resolves.toHaveLength(table === "posts" ? Object.keys(moved[0] ?? {}).length : 0);
    await expect(indexesOf(target, table)).resolves.toStrictEqual([`${table}_by_code`, `${table}_by_text`, `${table}_unique_${names.handle}`]);

    // A second pass finds everything done: it moves, drops and rewrites nothing.
    const written: string[] = [];

    await provision(target, schema, {
        ...target.exec,
        run: async (query, parameters) => {
            written.push(query);

            return target.exec.run(query, parameters);
        },
    });

    expect(written.filter((query) => /RENAME|DROP|UPDATE/u.test(query))).toStrictEqual([]);
    await expect(rowsOf(target, table)).resolves.toStrictEqual(moved);

    const writer = writerOf(target, schema);
    const fresh = { code: "c9", [names.handle]: "s9", [names.headline]: "new", [names.remark]: null, views: 5 };

    await expect(writer.get(table, "a")).resolves.toMatchObject({ [names.headline]: "Älpha 🚀", [names.remark]: "first" });
    await expect(writer.insert(table, { ...fresh, [names.handle]: "s1" })).rejects.toThrow(/unique constraint/u);
    await expect(writer.insert(table, { ...fresh, code: "c1" })).rejects.toThrow(/unique constraint/u);

    const id = await writer.insert(table, fresh);

    await writer.patch(table, id, { [names.remark]: "set" });

    const { page } = await writer.findMany(table, { where: { [names.headline]: "new" } });

    expect(page).toMatchObject([{ _id: id, [names.remark]: "set" }]);
};

const refusesTwoPopulatedTables = async (target: Target): Promise<void> => {
    const seeded = await seedPosts(target);
    const articles = post("articles", OLD);

    await provision(target, articles);
    await writerOf(target, articles).insert("articles", { _id: "z", code: "z", note: null, slug: "z", title: "z", views: 1 }, { allowExplicitId: true });

    const other = await rowsOf(target, "articles");

    await expect(provision(target, post("articles", OLD, "posts"))).rejects.toThrow(/holds both "posts" and "articles" and both have rows/u);
    await expect(rowsOf(target, "posts")).resolves.toStrictEqual(seeded);
    await expect(rowsOf(target, "articles")).resolves.toStrictEqual(other);
};

const refusesTwoPresentColumns = async (target: Target): Promise<void> => {
    const both = schemaOf({ notes: tableOf({ body: column("string"), text: column("string") }) });

    await provision(target, both);
    await writerOf(target, both).insert("notes", { _id: "n", body: "old", text: "new" }, { allowExplicitId: true });

    const held = await rowsOf(target, "notes");

    await expect(provision(target, schemaOf({ notes: tableOf({ text: column("string", { renamedFrom: "body" }) }) }))).rejects.toThrow(
        /holds both "body" and "text"/u,
    );
    await expect(rowsOf(target, "notes")).resolves.toStrictEqual(held);
};

const users = (shape: Record<string, ColumnOptions>): SchemaLike =>
    schemaOf({ users: tableOf(Object.fromEntries(Object.entries(shape).map(([name, options]) => [name, column("string", options)]))) });

/** The old column name, declared again later as a new `.unique()` column, gets a constraint of its own. */
const keepsAReusedColumnUnique = async (target: Target): Promise<void> => {
    await provision(target, users({ email: { unique: true } }));
    await provision(target, users({ mail: { renamedFrom: "email", unique: true } }));

    await expect(indexesOf(target, "users")).resolves.toStrictEqual(["users_unique_mail"]);

    const reused = users({ email: { nullable: true, unique: true }, mail: { unique: true } });

    await provision(target, reused);

    const writer = writerOf(target, reused);

    await writer.insert("users", { email: "same", mail: "1" });

    await expect(writer.insert("users", { email: "same", mail: "2" })).rejects.toThrow(/unique constraint/u);
};

/** The same for the old table name: Postgres index names are shared by the whole schema. */
const keepsAReusedTableUnique = async (target: Target): Promise<void> => {
    await seedPosts(target);
    await provision(target, post("articles", NEW, "posts"));

    const both = schemaOf({ ...post("articles", NEW).tables, ...before.tables } as never);

    await provision(target, both);

    const writer = writerOf(target, both);

    await writer.insert("posts", { code: "1", note: null, slug: "same", title: "", views: 0 });

    await expect(writer.insert("posts", { code: "2", note: null, slug: "same", title: "", views: 0 })).rejects.toThrow(/unique constraint/u);
};

/** A database renamed by an earlier release holds the unique index under both names; the next pass drops the old one. */
const dropsALeftoverUniqueIndex = async (target: Target): Promise<void> => {
    const schema = users({ mail: { renamedFrom: "email", unique: true } });

    await provision(target, users({ mail: { unique: true } }));
    await target.query(`CREATE UNIQUE INDEX ${target.quote("users_unique_email")} ON ${target.quote("users")} (${target.quote("mail")})`);
    await provision(target, schema);

    await expect(indexesOf(target, "users")).resolves.toStrictEqual(["users_unique_mail"]);
};

/**
 * Two names the engine reads as one belong to one index, which must not be dropped as a duplicate of itself: MySQL folds
 * case, and Postgres cuts both names to the same 63 bytes.
 */
const keepsAnIndexBothNamesReach = async (target: Target): Promise<void> => {
    const long = "a_column_name_long_enough_to_push_its_index_past_the_limit";
    const [from, to] = target.dialect.name === "postgres" ? [`${long}_old`, `${long}_new`] : ["Email", "email"];

    await provision(target, users({ [from]: { unique: true } }));
    await writerOf(target, users({ [from]: { unique: true } })).insert("users", { [from]: "same" });

    const schema = users({ [to]: { renamedFrom: from, unique: true } });

    await provision(target, schema);
    await provision(target, schema);

    await expect(indexesOf(target, "users")).resolves.toHaveLength(1);
    await expect(writerOf(target, schema).insert("users", { [to]: "same" })).rejects.toThrow(/unique constraint/u);
};

/** Isolates that cold-start on the new release together all come up, and the rows move once. */
const convergesFromConcurrentStarts = async (target: Target, reset: () => Promise<void>): Promise<void> => {
    const refusals: string[] = [];

    for (let round = 0; round < 10; round += 1) {
        // eslint-disable-next-line no-await-in-loop -- each round starts from an empty database.
        await reset();

        const fresh = post("fresh", OLD);
        // eslint-disable-next-line no-await-in-loop -- see above.
        const seeded = await seedPosts(target);
        const schema = schemaOf({ ...post("articles", NEW, "posts").tables, ...fresh.tables } as never);
        // eslint-disable-next-line no-await-in-loop -- see above.
        const starts = await Promise.allSettled(Array.from({ length: 4 }, async () => provision(target, schema)));

        refusals.push(...starts.filter((start) => start.status === "rejected").map((start) => String(start.reason)));

        // eslint-disable-next-line no-await-in-loop -- see above.
        await expect(rowsOf(target, "articles")).resolves.toStrictEqual(renamedKeys(seeded));
        // eslint-disable-next-line no-await-in-loop -- see above.
        await expect(indexesOf(target, "articles")).resolves.toStrictEqual(["articles_by_code", "articles_by_text", "articles_unique_handle"]);
    }

    expect(refusals).toStrictEqual([]);
};

/** A connection that read the table before the rename keeps answering after it. */
const readsThroughAHeldConnection = async (target: Target): Promise<void> => {
    const old = schemaOf({ notes: tableOf({ body: column("string") }) });

    await provision(target, old);

    const reader = writerOf(target, old);

    await reader.insert("notes", { _id: "n", body: "kept" }, { allowExplicitId: true });
    await reader.get("notes", "n");
    await reader.findMany("notes", { where: { _id: "n" } });
    await reader.patch("notes", "n", { body: "still kept" });

    const renamed = schemaOf({ notes: tableOf({ text: column("string", { renamedFrom: "body" }) }) });

    await provision(target, renamed);

    const writer = writerOf(target, renamed);

    await expect(writer.get("notes", "n")).resolves.toMatchObject({ text: "still kept" });
    await expect(writer.findMany("notes", { where: { _id: "n" } })).resolves.toMatchObject({ page: [{ text: "still kept" }] });

    await writer.patch("notes", "n", { text: "patched" });

    await expect(writer.get("notes", "n")).resolves.toMatchObject({ text: "patched" });
};

type Case = [name: string, run: (target: Target, reset: () => Promise<void>) => Promise<void>];

const renameDataCases: Case[] = [
    [
        "moves a table's rows, values and indexes, and a second pass changes nothing",
        async (target: Target): Promise<void> => carriesEverythingOver(target, "articles", false),
    ],
    ["moves a column's values, nulls included, and its indexes", async (target: Target): Promise<void> => carriesEverythingOver(target, "posts", true)],
    ["moves a table and its columns in one pass", async (target: Target): Promise<void> => carriesEverythingOver(target, "articles", true)],
    ["refuses two populated tables and keeps both", refusesTwoPopulatedTables],
    ["refuses a table holding both columns and keeps both", refusesTwoPresentColumns],
    ["enforces .unique() on a new column that takes the old name", keepsAReusedColumnUnique],
    ["enforces .unique() on a new table that takes the old name", keepsAReusedTableUnique],
    ["drops the unique index an earlier release left under the old name", dropsALeftoverUniqueIndex],
    ["keeps a unique index that both names reach", keepsAnIndexBothNamesReach],
    ["starts every isolate that comes up at once", convergesFromConcurrentStarts],
    ["reads and writes through a connection that planned its statements before the rename", readsThroughAHeldConnection],
];

export default renameDataCases;
