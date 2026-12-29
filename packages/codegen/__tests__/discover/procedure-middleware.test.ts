import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { userCreatingMutationWithoutCaptcha } from "@lunora/advisor";
import { Project } from "ts-morph";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import discoverProcedureMiddleware from "../../src/discover/procedure-middleware";

// A self-contained branded builder + middleware DSL. Discovery resolves the
// `__lunoraProcedure` brand off the receiver's *type*, so the builder is declared
// inline (the isolated test project has no workspace module resolution). `.use`
// returns the same builder so the `.use(rateLimit()).mutation(...)` chain
// type-checks and the chain walk finds the middleware calls.
// eslint-disable-next-line no-secrets/no-secrets -- inline TS fixture; a generic-interface identifier trips the entropy heuristic, not a real secret
const PREAMBLE = `
    declare const rateLimit: (options?: unknown) => (options: { ctx: unknown }) => unknown;
    declare const dbRateLimit: (config?: unknown, name?: unknown, options?: unknown) => (options: { ctx: unknown }) => unknown;
    declare const verifyTurnstile: (options?: unknown) => Promise<{ success: boolean }>;
    declare const verifyTurnstileMiddleware: (options?: unknown) => (options: { ctx: unknown }) => unknown;
    declare const protectPublic: (options: { rateLimit?: unknown; captcha?: unknown }) => (options: { ctx: unknown }) => unknown;
    declare const mutation: <R>(config: { args: Record<string, unknown>; handler: (ctx: unknown) => R }) => { kind: "mutation" };

    declare const v: { id: (table: string) => unknown; string: () => unknown };

    interface MutationBuilder<Args> {
        readonly __lunoraProcedure: "mutation";
        use: <C>(middleware: (options: { ctx: unknown }) => C) => MutationBuilder<Args>;
        input: <A>(args: A) => MutationBuilder<A>;
        mutation: <R>(handler: (options: { args: Args; ctx: { db: { insert: (table: string, value: unknown) => Promise<void> }; mail: { send: (m: unknown) => Promise<void> } } }) => R) => { kind: "mutation" };
    }

    declare const c: { mutation: MutationBuilder<Record<never, never>> };
`;

/** A builder-form user-table write whose input carries an email — the gate is actionable. */
const EMAIL_ARG_SIGNUP = `${PREAMBLE}
    export const signUp = c.mutation
        .input({ email: v.string() })
        .mutation(async ({ ctx }) => {
            await ctx.db.insert("users", {});
        });
`;

/** The B2B shape: a membership write whose input has no email anywhere. */
const NO_EMAIL_ARG_MEMBER_ADD = `${PREAMBLE}
    export const add = c.mutation
        .input({ organizationId: v.id("organizations"), userId: v.string() })
        .mutation(async ({ ctx }) => {
            await ctx.db.insert("members", {});
        });
`;

/** Shorthand `{ email }` — the property is a ShorthandPropertyAssignment, not an assignment. */
const SHORTHAND_EMAIL_SIGNUP = `${PREAMBLE}
    declare const email: unknown;

    export const signUp = c.mutation
        .input({ email })
        .mutation(async ({ ctx }) => {
            await ctx.db.insert("users", {});
        });
`;

/** \`.input(sharedSchema)\` — the arg list is a reference, so its keys are unreadable. */
const OPAQUE_INPUT_SIGNUP = `${PREAMBLE}
    declare const sharedSchema: Record<string, unknown>;

    export const signUp = c.mutation
        .input(sharedSchema)
        .mutation(async ({ ctx }) => {
            await ctx.db.insert("users", {});
        });
`;

/** A spread inside the input literal — the remaining keys are unenumerable. */
const SPREAD_INPUT_SIGNUP = `${PREAMBLE}
    declare const shared: Record<string, unknown>;

    export const signUp = c.mutation
        .input({ ...shared, name: v.string() })
        .mutation(async ({ ctx }) => {
            await ctx.db.insert("users", {});
        });
`;

/** A spread graph that loops — the fields are dropped, so the verdict must be unknown. */
const CYCLIC_SPREAD_SIGNUP = `${PREAMBLE}
    const a = { ...b, name: v.string() };
    const b = { ...a };

    export const signUp = c.mutation
        .input({ ...a })
        .mutation(async ({ ctx }) => {
            await ctx.db.insert("users", {});
        });
`;

/** The address arrives through a spread codegen CAN read. */
const RESOLVED_SPREAD_EMAIL_SIGNUP = `${PREAMBLE}
    const signupArgs = { email: v.string(), password: v.string() };

    export const signUp = c.mutation
        .input({ ...signupArgs, name: v.string() })
        .mutation(async ({ ctx }) => {
            await ctx.db.insert("users", {});
        });
`;

/** Names that merely start with "email" but hold a flag/id, not an address. */
const EMAIL_LOOKALIKE_ARGS = `${PREAMBLE}
    export const update = c.mutation
        .input({ emailOptIn: v.string(), emailTemplateId: v.string(), emailVerified: v.string() })
        .mutation(async ({ ctx }) => {
            await ctx.db.insert("users", {});
        });
`;

/** A bare-factory registration whose \`args\` declares an email. */
const FACTORY_EMAIL_SIGNUP = `
    import { mutation } from "@lunora/server";

    export const signUp = mutation({
        args: { email: 1 },
        handler: async (ctx) => {
            await ctx.db.insert("users", {});
        },
    });
`;

/** A bare-factory mutation that writes the user table — public, no protections. */
const BARE_SIGNUP = `
    import { mutation } from "@lunora/server";

    export const signUp = mutation({
        args: {},
        handler: async (ctx) => {
            await ctx.db.insert("users", { name: "x" });
        },
    });
`;

/** A bare-factory public mutation that bulk-inserts into a user table via `insertMany` — a write shape `isUserTableInsert` used to miss. */
const INSERT_MANY_USER_TABLE = `
    import { mutation } from "@lunora/server";

    export const importUsers = mutation({
        args: {},
        handler: async (ctx) => {
            await ctx.db.insertMany("users", []);
        },
    });
`;

/** A bare-factory public mutation writing a `replace` into a user table — also covered by the broadened method list. */
const REPLACE_USER_TABLE = `
    import { mutation } from "@lunora/server";

    export const restoreUser = mutation({
        args: {},
        handler: async (ctx) => {
            await ctx.db.replace("users", { id: "u1" });
        },
    });
`;

/** A bare-factory public mutation writing a user table through the `ctx.db.<table>` facade, which has no table argument. */
const FACADE_USER_TABLE_INSERT = `
    import { mutation } from "@lunora/server";

    export const signUpFacade = mutation({
        args: {},
        handler: async (ctx) => {
            await ctx.db.users.insert({ email: "a@example.com" });
        },
    });
`;

/** The same facade write into a table that is not user-shaped. */
const FACADE_POSTS_INSERT = `
    import { mutation } from "@lunora/server";

    export const createPost = mutation({
        args: {},
        handler: async (ctx) => {
            await ctx.db.posts.insert({ title: "hello" });
        },
    });
`;

/** A bare-factory public mutation writing a user table via a no-substitution template literal table name — `isUserTableInsert` used to only match a string literal. */
const TEMPLATE_LITERAL_USER_TABLE = `
    import { mutation } from "@lunora/server";

    export const signUpFromTemplate = mutation({
        args: {},
        handler: async (ctx) => {
            await ctx.db.insert(\`users\`, { name: "x" });
        },
    });
`;

/** A bare-factory public mutation writing into "userPreferences" — "user" is a modifier, not the table's terminal word, so this must NOT be treated as a user-table write. */
const USER_PREFERENCES_TABLE = `
    import { mutation } from "@lunora/server";

    export const savePreferences = mutation({
        args: {},
        handler: async (ctx) => {
            await ctx.db.insert("userPreferences", {});
        },
    });
`;

/** A bare-factory public mutation writing into "sessionReplay" — same modifier shape as "userPreferences", the other false-positive the old substring match hit. */
const SESSION_REPLAY_TABLE = `
    import { mutation } from "@lunora/server";

    export const logReplay = mutation({
        args: {},
        handler: async (ctx) => {
            await ctx.db.insert("sessionReplay", {});
        },
    });
`;

/** A bare-factory public mutation that fans out to the scheduler — no rate limit. */
const FANOUT = `
    import { mutation } from "@lunora/server";

    export const enqueue = mutation({
        args: {},
        handler: async (ctx) => {
            await ctx.scheduler.runAfter(1000, "internal.sendReminder", {});
        },
    });
`;

/** A bare-factory public mutation that bulk-inserts via the validator-bypassing `insertManyUnsafe`. */
const UNSAFE_INSERT = `
    import { mutation } from "@lunora/server";

    export const importRows = mutation({
        args: {},
        handler: async (ctx) => {
            await ctx.db.insertManyUnsafe("rows", []);
        },
    });
`;

/** A bare-factory public action that generates text with no `maxOutputTokens` bound. */
const UNBOUNDED_AI = `
    import { action } from "@lunora/server";
    import { generateText } from "@lunora/ai";

    export const summarize = action({
        args: {},
        handler: async (ctx) => {
            return await generateText({ model: ctx.ai.model("@cf/meta/llama-3"), prompt: "hi" });
        },
    });
`;

/** A bare-factory public action that generates text WITH a `maxOutputTokens` bound — not flagged. */
const BOUNDED_AI = `
    import { action } from "@lunora/server";
    import { generateText } from "@lunora/ai";

    export const summarize = action({
        args: {},
        handler: async (ctx) => {
            return await generateText({ maxOutputTokens: 256, model: ctx.ai.model("@cf/meta/llama-3"), prompt: "hi" });
        },
    });
`;

/** A spread-config AI generation — `maxOutputTokens` may come from the spread source, so it fails open (not flagged). */
const SPREAD_AI = `
    import { action } from "@lunora/server";
    import { generateText } from "@lunora/ai";

    export const summarize = action({
        args: {},
        handler: async (ctx) => {
            return await generateText({ ...ctx.ai.defaults, prompt: "hi" });
        },
    });
`;

/** A bare-factory public action whose only outbound call is guarded by `.catch(...)`, not a `try` — the old whole-declaration `try` scan flagged this. */
const CATCH_GUARDED_FETCH = `
    import { action } from "@lunora/server";

    export const notify = action({
        args: {},
        handler: async (ctx) => {
            return ctx.fetch("https://example.com/hook").catch((error) => ({ ok: false, error }));
        },
    });
`;

/** A bare-factory public action with an unrelated `try` elsewhere and a genuinely-unguarded outbound call — the old scan let the unrelated `try` clear the finding. */
const UNRELATED_TRY_UNGUARDED_FETCH = `
    import { action } from "@lunora/server";

    export const notify = action({
        args: {},
        handler: async (ctx) => {
            try {
                JSON.parse("{}");
            } catch {
                // unrelated to the outbound call below
            }

            return ctx.fetch("https://example.com/hook");
        },
    });
`;

/** A `try`/`finally` with no `catch`: the rejection still propagates, so the call is not guarded. */
const TRY_FINALLY_FETCH = `
    import { action } from "@lunora/server";

    export const notify = action({
        args: {},
        handler: async (ctx) => {
            try {
                return await ctx.fetch("https://example.com/hook");
            } finally {
                console.log("done");
            }
        },
    });
`;

/** A bare-factory public action whose outbound call sits inside a `try` that actually wraps it — still recognized as guarded. */
const TRY_GUARDED_FETCH = `
    import { action } from "@lunora/server";

    export const notify = action({
        args: {},
        handler: async (ctx) => {
            try {
                return await ctx.fetch("https://example.com/hook");
            } catch (error) {
                return { ok: false, error };
            }
        },
    });
`;

/** A same-file guard helper that rethrows a coded error; the action wraps its outbound call in it. */
const GUARD_HELPER_FETCH = `
    import { action } from "@lunora/server";

    const withDependency = async <T>(dependency: string, call: () => T): Promise<T> => {
        try {
            return await call();
        } catch (error) {
            throw new Error(dependency + " failed", { cause: error });
        }
    };

    export const notify = action({
        args: {},
        handler: async (ctx) => withDependency("webhook", () => ctx.fetch("https://example.com/hook")),
    });
`;

/** A helper that swallows the failure: the caller's outbound call is not guarded. */
const SWALLOWING_HELPER_FETCH = `
    import { action } from "@lunora/server";

    const withDependency = async <T>(dependency: string, call: () => T): Promise<T | undefined> => {
        try {
            return await call();
        } catch {
            return undefined;
        }
    };

    export const notify = action({
        args: {},
        handler: async (ctx) => withDependency("webhook", () => ctx.fetch("https://example.com/hook")),
    });
`;

/** The guard helper imported from a sibling module, the way the repo's `lib/dependency.ts` is used. */
const IMPORTED_GUARD_HELPER_FETCH = `
    import { action } from "@lunora/server";

    import { withDependency } from "./dependency.js";

    export const notify = action({
        args: {},
        handler: async (ctx) => withDependency("webhook", () => ctx.fetch("https://example.com/hook")),
    });
`;

const GUARD_HELPER_MODULE = `
    export const withDependency = async <T>(dependency: string, call: () => T): Promise<T> => {
        try {
            return await call();
        } catch (error) {
            throw new Error(dependency + " failed", { cause: error });
        }
    };
`;

/** A fan-out whose failures `Promise.allSettled` records; the outbound call is not wrapped in a try. */
const ALL_SETTLED_FANOUT_FETCH = `
    import { action } from "@lunora/server";

    export const notify = action({
        args: { urls: [] as string[] },
        handler: async (ctx, { urls }) => {
            await Promise.allSettled(urls.map(async (url) => await ctx.fetch(url)));
            return { ok: true };
        },
    });
`;

/** A guard helper that does not await its callback: the rejection escapes the try, so the action is NOT guarded. */
const UNAWAITED_GUARD_HELPER_FETCH = `
    import { action } from "@lunora/server";

    const withDependency = async <T>(dependency: string, call: () => T): Promise<T> => {
        try {
            return call();
        } catch (error) {
            throw new Error(dependency + " failed", { cause: error });
        }
    };

    export const notify = action({
        args: {},
        handler: async (ctx) => withDependency("webhook", () => ctx.fetch("https://example.com/hook")),
    });
`;

/** A fan-out whose outbound call is deferred to a timer: `allSettled` has already returned when it runs. */
const DEFERRED_ALL_SETTLED_FETCH = `
    import { action } from "@lunora/server";

    export const notify = action({
        args: { urls: [] as string[] },
        handler: async (ctx, { urls }) => {
            await Promise.allSettled(urls.map(async (url) => setTimeout(() => ctx.fetch(url), 0)));
            return { ok: true };
        },
    });
`;

/**
 * A bare-factory public action whose outbound calls run inside a `Promise.all(items.map(...))`
 * fan-out, itself inside a `try` — the calls sit in an arrow passed to `.map`, one function
 * boundary short of the `try`. The old climb stopped at that arrow and reported unguarded even
 * though the fan-out runs synchronously within the try's dynamic extent.
 */
const TRY_GUARDED_PROMISE_ALL_MAP_FETCH = `
    import { action } from "@lunora/server";

    export const notify = action({
        args: {},
        handler: async (ctx) => {
            const items: { url: string }[] = [];

            try {
                await Promise.all(items.map((item) => ctx.fetch(item.url)));
            } catch (error) {
                return { ok: false, error };
            }
        },
    });
`;

/**
 * A bare-factory public action whose outbound call sits inside a callback deferred with
 * \`setTimeout\`, itself inside a \`try\` — the callback runs after the try has already returned,
 * so it must NOT count as guarded despite textually nesting inside the \`try\` block.
 */
const TRY_WRAPPED_DEFERRED_CALLBACK_FETCH = `
    import { action } from "@lunora/server";

    export const notify = action({
        args: {},
        handler: async (ctx) => {
            try {
                setTimeout(() => {
                    ctx.fetch("https://example.com/hook");
                }, 0);
            } catch {
                // does not guard the deferred call scheduled above
            }
        },
    });
`;

/** A builder-form mutation guarded by `.use(rateLimit())`. */
const RATE_LIMITED = `${PREAMBLE}
    export const send = c.mutation
        .use(rateLimit({ limit: 5 }))
        .mutation(async ({ ctx }) => {
            await ctx.db.insert("messages", {});
        });
`;

/** A builder-form mutation guarded by `.use(dbRateLimit())` (the DB-backed sugar). */
const DB_RATE_LIMITED = `${PREAMBLE}
    export const send = c.mutation
        .use(dbRateLimit({}, "send"))
        .mutation(async ({ ctx }) => {
            await ctx.db.insert("messages", {});
        });
`;

/**
 * `.use(verifyTurnstile(...))` — the async verdict FUNCTION, not a middleware.
 * The chain holds a Promise and nothing is verified, so this must NOT read as a
 * captcha check.
 */
const VERDICT_FUNCTION_SIGNUP = `${PREAMBLE}
    export const signUp = c.mutation
        .use(verifyTurnstile({ secret: "s", token: "t" }))
        .mutation(async ({ ctx }) => {
            await ctx.db.insert("users", {});
        });
`;

/** `.use(verifyTurnstileMiddleware(...))` — the real `.use()`-able guard. */
const MIDDLEWARE_SIGNUP = `${PREAMBLE}
    export const signUp = c.mutation
        .use(verifyTurnstileMiddleware({ secret: "s", token: (c2: { args: { t: string } }) => c2.args.t }))
        .mutation(async ({ ctx }) => {
            await ctx.db.insert("users", {});
        });
`;

/**
 * `.use(authorize(...))` from `@lunora/server`: a permission-gated write. The marker is matched by its import, so the fixture
 * imports it; the module does not need to resolve for the syntactic check.
 */
const AUTHORIZED_MEMBER_ADD = `import { authorize } from "@lunora/server";
${PREAMBLE}
    export const addTeamMember = c.mutation
        .use(authorize(() => true))
        .mutation(async ({ ctx }) => {
            await ctx.db.insert("users", {});
        });
`;

/** `.use(platformAdmin(...))` from `@lunora/server`: only a platform admin reaches the write, so it is a permission gate too. */
const PLATFORM_ADMIN_MEMBER_ADD = `import { platformAdmin } from "@lunora/server";
${PREAMBLE}
    export const addTeamMember = c.mutation
        .use(platformAdmin(() => true))
        .mutation(async ({ ctx }) => {
            await ctx.db.insert("users", {});
        });
`;

/** A shared builder carrying `.use(authorize(...))`, declared in one module: the team-builder shape a project reuses across files. */
const SHARED_AUTHORIZED_BUILDER = `import { authorize } from "@lunora/server";
${PREAMBLE}
    export const teamMutation = c.mutation.use(authorize(() => true));
`;

/** A procedure built on the imported shared builder, with no `authorize` step of its own. */
const SHARED_AUTHORIZED_USER = `import { teamMutation } from "./crpc";

    export const addTeamMember = teamMutation.mutation(async ({ ctx }) => {
        await ctx.db.insert("users", {});
    });
`;

/** A permission gate bound to a `const` and exported, so another module attaches it with `.use(teamAuthorize)`. */
const AUTHORIZE_VALUE_GUARD = `import { authorize } from "@lunora/server";

export const teamAuthorize = authorize(() => true);
`;

/** A `let` builder carrying `authorize()`, rebound to an unguarded builder before the procedure is built on it. */
const REBOUND_LET_BUILDER = `import { authorize } from "@lunora/server";
${PREAMBLE}
    let teamBuilder = c.mutation.use(authorize(() => true));
    teamBuilder = c.mutation;

    export const addTeamMember = teamBuilder.mutation(async ({ ctx }) => {
        await ctx.db.insert("users", {});
    });
`;

/** A procedure that attaches the imported gate value with `.use(teamAuthorize)`, the form a project reuses across files. */
const IMPORTED_AUTHORIZE_VALUE_USER = `import { teamAuthorize } from "./guards";
${PREAMBLE}
    export const addTeamMember = c.mutation
        .use(teamAuthorize)
        .mutation(async ({ ctx }) => {
            await ctx.db.insert("users", {});
        });
`;

/** A local `authorize` that shares the marker's name but is not imported from `@lunora/server`: no permission gate is proven. */
const LOCAL_AUTHORIZE_MEMBER_ADD = `${PREAMBLE}
    declare const authorize: (check: () => boolean) => (options: { ctx: unknown }) => unknown;
    export const addTeamMember = c.mutation
        .use(authorize(() => true))
        .mutation(async ({ ctx }) => {
            await ctx.db.insert("users", {});
        });
`;

/** A builder-form mutation bundled with `protectPublic({ rateLimit, captcha })`. */
const PROTECTED = `${PREAMBLE}
    export const register = c.mutation
        .use(protectPublic({ rateLimit: { limit: 5 }, captcha: true }))
        .mutation(async ({ ctx }) => {
            await ctx.db.insert("accounts", {});
            await ctx.mail.send({});
        });
`;

/** A builder-form mutation calling `protectPublic(cfg)` with a non-literal config — fail closed. */
const OPAQUE_CONFIG = `${PREAMBLE}
    declare const cfg: { rateLimit?: unknown; captcha?: unknown };

    export const opaque = c.mutation
        .use(protectPublic(cfg))
        .mutation(async ({ ctx }) => {
            await ctx.db.insert("users", {});
        });
`;

/**
 * A builder-form mutation guarded by a `const`-aliased rate-limit middleware
 * (`const rateLimitByOwner = rateLimit(...)` then `.use(rateLimitByOwner)`) — the
 * shape the storage/presence templates use. The alias must resolve to its factory.
 */
const ALIASED_RATE_LIMITED = `${PREAMBLE}
    const rateLimitByOwner = rateLimit({ limit: 5 });

    export const send = c.mutation
        .use(rateLimitByOwner)
        .mutation(async ({ ctx }) => {
            await ctx.db.insert("messages", {});
        });
`;

/** A `let` middleware alias rebound before `.use(...)`: the chain installs the later value, not `rateLimit`. */
const REASSIGNED_LET_ALIAS = `${PREAMBLE}
    let guard = rateLimit({ limit: 5 });
    guard = verifyTurnstileMiddleware();

    export const send = c.mutation
        .use(guard)
        .mutation(async ({ ctx }) => {
            await ctx.db.insert("messages", {});
        });
`;

/** A `const` base builder carrying `.use(rateLimit())`, then a procedure built on it. */
const CONST_BASE_RATE_LIMITED = `${PREAMBLE}
    const guarded = c.mutation.use(rateLimit({ limit: 5 }));

    export const send = guarded.mutation(async () => {});
`;

/** A `const` base builder followed by another builder step before the procedure is built. */
const CONST_BASE_CHAINED_RATE_LIMITED = `${PREAMBLE}
    const a = c.mutation.use(rateLimit({ limit: 5 }));
    const b = a.input({});

    export const send = b.mutation(async () => {});
`;

/** A `const` base builder with no middleware, so nothing is installed. */
const CONST_BASE_PLAIN = `${PREAMBLE}
    const plain = c.mutation.input({});

    export const send = plain.mutation(async () => {});
`;

/** A `let` base builder is not followed: a `let` can be reassigned after its initializer ran. */
const LET_BASE_RATE_LIMITED = `${PREAMBLE}
    let base = c.mutation.use(rateLimit({ limit: 5 }));

    export const send = base.mutation(async () => {});
`;

/** A bare-factory public mutation whose handler is extracted to a same-file `const` — `handler: createHandler` instead of an inline function. */
const SAME_FILE_EXTRACTED_HANDLER = `
    import { mutation } from "@lunora/server";

    const createHandler = async (ctx) => {
        await ctx.db.insert("users", {});
    };

    export const signUp = mutation({
        args: {},
        handler: createHandler,
    });
`;

/** A bare-factory public mutation whose handler is a same-file `function` declaration, not a `const` arrow. */
const SAME_FILE_FUNCTION_DECLARATION_HANDLER = `
    import { mutation } from "@lunora/server";

    async function createHandler(ctx) {
        await ctx.db.insert("users", {});
    }

    export const signUp = mutation({
        args: {},
        handler: createHandler,
    });
`;

/** A bare-factory public mutation using the `{ handler }` shorthand for a same-file `const` — a ShorthandPropertyAssignment, not a PropertyAssignment. */
const SHORTHAND_HANDLER_PROPERTY = `
    import { mutation } from "@lunora/server";

    const handler = async (ctx) => {
        await ctx.db.insert("users", {});
    };

    export const signUp = mutation({
        args: {},
        handler,
    });
`;

/** A bare-factory public mutation declaring `handler` as an object-literal method — a MethodDeclaration, not a PropertyAssignment. */
const METHOD_HANDLER_PROPERTY = `
    import { mutation } from "@lunora/server";

    export const signUp = mutation({
        args: {},
        async handler(ctx) {
            await ctx.db.insert("users", {});
        },
    });
`;

/** A bare-factory public mutation whose handler is imported from another file — genuinely unanalyzable. */
const CROSS_FILE_HANDLER = `
    import { mutation } from "@lunora/server";
    import { createHandler } from "./shared-handlers";

    export const signUp = mutation({
        args: {},
        handler: createHandler,
    });
`;

let workdir: string;
let project: Project;

describe("discoverProcedureMiddleware", () => {
    beforeEach(() => {
        workdir = mkdtempSync(join(tmpdir(), "lunora-mw-"));
        mkdirSync(join(workdir, "lunora"), { recursive: true });
        // Symbol resolution proves the `authorize` import, so `@lunora/server` must resolve to a typed module.
        mkdirSync(join(workdir, "node_modules", "@lunora", "server"), { recursive: true });
        writeFileSync(
            join(workdir, "node_modules", "@lunora", "server", "index.d.ts"),
            "export declare const authorize: (check: unknown) => unknown;\nexport declare const platformAdmin: (check: unknown) => unknown;\n",
            "utf8",
        );
        project = new Project({ skipAddingFilesFromTsConfig: true, useInMemoryFileSystem: false });
    });

    afterEach(() => {
        rmSync(workdir, { force: true, recursive: true });
    });

    it("records a bare-factory public mutation with no protections and a user-table write", () => {
        expect.assertions(2);

        writeFileSync(join(workdir, "lunora", "signup.ts"), BARE_SIGNUP, "utf8");

        const found = discoverProcedureMiddleware(project, join(workdir, "lunora"));

        expect(found).toHaveLength(1);
        expect(found[0]).toMatchObject({
            callsMail: false,
            exportName: "signUp",
            kind: "mutation",
            usesCaptcha: false,
            usesRateLimit: false,
            visibility: "public",
            writesUserTable: true,
        });
    });

    it("flags an email-shaped input argument", () => {
        expect.assertions(1);

        writeFileSync(join(workdir, "lunora", "signup.ts"), EMAIL_ARG_SIGNUP, "utf8");

        const found = discoverProcedureMiddleware(project, join(workdir, "lunora"));

        expect(found[0]).toMatchObject({ exportName: "signUp", hasEmailArg: true, writesUserTable: true });
    });

    it("flags a shorthand `{ email }` input argument", () => {
        expect.assertions(1);

        // A ShorthandPropertyAssignment, not a PropertyAssignment — reading only
        // the latter would report "no email" and silently clear the signup lint.
        writeFileSync(join(workdir, "lunora", "signup.ts"), SHORTHAND_EMAIL_SIGNUP, "utf8");

        const found = discoverProcedureMiddleware(project, join(workdir, "lunora"));

        expect(found[0]).toMatchObject({ exportName: "signUp", hasEmailArg: true });
    });

    it("flags an email argument declared on a bare-factory `args`", () => {
        expect.assertions(1);

        writeFileSync(join(workdir, "lunora", "signup.ts"), FACTORY_EMAIL_SIGNUP, "utf8");

        const found = discoverProcedureMiddleware(project, join(workdir, "lunora"));

        expect(found[0]).toMatchObject({ exportName: "signUp", hasEmailArg: true });
    });

    it("leaves the email verdict unknown for a non-literal `.input(schema)`", () => {
        expect.assertions(1);

        // Unreadable keys must stay unknown: reporting `false` would clear the
        // signup lint on a registration that may well expose an email.
        writeFileSync(join(workdir, "lunora", "signup.ts"), OPAQUE_INPUT_SIGNUP, "utf8");

        const found = discoverProcedureMiddleware(project, join(workdir, "lunora"));

        expect(found[0]?.hasEmailArg).toBeUndefined();
    });

    it("leaves the email verdict unknown when the input literal carries a spread", () => {
        expect.assertions(1);

        writeFileSync(join(workdir, "lunora", "signup.ts"), SPREAD_INPUT_SIGNUP, "utf8");

        const found = discoverProcedureMiddleware(project, join(workdir, "lunora"));

        expect(found[0]?.hasEmailArg).toBeUndefined();
    });

    it("leaves the verdict unknown when the spread graph cycles", () => {
        expect.assertions(1);

        // The parser breaks the cycle by emitting nothing for it, so the keys ARE
        // dropped. Reporting the shape as fully readable would turn that into a
        // confident `false` and clear the signup lint.
        writeFileSync(join(workdir, "lunora", "signup.ts"), CYCLIC_SPREAD_SIGNUP, "utf8");

        const found = discoverProcedureMiddleware(project, join(workdir, "lunora"));

        expect(found[0]?.hasEmailArg).toBeUndefined();
    });

    it("finds an email argument that arrives through a READABLE spread", () => {
        expect.assertions(1);

        // Once a resolvable spread stopped being opaque, a names list that could
        // not see through it turned "unknown" into a confident `false` — which
        // CLEARS `signup_mutation_without_disposable_gating` on a signup that
        // does take an address. Silent, and in the unsafe direction.
        writeFileSync(join(workdir, "lunora", "signup.ts"), RESOLVED_SPREAD_EMAIL_SIGNUP, "utf8");

        const found = discoverProcedureMiddleware(project, join(workdir, "lunora"));

        expect(found[0]).toMatchObject({ exportName: "signUp", hasEmailArg: true });
    });

    it("does not treat `emailVerified` / `emailOptIn` / `emailTemplateId` as an address", () => {
        expect.assertions(1);

        // These hold a flag or an id — there is no address for the gate to select,
        // so matching them would resurrect the false positive on the other side.
        writeFileSync(join(workdir, "lunora", "update.ts"), EMAIL_LOOKALIKE_ARGS, "utf8");

        const found = discoverProcedureMiddleware(project, join(workdir, "lunora"));

        expect(found[0]).toMatchObject({ exportName: "update", hasEmailArg: false });
    });

    it("reports no email argument for a membership write that never receives one", () => {
        expect.assertions(1);

        // The B2B false positive `signup_mutation_without_disposable_gating` used
        // to hit: "members" matches the user-table pattern, but there is no
        // address for `emailGateMiddleware` to select.
        writeFileSync(join(workdir, "lunora", "members.ts"), NO_EMAIL_ARG_MEMBER_ADD, "utf8");

        const found = discoverProcedureMiddleware(project, join(workdir, "lunora"));

        expect(found[0]).toMatchObject({ exportName: "add", hasEmailArg: false, writesUserTable: true });
    });

    it("recognizes an `insertMany` bulk write into a user table", () => {
        expect.assertions(1);

        writeFileSync(join(workdir, "lunora", "import.ts"), INSERT_MANY_USER_TABLE, "utf8");

        const found = discoverProcedureMiddleware(project, join(workdir, "lunora"));

        expect(found[0]).toMatchObject({ exportName: "importUsers", writesUserTable: true });
    });

    it("recognizes a `replace` write into a user table", () => {
        expect.assertions(1);

        writeFileSync(join(workdir, "lunora", "restore.ts"), REPLACE_USER_TABLE, "utf8");

        const found = discoverProcedureMiddleware(project, join(workdir, "lunora"));

        expect(found[0]).toMatchObject({ exportName: "restoreUser", writesUserTable: true });
    });

    it("recognizes a facade `ctx.db.users.insert(...)` as a user-table write", () => {
        expect.assertions(1);

        writeFileSync(join(workdir, "lunora", "facade.ts"), FACADE_USER_TABLE_INSERT, "utf8");

        const found = discoverProcedureMiddleware(project, join(workdir, "lunora"));

        expect(found[0]).toMatchObject({ exportName: "signUpFacade", writesUserTable: true });
    });

    it("recognizes a facade `ctx.db.users.upsertMany(...)` as a user-table write", () => {
        expect.assertions(1);

        writeFileSync(
            join(workdir, "lunora", "facade.ts"),
            FACADE_USER_TABLE_INSERT.replace(
                `ctx.db.users.insert({ email: "a@example.com" })`,
                `ctx.db.users.upsertMany({ target: "email", rows: [{ create: { email: "a@example.com" } }] })`,
            ),
            "utf8",
        );

        const found = discoverProcedureMiddleware(project, join(workdir, "lunora"));

        expect(found[0]).toMatchObject({ exportName: "signUpFacade", writesUserTable: true });
    });

    it("does not treat a facade `ctx.db.posts.insert(...)` as a user-table write", () => {
        expect.assertions(1);

        writeFileSync(join(workdir, "lunora", "posts.ts"), FACADE_POSTS_INSERT, "utf8");

        const found = discoverProcedureMiddleware(project, join(workdir, "lunora"));

        expect(found[0]).toMatchObject({ exportName: "createPost", writesUserTable: false });
    });

    it("recognizes a user-table write whose table name is a no-substitution template literal", () => {
        expect.assertions(1);

        writeFileSync(join(workdir, "lunora", "template.ts"), TEMPLATE_LITERAL_USER_TABLE, "utf8");

        const found = discoverProcedureMiddleware(project, join(workdir, "lunora"));

        expect(found[0]).toMatchObject({ exportName: "signUpFromTemplate", writesUserTable: true });
    });

    it('does not treat "userPreferences" as a user table — "user" is a modifier, not the terminal word', () => {
        expect.assertions(1);

        writeFileSync(join(workdir, "lunora", "preferences.ts"), USER_PREFERENCES_TABLE, "utf8");

        const found = discoverProcedureMiddleware(project, join(workdir, "lunora"));

        expect(found[0]).toMatchObject({ exportName: "savePreferences", writesUserTable: false });
    });

    it('does not treat "sessionReplay" as a user table', () => {
        expect.assertions(1);

        writeFileSync(join(workdir, "lunora", "replay.ts"), SESSION_REPLAY_TABLE, "utf8");

        const found = discoverProcedureMiddleware(project, join(workdir, "lunora"));

        expect(found[0]).toMatchObject({ exportName: "logReplay", writesUserTable: false });
    });

    it("records a scheduler fan-out from a public mutation", () => {
        expect.assertions(2);

        writeFileSync(join(workdir, "lunora", "enqueue.ts"), FANOUT, "utf8");

        const found = discoverProcedureMiddleware(project, join(workdir, "lunora"));

        expect(found[0]).toMatchObject({ exportName: "enqueue", fanOut: true, usesRateLimit: false, visibility: "public" });
        expect(found[0]).not.toMatchObject({ fanOut: false });
    });

    it("records a public topic publish as a fan-out", () => {
        expect.assertions(1);

        writeFileSync(
            join(workdir, "lunora", "enqueue.ts"),
            FANOUT.replace('ctx.scheduler.runAfter(1000, "internal.sendReminder", {})', "ctx.topics.signups.publish({})"),
            "utf8",
        );

        const found = discoverProcedureMiddleware(project, join(workdir, "lunora"));

        expect(found[0]).toMatchObject({ exportName: "enqueue", fanOut: true, usesRateLimit: false, visibility: "public" });
    });

    it("records a public `ctx.events.emit` as a fan-out, read directly or destructured", () => {
        expect.assertions(2);

        writeFileSync(
            join(workdir, "lunora", "enqueue.ts"),
            FANOUT.replace('ctx.scheduler.runAfter(1000, "internal.sendReminder", {})', 'ctx.events.emit("signedUp", {})'),
            "utf8",
        );

        expect(discoverProcedureMiddleware(project, join(workdir, "lunora"))[0]).toMatchObject({ exportName: "enqueue", fanOut: true, visibility: "public" });

        writeFileSync(
            join(workdir, "lunora", "enqueue.ts"),
            FANOUT.replace(
                'await ctx.scheduler.runAfter(1000, "internal.sendReminder", {});',
                'const { events } = ctx;\n            await events.emit("signedUp", {});',
            ),
            "utf8",
        );
        project.getSourceFile(join(workdir, "lunora", "enqueue.ts"))?.refreshFromFileSystemSync();

        expect(discoverProcedureMiddleware(project, join(workdir, "lunora"))[0]).toMatchObject({ exportName: "enqueue", fanOut: true });
    });

    it("records a public emit reached by a string key or a destructured method as a fan-out", () => {
        expect.assertions(2);

        const path = join(workdir, "lunora", "enqueue.ts");

        writeFileSync(path, FANOUT.replace('ctx.scheduler.runAfter(1000, "internal.sendReminder", {})', 'ctx.events["emit"]("signedUp", {})'), "utf8");
        project.getSourceFile(path)?.refreshFromFileSystemSync();

        expect(discoverProcedureMiddleware(project, join(workdir, "lunora"))[0]).toMatchObject({ exportName: "enqueue", fanOut: true });

        writeFileSync(
            path,
            FANOUT.replace(
                'await ctx.scheduler.runAfter(1000, "internal.sendReminder", {});',
                'const { emit } = ctx.events;\n            await emit("signedUp", {});',
            ),
            "utf8",
        );
        project.getSourceFile(path)?.refreshFromFileSystemSync();

        expect(discoverProcedureMiddleware(project, join(workdir, "lunora"))[0]).toMatchObject({ exportName: "enqueue", fanOut: true });
    });

    it("does not read an `emit` on another object as a fan-out", () => {
        expect.assertions(1);

        writeFileSync(
            join(workdir, "lunora", "enqueue.ts"),
            FANOUT.replace('await ctx.scheduler.runAfter(1000, "internal.sendReminder", {});', 'await ctx.log.emit("signedUp", {});'),
            "utf8",
        );

        expect(discoverProcedureMiddleware(project, join(workdir, "lunora"))[0]).toMatchObject({ exportName: "enqueue", fanOut: false });
    });

    it("records a public `insertManyUnsafe` bulk write", () => {
        expect.assertions(1);

        writeFileSync(join(workdir, "lunora", "import.ts"), UNSAFE_INSERT, "utf8");

        const found = discoverProcedureMiddleware(project, join(workdir, "lunora"));

        expect(found[0]).toMatchObject({ exportName: "importRows", usesInsertManyUnsafe: true, visibility: "public" });
    });

    it("records an unbounded AI generation (no maxOutputTokens) and clears a bounded one", () => {
        expect.assertions(2);

        writeFileSync(join(workdir, "lunora", "summarize.ts"), UNBOUNDED_AI, "utf8");
        let found = discoverProcedureMiddleware(project, join(workdir, "lunora"));

        expect(found[0]).toMatchObject({ exportName: "summarize", unboundedAiGeneration: true });

        writeFileSync(join(workdir, "lunora", "summarize.ts"), BOUNDED_AI, "utf8");
        project.getSourceFile(join(workdir, "lunora", "summarize.ts"))?.refreshFromFileSystemSync();
        found = discoverProcedureMiddleware(project, join(workdir, "lunora"));

        expect(found[0]).toMatchObject({ exportName: "summarize", unboundedAiGeneration: false });
    });

    it("does not flag an AI generation whose config carries a spread (fails open)", () => {
        expect.assertions(1);

        writeFileSync(join(workdir, "lunora", "summarize.ts"), SPREAD_AI, "utf8");

        const found = discoverProcedureMiddleware(project, join(workdir, "lunora"));

        expect(found[0]).toMatchObject({ exportName: "summarize", unboundedAiGeneration: false });
    });

    it("treats a `.catch(...)`-guarded outbound call as error-handled", () => {
        expect.assertions(1);

        writeFileSync(join(workdir, "lunora", "notify.ts"), CATCH_GUARDED_FETCH, "utf8");

        const found = discoverProcedureMiddleware(project, join(workdir, "lunora"));

        expect(found[0]).toMatchObject({ exportName: "notify", handlesErrors: true, reachesOutbound: true });
    });

    it("does not let an unrelated `try` elsewhere clear a genuinely-unguarded outbound call", () => {
        expect.assertions(1);

        writeFileSync(join(workdir, "lunora", "notify.ts"), UNRELATED_TRY_UNGUARDED_FETCH, "utf8");

        const found = discoverProcedureMiddleware(project, join(workdir, "lunora"));

        expect(found[0]).toMatchObject({ exportName: "notify", handlesErrors: false, reachesOutbound: true });
    });

    it("does not treat `try`/`finally` without a `catch` as guarding the outbound call", () => {
        expect.assertions(1);

        writeFileSync(join(workdir, "lunora", "notify.ts"), TRY_FINALLY_FETCH, "utf8");

        const found = discoverProcedureMiddleware(project, join(workdir, "lunora"));

        expect(found[0]).toMatchObject({ exportName: "notify", handlesErrors: false, reachesOutbound: true });
    });

    it("recognizes an outbound call actually wrapped in `try`/`catch` as guarded", () => {
        expect.assertions(1);

        writeFileSync(join(workdir, "lunora", "notify.ts"), TRY_GUARDED_FETCH, "utf8");

        const found = discoverProcedureMiddleware(project, join(workdir, "lunora"));

        expect(found[0]).toMatchObject({ exportName: "notify", handlesErrors: true, reachesOutbound: true });
    });

    it("treats an outbound call inside a same-file guard helper that rethrows as error-handled", () => {
        expect.assertions(1);

        writeFileSync(join(workdir, "lunora", "notify.ts"), GUARD_HELPER_FETCH, "utf8");

        const found = discoverProcedureMiddleware(project, join(workdir, "lunora"));

        expect(found[0]).toMatchObject({ exportName: "notify", handlesErrors: true, reachesOutbound: true });
    });

    it("does not treat an outbound call inside a helper that swallows the error as guarded", () => {
        expect.assertions(1);

        writeFileSync(join(workdir, "lunora", "notify.ts"), SWALLOWING_HELPER_FETCH, "utf8");

        const found = discoverProcedureMiddleware(project, join(workdir, "lunora"));

        expect(found[0]).toMatchObject({ exportName: "notify", handlesErrors: false, reachesOutbound: true });
    });

    it("resolves an imported guard helper through its alias", () => {
        expect.assertions(1);

        writeFileSync(join(workdir, "lunora", "dependency.ts"), GUARD_HELPER_MODULE, "utf8");
        writeFileSync(join(workdir, "lunora", "notify.ts"), IMPORTED_GUARD_HELPER_FETCH, "utf8");

        const found = discoverProcedureMiddleware(project, join(workdir, "lunora"));

        expect(found.find((row) => row.exportName === "notify")).toMatchObject({ handlesErrors: true, reachesOutbound: true });
    });

    it("treats an outbound call inside `Promise.allSettled` as error-isolated", () => {
        expect.assertions(1);

        writeFileSync(join(workdir, "lunora", "notify.ts"), ALL_SETTLED_FANOUT_FETCH, "utf8");

        const found = discoverProcedureMiddleware(project, join(workdir, "lunora"));

        expect(found[0]).toMatchObject({ exportName: "notify", handlesErrors: true, reachesOutbound: true });
    });

    it("does not treat a guard helper that leaves its callback unawaited as guarded", () => {
        expect.assertions(1);

        writeFileSync(join(workdir, "lunora", "notify.ts"), UNAWAITED_GUARD_HELPER_FETCH, "utf8");

        const found = discoverProcedureMiddleware(project, join(workdir, "lunora"));

        expect(found[0]).toMatchObject({ exportName: "notify", handlesErrors: false, reachesOutbound: true });
    });

    it("does not treat an outbound call deferred to a timer inside `allSettled` as isolated", () => {
        expect.assertions(1);

        writeFileSync(join(workdir, "lunora", "notify.ts"), DEFERRED_ALL_SETTLED_FETCH, "utf8");

        const found = discoverProcedureMiddleware(project, join(workdir, "lunora"));

        expect(found[0]).toMatchObject({ exportName: "notify", handlesErrors: false, reachesOutbound: true });
    });

    it("recognizes an outbound call inside `try { await Promise.all(items.map(...)) }` as guarded", () => {
        expect.assertions(1);

        writeFileSync(join(workdir, "lunora", "notify.ts"), TRY_GUARDED_PROMISE_ALL_MAP_FETCH, "utf8");

        const found = discoverProcedureMiddleware(project, join(workdir, "lunora"));

        expect(found[0]).toMatchObject({ exportName: "notify", handlesErrors: true, reachesOutbound: true });
    });

    it("does not treat an outbound call deferred via `setTimeout` inside a `try` as guarded", () => {
        expect.assertions(1);

        writeFileSync(join(workdir, "lunora", "notify.ts"), TRY_WRAPPED_DEFERRED_CALLBACK_FETCH, "utf8");

        const found = discoverProcedureMiddleware(project, join(workdir, "lunora"));

        expect(found[0]).toMatchObject({ exportName: "notify", handlesErrors: false, reachesOutbound: true });
    });

    it("records a `.use(authorize(...))` imported from @lunora/server as a permission gate", () => {
        expect.assertions(1);

        writeFileSync(join(workdir, "lunora", "members.ts"), AUTHORIZED_MEMBER_ADD, "utf8");

        const found = discoverProcedureMiddleware(project, join(workdir, "lunora"));

        expect(found[0]).toMatchObject({ exportName: "addTeamMember", usesAuthorize: true, usesCaptcha: false });
    });

    it("records a `.use(platformAdmin(...))` imported from @lunora/server as a permission gate", () => {
        expect.assertions(1);

        writeFileSync(join(workdir, "lunora", "members.ts"), PLATFORM_ADMIN_MEMBER_ADD, "utf8");

        const found = discoverProcedureMiddleware(project, join(workdir, "lunora"));

        expect(found[0]).toMatchObject({ exportName: "addTeamMember", usesAuthorize: true, usesCaptcha: false });
    });

    it("records a permission gate carried by a shared builder imported from another module", () => {
        expect.assertions(1);

        writeFileSync(join(workdir, "lunora", "crpc.ts"), SHARED_AUTHORIZED_BUILDER, "utf8");
        writeFileSync(join(workdir, "lunora", "members.ts"), SHARED_AUTHORIZED_USER, "utf8");

        const found = discoverProcedureMiddleware(project, join(workdir, "lunora"));

        expect(found.find((procedure) => procedure.exportName === "addTeamMember")).toMatchObject({ usesAuthorize: true, usesCaptcha: false });
    });

    it("records a permission gate bound to an imported const and attached with .use(...)", () => {
        expect.assertions(1);

        writeFileSync(join(workdir, "lunora", "guards.ts"), AUTHORIZE_VALUE_GUARD, "utf8");
        writeFileSync(join(workdir, "lunora", "members.ts"), IMPORTED_AUTHORIZE_VALUE_USER, "utf8");

        const found = discoverProcedureMiddleware(project, join(workdir, "lunora"));

        expect(found.find((procedure) => procedure.exportName === "addTeamMember")).toMatchObject({ usesAuthorize: true, usesCaptcha: false });
    });

    // An exported `let` can be rebound to middleware that checks nothing, so its initializer is not the gate that runs.
    it("does not record a permission gate bound to an imported let, which can be rebound", () => {
        expect.assertions(1);

        writeFileSync(join(workdir, "lunora", "guards.ts"), AUTHORIZE_VALUE_GUARD.replace("export const", "export let"), "utf8");
        writeFileSync(join(workdir, "lunora", "members.ts"), IMPORTED_AUTHORIZE_VALUE_USER, "utf8");

        const found = discoverProcedureMiddleware(project, join(workdir, "lunora"));

        expect(found.find((procedure) => procedure.exportName === "addTeamMember")).toMatchObject({ usesAuthorize: false });
    });

    // A `let` builder can be rebound after its `authorize()` step, so the chain that runs may not carry the gate.
    it("does not record a permission gate carried by a let builder that was rebound", () => {
        expect.assertions(1);

        writeFileSync(join(workdir, "lunora", "members.ts"), REBOUND_LET_BUILDER, "utf8");

        const found = discoverProcedureMiddleware(project, join(workdir, "lunora"));

        expect(found.find((procedure) => procedure.exportName === "addTeamMember")).toMatchObject({ usesAuthorize: false });
    });

    it("does not record a locally declared `authorize` as a permission gate", () => {
        expect.assertions(1);

        writeFileSync(join(workdir, "lunora", "members.ts"), LOCAL_AUTHORIZE_MEMBER_ADD, "utf8");

        const found = discoverProcedureMiddleware(project, join(workdir, "lunora"));

        expect(found[0]).toMatchObject({ exportName: "addTeamMember", usesAuthorize: false });
    });

    it("records a `.use(rateLimit())` builder chain as rate-limited", () => {
        expect.assertions(1);

        writeFileSync(join(workdir, "lunora", "send.ts"), RATE_LIMITED, "utf8");

        const found = discoverProcedureMiddleware(project, join(workdir, "lunora"));

        expect(found[0]).toMatchObject({ exportName: "send", usesCaptcha: false, usesRateLimit: true });
    });

    it("records a `.use(dbRateLimit())` builder chain as rate-limited", () => {
        expect.assertions(1);

        writeFileSync(join(workdir, "lunora", "send.ts"), DB_RATE_LIMITED, "utf8");

        const found = discoverProcedureMiddleware(project, join(workdir, "lunora"));

        expect(found[0]).toMatchObject({ exportName: "send", usesCaptcha: false, usesRateLimit: true });
    });

    it("resolves a `const`-aliased `.use(rateLimitByOwner)` middleware to its factory", () => {
        expect.assertions(1);

        writeFileSync(join(workdir, "lunora", "send.ts"), ALIASED_RATE_LIMITED, "utf8");

        const found = discoverProcedureMiddleware(project, join(workdir, "lunora"));

        expect(found[0]).toMatchObject({ exportName: "send", usesCaptcha: false, usesRateLimit: true });
    });

    it("does not credit a rate limit through a `let` alias that is rebound before `.use(...)`", () => {
        expect.assertions(1);

        writeFileSync(join(workdir, "lunora", "send.ts"), REASSIGNED_LET_ALIAS, "utf8");

        const found = discoverProcedureMiddleware(project, join(workdir, "lunora"));

        expect(found[0]).toMatchObject({ exportName: "send", usesRateLimit: false });
    });

    it("follows a `const` base builder carrying `.use(rateLimit())` into the procedures built on it", () => {
        expect.assertions(1);

        writeFileSync(join(workdir, "lunora", "send.ts"), CONST_BASE_RATE_LIMITED, "utf8");

        const found = discoverProcedureMiddleware(project, join(workdir, "lunora"));

        expect(found[0]).toMatchObject({ exportName: "send", usesCaptcha: false, usesRateLimit: true });
    });

    it("follows a `const` base builder through a further builder step", () => {
        expect.assertions(1);

        writeFileSync(join(workdir, "lunora", "send.ts"), CONST_BASE_CHAINED_RATE_LIMITED, "utf8");

        const found = discoverProcedureMiddleware(project, join(workdir, "lunora"));

        expect(found[0]).toMatchObject({ exportName: "send", usesCaptcha: false, usesRateLimit: true });
    });

    it("reports no protection for a `const` base builder that installs no middleware", () => {
        expect.assertions(1);

        writeFileSync(join(workdir, "lunora", "send.ts"), CONST_BASE_PLAIN, "utf8");

        const found = discoverProcedureMiddleware(project, join(workdir, "lunora"));

        expect(found[0]).toMatchObject({ exportName: "send", usesRateLimit: false });
    });

    it("does not follow a `let` base builder, whose binding can change after its initializer", () => {
        expect.assertions(1);

        writeFileSync(join(workdir, "lunora", "send.ts"), LET_BASE_RATE_LIMITED, "utf8");

        const found = discoverProcedureMiddleware(project, join(workdir, "lunora"));

        expect(found[0]).toMatchObject({ exportName: "send", usesRateLimit: false });
    });

    it("does NOT assume protection from a non-literal `protectPublic(cfg)` config", () => {
        expect.assertions(1);

        writeFileSync(join(workdir, "lunora", "opaque.ts"), OPAQUE_CONFIG, "utf8");

        const found = discoverProcedureMiddleware(project, join(workdir, "lunora"));

        expect(found[0]).toMatchObject({ exportName: "opaque", usesCaptcha: false, usesRateLimit: false });
    });

    it("unwraps a `protectPublic({ rateLimit, captcha })` bundle into both flags and detects the mail send", () => {
        expect.assertions(1);

        writeFileSync(join(workdir, "lunora", "register.ts"), PROTECTED, "utf8");

        const found = discoverProcedureMiddleware(project, join(workdir, "lunora"));

        expect(found[0]).toMatchObject({
            callsMail: true,
            exportName: "register",
            usesCaptcha: true,
            usesRateLimit: true,
            writesUserTable: true,
        });
    });

    it("resolves a same-file `handler: createHandler` const to its declaration and reads its body", () => {
        expect.assertions(1);

        writeFileSync(join(workdir, "lunora", "signup.ts"), SAME_FILE_EXTRACTED_HANDLER, "utf8");

        const found = discoverProcedureMiddleware(project, join(workdir, "lunora"));

        expect(found[0]).toMatchObject({ analyzableBody: true, exportName: "signUp", writesUserTable: true });
    });

    it("resolves a same-file `handler: createHandler` function declaration to its body", () => {
        expect.assertions(1);

        writeFileSync(join(workdir, "lunora", "signup.ts"), SAME_FILE_FUNCTION_DECLARATION_HANDLER, "utf8");

        const found = discoverProcedureMiddleware(project, join(workdir, "lunora"));

        expect(found[0]).toMatchObject({ analyzableBody: true, exportName: "signUp", writesUserTable: true });
    });

    it("resolves a `{ handler }` shorthand property to its same-file declaration and reads its body", () => {
        expect.assertions(1);

        writeFileSync(join(workdir, "lunora", "signup.ts"), SHORTHAND_HANDLER_PROPERTY, "utf8");

        const found = discoverProcedureMiddleware(project, join(workdir, "lunora"));

        expect(found[0]).toMatchObject({ analyzableBody: true, exportName: "signUp", writesUserTable: true });
    });

    it("resolves a `{ handler() { ... } }` object-literal method and reads its body", () => {
        expect.assertions(1);

        writeFileSync(join(workdir, "lunora", "signup.ts"), METHOD_HANDLER_PROPERTY, "utf8");

        const found = discoverProcedureMiddleware(project, join(workdir, "lunora"));

        expect(found[0]).toMatchObject({ analyzableBody: true, exportName: "signUp", writesUserTable: true });
    });

    it("leaves every behavioural fact undefined for a genuinely cross-file handler, rather than reporting false", () => {
        expect.assertions(11);

        writeFileSync(join(workdir, "lunora", "signup.ts"), CROSS_FILE_HANDLER, "utf8");

        const found = discoverProcedureMiddleware(project, join(workdir, "lunora"));

        expect(found[0]).toMatchObject({ analyzableBody: false, exportName: "signUp" });
        expect(found[0]?.callsMail).toBeUndefined();
        expect(found[0]?.emitsEvent).toBeUndefined();
        expect(found[0]?.fanOut).toBeUndefined();
        expect(found[0]?.handlesErrors).toBeUndefined();
        expect(found[0]?.reachesOutbound).toBeUndefined();
        expect(found[0]?.runsAiGeneration).toBeUndefined();
        expect(found[0]?.throwsBareError).toBeUndefined();
        expect(found[0]?.unboundedAiGeneration).toBeUndefined();
        expect(found[0]?.usesInsertManyUnsafe).toBeUndefined();
        expect(found[0]?.writesUserTable).toBeUndefined();
    });

    // `verifyTurnstile` is `@lunora/auth`'s async verdict function; only
    // `verifyTurnstileMiddleware` is `.use()`-able. Counting the former as
    // protection silenced the lint for a procedure with no captcha check at all.
    it.each([
        ["the bare verdict function is not a captcha check", VERDICT_FUNCTION_SIGNUP, 1],
        ["the middleware is", MIDDLEWARE_SIGNUP, 0],
        ["a permission gate imported from @lunora/server is", AUTHORIZED_MEMBER_ADD, 0],
        ["a local helper named authorize is not", LOCAL_AUTHORIZE_MEMBER_ADD, 1],
    ])("feeds user_creating_mutation_without_captcha: %s", (_label, source, expected) => {
        expect.assertions(1);

        writeFileSync(join(workdir, "lunora", "signup.ts"), source, "utf8");

        const findings = userCreatingMutationWithoutCaptcha.run({
            procedureProtections: discoverProcedureMiddleware(project, join(workdir, "lunora")),
            schema: { tables: [] },
        });

        expect(findings).toHaveLength(expected);
    });
});
