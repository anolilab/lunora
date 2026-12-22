import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { Project } from "ts-morph";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import discoverFindReads from "../../src/discover/find-reads";

let workdir: string;
let project: Project;

/**
 * The one read discovered in a module whose handler body is `body`. Each call gets a
 * fresh project, because ts-morph keeps the first parse of a path it has seen.
 */
const readOf = (body: string) => {
    writeFileSync(join(workdir, "lunora", "feedback.ts"), `export const list = query(async ({ args, ctx }) => ${body});`, "utf8");
    project = new Project({ skipAddingFilesFromTsConfig: true, useInMemoryFileSystem: false });

    const reads = discoverFindReads(project, join(workdir, "lunora"));

    expect(reads).toHaveLength(1);

    return reads[0];
};

describe("discoverFindReads", () => {
    beforeEach(() => {
        workdir = mkdtempSync(join(tmpdir(), "lunora-find-reads-"));
        mkdirSync(join(workdir, "lunora"), { recursive: true });
    });

    afterEach(() => {
        rmSync(workdir, { force: true, recursive: true });
    });

    it("records the equality-pinned fields of a creation-ordered read", () => {
        expect.assertions(2);

        expect(readOf(`ctx.db.feedback.findMany({ where: { status: args.status, authorId: { eq: args.author } }, limit: 20 })`)).toMatchObject({
            creationOrdered: true,
            pinned: ["status", "authorId"],
            table: "feedback",
        });
    });

    it("does not pin a field filtered by an operator other than a lone eq", () => {
        expect.assertions(2);

        expect(readOf(`ctx.db.feedback.findFirst({ where: { status: { in: ["open", "planned"] }, upvoteCount: { gt: 3 } } })`)?.pinned).toStrictEqual([]);
    });

    it("reads creation order from orderBy, ignoring pinned keys", () => {
        expect.assertions(6);

        expect(readOf(`ctx.db.feedback.findMany({ where: { status: "open" }, orderBy: [{ status: "desc" }] })`)?.creationOrdered).toBe(true);
        expect(readOf(`ctx.db.feedback.findMany({ orderBy: [{ _creationTime: "desc" }] })`)?.creationOrdered).toBe(true);
        expect(readOf(`ctx.db.feedback.findMany({ where: { status: "open" }, orderBy: [{ upvoteCount: "desc" }] })`)?.creationOrdered).toBe(false);
    });

    it("leaves what it cannot read unknown", () => {
        expect.assertions(14);

        expect(readOf(`ctx.db.feedback.findMany(args.options)`)?.pinned).toBeUndefined();
        expect(readOf(`ctx.db.feedback.findMany({ where: args.where })`)?.pinned).toBeUndefined();
        expect(readOf(`ctx.db.feedback.findMany({ where: { ...args.where } })`)?.pinned).toBeUndefined();
        expect(readOf(`ctx.db.feedback.findMany({ where: { OR: [{ status: "open" }, { status: "planned" }] } })`)?.pinned).toBeUndefined();
        // A shorthand combinator is still a combinator.
        expect(readOf(`ctx.db.feedback.findMany({ where: { AND } })`)?.pinned).toBeUndefined();
        // A computed or spread options key could be `where` itself.
        expect(readOf(`ctx.db.feedback.findMany({ [args.key]: { status: "open" } })`)?.pinned).toBeUndefined();
        expect(readOf(`ctx.db.feedback.findMany({ limit: 1, ...args.options })`)?.pinned).toBeUndefined();
    });

    it("leaves an unreadable orderBy unknown but keeps the pins", () => {
        expect.assertions(2);

        expect(readOf(`ctx.db.feedback.findMany({ where: { status: "open" }, orderBy: args.orderBy })`)).toMatchObject({
            creationOrdered: undefined,
            pinned: ["status"],
        });
    });

    it("records exists and upsert, which look their row up with findFirst", () => {
        expect.assertions(8);

        expect(readOf(`ctx.db.sessions.exists({ userId: args.userId })`)).toMatchObject({ creationOrdered: true, pinned: ["userId"], table: "sessions" });
        expect(readOf(`ctx.db.sessions.upsert({ create: args.session, target: ["userId", "device"] })`)?.pinned).toStrictEqual(["userId", "device"]);
        expect(readOf(`ctx.db.sessions.upsert({ create: args.session, target: args.target })`)?.pinned).toBeUndefined();
        // A spread after `target` can replace it.
        expect(readOf(`ctx.db.sessions.upsert({ target: "slug", ...args.lookup })`)?.pinned).toBeUndefined();
    });

    it("pins a field whose operator object is a shorthand eq or cannot be read", () => {
        expect.assertions(4);

        expect(readOf(`ctx.db.feedback.findMany({ where: { status: { eq } } })`)?.pinned).toStrictEqual(["status"]);
        expect(readOf(`ctx.db.feedback.findMany({ where: { status: { ...args.filter } } })`)?.pinned).toStrictEqual(["status"]);
    });

    it("follows a const table accessor", () => {
        expect.assertions(4);

        expect(readOf(`{ const t = ctx.db.feedback; return t.findMany({ where: { authorId: "a" }, limit: 1 }); }`)).toMatchObject({
            pinned: ["authorId"],
            table: "feedback",
        });
        expect(readOf(`{ const t = ctx.db.sessions; return t.exists({ userId: args.userId }); }`)?.table).toBe("sessions");
    });

    it("sees through type wrappers", () => {
        expect.assertions(4);

        expect(readOf(`ctx.db.feedback.findMany({ where: { status: "open" } satisfies object, orderBy: [{ upvoteCount: "desc" }] as const })`)).toMatchObject({
            creationOrdered: false,
            pinned: ["status"],
        });
        expect(readOf(`ctx.db.feedback.findMany({ where: { status: { gt: "a" } as object } })`)?.pinned).toStrictEqual([]);
    });

    it("reads the table-arg form and findUnique, which reads up to two rows in creation order", () => {
        expect.assertions(4);

        expect(readOf(`ctx.db.findMany("feedback", { where: { status: "open" } })`)?.table).toBe("feedback");
        expect(readOf(`ctx.db.feedback.findUnique({ where: { authorId: args.authorId } })`)).toMatchObject({ creationOrdered: true, pinned: ["authorId"] });
    });
});
