import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { Project } from "ts-morph";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import discoverQueryCallerChecks from "../../src/discover/query-caller-checks";

const HELPERS = `
    export const requireMember = async (ctx, channelId) => {
        const { userId } = ctx.auth;
        if (!userId) throw new Error("sign in");
        const row = await ctx.db.query("members").withIndex("by_user", (q) => q.eq("userId", userId)).first();
        if (!row) throw new Error("join first");
    };
    export const assertMember = async (ctx, channelId) => requireMember(ctx, channelId);
    export const assertSignedIn = (userId) => { if (!userId) throw new Error("sign in"); return userId; };
    export const currentUser = async (ctx) => ctx.db.query("users").withIndex("by_user", (q) => q.eq("userId", ctx.auth.userId)).first();
    export const readMessages = async (ctx, channelId) => ctx.db.query("messages").collect();
    export const readOwn = async (ctx) => ctx.db.query("messages").withIndex("by_owner", (q) => q.eq("ownerId", ctx.auth.userId)).collect();
    export const note = (userId) => console.log(userId);
    interface Builder { readonly __lunoraProcedure: "query"; query(handler: (options: any) => unknown): unknown }
    export declare const memberQuery: Builder;
`;

const ROWS = `return ctx.db.query("messages").withIndex("by_channel", (q) => q.eq("channelId", channelId)).collect();`;

describe("discoverQueryCallerChecks", () => {
    let workdir: string;
    let lunora: string;

    beforeEach(() => {
        workdir = mkdtempSync(join(tmpdir(), "lunora-caller-checks-"));
        lunora = join(workdir, "lunora");
        mkdirSync(lunora);
        writeFileSync(join(lunora, "helpers.ts"), HELPERS);
    });

    afterEach(() => {
        rmSync(workdir, { force: true, recursive: true });
    });

    const discover = (source: string) => {
        writeFileSync(join(lunora, "messages.ts"), source);

        const project = new Project({ skipAddingFilesFromTsConfig: true });

        project.addSourceFilesAtPaths(join(lunora, "*.ts"));

        return discoverQueryCallerChecks(project, lunora);
    };

    const query = (body: string, chain = "query.input({})") =>
        discover(`
            import { internalQuery, query, rls } from "@lunora/server";
            import * as external from "somewhere";
            import { outside } from "somewhere";
            import { assertMember, assertSignedIn, currentUser, memberQuery, note, readMessages, readOwn, requireMember } from "./helpers";
            export const list = ${chain}.query(async ({ args: { channelId }, ctx }) => { ${body} });
        `);

    it.each([
        ["a helper that is handed the ctx", `await requireMember(ctx, channelId); ${ROWS}`, "await requireMember(ctx, channelId)"],
        ["a helper that throws one call further down", `await assertMember(ctx, channelId); ${ROWS}`, "await assertMember(ctx, channelId)"],
        ["a helper that is handed the caller's id", `assertSignedIn(ctx.auth.userId); ${ROWS}`, "assertSignedIn(ctx.auth.userId)"],
        ["an if that throws", `if (!ctx.auth.userId) throw new Error("sign in"); ${ROWS}`, "!ctx.auth.userId"],
        ["an if that answers without rows", `if (!ctx.auth.userId) { return []; } ${ROWS}`, "!ctx.auth.userId"],
        ["a local that only the check uses", `const { userId } = ctx.auth; if (!userId) throw new Error("sign in"); ${ROWS}`, "!userId"],
        [
            "a membership read in place",
            `const row = await ctx.db.query("members").withIndex("by_user", (q) => q.eq("userId", ctx.auth.userId)).first(); if (!row) throw new Error("no"); ${ROWS}`,
            "!row",
        ],
        ["the first of two checks", `if (!ctx.auth.userId) return []; await requireMember(ctx, channelId); ${ROWS}`, "!ctx.auth.userId"],
        [
            "a check in front of a helper that reads no caller",
            `await requireMember(ctx, channelId); ctx.db; return readMessages(ctx, channelId);`,
            "await requireMember(ctx, channelId)",
        ],
    ])("records %s", (_name, body, check) => {
        expect.assertions(1);

        expect(query(body)).toMatchObject([{ check, exportName: "list", file: "messages" }]);
    });

    it.each([
        ["reads no caller", ROWS],
        [
            "reads the caller's own rows",
            `const userId = assertSignedIn(ctx.auth.userId); return ctx.db.query("messages").withIndex("by_owner", (q) => q.eq("ownerId", userId)).collect();`,
        ],
        [
            "filters by the caller after the check",
            `await requireMember(ctx, channelId); return ctx.db.query("messages").withIndex("by_owner", (q) => q.eq("ownerId", ctx.auth.userId)).collect();`,
        ],
        [
            "marks rows as the caller's",
            `await requireMember(ctx, channelId); const rows = await ctx.db.query("messages").collect(); return rows.map((row) => ({ ...row, mine: row.ownerId === ctx.auth.userId }));`,
        ],
        ["hands the ctx to a helper that reads the caller for rows", `await requireMember(ctx, channelId); ctx.db; return readOwn(ctx);`],
        [
            "scopes rows by a user it looked up",
            `const user = await currentUser(ctx); if (!user) return []; return ctx.db.query("messages").withIndex("by_org", (q) => q.eq("orgId", user.orgId)).collect();`,
        ],
        [
            "checks a row that was read first",
            `const doc = await ctx.db.get(channelId); if (doc.ownerId !== ctx.auth.userId) throw new Error("no"); return doc;`,
        ],
        ["hands the ctx to code it cannot read", `await requireMember(ctx, channelId); ctx.db; return outside(ctx);`],
        ["checks with code it cannot read", `await outside(ctx); ${ROWS}`],
        ["checks with a member of an import", `await external.check(ctx); ${ROWS}`],
        ["keeps the ctx under another name", `await requireMember(ctx, channelId); const c = ctx; ${ROWS}`],
        ["spreads the ctx", `await requireMember(ctx, channelId); const c = { ...ctx }; ${ROWS}`],
        ["runs another query as the caller", `await requireMember(ctx, channelId); ctx.db; return ctx.runQuery("a:b", {});`],
        ["only logs the caller", `note(ctx.auth.userId); ${ROWS}`],
        ["answers one caller differently", `if (ctx.auth.userId === "root") { note("root"); } ${ROWS}`],
        ["branches on the caller", `if (!ctx.auth.userId) { return []; } else { note("in"); } ${ROWS}`],
        ["keeps the caller in a variable that changes", `let userId = ctx.auth.userId; if (!userId) throw new Error("no"); ${ROWS}`],
        ["reads no rows", `if (!ctx.auth.userId) throw new Error("no"); return { ok: true };`],
    ])("leaves alone a query that %s", (_name, body) => {
        expect.assertions(1);

        expect(query(body)).toStrictEqual([]);
    });

    it.each([
        ["is internal", "internalQuery.input({})"],
        ["has a guard", "query.input({}).guard(() => undefined)"],
        ["has a step that may read the caller", "query.use(rls([]))"],
        ["comes from a builder in another file", "memberQuery"],
    ])("leaves alone a query that %s", (_name, chain) => {
        expect.assertions(1);

        expect(query(`await requireMember(ctx, channelId); ${ROWS}`, chain)).toStrictEqual([]);
    });
});
