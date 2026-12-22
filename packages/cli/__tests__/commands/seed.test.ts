import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { v } from "@lunora/values";
import { decodeWire } from "@lunora/wire";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { StreamingFetchLike } from "../../src/commands/data-transfer";
import { runSeedCommand } from "../../src/commands/seed/handler";
import { seedCommand } from "../../src/commands/seed/index";
import { EXIT_CODE } from "../../src/util/exit-code";
import type { Logger } from "../../src/util/logger";

const silentLogger = (): Logger => {
    return {
        error: () => {},
        info: () => {},
        success: () => {},
        warn: () => {},
    };
};

/** A users + posts schema with a `v.id("users")` foreign key on posts. */
const SCHEMA_SOURCE = `import { defineSchema, defineTable } from "@lunora/server";
import { v } from "@lunora/values";

export default defineSchema({
    users: defineTable({
        email: v.string(),
        name: v.string(),
        age: v.number(),
        role: v.union(v.literal("admin"), v.literal("member")),
    }),
    posts: defineTable({
        authorId: v.id("users"),
        title: v.string(),
        published: v.boolean(),
    }),
});
`;

/** The answer to the `dryRun` POST that precedes an import: a worker that honours the flag writes nothing and echoes it. */
const checkResponse = (): Awaited<ReturnType<StreamingFetchLike>> => {
    return {
        body: null,
        json: async () => {
            return { conflicts: 0, dryRun: true, errors: [], inserted: {} };
        },
        ok: true,
        status: 200,
        text: async () => "",
    };
};

let workDir: string;

const writeSchema = (): void => {
    mkdirSync(join(workDir, "lunora"), { recursive: true });
    writeFileSync(join(workDir, "lunora", "schema.ts"), SCHEMA_SOURCE, "utf8");
};

describe("lunora seed", () => {
    beforeEach(() => {
        workDir = mkdtempSync(join(tmpdir(), "lunora-cli-seed-"));
    });

    afterEach(() => {
        rmSync(workDir, { force: true, recursive: true });
        vi.restoreAllMocks();
    });

    it("fails when no schema is present", async () => {
        expect.assertions(1);

        const result = await runSeedCommand({ cwd: workDir, dryRun: true, logger: silentLogger() });

        expect(result.code).toBe(EXIT_CODE.NOT_FOUND);
    });

    it("generates deterministic NDJSON with valid foreign keys on --dry-run", async () => {
        expect.assertions(7);

        writeSchema();
        const writeSpy = vi.spyOn(process.stdout, "write").mockReturnValue(true);

        const a = await runSeedCommand({ count: 4, cwd: workDir, dryRun: true, logger: silentLogger(), seed: 1 });
        const b = await runSeedCommand({ count: 4, cwd: workDir, dryRun: true, logger: silentLogger(), seed: 1 });

        expect(a.code).toBe(0);
        expect(a.data?.inserted).toBe(0);
        // 4 users + 4 posts.
        expect(a.data?.generated).toBe(8);
        // Same seed ⇒ byte-identical output.
        expect(a.ndjson).toBe(b.ndjson);
        // The text is imported from a file, which must end with the export's end marker.
        expect(a.ndjson.trimEnd().split("\n").at(-1)).toBe('{"end":true,"rows":8}');

        const rows = a.ndjson
            .split("\n")
            .filter((line) => line.trim().length > 0 && !line.startsWith('{"end"'))
            .map((line) => JSON.parse(line) as { doc: Record<string, unknown>; table: string });

        const userIds = new Set(rows.filter((row) => row.table === "users").map((row) => row.doc._id as string));
        const posts = rows.filter((row) => row.table === "posts");

        // Every seeded post's FK points at a real seeded user.
        expect(posts.every((post) => userIds.has(post.doc.authorId as string))).toBe(true);
        // The dry run streamed the NDJSON to stdout.
        expect(writeSpy).toHaveBeenCalledWith(a.ndjson);
    });

    it("restricts generation to --table while still resolving its FK parents", async () => {
        expect.assertions(2);

        writeSchema();
        vi.spyOn(process.stdout, "write").mockReturnValue(true);

        const result = await runSeedCommand({ count: 3, cwd: workDir, dryRun: true, logger: silentLogger(), table: "users" });

        const tables = new Set(
            result.ndjson
                .split("\n")
                .filter((line) => line.trim().length > 0 && !line.startsWith('{"end"'))
                .map((line) => (JSON.parse(line) as { table: string }).table),
        );

        expect(result.data?.generated).toBe(3);
        expect([...tables]).toEqual(["users"]);
    });

    it("deals a table-level unique index read from the schema, so a through table repeats no pair", async () => {
        expect.assertions(4);

        mkdirSync(join(workDir, "lunora"), { recursive: true });
        writeFileSync(
            join(workDir, "lunora", "schema.ts"),
            `import { defineSchema, defineTable } from "@lunora/server";
import { v } from "@lunora/values";

export default defineSchema({
    authors: defineTable({ name: v.string() }),
    books: defineTable({ title: v.string() }),
    authorBooks: defineTable({ authorId: v.id("authors"), bookId: v.id("books") }).index("by_pair", ["authorId", "bookId"], { unique: true }),
});
`,
            "utf8",
        );
        vi.spyOn(process.stdout, "write").mockReturnValue(true);

        const result = await runSeedCommand({ count: 4, cwd: workDir, dryRun: true, logger: silentLogger(), table: "authorBooks" });
        const rows = result.ndjson
            .split("\n")
            .filter((line) => line.trim().length > 0 && !line.startsWith('{"end"'))
            .map((line) => JSON.parse(line) as { doc: Record<string, unknown>; table: string });
        const links = rows.filter((row) => row.table === "authorBooks");
        const sorted = (values: string[]): string[] => values.toSorted((left, right) => left.localeCompare(right));
        const linked = (column: string): string[] => sorted(links.map((row) => String(row.doc[column])));
        const parents = (table: string): string[] => sorted(rows.filter((row) => row.table === table).map((row) => String(row.doc._id)));

        expect(links).toHaveLength(4);
        expect(new Set(links.map((row) => `${String(row.doc.authorId)}|${String(row.doc.bookId)}`)).size).toBe(4);
        // Four authors and four books are seeded alongside, and four links take each parent once. A random
        // draw repeats a parent in most runs, and a repeat fails both checks whichever pair the planner picks.
        expect(linked("authorId")).toStrictEqual(parents("authors"));
        expect(linked("bookId")).toStrictEqual(parents("books"));
    });

    it("writes bigint and bytes cells in the export's wire form, which decodes to values the columns accept", async () => {
        expect.assertions(3);

        mkdirSync(join(workDir, "lunora"), { recursive: true });
        writeFileSync(
            join(workDir, "lunora", "schema.ts"),
            `import { defineSchema, defineTable } from "@lunora/server";
import { v } from "@lunora/values";

export default defineSchema({
    readings: defineTable({ amount: v.bigint(), blobs: v.array(v.bytes()), place: v.geoPoint() }),
});
`,
            "utf8",
        );
        vi.spyOn(process.stdout, "write").mockReturnValue(true);

        const { ndjson } = await runSeedCommand({ count: 5, cwd: workDir, dryRun: true, logger: silentLogger() });
        const documents = ndjson
            .split("\n")
            .filter((line) => line.trim().length > 0 && !line.startsWith('{"end"'))
            .map((line) => (JSON.parse(line) as { doc: Record<string, unknown> }).doc);
        const reading = v.object({ amount: v.bigint(), blobs: v.array(v.bytes()), place: v.geoPoint() });

        expect(documents).toHaveLength(5);
        expect(documents[0]!.amount).toStrictEqual(["$lunora.wire$", "bigint", expect.stringMatching(/^\d+$/u)]);
        expect(documents.map((document) => reading.safeParse(decodeWire(document))).filter((parsed) => !parsed.ok)).toStrictEqual([]);
    });

    describe("closed domains read from the schema source", () => {
        const seedColumn = async (column: string, count: number): Promise<unknown[]> => {
            mkdirSync(join(workDir, "lunora"), { recursive: true });
            writeFileSync(
                join(workDir, "lunora", "schema.ts"),
                `import { defineSchema, defineTable } from "@lunora/server";
import { v } from "@lunora/values";

export default defineSchema({ t: defineTable({ c: ${column} }) });
`,
                "utf8",
            );
            vi.spyOn(process.stdout, "write").mockReturnValue(true);

            const { ndjson } = await runSeedCommand({ count, cwd: workDir, dryRun: true, logger: silentLogger() });

            return ndjson
                .split("\n")
                .filter((line) => line.trim().length > 0 && !line.startsWith('{"end"'))
                .map((line) => decodeWire((JSON.parse(line) as { doc: Record<string, unknown> }).doc.c));
        };

        it.each([
            ["v.boolean().unique()", [false, true]],
            ["v.boolean().nullable().unique()", [false, true, null]],
            ['v.union(v.literal("a"), v.literal("b"), v.null()).unique()', ["a", "b", null]],
            ["v.union(v.literal(1n), v.literal(-2_000n)).unique()", [1n, -2000n]],
            ["v.array(v.boolean()).unique()", [[], [false], [true]]],
        ])("deals %s each declared value once", async (column, expected: unknown[]) => {
            expect.assertions(2);

            const values = await seedColumn(column, expected.length);

            expect(values).toHaveLength(expected.length);
            expect(values).toStrictEqual(expect.arrayContaining(expected));
        });

        it("refuses more rows than a unique boolean has values, naming the column", async () => {
            expect.assertions(1);

            await expect(seedColumn("v.boolean().unique()", 3)).rejects.toThrow(/unique column "c" has only 2 possible values/u);
        });
    });

    it("rejects an unknown --table", async () => {
        expect.assertions(1);

        writeSchema();

        const result = await runSeedCommand({ cwd: workDir, dryRun: true, logger: silentLogger(), table: "nope" });

        expect(result.code).toBe(EXIT_CODE.USAGE);
    });

    it("streams the generated NDJSON through the import pipeline", async () => {
        expect.assertions(4);

        writeSchema();

        const calls: { body: string; url: string }[] = [];
        const fetchImpl: StreamingFetchLike = async (url, init) => {
            // A `dryRun` POST is the check before the import: it writes nothing and is not one of the batches.
            if (new URL(url).searchParams.get("dryRun") === "true") {
                return checkResponse();
            }

            const body = typeof init?.body === "string" ? init.body : new TextDecoder().decode(init?.body);

            calls.push({ body, url });

            const rows = body.split("\n").filter((line) => line.trim().length > 0 && !line.startsWith('{"end"'));
            const inserted: Record<string, number> = {};

            for (const line of rows) {
                const { table } = JSON.parse(line) as { table: string };

                inserted[table] = (inserted[table] ?? 0) + 1;
            }

            return {
                body: null,
                json: async () => {
                    return { conflicts: 0, errors: [], inserted };
                },
                ok: true,
                status: 200,
                text: async () => "",
            };
        };

        const result = await runSeedCommand({
            count: 2,
            cwd: workDir,
            fetchImpl,
            logger: silentLogger(),
            token: "t",
            url: "http://localhost:8787",
        });

        expect(result.code).toBe(0);
        expect(result.data?.generated).toBe(4);
        expect(result.data?.inserted).toBe(4);
        expect(calls[0]!.url).toMatch(/^http:\/\/localhost:8787\/_lunora\/admin\/import\?import=[\w-]+$/u);
    });

    it("surfaces skipped rows as conflicts and warns about determinism", async () => {
        expect.assertions(2);

        writeSchema();

        const logger = silentLogger();
        const warnSpy = vi.spyOn(logger, "warn");
        const fetchImpl: StreamingFetchLike = async (url) => {
            if (new URL(url).searchParams.get("dryRun") === "true") {
                return checkResponse();
            }

            return {
                body: null,
                // The import path reports every row as an already-existing-id conflict.
                json: async () => {
                    return { conflicts: 4, errors: [], inserted: {} };
                },
                ok: true,
                status: 200,
                text: async () => "",
            };
        };

        const result = await runSeedCommand({ count: 2, cwd: workDir, fetchImpl, logger, token: "t", url: "http://localhost:8787" });

        expect(result.data?.conflicts).toBe(4);
        expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining("4 row(s) skipped"));
    });

    it("refuses --prod with no Worker url only once rows would be inserted, naming --url and lunora link", async () => {
        expect.assertions(5);

        writeSchema();

        const dryRun = await runSeedCommand({ count: 1, cwd: workDir, dryRun: true, format: "json", logger: silentLogger(), prod: true });
        const result = await runSeedCommand({ count: 1, cwd: workDir, logger: silentLogger(), prod: true, yes: true });

        expect(dryRun.code).toBe(0);
        expect(result.code).toBe(EXIT_CODE.USAGE);
        expect(result.error).toContain("--prod needs --url or a project linked to production with `lunora link`");
        expect(result.data).toStrictEqual({ conflicts: 0, generated: dryRun.data?.generated, inserted: 0, tables: dryRun.data?.tables });
        expect(result.ndjson).toBe(dryRun.ndjson);
    });

    it("has no --reset: clearing local data needs the dev server stopped, and seeding needs it running", () => {
        expect.assertions(1);

        expect(seedCommand.options?.map((option) => option.name)).not.toContain("reset");
    });
});
