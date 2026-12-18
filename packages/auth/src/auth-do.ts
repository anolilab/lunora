/**
 * better-auth hosted inside a Durable Object, on the object's own SQLite.
 *
 * ## What this is for
 *
 * `@better-auth/scim` refuses to serve unless its adapter exposes native
 * transactions, and D1 has none — so directory provisioning on Cloudflare either
 * moves the auth tables to Postgres/MySQL via `@lunora/hyperdrive`, or moves them
 * into a Durable Object, whose `state.storage.transaction(closure)` is a real
 * transaction. This class is the second option, packaged.
 *
 * ## Why the whole instance lives in here
 *
 * DO storage is only reachable from inside the object. A worker cannot read it the
 * way it reads a D1 binding, so better-auth itself has to run in here and the
 * worker forwards `/api/auth/*` to a stub. That is the one structural difference
 * from the D1 mode, and it is what makes the internal session route necessary: the
 * worker's `resolveIdentity` cannot call `auth.api.getSession` locally any more, so
 * it asks the object.
 *
 * ## The trade
 *
 * The auth tables live inside **one** object. Writes serialise through it, and
 * backup/export follows the DO path rather than D1's. For the session read on the
 * hot path, enable better-auth's `session.cookieCache` so most requests are served
 * from the signed cookie instead of a round-trip in here — at the cost of a
 * staleness window on revocation, which is the trade to make deliberately.
 */
import { getAuthTablesWithResolvedIndexes } from "@better-auth/core/db/internal";
import { toErrorBody } from "@lunora/errors";

import { constantTimeEqual } from "../../../shared/constant-time-equal";
import { lunoraDoAdapter } from "./adapter";
import type { AuthAuditEntry, ReadAuthAuditOptions } from "./audit";
import { AUTH_AUDIT_TABLE, createAuthAuditReader, ensureAuthAuditTable } from "./audit";
import type { CanonicalEmailColumn } from "./canonical-email";
import { authCanonicalEmailColumn, backfillCanonicalEmailsSync } from "./canonical-email";
import type { LunoraAuth, LunoraAuthOptions } from "./create-auth";
import { createAuth, resolveAuthOptions } from "./create-auth";
import type { CredentialColumns } from "./data-port";
import { authCredentialColumns, authCredentialTableNames, parentsFirst } from "./data-port";
import { convertAuthDatesOnceSync } from "./dates";
import { handleAuthDiscoveryRequest } from "./discovery";
import { authDoColumnAdditions, authDoSchemaStatements } from "./do-schema";
import type { DoStorageLike } from "./do-store";
import { doExecutor } from "./do-store";
import { handleAuthRequest } from "./handler";
import type { InvitationEmailColumns } from "./invitation-email-backfill";
import { backfillInvitationEmailsSync, invitationEmailColumns } from "./invitation-email-backfill";
import type { MoveOrder } from "./jurisdiction-move";
import { handleMoveRequest, MOVE_PATH } from "./jurisdiction-move";
import { indexesReferencingIssuer, legacyIssuerCleanupStatements, schemaDeclaresIssuer } from "./legacy-issuer";
import { parseClaimNames, resolveSessionIdentity } from "./session-identity";
import type { SqlExecutor } from "./sql-store";

/**
 * The Durable Object state slice this class needs — structural so unit tests can
 * pass a double without depending on the workers runtime.
 */
interface AuthDoState {
    storage: DoStorageLike;
}

/** Path the worker calls to resolve a request's identity. Not part of `/api/auth/*`. */
const RESOLVE_SESSION_PATH = "/__lunora/auth/session";

/**
 * Path the worker calls to read the audit log. Also not part of `/api/auth/*`.
 *
 * The audit table lives in this object like every other auth table, so the worker
 * cannot query it directly — same constraint as the session route, same shared secret.
 */
const READ_AUDIT_PATH = "/__lunora/auth/audit";

/** Header carrying the shared secret that authenticates the calling worker. */
const INTERNAL_SECRET_HEADER = "x-lunora-auth-do-secret";

/**
 * Narrow an already-JSON-parsed request body into {@link ReadAuthAuditOptions},
 * or an error message for the first field that fails validation. Guards the
 * one boundary `readAuthAuditLog` itself does not (it trusts its caller):
 * before this, a non-numeric `limit` reached `Math.min`/`Math.max` as `NaN`
 * and was bound as the SQL `LIMIT` parameter, and a malformed body threw an
 * unhandled exception out of `#readAudit` (a 500) instead of a 400. Only the
 * four fields `readAuthAuditLog` reads are accepted; anything else — an
 * unknown key or an ill-typed value — is rejected rather than silently
 * ignored, since a caller sending garbage deserves a 400, not a request that
 * quietly did something other than what was asked.
 */
const parseReadAuditOptions = (parsed: unknown): { error: string } | { options: ReadAuthAuditOptions } => {
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
        return { error: "body must be a JSON object" };
    }

    const options: ReadAuthAuditOptions = {};

    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
        if (key === "limit" || key === "sinceSeq") {
            if (typeof value !== "number" || !Number.isFinite(value)) {
                return { error: `"${key}" must be a finite number` };
            }

            options[key] = value;
        } else if (key === "actorId" || key === "event") {
            if (typeof value !== "string") {
                return { error: `"${key}" must be a string` };
            }

            options[key] = value;
        } else {
            return { error: `unknown audit read option "${key}"` };
        }
    }

    return { options };
};

/**
 * Options for the auth DO, beyond the better-auth options themselves.
 */
interface AuthDoOptions {
    /**
     * Shared secret authenticating the worker on {@link RESOLVE_SESSION_PATH}.
     *
     * The DO binding is reachable from any worker bound to the namespace, so the
     * binding alone is not an authorization boundary — same reasoning as
     * `SessionDO`'s `SESSION_DO_SECRET`. When this is unset the internal route is
     * refused outright rather than served unauthenticated: a missing secret is a
     * misconfiguration, and answering identity questions to anyone is the one
     * failure mode worth being loud about. `/api/auth/*` is unaffected — those
     * routes carry their own credentials.
     */
    internalSecret?: string;
}

/**
 * Base class for an app's auth Durable Object. Subclass it (or let codegen emit the
 * subclass) and register the subclass in `wrangler.jsonc`.
 *
 * ```ts
 * export class AuthDO extends LunoraAuthDO {
 *     public constructor(state: DurableObjectState, env: Env) {
 *         super(state, () => ({ secret: env.AUTH_SECRET, plugins: [scim({ … })] }), {
 *             internalSecret: env.AUTH_DO_SECRET,
 *         });
 *     }
 * }
 * ```
 */
class LunoraAuthDO {
    /**
     * One executor for the object's lifetime, not one per request.
     *
     * `ensureAuthAuditTable` remembers a finished DDL run in a `WeakSet` keyed on the
     * executor object, so a fresh `doExecutor(this.#storage)` per read is a
     * fresh key every time: the cache never hits and every audit read re-runs
     * `CREATE TABLE IF NOT EXISTS` plus an `ALTER TABLE` that always throws and
     * is swallowed. The executor is a stateless pair of closures over `storage`,
     * so sharing it is free.
     */
    #auditExecutor: SqlExecutor;

    readonly #options: AuthDoOptions;

    readonly #optionsFactory: () => LunoraAuthOptions;

    readonly #storage: DoStorageLike;

    #auth: LunoraAuth | undefined;

    #schemaApplied = false;

    /** Physical table names that decide the jurisdiction copy's order, known once `#ensureReady` has run. */
    #moveOrder: MoveOrder = { first: ["user"], last: [] };

    /** The provider-token columns by physical names, renamed models and fields included, known once `#ensureReady` has run. */
    #credentialColumns: CredentialColumns = {};

    /** Physical names of the live-credential tables, renamed models included, known once `#ensureReady` has run. */
    #credentialTables: string[] = [];

    /** Where `signUpInvitation.email` lives physically, known once `#ensureReady` has run; `undefined` without `inviteOnly()`. */
    #invitationColumns: InvitationEmailColumns | undefined;

    /** Whether the canonical-email backfill has rows left: it runs a bounded pass on each request until it has none. */
    #backfillPending = false;

    /** Whether a restore wrote rows since the date conversion last ran: the next request converts them. */
    #datesPending = false;

    /**
     * Settles once every import or replace in flight has finished. Auth requests wait for it, so
     * none reads a restored row before the conversion that runs on the next request has reached it.
     */
    #restoreDone: Promise<void> = Promise.resolve();

    /** Where `user.emailCanonical` lives physically, known once `#ensureReady` has run. */
    #canonicalEmail: CanonicalEmailColumn | undefined;

    /**
     * @param state The Durable Object state — its `storage` becomes better-auth's database.
     * @param optionsFactory Builds the better-auth options. Called once, lazily, on the first request.
     * @param options Auth-DO specific options (base path, internal secret).
     */
    public constructor(state: AuthDoState, optionsFactory: () => LunoraAuthOptions, options: AuthDoOptions = {}) {
        this.#storage = state.storage;
        this.#auditExecutor = doExecutor(state.storage);
        this.#optionsFactory = optionsFactory;
        this.#options = options;
    }

    /**
     * Build the auth instance and materialise its schema, once.
     *
     * Both are lazy rather than constructor-time: a DO constructor runs on every
     * cold start, including for requests that never touch auth, and
     * `optionsFactory` may read `env` values that are only meaningful per request.
     */
    #ensureReady(): LunoraAuth {
        if (this.#auth !== undefined) {
            if (this.#backfillPending) {
                this.#backfill();
            }

            if (this.#datesPending) {
                this.#convertDates(this.#auth.options);
            }

            return this.#auth;
        }

        const options = this.#optionsFactory();
        // Through `resolveAuthOptions`, for the same reason the D1 migration path
        // does: `createAuth` defaults rate limiting to `storage: "database"`, and
        // that table only appears in `getAuthTables` once the option is set. Deriving
        // from the raw options would omit it and the limiter's first read would fail
        // on a missing table.
        const resolved = resolveAuthOptions(options);

        const { tables } = getAuthTablesWithResolvedIndexes(resolved);

        this.#credentialTables = authCredentialTableNames(resolved);
        this.#credentialColumns = authCredentialColumns(resolved);
        this.#canonicalEmail = authCanonicalEmailColumn(resolved);

        // The copy into a pinned object (and the data port's export) goes parents
        // first — every table after the tables it references — and the unbounded
        // audit and rate-limit tables last.
        const rateLimit = tables["rateLimit"]?.modelName ?? "rateLimit";
        const leading = [tables["user"]?.modelName ?? "user", tables["account"]?.modelName ?? "account", tables["session"]?.modelName ?? "session"];

        this.#moveOrder = {
            // `user`, `account`, `session` lead (each references only `user`); the rest follow parents first.
            first: [
                ...leading,
                ...parentsFirst(tables)
                    .map(([, physical]) => physical)
                    .filter((physical) => physical !== rateLimit && !leading.includes(physical)),
            ],
            last: [AUTH_AUDIT_TABLE, rateLimit],
        };

        if (!this.#schemaApplied) {
            // better-auth's migrator is kysely-only and this storage is not a kysely
            // dialect, so the schema is derived from better-auth's own resolved
            // tables instead. Every statement is IF NOT EXISTS.
            // `CREATE TABLE IF NOT EXISTS` covers a table that did not exist; it says
            // nothing about a table that exists with FEWER columns than the current
            // plugin set needs. Adding `admin()` to a deployed app is exactly that
            // case (`role` / `banned` / `banExpires` land on `user`), so the missing
            // columns are added rather than left to fail on the next write.
            //
            // Added BEFORE the schema statements: those create every index, and an index
            // on a new column (`user.emailCanonical`'s unique one) fails with `no such
            // column` on a table that does not have it yet. A table that does not exist
            // reports no columns and gets no ALTER; the statements below create it.
            for (const statement of authDoColumnAdditions(resolved, (table) => this.#columnNames(table))) {
                // The cursor is lazy in workerd — iterating is what runs the statement.
                [...this.#storage.sql.exec(statement)];
            }

            for (const statement of authDoSchemaStatements(resolved)) {
                [...this.#storage.sql.exec(statement)];
            }

            this.#invitationColumns = invitationEmailColumns(resolved);
            this.#backfill();
            this.#convertDates(resolved);

            // The mirror image, and the only column this ever removes. See
            // `legacy-issuer.ts` for what better-auth 1.7.0 added and 1.7.3 reverted.
            this.#dropLegacyIssuerColumn(resolved);

            this.#schemaApplied = true;
        }

        this.#auth = createAuth({ ...options, database: lunoraDoAdapter(this.#storage) });

        return this.#auth;
    }

    /**
     * One bounded pass of the canonical-email backfill: rows written before `user.emailCanonical`
     * existed get it from their address, and invitations issued before their addresses were stored
     * in canonical form are rewritten. Bounded because the writes of one request commit together,
     * so a pass over a whole large table could outrun the request's CPU limit and lose every page;
     * the rest continues on later requests, and until then the duplicate checks fold the rows it
     * has not reached. A failed pass is logged, not thrown, for the same reason.
     */
    #backfill(): void {
        const exec = (query: string, parameters: unknown[]): Record<string, unknown>[] => [...this.#storage.sql.exec(query, ...parameters)];

        try {
            const users = this.#canonicalEmail === undefined ? undefined : backfillCanonicalEmailsSync(exec, this.#canonicalEmail);
            const invited = this.#invitationColumns === undefined ? undefined : backfillInvitationEmailsSync(exec, this.#invitationColumns);

            this.#backfillPending = !(users?.complete ?? true) || !(invited?.complete ?? true);
        } catch (error) {
            this.#backfillPending = true;
            // eslint-disable-next-line no-console -- no injected logger at this layer (workerd/Node both capture console)
            console.error("@lunora/auth: the canonical-email backfill stopped; the next request resumes it.", error);
        }
    }

    /**
     * Rewrite the ISO-string dates earlier versions stored as epoch ms, synchronously, so the
     * request that cold-started the object never reads a row the conversion has not reached.
     * Logged, not thrown: until it succeeds the rows still read correctly, and the next cold
     * start retries it.
     */
    #convertDates(resolved: LunoraAuthOptions): void {
        this.#datesPending = false;

        try {
            convertAuthDatesOnceSync((query, parameters) => [...this.#storage.sql.exec(query, ...parameters)], resolved);
        } catch (error) {
            // eslint-disable-next-line no-console -- no injected logger at this layer (workerd/Node both capture console)
            console.error("@lunora/auth: converting stored ISO dates to epoch ms stopped; the next cold start retries it.", error);
        }
    }

    /**
     * The physical column names on a table, or none when the table does not exist.
     *
     * Uses `pragma_table_info` as a table-valued function, which SQLite-in-DO allows.
     * D1 refuses those through the Worker binding with `SQLITE_AUTH`, so this technique
     * is DO-only — worth remembering before reusing it on the D1 path.
     */
    #columnNames(table: string): string[] {
        const rows = [...this.#storage.sql.exec(`SELECT name FROM pragma_table_info(?)`, table)];

        return rows.map((row) => String(row["name"]));
    }

    /**
     * Remove the `account.issuer` column better-auth 1.7.0 required and 1.7.3 reverted, if
     * this object still carries it. See `legacy-issuer.ts`.
     *
     * Skipped entirely when better-auth's own resolved schema declares the column, because
     * then it is the app's — added through `account.additionalFields` — not the reverted
     * one. That check is what keeps this from fighting `authDoColumnAdditions`, which runs
     * first and re-adds every declared-but-missing column: without it the two steps would
     * add and drop the same column on every cold start.
     *
     * **Best-effort.** Nothing here is allowed to escape. `#schemaApplied` and `#auth` are
     * both set after this returns, so a throw would leave them unset and re-run — and
     * re-throw — on every later request, and `fetch` does not catch, so the stub call would
     * reject for *all* the worker's traffic rather than just `/api/auth/*`. A database that
     * still carries the column is no worse off than before the attempt, which makes failing
     * loudly here strictly worse than not trying. The next cold start retries.
     */
    #dropLegacyIssuerColumn(resolved: LunoraAuthOptions): void {
        const { tables } = getAuthTablesWithResolvedIndexes(resolved);
        const { account } = tables;

        if (account === undefined) {
            return;
        }

        const declared = Object.entries(account.fields).map(([key, field]) => field.fieldName ?? key);

        if (schemaDeclaresIssuer(declared) || !this.#columnNames(account.modelName).includes("issuer")) {
            return;
        }

        try {
            // Enumerated, not derived: better-auth names an index after the physical
            // columns, so a renamed `accountId` changes the name, and any index left behind
            // makes the `DROP COLUMN` fail. Inside the `try` because a failed metadata read
            // is just another reason the cleanup cannot run — letting it escape would wedge
            // every route, which is the thing this method is careful not to do.
            const indexes = [...this.#storage.sql.exec(`SELECT name, sql FROM sqlite_master WHERE type = 'index' AND tbl_name = ?`, account.modelName)].map(
                (row) => {
                    return { name: String(row["name"]), sql: typeof row["sql"] === "string" ? row["sql"] : undefined };
                },
            );

            for (const statement of legacyIssuerCleanupStatements(account.modelName, indexesReferencingIssuer(indexes))) {
                [...this.#storage.sql.exec(statement)];
            }
        } catch (error) {
            // eslint-disable-next-line no-console -- no injected logger at this layer (workerd/Node both capture console)
            console.error(
                "@lunora/auth: could not drop the reverted `account.issuer` column; if it is still present, sign-ups will fail until it is removed.",
                error,
            );
        }
    }

    /**
     * Read the audit log — the worker's `authAuditReader` in DO mode.
     *
     * `AuthAuditEntry` is entirely JSON-safe (`ts` and `seq` are numbers, there are no
     * `Date` values), so proxying it over HTTP is lossless rather than a lossy
     * serialisation the studio would have to compensate for.
     *
     * Ordering comes from the reader: newest-first without a cursor, oldest-first
     * when the body carries `sinceSeq`, so a caller walking the cursor forward
     * reaches every row rather than re-reading the head of the log.
     *
     * The body is parsed and validated defensively (plan 280 §5 S3): a
     * malformed body (not JSON at all) previously threw an unhandled exception
     * out of this method — a 500 — instead of the 400 a caller error deserves;
     * an ill-typed field (e.g. `limit` as a string) previously reached
     * `readAuthAuditLog` unchecked and could bind `NaN` as the SQL `LIMIT`.
     * Both are now rejected here, before the reader ever runs.
     */
    async #readAudit(request: Request): Promise<Response> {
        if (!this.#isTrustedCaller(request)) {
            return Response.json({ error: "unauthorized" }, { status: 401 });
        }

        let parsedBody: unknown;

        try {
            parsedBody = await request.json();
        } catch {
            return Response.json({ error: "invalid body" }, { status: 400 });
        }

        // An empty body parses to `undefined`/`null` — treat that as "no options",
        // matching the reader's own default, rather than rejecting it.
        const parsed = parseReadAuditOptions(parsedBody ?? {});

        if ("error" in parsed) {
            return Response.json({ error: parsed.error }, { status: 400 });
        }

        // The audit table is not part of `authTables`, so the schema pass does not
        // create it. Ensuring it here (rather than on every cold start) keeps it off
        // the request path for apps that never read the log; the shared executor is
        // what lets the settled-result cache actually hit after the first read.
        await ensureAuthAuditTable(this.#auditExecutor);

        const entries = await createAuthAuditReader(this.#auditExecutor).read(parsed.options);

        return Response.json({ entries } satisfies { entries: AuthAuditEntry[] });
    }

    /**
     * Serve one half of a jurisdiction move (see `jurisdiction-move.ts`): this object is
     * either the un-pinned source or the pinned target. Same secret as the other
     * internal routes — it reads and writes every auth table.
     */
    async #move(request: Request): Promise<Response> {
        if (request.method !== "POST" || !this.#isTrustedCaller(request)) {
            return Response.json({ error: "unauthorized" }, { status: 401 });
        }

        // Settled in the `finally` below once a restore has finished, whatever its outcome.
        let restored: (() => void) | undefined;

        try {
            const body: Record<string, unknown> = await request.json();

            if (body["op"] === "import" || body["op"] === "replace") {
                const done = Promise.withResolvers<undefined>();
                const previous = this.#restoreDone;

                restored = () => {
                    done.resolve(undefined);
                };
                this.#restoreDone = previous.then(async () => done.promise);
            }

            const result = await handleMoveRequest(this.#storage, body, {
                canonicalEmail: () => this.#canonicalEmail,
                credentialColumns: () => this.#credentialColumns,
                credentialTables: () => this.#credentialTables,
                // The tables are gone: materialise them again on the next request rather
                // than serve it from a schema this instance still believes is applied.
                onPurge: () => {
                    this.#schemaApplied = false;
                    this.#auth = undefined;
                    // A fresh executor, so the audit table's single-flight "already created"
                    // cache (keyed on the executor) does not outlive the table.
                    this.#auditExecutor = doExecutor(this.#storage);
                },
                order: () => this.#moveOrder,
                prepare: () => {
                    this.#ensureReady();
                },
                userTable: () => this.#moveOrder.first[0] ?? "user",
            });

            // A restore writes a snapshot's invitations as they come; the next request brings them into canonical
            // form. After the op, whose own `prepare` would otherwise run that pass before the rows land. Not a
            // move's `write`: the move compares each copied row with its source, and a rewrite would read as a collision.
            if (body["op"] === "import" || body["op"] === "replace") {
                this.#backfillPending = true;
            }

            return Response.json(result);
        } catch (error) {
            // `data` is plain JSON the move built (counts, table names, a SQLite error class),
            // so it passes through for the worker to hand the admin caller.
            const { body, redacted, status } = toErrorBody(error, {
                encodeData: (data) => data,
                fallbackCode: "AUTH_MOVE_FAILED",
                redactedMessage: "auth move failed",
            });

            if (redacted) {
                // eslint-disable-next-line no-console -- no injected logger at this layer (workerd/Node both capture console)
                console.error("@lunora/auth: auth move failed", error);
            }

            return Response.json({ error: body }, { status });
        } finally {
            if (restored !== undefined) {
                // Even when the restore failed part-way: an import commits row by row.
                this.#datesPending = true;
                restored();
            }
        }
    }

    /**
     * Whether the caller presented the configured internal secret.
     */
    #isTrustedCaller(request: Request): boolean {
        const { internalSecret } = this.#options;

        if (internalSecret === undefined || internalSecret === "") {
            return false;
        }

        const presented = request.headers.get(INTERNAL_SECRET_HEADER);

        return presented !== null && constantTimeEqual(presented, internalSecret);
    }

    /**
     * Resolve the identity behind a request's headers — the worker's
     * `resolveIdentity` in DO mode.
     *
     * Answers the {@link resolveSessionIdentity} claims (shared with the D1 wiring, so
     * moving `.auth({ d1 })` -> `.auth({ namespace })` keeps every claim RLS and
     * `ctx.auth.getIdentity()` read), or `{}` for an anonymous request; never the
     * session record itself. The narrow reply keeps the rest of the session material
     * inside the object.
     */
    async #resolveSession(request: Request): Promise<Response> {
        if (!this.#isTrustedCaller(request)) {
            return Response.json({ error: "unauthorized" }, { status: 401 });
        }

        // The worker forwards the original request's headers, so the session cookie
        // arrives here intact.
        const claims = parseClaimNames(new URL(request.url).searchParams.get("claims"));

        return Response.json((await resolveSessionIdentity(this.#ensureReady(), request.headers, claims)) ?? {});
    }

    /**
     * Serve an auth request. Routes under `/api/auth` go to better-auth, and so do
     * the OAuth discovery documents its options configure (`./discovery`); the
     * internal session route is handled here; anything else is a 404.
     *
     * The base path is not configurable. The worker half only ever forwards
     * `/api/auth/*` (`createDoAuthWiring`, which codegen calls with no base path),
     * so a second knob here could only ever disagree with it.
     */
    public async fetch(request: Request): Promise<Response> {
        const url = new URL(request.url);

        if (url.pathname === MOVE_PATH) {
            return this.#move(request);
        }

        if (url.pathname === READ_AUDIT_PATH) {
            return this.#readAudit(request);
        }

        // A restore that registers while this request waits chains onto the barrier it replaces, so
        // waiting on the current one until it stops changing covers every restore before it.
        for (let barrier = this.#restoreDone; ; barrier = this.#restoreDone) {
            // eslint-disable-next-line no-await-in-loop -- re-checked after each wait
            await barrier;

            if (barrier === this.#restoreDone) {
                break;
            }
        }

        if (url.pathname === RESOLVE_SESSION_PATH) {
            return this.#resolveSession(request);
        }

        const auth = this.#ensureReady();
        // The worker already filtered discovery requests to the derived paths; the object
        // re-checks against its own options on purpose (defence in depth).
        const response = (await handleAuthRequest(auth, request)) ?? (await handleAuthDiscoveryRequest(auth, request));

        return response ?? Response.json({ error: "not an auth route" }, { status: 404 });
    }
}

export type { AuthDoOptions, AuthDoState };
export { INTERNAL_SECRET_HEADER, LunoraAuthDO, READ_AUDIT_PATH, RESOLVE_SESSION_PATH };
