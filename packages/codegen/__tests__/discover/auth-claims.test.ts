import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { Project } from "ts-morph";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import discoverAuthClaims from "../../src/discover/auth-claims";

let workdir: string;
let project: Project;

const write = (relative: string, source: string): void => {
    const path = join(workdir, relative);

    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, source, "utf8");
};

/** A worker entry that declares `.auth()` with the given options expression, plus the options file. */
const entry = (options: string): string => `import { defineApp } from "lunorash";
import { authOptions } from "../../lunora/auth";
export default defineApp().auth({ d1: (env) => env.DB, options: ${options} });
`;

const AUTH_WITH = (userBody: string): string => `export const authOptions = (env: { SECRET: string }) => {
    return {
        secret: env.SECRET,
        user: { ${userBody} },
    };
};
`;

const run = () => discoverAuthClaims(project, join(workdir, "lunora"));

describe("discoverAuthClaims", () => {
    beforeEach(() => {
        workdir = mkdtempSync(join(tmpdir(), "lunora-auth-claims-"));
        mkdirSync(join(workdir, "lunora"), { recursive: true });
        project = new Project({ skipAddingFilesFromTsConfig: true, useInMemoryFileSystem: false });
    });

    afterEach(() => {
        rmSync(workdir, { force: true, recursive: true });
    });

    it("reads a scalar user column from an options object imported from lunora/auth", () => {
        expect.assertions(1);

        write("lunora/auth.ts", AUTH_WITH(`additionalFields: { plan: { type: "string" }, seats: { type: "number", input: false } }`));
        write("src/server/index.ts", entry("authOptions"));

        expect(run()).toStrictEqual({
            claims: [
                { name: "plan", type: "string", writable: true },
                { name: "seats", type: "number", writable: false },
            ],
            diagnostics: [],
        });
    });

    it("reads an inline arrow options function", () => {
        expect.assertions(1);

        write("src/server/index.ts", entry(`(env) => ({ secret: env.SECRET, user: { additionalFields: { tier: { type: "boolean" } } } })`));

        expect(run().claims).toStrictEqual([{ name: "tier", type: "boolean", writable: true }]);
    });

    it("reads a block-bodied function with one return", () => {
        expect.assertions(1);

        write("src/server/index.ts", entry(`(env) => { return { user: { additionalFields: { region: { type: "string" } } } }; }`));

        expect(run().claims).toStrictEqual([{ name: "region", type: "string", writable: true }]);
    });

    it("maps a date column to a string claim (its ISO form)", () => {
        expect.assertions(1);

        write("src/server/index.ts", entry(`{ user: { additionalFields: { joinedAt: { type: "date" } } } }`));

        expect(run().claims).toStrictEqual([{ name: "joinedAt", type: "string", writable: true }]);
    });

    it("leaves out a column the session does not return", () => {
        expect.assertions(1);

        write("src/server/index.ts", entry(`{ user: { additionalFields: { internal: { type: "string", returned: false }, plan: { type: "string" } } } }`));

        expect(run().claims.map((claim) => claim.name)).toStrictEqual(["plan"]);
    });

    it("excludes reserved and secret-bearing names with a diagnostic", () => {
        expect.assertions(2);

        write(
            "src/server/index.ts",
            entry(`{ user: { additionalFields: { roles: { type: "string" }, token: { type: "string" }, plan: { type: "string" } } } }`),
        );

        const result = run();

        expect(result.claims.map((claim) => claim.name)).toStrictEqual(["plan"]);
        expect(result.diagnostics).toHaveLength(2);
    });

    it("excludes json, array and unknown types with a diagnostic", () => {
        expect.assertions(2);

        write(
            "src/server/index.ts",
            entry(`{ user: { additionalFields: { prefs: { type: "json" }, scores: { type: "number[]" }, plan: { type: "string" } } } }`),
        );

        const result = run();

        expect(result.claims.map((claim) => claim.name)).toStrictEqual(["plan"]);
        expect(result.diagnostics).toHaveLength(2);
    });

    it("refuses a name the claim list cannot carry, with a diagnostic", () => {
        expect.assertions(2);

        write("src/server/index.ts", entry(`{ user: { additionalFields: { "my-field": { type: "string" }, ok: { type: "string" } } } }`));

        const result = run();

        expect(result.claims.map((claim) => claim.name)).toStrictEqual(["ok"]);
        expect(result.diagnostics).toStrictEqual(["`my-field` is not an identifier of at most 64 characters; it is not added to ctx.auth"]);
    });

    it("caps the claims at 32 and says so", () => {
        expect.assertions(2);

        const fields = Array.from({ length: 33 }, (_, index) => `c${String(index)}: { type: "string" }`).join(", ");

        write("src/server/index.ts", entry(`{ user: { additionalFields: { ${fields} } } }`));

        const result = run();

        expect(result.claims).toHaveLength(32);
        expect(result.diagnostics).toHaveLength(1);
    });

    it("yields no claims, with a diagnostic, when the options are opaque", () => {
        expect.assertions(2);

        write(
            "lunora/auth.ts",
            `export const authOptions = (env: { SECRET: string }) => ({ ...base(env), user: { additionalFields: { plan: { type: "string" } } } });\n`,
        );
        write("src/server/index.ts", entry("authOptions"));

        const result = run();

        expect(result.claims).toStrictEqual([]);
        expect(result.diagnostics).toHaveLength(1);
    });

    it("reads shorthand options, user, additionalFields and field entries", () => {
        expect.assertions(1);

        write(
            "src/server/index.ts",
            `import { defineApp } from "lunorash";
const plan = { type: "string" };
const additionalFields = { plan, seats: { type: "number" } };
const user = { additionalFields };
const options = { user };
export default defineApp().auth({ d1: (env) => env.DB, options });
`,
        );

        expect(run()).toStrictEqual({
            claims: [
                { name: "plan", type: "string", writable: true },
                { name: "seats", type: "number", writable: true },
            ],
            diagnostics: [],
        });
    });

    it("reports a present but unreadable options property instead of treating it as absent", () => {
        expect.assertions(2);

        write(
            "src/server/index.ts",
            `import { defineApp } from "lunorash";\nexport default defineApp().auth({ d1: (env) => env.DB, get options() { return {}; } });\n`,
        );

        const result = run();

        expect(result.claims).toStrictEqual([]);
        expect(result.diagnostics).toHaveLength(1);
    });

    it("reports a method-shaped field entry", () => {
        expect.assertions(1);

        write("src/server/index.ts", entry(`{ user: { additionalFields: { plan() { return { type: "string" }; } } } }`));

        expect(run().diagnostics).toStrictEqual(["`plan` is a method or accessor, not a field definition; it is not added to ctx.auth"]);
    });

    it("refuses a __proto__ column, which the runtime can never forward", () => {
        expect.assertions(2);

        write("src/server/index.ts", entry(`{ user: { additionalFields: { ["__proto__"]: { type: "string" }, plan: { type: "string" } } } }`));

        const result = run();

        expect(result.claims).toStrictEqual([{ name: "plan", type: "string", writable: true }]);
        expect(result.diagnostics).toStrictEqual([
            "`__proto__` is reserved or secret-bearing, so the session never forwards it as an app claim; it is not added to ctx.auth",
        ]);
    });

    it("says a user-writable role column is forwarded only when a plugin locks it", () => {
        expect.assertions(2);

        write("src/server/index.ts", entry(`{ user: { additionalFields: { role: { type: "string" }, plan: { type: "string" } } } }`));

        const result = run();

        expect(result.claims).toStrictEqual([{ name: "plan", type: "string", writable: true }]);
        expect(result.diagnostics).toStrictEqual([
            "`role` is not `input: false`, so the user can set it at sign-up or update-user and the session forwards it as the role claim RLS reads only when a plugin such as `admin()` locks it; it is not added to ctx.auth",
        ]);
    });

    it("says an input: false role column becomes the role claim, not an app claim", () => {
        expect.assertions(2);

        write("src/server/index.ts", entry(`{ user: { additionalFields: { role: { type: "string", input: false } } } }`));

        const result = run();

        expect(result.claims).toStrictEqual([]);
        expect(result.diagnostics).toStrictEqual([
            "`role` is `input: false`, so the session forwards it as the role claim RLS reads, not as an app claim; it is not added to ctx.auth",
        ]);
    });

    it("reads quoted options, user and additionalFields keys", () => {
        expect.assertions(1);

        write("src/server/index.ts", entry(`{ "user": { "additionalFields": { plan: { type: "string" } } } }`).replace("options:", `"options":`));

        expect(run().claims).toStrictEqual([{ name: "plan", type: "string", writable: true }]);
    });

    it("reads an options binding declared with satisfies", () => {
        expect.assertions(1);

        write("lunora/auth.ts", `export const authOptions = { user: { additionalFields: { plan: { type: "string" } } } } satisfies object;\n`);
        write("src/server/index.ts", entry("authOptions"));

        expect(run().claims).toStrictEqual([{ name: "plan", type: "string", writable: true }]);
    });

    it("reads a cast or parenthesized false for returned and input", () => {
        expect.assertions(1);

        write(
            "src/server/index.ts",
            entry(`{ user: { additionalFields: { hidden: { type: "string", returned: false as const }, locked: { type: "string", input: (false) } } } }`),
        );

        expect(run().claims).toStrictEqual([{ name: "locked", type: "string", writable: false }]);
    });

    it("refuses options a later spread may replace, but reads them after an earlier spread", () => {
        expect.assertions(2);

        write(
            "src/server/index.ts",
            `import { defineApp } from "lunorash";
const base = { options: { user: { additionalFields: { other: { type: "string" } } } } };
export default defineApp().auth({ options: { user: { additionalFields: { plan: { type: "string" } } } }, ...base });
`,
        );

        expect(run()).toStrictEqual({
            claims: [],
            diagnostics: ["a spread or computed key after `options` in .auth() may replace it, so the user columns cannot be read"],
        });

        write(
            "src/server/index.ts",
            `import { defineApp } from "lunorash";
const base = { d1: (env) => env.DB };
export default defineApp().auth({ ...base, options: { user: { additionalFields: { plan: { type: "string" } } } } });
`,
        );
        project = new Project({ skipAddingFilesFromTsConfig: true, useInMemoryFileSystem: false });

        expect(run().claims).toStrictEqual([{ name: "plan", type: "string", writable: true }]);
    });

    it("never trusts a column whose input flag a computed key may override", () => {
        expect.assertions(1);

        write(
            "src/server/index.ts",
            `import { defineApp } from "lunorash";
const INPUT = "input";
export default defineApp().auth({ options: { user: { additionalFields: {
    plan: { type: "string", input: false, [INPUT]: true },
    hidden: { type: "string", returned: false, [INPUT]: true },
    tier: { type: "string", input: false },
} } } });
`,
        );

        expect(run()).toStrictEqual({
            claims: [{ name: "tier", type: "string", writable: false }],
            diagnostics: [
                "`plan` is not a literal field definition; it is not added to ctx.auth",
                "`hidden` is not a literal field definition; it is not added to ctx.auth",
            ],
        });
    });

    it("reads the last of duplicate keys, which is the one the runtime keeps", () => {
        expect.assertions(1);

        write("src/server/index.ts", entry(`{ user: { additionalFields: { plan: { type: "number", input: false, type: "string", input: true } } } }`));

        expect(run().claims).toStrictEqual([{ name: "plan", type: "string", writable: true }]);
    });

    it("reports a computed key that may name options, user or additionalFields instead of reading no claims", () => {
        expect.assertions(4);

        const fields = `{ plan: { type: "string" } }`;
        const cases: [string, string][] = [
            [`{ [KEY]: { user: { additionalFields: ${fields} } } }`, "the .auth() argument has a spread or a computed key, so its options cannot be read"],
            [
                `{ options: { [KEY]: { additionalFields: ${fields} } } }`,
                "the auth options contain a spread or a computed key, so the user columns cannot be read",
            ],
            [`{ options: { user: { [KEY]: ${fields} } } }`, "`user` has a spread or a computed key, so the user columns cannot be read"],
            [
                `{ options: { user: { additionalFields: ${fields} } }, [KEY]: {} }`,
                "a spread or computed key after `options` in .auth() may replace it, so the user columns cannot be read",
            ],
        ];

        for (const [argument, diagnostic] of cases) {
            write(
                "src/server/index.ts",
                `import { defineApp } from "lunorash";
const KEY = "options" as string;
export default defineApp().auth(${argument});
`,
            );
            project = new Project({ skipAddingFilesFromTsConfig: true, useInMemoryFileSystem: false });

            expect(run()).toStrictEqual({ claims: [], diagnostics: [diagnostic] });
        }
    });

    it("reads a type written as const, parenthesized or as a template literal", () => {
        expect.assertions(1);

        write(
            "src/server/index.ts",
            entry('{ user: { additionalFields: { plan: { type: "string" as const }, seats: { type: ("number") }, ok: { type: `boolean` } } } }'),
        );

        expect(run().claims).toStrictEqual([
            { name: "plan", type: "string", writable: true },
            { name: "seats", type: "number", writable: true },
            { name: "ok", type: "boolean", writable: true },
        ]);
    });

    it("ignores an .auth() call on anything but the app builder", () => {
        expect.assertions(1);

        write(
            "lunora/client.ts",
            `export const login = (client) => client.auth("token");\nexport const other = (sdk) => sdk.auth({ options: { user: { additionalFields: { wrong: { type: "string" } } } } });\n`,
        );
        write(
            "src/server/index.ts",
            `import { defineApp } from "lunorash";
const app = defineApp();
export default app.auth({ d1: (env) => env.DB, options: { user: { additionalFields: { plan: { type: "string" } } } } });
`,
        );

        expect(run()).toStrictEqual({ claims: [{ name: "plan", type: "string", writable: true }], diagnostics: [] });
    });

    it("yields no claims, with a diagnostic, when the builder's .auth() is called more than once", () => {
        expect.assertions(1);

        write(
            "src/server/index.ts",
            `import { defineApp } from "lunorash";
export default defineApp()
    .auth({ options: { user: { additionalFields: { plan: { type: "string" } } } } })
    .auth({ options: { user: { additionalFields: { tier: { type: "string" } } } } });
`,
        );

        expect(run()).toStrictEqual({ claims: [], diagnostics: ["the app builder's .auth() is called 2 times, so which declaration applies cannot be read"] });
    });

    it("yields no claims when the config declares no additionalFields", () => {
        expect.assertions(1);

        write("lunora/auth.ts", AUTH_WITH(`emailAndPassword: { enabled: true }`));
        write("src/server/index.ts", entry("authOptions"));

        expect(run()).toStrictEqual({ claims: [], diagnostics: [] });
    });
});
