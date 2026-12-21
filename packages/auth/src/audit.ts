/**
 * Durable, queryable auth/security audit trail.
 *
 * A reserved, append-only table that records authentication and security events
 * (sign-in, sign-up, token refresh, password change, MFA enable/disable, session
 * revoke, account link, …) so an operator can answer "who authenticated, from
 * where, and did it succeed" after the fact — the compliance/forensics surface
 * Supabase (`auth.audit_log_entries`) and Firebase expose.
 *
 * It deliberately mirrors the reserved-table pattern of `@lunora/do`'s admin
 * audit log (`packages/do/src/audit-log.ts`) — an `AUTOINCREMENT` `seq` cursor,
 * an `ensure`/`append`/`read` trio, JSON `detail` — with two differences the
 * plan calls for. First, retention is configurable and NOT capped at 1000:
 * compliance use wants a long (often unbounded) trail, so it is an explicit
 * option and omitting it keeps every row. Second, the free-form `detail` payload
 * is scrubbed before it is persisted — credential keys and `name=value` pairs
 * by `shared/credential-redaction` (the same masking the request log uses), then
 * `@visulima/redact`'s standard and PII rules — so a token or password that
 * leaks into an event's context never reaches the durable table.
 *
 * Persistence rides the same {@link SqlExecutor} seam better-auth's store uses
 * (`./sql-store`), so it lands in the same D1 database as the auth tables — no
 * new binding, and edge-safe (D1 is available on workerd).
 */

import { piiRules, redact, standardRules } from "@visulima/redact";

import { maskCredentials } from "../../../shared/credential-redaction";
import { importHmacKey } from "../../../shared/hmac-key";
import { auditHookConfigOf, auditRunConfigOf, isAuditBeforeHook } from "./audit-hook-configs";
import type { SqlExecutor } from "./sql-store";

/** Reserved append-only table backing the Studio "Security / audit" page. Auto-hidden from the data browser by the `__lunora` prefix. */
const AUTH_AUDIT_TABLE = "__lunora_auth_audit__";

/**
 * Well-known auth/security event types. A plain `string` is also accepted so
 * plugins can record their own events without a union change — the union just
 * gives autocomplete for the common ones.
 */
type AuthAuditEvent =
    | "account-link"
    | "account-unlink"
    // An operator acting on another account; the subject's id is in `detail.targetUserId`.
    | "admin-impersonate-start"
    | "admin-impersonate-stop"
    | "admin-password-set" // secret-scanner:allow -- endpoint path or event name, not a credential
    | "admin-role-change"
    | "admin-session-revoke"
    | "admin-user-ban"
    | "admin-user-create"
    | "admin-user-ensure"
    | "admin-user-remove"
    | "admin-user-unban"
    | "admin-user-update"
    | "api-key-create"
    | "api-key-delete"
    | "api-key-update"
    | "device-approve"
    | "device-deny"
    | "email-change"
    // A request that sends a confirmation link; the address changes later, under `email-verification`.
    | "email-change-request"
    | "email-verification"
    | "mfa-backup-codes-regenerate"
    | "mfa-disable"
    | "mfa-enable"
    | "oauth-client-create"
    | "oauth-client-delete"
    | "oauth-client-keys-rotate"
    | "oauth-client-secret-rotate"
    | "oauth-client-update"
    | "oauth-consent"
    | "oauth-consent-revoke"
    | "oauth-consent-update"
    | "oauth-resource-client-link"
    | "oauth-resource-client-unlink"
    | "oauth-resource-create"
    | "oauth-resource-delete"
    | "oauth-resource-update"
    | "oauth-token-issue"
    | "oauth-token-revoke"
    | "one-time-token-create"
    | "org-create"
    | "org-delete"
    | "org-invitation-accept"
    | "org-invitation-cancel"
    | "org-invitation-create"
    | "org-invitation-reject"
    | "org-member-add"
    | "org-member-leave"
    | "org-member-remove"
    | "org-member-role-change"
    | "org-role-change"
    | "org-switch"
    | "org-team-create"
    | "org-team-member-add"
    | "org-team-member-remove"
    | "org-team-remove"
    | "org-team-switch"
    | "org-team-update"
    | "org-update"
    | "passkey-add"
    | "passkey-remove"
    | "passkey-rename"
    | "password-change"
    | "password-reset"
    // A request that sends a reset code or link. The change itself is recorded by the reset event.
    | "password-reset-request"
    | "phone-verification"
    | "scim-group-create"
    | "scim-group-delete"
    | "scim-group-update"
    | "scim-user-create"
    | "scim-user-delete"
    | "scim-user-update"
    | "session-revoke"
    | "session-switch"
    | "sign-in"
    // A sign-in-family endpoint that only DISPATCHES (mints a provider
    // redirect URL, or sends a magic-link email) — nobody is authenticated
    // yet. Split out from `sign-in` (plan 280) so a caller can't mistake it
    // for a completed authentication.
    | "sign-in-initiated"
    | "sign-out"
    | "sign-up"
    // The worker's admin plane managing an invite-only deployment's sign-up allow-list; the address is `targetEmail`.
    | "sign-up-invitation-create"
    | "sign-up-invitation-revoke"
    | "sso-provider-delete"
    | "sso-provider-register"
    | "sso-provider-update"
    | "token-refresh"
    | "user-delete"
    // A deletion request that sends a confirmation link; the account is removed by `user-delete`.
    | "user-delete-request"
    | (string & {});

/** Whether the recorded operation succeeded or failed (e.g. a rejected sign-in). */
type AuthAuditOutcome = "failure" | "success";

/** One recorded auth/security event, in monotonic `seq` order. */
interface AuthAuditEntry {
    /** Redaction is applied to `detail`, not this — the actor's email is intentional forensic data. Absent for anonymous/pre-auth events. */
    actorEmail?: string;
    /** The acting user's id, when known. */
    actorId?: string;
    /** JSON-decoded extra context, with secrets/PII redacted at write time; absent when none was recorded. */
    detail?: Record<string, unknown>;
    /** Auth event type, e.g. `sign-in` / `password-change`. */
    event: string;
    /** Client IP the event originated from, when resolvable. */
    ip?: string;
    /** Whether the operation succeeded or failed. */
    outcome: AuthAuditOutcome;
    /** Monotonic per-database cursor — strictly increasing, never reused. */
    seq: number;

    /**
     * The identifier (email or username) a sign-in-family request ATTEMPTED,
     * read from the request body, or the address an admin-plane event acted on.
     * Plain text for a success. For a FAILED attempt it is a keyed digest,
     * `hmac-sha256:<hex>` of the trimmed, lower-cased identifier, because that
     * text is whatever the caller typed (sometimes a pasted password); it is
     * absent when the writer passed no `hashKey`. Unlike `actorEmail` (which
     * requires an authenticated session), this is what lets a FAILED
     * credential-stuffing attempt be grouped by target. Same redaction exemption as `actorEmail`: a
     * top-level column, not a `detail` key, because `AUDIT_REDACT_RULES`
     * scrubs email-shaped values inside `detail` regardless of key name —
     * putting it there would erase exactly this datum. Length-capped to 320
     * chars (RFC 5321) since it carries attacker-controlled request-body text.
     */
    targetEmail?: string;
    /** Wall-clock millis when the event was recorded. */
    ts: number;
    /** Client User-Agent, when present on the request. */
    userAgent?: string;
}

/** Fields accepted when appending one event; `seq` is assigned by the table. */
interface AppendAuthAuditEntry {
    actorEmail?: string;
    actorId?: string;
    detail?: Record<string, unknown>;
    event: string;
    ip?: string;
    outcome: AuthAuditOutcome;
    /** See {@link AuthAuditEntry.targetEmail}. */
    targetEmail?: string;
    ts: number;
    userAgent?: string;
}

/** Options for {@link appendAuthAuditEntry}. */
interface AppendAuthAuditOptions {
    /**
     * The key a failed attempt's identifiers are HMAC'd under. A failed attempt can carry text the caller typed into an
     * identifier field, such as a pasted password, and an unkeyed digest of that would be brute-forceable.
     */
    hashKey?: string;

    /**
     * Redact secrets/PII in the `detail` payload before persisting. Defaults to
     * `true`. Set `false` only for a trusted, pre-scrubbed payload.
     */
    redactDetail?: boolean;

    /**
     * Keep only the most recent `retention` rows (trimmed after each append),
     * mirroring the admin audit log's bounded retention. Omit for an unbounded
     * trail (the compliance default) — deliberately NOT capped at 1000. On an
     * executor with `batch` (D1) the insert and the trim go in one batch; if it
     * fails, the row is written on its own and the append still rejects, so a
     * failing trim never costs the row.
     */
    retention?: number;
}

/** Options for {@link readAuthAuditLog}. */
interface ReadAuthAuditOptions {
    /** Return only events for this actor id. */
    actorId?: string;
    /** Return only events of this type. */
    event?: string;
    /** Max rows to return, clamped to [1, 10000]. Defaults to 1000. */
    limit?: number;

    /**
     * Return only events with `seq` strictly greater than this. Supplying it
     * switches the page to oldest-first so the cursor walks forward; omit it for
     * the newest-first feed.
     */
    sinceSeq?: number;
}

/** Merged rule set: credential/secret scrubbing (`standardRules`) plus PII (`piiRules`) for the free-form detail payload. */
const AUDIT_REDACT_RULES = [...standardRules, ...piiRules];

/**
 * Detail keys that carry an identifier the hooks or the worker's admin plane copied from a request, allow-listed by
 * name. Value-based redaction would replace a numeric id (a five-digit user id reads as a phone or code), so these keys
 * skip it. Credentials and emails never reach these keys: the hooks copy only the id fields named here.
 */
const IDENTIFIER_DETAIL_KEYS: ReadonlySet<string> = new Set([
    "accountId",
    "clientId",
    "consentId",
    "invitationId",
    "keyId",
    "memberId",
    "organizationId",
    "passkeyId",
    "providerId",
    "resourceIdentifier",
    "role",
    "roleId",
    "roleName",
    "scimGroupId",
    "scimUserId",
    "targetUserId",
    "teamId",
    "teamMemberId",
]);

/**
 * An opaque identifier: no whitespace, and no `@`, `?`, `#` or `=`, which mark an email, a query, a fragment or a
 * key-value credential. A value that fails this is not an id, so it takes the ordinary redaction below.
 */
const OPAQUE_IDENTIFIER = /^[^\s?#=@]{1,256}$/u;

/** Marks a stored failed-attempt identifier as a digest, so it is never read back as the id the caller sent. */
const HASHED_IDENTIFIER_PREFIX = "hmac-sha256:";

const IDENTIFIER_DIGEST_CONTEXT = "lunora/auth-audit/failed-identifier";

const hexOf = (buffer: ArrayBuffer): string => [...new Uint8Array(buffer)].map((byte) => byte.toString(16).padStart(2, "0")).join("");

/**
 * The key a failed attempt's identifiers are digested under, derived for this purpose only. The hash key is the auth
 * secret, which also signs cookies and URLs, so a row holding its MAC of caller-chosen text would hand that caller a
 * signature.
 */
const identifierDigestKey = async (hashKey: string): Promise<CryptoKey> => {
    const rootKey = await importHmacKey(hashKey);

    return importHmacKey(hexOf(await crypto.subtle.sign("HMAC", rootKey, new TextEncoder().encode(IDENTIFIER_DIGEST_CONTEXT))));
};

const digestIdentifier = async (key: CryptoKey, value: string): Promise<string> =>
    HASHED_IDENTIFIER_PREFIX + hexOf(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value)));

type DigestKeyOf = () => Promise<CryptoKey>;

/** One entry's digest key, derived on first use only, so a row with nothing to digest derives nothing. */
const lazyDigestKey = (hashKey: string): DigestKeyOf => {
    let key: Promise<CryptoKey> | undefined;

    return async () => {
        key ??= identifierDigestKey(hashKey);

        return key;
    };
};

/**
 * Replace the identifier values of a failed attempt with a keyed digest. Without a key the detail is left as written: the
 * hook always supplies the auth secret, and a direct writer is trusted with what it passes. Successful rows keep their ids.
 */
const protectFailedIdentifiers = async (detail: Record<string, unknown>, digestKey: DigestKeyOf | undefined): Promise<Record<string, unknown>> => {
    if (digestKey === undefined) {
        return detail;
    }

    const identifiers = Object.entries(detail).filter(([name, value]) => IDENTIFIER_DETAIL_KEYS.has(name) && typeof value === "string");

    if (identifiers.length === 0) {
        return detail;
    }

    const key = await digestKey();
    const digests = await Promise.all(identifiers.map(async ([name, value]) => [name, await digestIdentifier(key, String(value))] as const));

    return { ...detail, ...Object.fromEntries(digests) };
};

/**
 * A failed sign-in's `targetEmail` is whatever was typed into the identifier field, sometimes a pasted password, so it is
 * stored as a keyed digest, normalised so repeated attempts against one address still group. Without a key it is dropped
 * rather than stored as text. Successful rows keep the address.
 */
const protectFailedTargetEmail = async (entry: AppendAuthAuditEntry, digestKey: DigestKeyOf | undefined): Promise<string | undefined> => {
    if (entry.outcome !== "failure" || entry.targetEmail === undefined) {
        return entry.targetEmail;
    }

    if (digestKey === undefined) {
        return undefined;
    }

    return digestIdentifier(await digestKey(), entry.targetEmail.trim().toLowerCase());
};

/** Redact the free-form detail, leaving the allow-listed identifier keys as the hooks wrote them. */
const redactDetail = (detail: Record<string, unknown>): Record<string, unknown> => {
    const identifiers = Object.fromEntries(
        Object.entries(detail).filter(([key, value]) => IDENTIFIER_DETAIL_KEYS.has(key) && typeof value === "string" && OPAQUE_IDENTIFIER.test(value)),
    );
    const kept = new Set(Object.keys(identifiers));
    const rest = Object.fromEntries(Object.entries(detail).filter(([key]) => !kept.has(key)));

    return { ...redact(maskCredentials(rest) as Record<string, unknown>, AUDIT_REDACT_RULES), ...identifiers };
};

const DEFAULT_READ_LIMIT = 1000;

const MAX_READ_LIMIT = 10_000;

// SQL NULL is the correct stored value for an absent optional column; the store
// seam is untyped, so `null` is unavoidable here.
// eslint-disable-next-line unicorn/no-null -- SQL NULL literal for absent columns
const SQL_NULL = null;

/** Coerce an untyped SQLite cell (TEXT/REAL → string/number/null) to a string, or `undefined` when NULL/absent. Avoids `String(unknown)` base-to-string. */
const text = (value: unknown): string | undefined => {
    if (typeof value === "string") {
        return value;
    }

    if (typeof value === "number" || typeof value === "bigint" || typeof value === "boolean") {
        return String(value);
    }

    return undefined;
};

/**
 * Create the `__lunora_auth_audit__` table. `seq` is an `AUTOINCREMENT` primary
 * key giving the database a monotonic cursor the Security page pages through.
 * Idempotent, so read and write paths can call it defensively.
 *
 * `target_email` is added via a guarded `ALTER TABLE` rather than baked only
 * into the `CREATE`, mirroring `@lunora/observability`'s
 * `ensureRequestLogTable`/`ensureFunctionMetricsTables` — `CREATE TABLE IF NOT
 * EXISTS` only helps a table that doesn't exist yet, so a database whose audit
 * table predates this column needs the `ALTER` to gain it. SQLite has no `ADD
 * COLUMN IF NOT EXISTS`; the duplicate-column error from a re-run (or from the
 * column already existing on the freshly-created schema above) is swallowed —
 * anything else re-throws, so a genuinely broken executor is not silently
 * papered over.
 */
const ensureAuthAuditTableUncached = async (executor: SqlExecutor): Promise<void> => {
    await executor.run(
        `CREATE TABLE IF NOT EXISTS "${AUTH_AUDIT_TABLE}" (
            seq INTEGER PRIMARY KEY AUTOINCREMENT,
            ts REAL NOT NULL,
            event TEXT NOT NULL,
            outcome TEXT NOT NULL,
            actor_id TEXT,
            actor_email TEXT,
            target_email TEXT,
            ip TEXT,
            user_agent TEXT,
            detail TEXT
        )`,
        [],
    );

    try {
        await executor.run(`ALTER TABLE "${AUTH_AUDIT_TABLE}" ADD COLUMN target_email TEXT`, []);
    } catch (error) {
        const message = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();

        if (!message.includes("duplicate column")) {
            throw error;
        }
    }
};

/**
 * Executors whose audit table is known to exist: after the first successful call, the DDL above (whose `ALTER`
 * throws-and-swallows on every re-run) never re-executes for the same long-lived executor — the Workers
 * isolate-reuse case, where the audit hook's `config.executor` lives for the isolate. Distinct executor objects
 * targeting the same DB do NOT share an entry, so a fresh executor still self-provisions.
 *
 * Only the settled result is shared across requests, never an in-flight promise: on Workers a promise can only
 * settle inside the request that created it, so one left behind by a cancelled request would fail every later
 * audit write in the isolate. Concurrent callers each run the DDL, which is idempotent.
 */
const ensured = new WeakSet<SqlExecutor>();

const ensureAuthAuditTable = async (executor: SqlExecutor): Promise<void> => {
    if (ensured.has(executor)) {
        return;
    }

    await ensureAuthAuditTableUncached(executor);
    ensured.add(executor);
};

/** Insert one audit row, then drop every row older than the most recent `retention`. */
const insertAndTrim = async (executor: SqlExecutor, insert: { params: unknown[]; sql: string }, retention: number): Promise<void> => {
    const trim = {
        params: [retention],
        sql: `DELETE FROM "${AUTH_AUDIT_TABLE}" WHERE seq <= (SELECT MAX(seq) - ? FROM "${AUTH_AUDIT_TABLE}")`,
    };

    if (executor.batch === undefined) {
        await executor.run(insert.sql, insert.params);
        await executor.run(trim.sql, trim.params);

        return;
    }

    try {
        // One round trip for the common case.
        await executor.batch([insert, trim]);
    } catch (error) {
        // The batch is one transaction, so a failed trim took the new row with it. A security log must not
        // lose the record of an operation that already happened: write the row alone, as the
        // statement-at-a-time path would have kept it, and still report the failure.
        await executor.run(insert.sql, insert.params);

        throw error;
    }
};

/**
 * Append one auth event, redacting its `detail` payload (unless disabled) and —
 * when `retention` is set — trimming the log back to the most recent rows.
 * Creates the table first so callers needn't. Returns the redacted, persisted
 * entry (sans `seq`) so an export tap can forward exactly what was stored.
 */
const appendAuthAuditEntry = async (
    executor: SqlExecutor,
    entry: AppendAuthAuditEntry,
    options: AppendAuthAuditOptions = {},
): Promise<AppendAuthAuditEntry> => {
    await ensureAuthAuditTable(executor);

    let detail: Record<string, unknown> | undefined;
    const digestKey = options.hashKey === undefined ? undefined : lazyDigestKey(options.hashKey);

    if (entry.detail !== undefined) {
        const scoped = entry.outcome === "failure" ? await protectFailedIdentifiers(entry.detail, digestKey) : entry.detail;

        detail = options.redactDetail === false ? scoped : redactDetail(scoped);
    }

    const targetEmail = await protectFailedTargetEmail(entry, digestKey);

    const insert = {
        params: [
            entry.ts,
            entry.event,
            entry.outcome,
            entry.actorId ?? SQL_NULL,
            entry.actorEmail ?? SQL_NULL,
            targetEmail ?? SQL_NULL,
            entry.ip ?? SQL_NULL,
            entry.userAgent ?? SQL_NULL,
            detail === undefined ? SQL_NULL : JSON.stringify(detail),
        ],
        sql: `INSERT INTO "${AUTH_AUDIT_TABLE}" (ts, event, outcome, actor_id, actor_email, target_email, ip, user_agent, detail) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    };

    // Bounded retention only when asked: drop every row older than the most
    // recent `retention` by `seq`, mirroring the admin log's `trimCdcChanges`.
    // Omitted retention keeps the full trail (compliance default).
    await (typeof options.retention === "number" && options.retention > 0
        ? insertAndTrim(executor, insert, options.retention)
        : executor.run(insert.sql, insert.params));

    return { ...entry, detail, targetEmail };
};

/**
 * Read audit events, optionally filtered by `actorId` / `event` and paged past
 * `sinceSeq`, up to `limit` (clamped to [1, 10000]). Parses each row's `detail`
 * JSON back into an object. Creates the table first so reads on a never-audited
 * database return `[]` instead of throwing.
 *
 * Ordering follows the cursor: **without** `sinceSeq` the page is newest-first
 * (`seq DESC`) — the feed the studio's Security panel renders. **With**
 * `sinceSeq` it is oldest-first (`seq ASC`), because a lower bound is a forward
 * walk: a descending page above the bound would hand back the newest rows and
 * leave everything between the cursor and them unreachable once the caller
 * advanced past it.
 *
 * `limit` is NaN-safe: a non-finite/non-number value (e.g. a caller passing
 * `Number.NaN`, or an upstream boundary that failed to reject one) falls back
 * to {@link DEFAULT_READ_LIMIT} rather than reaching `Math.min`/`Math.max`,
 * which both propagate `NaN` and would otherwise bind it as the SQL `LIMIT`
 * parameter. This is the library-level fix; `#readAudit` (`./auth-do`) also
 * rejects a non-numeric `limit` at the boundary with a 400 — this clamp is the
 * safety net for every OTHER caller of this function too.
 */
const readAuthAuditLog = async (executor: SqlExecutor, options: ReadAuthAuditOptions = {}): Promise<AuthAuditEntry[]> => {
    await ensureAuthAuditTable(executor);

    const limit = Number.isFinite(options.limit) ? Math.max(1, Math.min(options.limit as number, MAX_READ_LIMIT)) : DEFAULT_READ_LIMIT;
    const clauses: string[] = ["seq > ?"];
    const parameters: unknown[] = [options.sinceSeq ?? 0];
    // A `sinceSeq` cursor is a FORWARD walk, so the page it returns has to be the
    // rows just above the cursor — ascending. Combined with `DESC` the lower bound
    // returns the NEWEST rows instead, and advancing the cursor to the highest
    // `seq` seen skips every older row, silently, after one page. Without a cursor
    // the read stays newest-first, which is what the studio's panel renders.
    const direction = options.sinceSeq === undefined ? "DESC" : "ASC";

    if (options.actorId !== undefined) {
        clauses.push("actor_id = ?");
        parameters.push(options.actorId);
    }

    if (options.event !== undefined) {
        clauses.push("event = ?");
        parameters.push(options.event);
    }

    parameters.push(limit);

    const rows = await executor.all(
        `SELECT seq, ts, event, outcome, actor_id, actor_email, target_email, ip, user_agent, detail FROM "${AUTH_AUDIT_TABLE}" WHERE ${clauses.join(" AND ")} ORDER BY seq ${direction} LIMIT ?`,
        parameters,
    );

    return rows.map((row): AuthAuditEntry => {
        const base: AuthAuditEntry = {
            event: text(row["event"]) ?? "",
            outcome: row["outcome"] === "failure" ? "failure" : "success",
            seq: Number(row["seq"]),
            ts: Number(row["ts"]),
        };

        const optionalColumns = [
            ["actorId", "actor_id"],
            ["actorEmail", "actor_email"],
            ["targetEmail", "target_email"],
            ["ip", "ip"],
            ["userAgent", "user_agent"],
        ] as const;

        for (const [key, column] of optionalColumns) {
            const value = text(row[column]);

            if (value !== undefined) {
                base[key] = value;
            }
        }

        const detail = text(row["detail"]);

        if (detail !== undefined) {
            try {
                const parsed: unknown = JSON.parse(detail);

                // Keep only a plain object — `JSON.parse("42")` succeeds but is
                // not a `Record`; anything else leaves `detail` absent.
                if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
                    base.detail = parsed as Record<string, unknown>;
                }
            } catch {
                // A hand-written or truncated cell must not take down the whole
                // read; the entry stays, minus its detail payload.
            }
        }

        return base;
    });
};

/**
 * The auth/security audit read plane the runtime's `authAuditReader` option
 * accepts — a structurally-compatible `{ read }` object the worker calls behind
 * its admin gate to back the studio's "Security / audit" page
 * (`__lunora_admin__:getAuthAuditLog`).
 */
interface AuthAuditReader {
    read: (options: ReadAuthAuditOptions) => Promise<AuthAuditEntry[]>;
}

/**
 * Build the reader the runtime's `authAuditReader` option accepts, closing over
 * the auth D1 `executor` (`d1Executor(env.DB)`) so an admin caller reads the same
 * `__lunora_auth_audit__` table the hook writes. Filters/paging pass straight
 * through to {@link readAuthAuditLog} (which clamps `limit`).
 *
 * ```ts
 * export default createWorker({
 *     authAuditReader: createAuthAuditReader(d1Executor(env.DB)),
 *     // …
 * });
 * ```
 */
const createAuthAuditReader = (executor: SqlExecutor): AuthAuditReader => {
    return {
        read: (options) => readAuthAuditLog(executor, options),
    };
};

/**
 * The audit write plane the runtime's `authAuditWriter` option accepts. The worker's admin plane calls
 * better-auth's adapter directly, so its operations never pass through {@link appendAuthAuditEntry}'s
 * better-auth hook; the admin routes record them through this instead. An authenticated admin's refused or failed
 * mutation is recorded as a `failure` row with its error code, and the ids it named are stored as keyed digests,
 * since a revoke of a row that does not exist can name a pasted key. Revoking all of a user's sessions is recorded
 * even when there were none.
 */
interface AuthAuditWriter {
    write: (entry: AppendAuthAuditEntry) => Promise<void>;
}

/**
 * Build the writer the runtime's `authAuditWriter` option accepts, closing over the auth D1 `executor`
 * so admin-plane rows land in the same `__lunora_auth_audit__` table the hook writes, with the same
 * `detail` redaction. Pass the auth instance and, when its `hooks.after` is the audit hook (directly or
 * through `withAuthAudit`), each row also goes through that hook's `retention`, `redactDetail` and
 * `onRecord`, so a SIEM tap sees the admin plane as well as sign-ins. A failure row's ids are digested under the
 * instance's `secret`, as the hook digests them; without an instance they are dropped.
 */
const createAuthAuditWriter = (
    executor: SqlExecutor,
    auth?: {
        $context?: Promise<{ internalAdapter: object; secret: string }>;
        options: { hooks?: { after?: unknown; before?: unknown }; secret?: string };
    } | null,
): AuthAuditWriter => {
    const after = auth?.options.hooks?.after;
    const before = auth?.options.hooks?.before;
    const config = typeof after === "function" ? auditHookConfigOf(after) : undefined;
    // Resolved once: the secret better-auth resolved (`options.secret`, else `secrets` or the env), and the instance a
    // hand-wrapped audit hook records its settings under.
    const resolveInstance = async (): Promise<{ hashKey: string | undefined; key: object | undefined }> => {
        const context = await auth?.$context;

        return { hashKey: context?.secret ?? auth?.options.secret, key: context?.internalAdapter };
    };
    let instance: ReturnType<typeof resolveInstance> | undefined;

    // The audit before hook marks an instance that installed the trail; beside it, an after hook the registry cannot
    // read was set over the audit hook or wrapped around it by hand, and admin rows would miss its retention and
    // onRecord export. Without it the app never installed the trail, and its own after hook is no concern.
    if (typeof after === "function" && config === undefined && typeof before === "function" && isAuditBeforeHook(before)) {
        // eslint-disable-next-line no-console -- no injected logger at this layer (workerd/Node both capture console)
        console.warn(
            "@lunora/auth: the auth instance's hooks.after is not the audit hook withAuthAudit or authAuditHook installed. If it replaced the audit hook, admin-plane audit rows never get its retention and onRecord export; if it wraps it, they get them only once an auth request has run it in this isolate. Wrap the auth options with withAuthAudit(options, { executor, ... }), which runs your own hooks.after and then records the row, or pass your wrapper to registerAuthAuditHook(wrapper, config)",
        );
    }

    return {
        write: async (entry) => {
            instance ??= resolveInstance();

            // An auth instance that failed to set up must not cost the admin row: store it with the secret the options
            // carry and no settings lookup, and let the next write try again.
            const { hashKey, key } = await instance.catch(() => {
                instance = undefined;

                return { hashKey: auth?.options.secret, key: undefined };
            });
            // appendAuthAuditEntry keeps a direct caller's failure ids when it has no key; this writer's ids come from
            // admin request bodies, so without a key there is nothing safe to store.
            const scoped =
                entry.outcome === "failure" && hashKey === undefined && entry.detail !== undefined
                    ? { ...entry, detail: Object.fromEntries(Object.entries(entry.detail).filter(([name]) => !IDENTIFIER_DETAIL_KEYS.has(name))) }
                    : entry;
            // A hand-wrapped audit hook is unreadable from the instance, but once it has run it left its settings
            // under the instance.
            const settings = config ?? (key === undefined ? undefined : auditRunConfigOf(key));
            const persisted = await appendAuthAuditEntry(executor, scoped, { hashKey, redactDetail: settings?.redactDetail, retention: settings?.retention });

            try {
                await settings?.onRecord?.(persisted);
            } catch (error) {
                // The row is stored; a failing export tap must not report the write as failed, as in the hook.
                // eslint-disable-next-line no-console -- no injected logger at this layer (workerd/Node both capture console)
                console.error("@lunora/auth: audit onRecord failed for an admin-plane row", error);
            }
        },
    };
};

export { appendAuthAuditEntry, AUTH_AUDIT_TABLE, createAuthAuditReader, createAuthAuditWriter, ensureAuthAuditTable, readAuthAuditLog };
export type {
    AppendAuthAuditEntry,
    AppendAuthAuditOptions,
    AuthAuditEntry,
    AuthAuditEvent,
    AuthAuditOutcome,
    AuthAuditReader,
    AuthAuditWriter,
    ReadAuthAuditOptions,
};
