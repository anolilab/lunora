import { describe, expect, it, vi } from "vitest";

import type { SchemaLike } from "../src/ctx-db";
import { resolveWith } from "../src/relations";
import type { QueryArgs, QueryPage, ResolveWithOptions } from "../src/schema-types";

/**
 * The relations of one `with` are independent reads, so a relation on another backend (a `.global()` table over D1)
 * must cost one round trip for the whole `with`, not one per relation. The fetcher is held open so the test observes
 * what is in flight, not how long anything takes.
 */
const schema: SchemaLike = {
    tables: {
        editors: { indexes: [], shape: { name: { kind: "string" } } },
        messages: {
            indexes: [],
            relationMap: {
                author: { field: "authorId", kind: "one", references: "_id", table: "users" },
                editor: { field: "editorId", kind: "one", references: "_id", table: "editors" },
            },
            shape: { authorId: { kind: "string" }, editorId: { kind: "string" } },
        },
        users: { indexes: [], shape: { name: { kind: "string" } } },
    },
};

type Fetcher = ResolveWithOptions["fetcher"];

const page = (rows: Record<string, unknown>[]): QueryPage => {
    return { continueCursor: null, isDone: true, page: rows };
};

describe("with: relations load concurrently", () => {
    it("has every relation's read in flight before any of them settles", async () => {
        expect.assertions(4);

        const releases = new Map<string, () => void>();
        const fetcher = vi.fn<Fetcher>(
            async (tableName: string, _args: QueryArgs) =>
                new Promise<QueryPage>((resolve) => {
                    releases.set(tableName, () => {
                        resolve(page([{ _id: `${tableName}-1`, name: tableName }]));
                    });
                }),
        );
        const parents: Record<string, unknown>[] = [{ _id: "m1", authorId: "users-1", editorId: "editors-1" }];
        const done = resolveWith({
            fetcher,
            groupedCounter: vi.fn<ResolveWithOptions["groupedCounter"]>(),
            parents,
            schema,
            tableName: "messages",
            with: { author: true, editor: true },
        });

        // Both reads were issued synchronously: a sequential loader would still be waiting on the first.
        expect(fetcher.mock.calls.map(([tableName]) => tableName)).toStrictEqual(["users", "editors"]);

        for (const release of releases.values()) {
            release();
        }

        await done;

        expect(parents[0]?.["author"]).toMatchObject({ _id: "users-1" });
        expect(parents[0]?.["editor"]).toMatchObject({ _id: "editors-1" });
        expect(fetcher).toHaveBeenCalledTimes(2);
    });

    it("keeps the keys in the order `with` names them when the later relation settles first", async () => {
        expect.assertions(1);

        const releases = new Map<string, () => void>();
        const fetcher = vi.fn<Fetcher>(
            async (tableName: string) =>
                new Promise<QueryPage>((resolve) => {
                    releases.set(tableName, () => {
                        resolve(page([{ _id: `${tableName}-1`, name: tableName }]));
                    });
                }),
        );
        const parents: Record<string, unknown>[] = [{ _id: "m1", authorId: "users-1", editorId: "editors-1" }];
        const done = resolveWith({
            fetcher,
            groupedCounter: vi.fn<ResolveWithOptions["groupedCounter"]>(),
            parents,
            schema,
            tableName: "messages",
            with: { author: true, editor: true },
        });

        // A live query compares the encoded result to skip an unchanged push, so key order must not follow settle order.
        // The editor load is microtasks only, so one macrotask turn lets it assign its key before the author's read settles.
        releases.get("editors")?.();
        await new Promise<void>((resolve) => {
            setImmediate(resolve);
        });
        releases.get("users")?.();
        await done;

        expect(Object.keys(parents[0] ?? {})).toStrictEqual(["_id", "authorId", "editorId", "author", "editor"]);
    });

    it("rejects with the refusal and leaves the other relation's failed read handled", async () => {
        expect.assertions(1);

        // Were the unknown relation refused synchronously mid-`map`, this rejection would surface as unhandled.
        const fetcher = vi.fn<Fetcher>(async () => {
            throw new Error("backend unavailable");
        });

        await expect(
            resolveWith({
                fetcher,
                groupedCounter: vi.fn<ResolveWithOptions["groupedCounter"]>(),
                parents: [{ _id: "m1", authorId: "u1" }],
                schema,
                tableName: "messages",
                with: { author: true, nope: true },
            }),
        ).rejects.toThrow(/unknown relation "nope"/u);
    });
});
