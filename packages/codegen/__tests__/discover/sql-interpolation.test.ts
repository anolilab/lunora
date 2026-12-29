import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { Project } from "ts-morph";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import discoverSqlInterpolation from "../../src/discover/sql-interpolation";

/** A `ctx.sql.query` whose `text` is a substitution template referencing a handler arg — the injection smell. */
const TEMPLATE = `
    export const search = async (ctx, args) => {
        return ctx.sql.query(\`SELECT * FROM users WHERE email = '\${args.email}'\`);
    };
`;

/** A `ctx.sql.query` whose `text` concatenates raw input — also string-building. */
const CONCAT = `
    export const lookup = async (ctx, name) => {
        return ctx.sql.query("SELECT * FROM users WHERE name = '" + name + "'");
    };
`;

/** A `ctx.sql.unsafe` whose `text` is a substitution template — the `.unsafe` sink is covered too. */
const UNSAFE = `
    export const raw = async (ctx, id) => {
        return ctx.sql.unsafe(\`SELECT * FROM t WHERE id = \${id}\`);
    };
`;

/** A `ctx.sql.query` with a fixed statement + bound params — safe, parameterized by the driver. */
const SAFE = `
    export const byId = async (ctx, id) => {
        return ctx.sql.query("SELECT * FROM users WHERE id = $1", [id]);
    };
`;

/** A `const` text built from a substitution template, then passed by name — the hop must be followed. */
const CONST_HOP = `
    export const search = async (ctx, args) => {
        const q = \`SELECT * FROM t WHERE a = '\${args.a}'\`;
        return ctx.sql.query(q);
    };
`;

/** A raw handler argument passed as the text — the caller controls the whole statement. */
const RAW_ARG = `
    export const run = async (ctx, args) => {
        return ctx.sql.query(args.sql);
    };
`;

/** A concatenation hidden behind a parenthesis and a cast. */
const CAST_CONCAT = `
    export const lookup = async (ctx, name) => {
        return ctx.sql.query(("SELECT * FROM t WHERE a = '" + name + "'") as string);
    };
`;

/** A `.join` that splices a handler argument into the statement. */
const JOIN = `
    export const find = async (ctx, args) => {
        return ctx.sql.query(["SELECT * FROM t WHERE a =", args.a].join(" "));
    };
`;

/** A module constant interpolated into a template is fixed text, not an injection vector. */
const MODULE_CONST_TEMPLATE = `
    const TABLE = "users";
    export const byId = async (ctx, id) => {
        return ctx.sql.query(\`SELECT * FROM \${TABLE} WHERE id = $1\`, [id]);
    };
`;

/** A `const` bound to a fixed literal, then passed by name with params — safe. */
const CONST_TEXT_HOP = `
    export const byId = async (ctx, id) => {
        const q = "SELECT * FROM users WHERE id = $1";
        return ctx.sql.query(q, [id]);
    };
`;

/** A `.join` over constant pieces only — the statement is fixed. */
const CONSTANT_JOIN = `
    export const byId = async (ctx, id) => {
        return ctx.sql.query(["SELECT *", "FROM users", "WHERE id = $1"].join(" "), [id]);
    };
`;

/** A `.concat` over constant pieces only — the statement is fixed. */
const CONSTANT_CONCAT = `
    export const byId = async (ctx, id) => {
        return ctx.sql.query("SELECT * FROM users".concat(" WHERE id = $1"), [id]);
    };
`;

/** A `.concat` that appends a handler argument. */
const ARG_CONCAT = `
    export const byName = async (ctx, args) => {
        return ctx.sql.query("SELECT * FROM users WHERE name = ".concat(args.name));
    };
`;

/** Request text passed through two \`const\` aliases. */
const TWO_HOP_ARG = `
    export const run = async (ctx, args) => {
        const first = args.sql;
        const second = first;
        return ctx.sql.query(second);
    };
`;

/** Request text destructured from the handler's \`args\`. */
const DESTRUCTURED_ARG = `
    export const run = async (ctx, args) => {
        const { sql } = args;
        return ctx.sql.query(sql);
    };
`;

/** Text built in place, then passed through a cast alias. */
const CAST_ALIAS = `
    export const run = async (ctx, raw) => {
        const built = \`SELECT * FROM users WHERE name = '\${raw}'\`;
        const alias = built as string;
        return ctx.sql.query(alias);
    };
`;

/** Fixed text destructured from an options literal whose params carry a handler argument. */
const DESTRUCTURED_FIXED_TEXT = `
    export const run = async (ctx, args) => {
        const options = { params: [args.id], text: "SELECT * FROM users WHERE id = $1" };
        const { params, text } = options;
        return ctx.sql.query(text, params);
    };
`;

/** Fixed text that a later spread of the handler's \`args\` can overwrite. */
const SPREAD_OVERRIDE = `
    export const run = async (ctx, args) => {
        const options = { text: "SELECT 1", ...args };
        const { text } = options;
        return ctx.sql.query(text);
    };
`;

/** Fixed text that a later computed key from the handler's \`args\` can overwrite. */
const COMPUTED_OVERRIDE = `
    export const run = async (ctx, args) => {
        const options = { text: "SELECT 1", [args.key]: args.sql };
        const { text } = options;
        return ctx.sql.query(text);
    };
`;

/** A plain parameter passed straight through: the caller is not visible here, so it is left alone. */
const PARAM_PASSTHROUGH = `
    export const run = async (ctx, q) => ctx.sql.query(q);
`;

let workdir: string;
let project: Project;

describe("discoverSqlInterpolation", () => {
    beforeEach(() => {
        workdir = mkdtempSync(join(tmpdir(), "lunora-sql-"));
        mkdirSync(join(workdir, "lunora"), { recursive: true });
        project = new Project({ skipAddingFilesFromTsConfig: true, useInMemoryFileSystem: false });
    });

    afterEach(() => {
        rmSync(workdir, { force: true, recursive: true });
    });

    it("flags a substitution-template text in ctx.sql.query", () => {
        expect.assertions(2);

        writeFileSync(join(workdir, "lunora", "search.ts"), TEMPLATE, "utf8");

        const found = discoverSqlInterpolation(project, join(workdir, "lunora"));

        expect(found).toHaveLength(1);
        expect(found[0]).toMatchObject({ scope: { kind: "export", name: "search" }, file: "search" });
    });

    it.each([
        ["a string-concatenation text in ctx.sql.query", CONCAT],
        ["a substitution-template text in ctx.sql.unsafe", UNSAFE],
        ["text built in a const before being passed to ctx.sql.query", CONST_HOP],
        ["a raw handler argument passed as the text", RAW_ARG],
        ["a parenthesised, cast concatenation", CAST_CONCAT],
        ["a .join that splices a handler argument", JOIN],
        ["a .concat that appends a handler argument", ARG_CONCAT],
        ["request text reached through two const aliases", TWO_HOP_ARG],
        ["request text reached through a destructure of args", DESTRUCTURED_ARG],
        ["request text reached through a cast alias of built text", CAST_ALIAS],
        ["request text reached through a destructure of a literal an args spread can overwrite", SPREAD_OVERRIDE],
        ["request text reached through a destructure of a literal a computed key can overwrite", COMPUTED_OVERRIDE],
    ])("flags %s", (_label, source) => {
        expect.assertions(1);

        writeFileSync(join(workdir, "lunora", "case.ts"), source, "utf8");

        expect(discoverSqlInterpolation(project, join(workdir, "lunora"))).toHaveLength(1);
    });

    it.each([
        ["a fixed statement with bound params", SAFE],
        ["a module constant interpolated into a template", MODULE_CONST_TEMPLATE],
        ["a const bound to a fixed literal", CONST_TEXT_HOP],
        ["a .join over constant pieces", CONSTANT_JOIN],
        ["a .concat over constant pieces", CONSTANT_CONCAT],
        ["fixed text destructured beside argument-derived params", DESTRUCTURED_FIXED_TEXT],
        ["fixed text whose key is quoted, destructured beside argument-derived params", DESTRUCTURED_FIXED_TEXT.replace("text:", '"text":')],
        ["a plain parameter passed through as the text", PARAM_PASSTHROUGH],
    ])("does NOT flag %s", (_label, source) => {
        expect.assertions(1);

        writeFileSync(join(workdir, "lunora", "case.ts"), source, "utf8");

        expect(discoverSqlInterpolation(project, join(workdir, "lunora"))).toHaveLength(0);
    });
});
