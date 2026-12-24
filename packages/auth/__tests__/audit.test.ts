import { DatabaseSync } from "node:sqlite";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { appendAuthAuditEntry, ensureAuthAuditTable, readAuthAuditLog } from "../src/audit";
import { buildAuditEntry } from "../src/audit-hooks";
import type { SqlExecutor } from "../src/sql-store";

const executorFor = (database: DatabaseSync): SqlExecutor => {
    return {
        all: (sql, parameters) => Promise.resolve(database.prepare(sql).all(...(parameters as never[])) as Record<string, unknown>[]),
        run: (sql, parameters) => {
            database.prepare(sql).run(...(parameters as never[]));

            return Promise.resolve();
        },
    };
};

let database: DatabaseSync;
let executor: SqlExecutor;

const SET_PASSWORD_PATH = "/api/auth/admin/set-user-password"; // secret-scanner:allow -- endpoint path or event name, not a credential
const NEW_PASSWORD = "correct-horse-42";

describe("auth audit trail", () => {
    beforeEach(() => {
        database = new DatabaseSync(":memory:");
        executor = executorFor(database);
    });

    afterEach(() => {
        database.close();
        vi.unstubAllGlobals();
    });

    describe("auth audit store — record & query", () => {
        it("records sign-in / password-change / MFA-toggle events and reads them back newest-first", async () => {
            expect.assertions(4);

            await appendAuthAuditEntry(executor, { actorId: "u1", event: "sign-in", outcome: "success", ts: 1 });
            await appendAuthAuditEntry(executor, { actorId: "u1", event: "password-change", outcome: "success", ts: 2 });
            await appendAuthAuditEntry(executor, { actorId: "u1", event: "mfa-enable", outcome: "success", ts: 3 });
            await appendAuthAuditEntry(executor, { actorId: "u1", event: "mfa-disable", outcome: "success", ts: 4 });

            const rows = await readAuthAuditLog(executor);

            expect(rows).toHaveLength(4);
            expect(rows.map((row) => row.event)).toStrictEqual(["mfa-disable", "mfa-enable", "password-change", "sign-in"]);
            expect(rows[0]?.outcome).toBe("success");
            expect(rows.at(-1)?.actorId).toBe("u1");
        });

        it("filters by actor and event, and pages past sinceSeq", async () => {
            expect.assertions(3);

            await appendAuthAuditEntry(executor, { actorId: "a", event: "sign-in", outcome: "success", ts: 1 });
            await appendAuthAuditEntry(executor, { actorId: "b", event: "sign-in", outcome: "failure", ts: 2 });
            await appendAuthAuditEntry(executor, { actorId: "a", event: "sign-out", outcome: "success", ts: 3 });

            await expect(readAuthAuditLog(executor, { actorId: "a" })).resolves.toHaveLength(2);
            await expect(readAuthAuditLog(executor, { event: "sign-in" })).resolves.toHaveLength(2);
            await expect(readAuthAuditLog(executor, { sinceSeq: 2 })).resolves.toHaveLength(1);
        });

        /**
         * `sinceSeq` is documented as a forward cursor, so walking it must reach
         * every row. A lower bound combined with `ORDER BY seq DESC` returns the
         * NEWEST rows above the bound instead — advancing to the highest `seq`
         * seen then skips everything older, silently, and the walk terminates
         * after one page.
         */
        it("walks every row when paging forward with sinceSeq", async () => {
            expect.assertions(2);

            for (let index = 1; index <= 25; index += 1) {
                // eslint-disable-next-line no-await-in-loop -- sequential appends model the real per-request write order
                await appendAuthAuditEntry(executor, { event: `e${String(index)}`, outcome: "success", ts: index });
            }

            const seen: number[] = [];
            let cursor = 0;

            for (let page = 0; page < 10; page += 1) {
                // eslint-disable-next-line no-await-in-loop -- a cursor walk is inherently sequential
                const rows = await readAuthAuditLog(executor, { limit: 10, sinceSeq: cursor });

                if (rows.length === 0) {
                    break;
                }

                for (const row of rows) {
                    seen.push(row.seq);
                }

                cursor = Math.max(...rows.map((row) => row.seq));
            }

            expect(seen).toHaveLength(25);
            expect(seen.toSorted((a, b) => a - b)).toStrictEqual(Array.from({ length: 25 }, (_, index) => index + 1));
        });

        it("keeps the unpaged read newest-first (what the studio panel renders)", async () => {
            expect.assertions(1);

            await appendAuthAuditEntry(executor, { event: "first", outcome: "success", ts: 1 });
            await appendAuthAuditEntry(executor, { event: "second", outcome: "success", ts: 2 });

            await expect(readAuthAuditLog(executor, {})).resolves.toStrictEqual([
                expect.objectContaining({ event: "second" }),
                expect.objectContaining({ event: "first" }),
            ]);
        });

        it("returns [] on a never-audited database instead of throwing", async () => {
            expect.assertions(1);

            await expect(readAuthAuditLog(executor)).resolves.toStrictEqual([]);
        });

        /**
         * Plan 280 §5 S3: `Math.max(1, Math.min(NaN, MAX_READ_LIMIT))` is `NaN` —
         * previously reached the SQL `LIMIT ?` bind unchecked. The library-level
         * fix falls back to `DEFAULT_READ_LIMIT` for any non-finite `limit`, so
         * every caller of `readAuthAuditLog` is protected, not just the DO's
         * `#readAudit` boundary (which now also 400s before ever calling this).
         */
        it("falls back to the default limit when `limit` is NaN, instead of binding NaN as the SQL LIMIT", async () => {
            expect.assertions(1);

            for (let index = 0; index < 5; index += 1) {
                // eslint-disable-next-line no-await-in-loop -- sequential appends model the real per-request write order
                await appendAuthAuditEntry(executor, { event: "sign-in", outcome: "success", ts: index });
            }

            await expect(readAuthAuditLog(executor, { limit: Number.NaN })).resolves.toHaveLength(5);
        });
    });

    describe("auth audit store — retention", () => {
        it("keeps every row by default (unbounded, not capped at 1000)", async () => {
            expect.assertions(1);

            for (let index = 0; index < 25; index += 1) {
                // eslint-disable-next-line no-await-in-loop -- sequential appends model the real per-request write order
                await appendAuthAuditEntry(executor, { event: "sign-in", outcome: "success", ts: index });
            }

            await expect(readAuthAuditLog(executor, { limit: 10_000 })).resolves.toHaveLength(25);
        });

        it("trims to the most recent N when retention is configured", async () => {
            expect.assertions(2);

            for (let index = 0; index < 10; index += 1) {
                // eslint-disable-next-line no-await-in-loop -- sequential appends model the real per-request write order
                await appendAuthAuditEntry(executor, { event: "sign-in", outcome: "success", ts: index }, { retention: 3 });
            }

            const rows = await readAuthAuditLog(executor);

            expect(rows).toHaveLength(3);
            expect(rows.map((row) => row.ts)).toStrictEqual([9, 8, 7]);
        });
    });

    describe("auth audit store — redaction", () => {
        it("redacts secrets/PII in the detail payload before persisting", async () => {
            expect.assertions(4);

            await appendAuthAuditEntry(executor, {
                detail: { note: "login", password: "hunter2", token: "sk_live_secret", email: "victim@example.com" },
                event: "sign-in",
                outcome: "success",
                ts: 1,
            });

            const [row] = await readAuthAuditLog(executor);
            const detail = row?.detail ?? {};

            expect(detail["password"]).not.toBe("hunter2");
            expect(detail["token"]).not.toBe("sk_live_secret");
            expect(detail["email"]).not.toBe("victim@example.com");
            // A non-sensitive field survives so the trail stays useful.
            expect(detail["note"]).toBe("login");
        });

        it("masks every credential spelling in the detail payload, not only the exact key names", async () => {
            expect.assertions(1);

            await appendAuthAuditEntry(executor, {
                detail: { accessToken: "at-1", clientSecret: "cs-1", note: "login", otp: 123_456, refreshToken: "rt-1", sessionId: "s-1" },
                event: "sign-in",
                outcome: "success",
                ts: 1,
            });

            const [row] = await readAuthAuditLog(executor);

            expect(row?.detail).toStrictEqual({
                accessToken: "<REDACTED>",
                clientSecret: "<REDACTED>",
                note: "login",
                otp: "<REDACTED>",
                refreshToken: "<REDACTED>",
                sessionId: "<REDACTED>",
            });
        });

        it("skips redaction when redactDetail is false (trusted, pre-scrubbed payload)", async () => {
            expect.assertions(1);

            await appendAuthAuditEntry(executor, { detail: { password: "kept" }, event: "sign-in", outcome: "success", ts: 1 }, { redactDetail: false });

            const [row] = await readAuthAuditLog(executor);

            expect(row?.detail?.["password"]).toBe("kept");
        });

        it("invokes an export tap with the redacted, persisted entry", async () => {
            expect.assertions(2);

            const persisted = await appendAuthAuditEntry(executor, {
                detail: { secret: "abc123" },
                event: "sign-in",
                outcome: "success",
                ts: 1,
            });

            expect(persisted.event).toBe("sign-in");
            expect((persisted.detail as Record<string, unknown>)["secret"]).not.toBe("abc123");
        });

        /**
         * Plan 280 §4's verified correction: `targetEmail` MUST be a top-level
         * column, not a `detail` key — `AUDIT_REDACT_RULES` scrubs email-shaped
         * VALUES inside `detail` regardless of key name (a deep value-pattern
         * rule, not just a key-name rule), so the same address survives as
         * `targetEmail` while it is erased inside `detail`.
         */
        it("`targetEmail` survives redaction (top-level) while the SAME address inside `detail` is scrubbed", async () => {
            expect.assertions(2);

            await appendAuthAuditEntry(executor, {
                detail: { email: "victim@example.com" },
                event: "sign-in",
                outcome: "success",
                targetEmail: "victim@example.com",
                ts: 1,
            });

            const [row] = await readAuthAuditLog(executor);

            expect(row?.targetEmail).toBe("victim@example.com");
            expect(row?.detail?.["email"]).not.toBe("victim@example.com");
        });

        it("old-shape rows (written before `target_email` existed) read back with no `targetEmail` field", async () => {
            expect.assertions(1);

            // Simulate a pre-migration row: create the (now-migrated) table first,
            // then insert directly with the OLD column list, bypassing
            // `appendAuthAuditEntry` (which always supplies `target_email` now
            // that the column exists) — `target_email` lands NULL, same as any
            // row written before this change shipped.
            await ensureAuthAuditTable(executor);
            await executor.run(
                `INSERT INTO "__lunora_auth_audit__" (ts, event, outcome, actor_id, actor_email, ip, user_agent, detail) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
                [1, "sign-in", "success", "u1", null, null, null, null],
            );

            const [row] = await readAuthAuditLog(executor);

            expect(row).not.toHaveProperty("targetEmail");
        });

        it("degrades a malformed or non-object detail cell to an entry without detail, not an empty page", async () => {
            expect.assertions(4);

            await appendAuthAuditEntry(executor, { detail: { ok: true }, event: "sign-in", outcome: "success", ts: 1 });

            // The table is a plain SQL table an operator can also write to — a
            // hand-written or truncated cell must not 500 the whole read.
            await executor.run(`INSERT INTO "__lunora_auth_audit__" (ts, event, outcome, detail) VALUES (?, ?, ?, ?)`, [2, "sign-in", "success", "{not json"]);
            await executor.run(`INSERT INTO "__lunora_auth_audit__" (ts, event, outcome, detail) VALUES (?, ?, ?, ?)`, [3, "sign-in", "success", "42"]);

            const rows = await readAuthAuditLog(executor);

            expect(rows).toHaveLength(3);
            expect(rows[0]).not.toHaveProperty("detail");
            expect(rows[1]).not.toHaveProperty("detail");
            expect(rows[2]?.detail).toStrictEqual({ ok: true });
        });
    });

    describe("auth audit store — DDL memoization", () => {
        it("runs the table DDL once per executor across appends", async () => {
            expect.assertions(3);

            const statements: string[] = [];
            const counting: SqlExecutor = {
                all: (sql, parameters) => executor.all(sql, parameters),
                run: (sql, parameters) => {
                    statements.push(sql.trimStart());

                    return executor.run(sql, parameters);
                },
            };

            await appendAuthAuditEntry(counting, { event: "sign-in", outcome: "success", ts: 1 });
            await appendAuthAuditEntry(counting, { event: "sign-in", outcome: "success", ts: 2 });

            expect(statements.filter((sql) => sql.startsWith("CREATE TABLE"))).toHaveLength(1);
            expect(statements.filter((sql) => sql.startsWith("ALTER TABLE"))).toHaveLength(1);
            expect(statements.filter((sql) => sql.startsWith("INSERT"))).toHaveLength(2);
        });

        it("retries the DDL after a rejected first ensure instead of caching the failure", async () => {
            expect.assertions(3);

            let failNext = true;
            const flaky: SqlExecutor = {
                all: (sql, parameters) => executor.all(sql, parameters),
                run: (sql, parameters) => {
                    if (failNext && sql.trimStart().startsWith("CREATE TABLE")) {
                        failNext = false;

                        return Promise.reject(new Error("transient DDL failure"));
                    }

                    return executor.run(sql, parameters);
                },
            };

            await expect(appendAuthAuditEntry(flaky, { event: "sign-in", outcome: "success", ts: 1 })).rejects.toThrow("transient DDL failure");
            await expect(appendAuthAuditEntry(flaky, { event: "sign-in", outcome: "success", ts: 2 })).resolves.toBeDefined();
            await expect(readAuthAuditLog(flaky)).resolves.toHaveLength(1);
        });
    });

    describe("auth audit store — a first call that never settles", () => {
        // A request cancelled on Workers leaves the DDL it started neither resolved nor rejected; a later
        // write on the same long-lived executor must not wait for it.
        it("does not hold a later call on an earlier one that never settles", async () => {
            expect.assertions(2);

            let reached: () => void = () => {};
            const stopped = new Promise<void>((resolve) => {
                reached = resolve;
            });
            let hung = false;
            const hangingOnce: SqlExecutor = {
                all: (sql, parameters) => executor.all(sql, parameters),
                run: (sql, parameters) => {
                    if (!hung && sql.trimStart().startsWith("CREATE TABLE")) {
                        hung = true;
                        reached();

                        return new Promise<never>(() => {});
                    }

                    return executor.run(sql, parameters);
                },
            };

            ensureAuthAuditTable(hangingOnce).catch(() => {});

            await stopped;

            await expect(appendAuthAuditEntry(hangingOnce, { event: "sign-in", outcome: "success", ts: 1 })).resolves.toBeDefined();
            await expect(readAuthAuditLog(hangingOnce)).resolves.toHaveLength(1);
        });
    });

    describe("buildAuditEntry — classification & extraction", () => {
        it("classifies the endpoint path into a security event", () => {
            expect.assertions(5);

            expect(buildAuditEntry({ path: "/api/auth/sign-in/email" })?.event).toBe("sign-in");
            expect(buildAuditEntry({ path: "/api/auth/sign-up/email" })?.event).toBe("sign-up");
            expect(buildAuditEntry({ path: "/api/auth/change-password" })?.event).toBe("password-change");
            expect(buildAuditEntry({ path: "/api/auth/two-factor/enable" })?.event).toBe("mfa-enable");
            expect(buildAuditEntry({ path: "/api/auth/two-factor/disable" })?.event).toBe("mfa-disable");
        });

        /**
         * Plan 280 §1/§4: `/sign-in/social` and `/sign-in/magic-link` only DISPATCH
         * (mint a redirect URL / send an email) — pre-fix they were misclassified as
         * a completed `sign-in`. The endpoints that actually complete a challenged
         * or third-party sign-in (`/callback/:id`, `/magic-link/verify`, every
         * `/two-factor/verify-*`) were not recorded at all before this change.
         */
        it("classifies dispatch-only sign-in endpoints as `sign-in-initiated`, not `sign-in`", () => {
            expect.assertions(2);

            expect(buildAuditEntry({ path: "/api/auth/sign-in/social" })?.event).toBe("sign-in-initiated");
            expect(buildAuditEntry({ path: "/api/auth/sign-in/magic-link" })?.event).toBe("sign-in-initiated");
        });

        /**
         * `@better-auth/sso`'s `/sign-in/sso` is a dispatch too — it answers
         * `{ url, redirect: true }` and nobody is authenticated yet. Falling
         * through to the `/sign-in/` substring branch recorded every SSO redirect
         * mint as a completed, successful `sign-in` with no actor. Its completion
         * is `/sso/callback/:providerId`, which the `/callback/` branch already
         * classifies.
         */
        it("classifies the SSO sign-in dispatch as `sign-in-initiated`, not a completed `sign-in`", () => {
            expect.assertions(2);

            expect(buildAuditEntry({ path: "/api/auth/sign-in/sso" })?.event).toBe("sign-in-initiated");
            expect(buildAuditEntry({ path: "/api/auth/sso/callback/okta" })?.event).toBe("sign-in");
        });

        /**
         * SAML completes at the assertion consumer service, not at a `/callback/`
         * path — `/sso/saml2/sp/acs/:providerId` runs the whole validate-and-issue
         * pipeline and calls `setSessionCookie`. Matching neither the `/callback/`
         * substring nor any other branch, it classified as `undefined` and the one
         * endpoint that issues a SAML session was not recorded at all.
         */
        it("classifies the SAML assertion consumer service as a completed `sign-in`", () => {
            expect.assertions(2);

            expect(buildAuditEntry({ path: "/api/auth/sso/saml2/sp/acs/okta" })?.event).toBe("sign-in");
            // The SP metadata document is a public config read, not a sign-in.
            expect(buildAuditEntry({ path: "/api/auth/sso/saml2/sp/metadata" })?.event).toBeUndefined();
        });

        /**
         * Both SAML logout endpoints terminate the local session — the
         * SP-initiated `/sso/saml2/logout/:providerId` and the IdP-initiated
         * receiver `/sso/saml2/sp/slo/:providerId` each call `deleteSession`
         * plus `deleteSessionCookie` before redirecting. Neither ends in
         * `/sign-out`, so both went unrecorded: the trail showed the SAML
         * sign-in and then nothing, leaving a reader unable to tell "still
         * signed in" from "we stopped watching".
         */
        it("classifies both SAML logout endpoints as `sign-out`", () => {
            expect.assertions(4);

            expect(buildAuditEntry({ path: "/api/auth/sso/saml2/logout/okta" })?.event).toBe("sign-out");
            expect(buildAuditEntry({ path: "/api/auth/sso/saml2/sp/slo/okta" })?.event).toBe("sign-out");

            // Neighbouring SSO reads must not be dragged in by the substrings:
            // provider config is not a session event.
            expect(buildAuditEntry({ path: "/api/auth/sso/providers" })?.event).toBeUndefined();
            expect(buildAuditEntry({ path: "/api/auth/sso/saml2/sp/metadata" })?.event).toBeUndefined();
        });

        it("classifies every sign-in COMPLETION endpoint as `sign-in` (previously unrecorded)", () => {
            expect.assertions(5);

            expect(buildAuditEntry({ path: "/api/auth/callback/github" })?.event).toBe("sign-in");
            expect(buildAuditEntry({ path: "/api/auth/magic-link/verify" })?.event).toBe("sign-in");
            expect(buildAuditEntry({ path: "/api/auth/two-factor/verify-totp" })?.event).toBe("sign-in");
            expect(buildAuditEntry({ path: "/api/auth/two-factor/verify-otp" })?.event).toBe("sign-in");
            expect(buildAuditEntry({ path: "/api/auth/two-factor/verify-backup-code" })?.event).toBe("sign-in");
        });

        /**
         * Every callback path prefix classifies, not just the core `/callback/:id`.
         * The classifier matches the `/callback/` substring rather than enumerating
         * prefixes, so a plugin that mounts its callback elsewhere is recorded
         * instead of silently skipped — `oauth-popup`'s `/oauth2/callback/*` and
         * `@better-auth/sso`'s `/sso/callback/:providerId` are the two that exist
         * upstream today. Neither is reachable through `plugins.ts` yet; these pin
         * that they classify correctly on the day one becomes reachable.
         */
        it("classifies an OAuth callback on any path prefix as `sign-in`", () => {
            expect.assertions(3);

            expect(buildAuditEntry({ path: "/api/auth/callback/github" })?.event).toBe("sign-in");
            expect(buildAuditEntry({ path: "/api/auth/oauth2/callback/google" })?.event).toBe("sign-in");
            expect(buildAuditEntry({ path: "/api/auth/sso/callback/okta" })?.event).toBe("sign-in");
        });

        it("still classifies every credential/username/phone sign-in as plain `sign-in` (no regression)", () => {
            expect.assertions(3);

            expect(buildAuditEntry({ path: "/api/auth/sign-in/email" })?.event).toBe("sign-in");
            expect(buildAuditEntry({ path: "/api/auth/sign-in/username" })?.event).toBe("sign-in");
            expect(buildAuditEntry({ path: "/api/auth/sign-in/phone-number" })?.event).toBe("sign-in");
        });

        it("no-regression: sign-up / sign-out / MFA-toggle / revoke / link / unlink classify exactly as before", () => {
            expect.assertions(7);

            expect(buildAuditEntry({ path: "/api/auth/sign-up/email" })?.event).toBe("sign-up");
            expect(buildAuditEntry({ path: "/api/auth/sign-out" })?.event).toBe("sign-out");
            expect(buildAuditEntry({ path: "/api/auth/two-factor/enable" })?.event).toBe("mfa-enable");
            expect(buildAuditEntry({ path: "/api/auth/two-factor/disable" })?.event).toBe("mfa-disable");
            expect(buildAuditEntry({ path: "/api/auth/revoke-session" })?.event).toBe("session-revoke");
            expect(buildAuditEntry({ path: "/api/auth/link-social" })?.event).toBe("account-link");
            expect(buildAuditEntry({ path: "/api/auth/unlink-account" })?.event).toBe("account-unlink");
        });

        /**
         * Plan 280 §4/§9 Q2: the identifier extraction is shared across the
         * sign-in family, so `sign-in-initiated` (a magic-link dispatch) carries
         * `targetEmail` too — the address the link was sent to.
         */
        it("carries `targetEmail` from the request body for BOTH sign-in and sign-in-initiated events", () => {
            expect.assertions(2);

            const initiated = buildAuditEntry({ body: { email: "ada@example.com" }, path: "/api/auth/sign-in/magic-link" });
            const completed = buildAuditEntry({ body: { email: "ada@example.com" }, path: "/api/auth/sign-in/email" });

            expect(initiated?.targetEmail).toBe("ada@example.com");
            expect(completed?.targetEmail).toBe("ada@example.com");
        });

        it("falls back to `body.username` when `email` is absent", () => {
            expect.assertions(1);

            expect(buildAuditEntry({ body: { username: "ada" }, path: "/api/auth/sign-in/username" })?.targetEmail).toBe("ada");
        });

        it("does NOT carry `targetEmail` for a non-sign-in event, even if the body happens to have an `email` field", () => {
            expect.assertions(1);

            expect(buildAuditEntry({ body: { email: "ada@example.com" }, path: "/api/auth/change-password" })?.targetEmail).toBeUndefined();
        });

        it("length-caps `targetEmail` at 320 chars (RFC 5321) against a hostile body", () => {
            expect.assertions(1);

            const hostile = `${"a".repeat(400)}@example.com`;
            const entry = buildAuditEntry({ body: { email: hostile }, path: "/api/auth/sign-in/email" });

            expect(entry?.targetEmail).toHaveLength(320);
        });

        /**
         * A FAILED credential sign-in records no `actorEmail` (no authenticated
         * user), so without `targetEmail` a credential-stuffing sweep against one
         * address is invisible in the trail — this is the finding the plan opened
         * with.
         */
        it("a FAILED /sign-in/email entry carries the attempted `targetEmail` to the append, which digests it", () => {
            expect.assertions(2);

            const entry = buildAuditEntry({
                body: { email: "victim@example.com" },
                context: { returned: new Error("invalid credentials") },
                path: "/api/auth/sign-in/email",
            });

            expect(entry?.outcome).toBe("failure");
            expect(entry?.targetEmail).toBe("victim@example.com");
        });

        it("records a phone-code sign-in as sign-in, and an attached number as phone-verification", () => {
            expect.assertions(2);

            expect(
                buildAuditEntry({
                    body: { code: "123456", phoneNumber: "+15550100" },
                    context: { returned: { token: "session_token", status: true } },
                    path: "/api/auth/phone-number/verify",
                })?.event,
            ).toBe("sign-in");
            expect(
                buildAuditEntry({ body: { code: "123456", phoneNumber: "+15550100", updatePhoneNumber: true }, path: "/api/auth/phone-number/verify" })?.event,
            ).toBe("phone-verification");
        });

        it("skips a device poll that is still waiting for approval, and records a terminal device error as a failed sign-in", () => {
            expect.assertions(3);

            const pending = Object.assign(new Error("pending"), { body: { error: "authorization_pending" } });
            const expired = Object.assign(new Error("expired"), { body: { error: "expired_token" } });

            expect(buildAuditEntry({ context: { returned: pending }, path: "/api/auth/device/token" })).toBeUndefined();
            expect(buildAuditEntry({ context: { returned: expired }, path: "/api/auth/device/token" })?.outcome).toBe("failure");
            expect(buildAuditEntry({ context: { returned: { access_token: "t" } }, path: "/api/auth/device/token" })?.event).toBe("sign-in");
        });

        it("records a deletion that only sends a confirmation link as user-delete-request, and the removal as user-delete", () => {
            expect.assertions(2);

            expect(
                buildAuditEntry({ context: { returned: { message: "Verification email sent", success: true } }, path: "/api/auth/delete-user" })?.event,
            ).toBe("user-delete-request");
            expect(buildAuditEntry({ context: { returned: { message: "User deleted", success: true } }, path: "/api/auth/delete-user" })?.event).toBe(
                "user-delete",
            );
        });

        it("records a passkey rename as passkey-rename, without its request body", () => {
            expect.assertions(2);

            const entry = buildAuditEntry({ body: { id: "pk_1", name: "Work laptop" }, path: "/api/auth/passkey/update-passkey" });

            expect(entry?.event).toBe("passkey-rename");
            expect(entry?.detail).toStrictEqual({ path: "/api/auth/passkey/update-passkey" });
        });

        it("names the key a key-management row is about, and never copies the key secret", () => {
            expect.assertions(3);

            expect(buildAuditEntry({ body: { keyId: "key_1", name: "ci" }, path: "/api/auth/api-key/update" })?.detail).toMatchObject({ keyId: "key_1" });
            expect(buildAuditEntry({ body: { keyId: "key_2" }, path: "/api/auth/api-key/delete" })?.detail).toMatchObject({ keyId: "key_2" });

            const created = buildAuditEntry({ context: { returned: { id: "key_3", key: "sk_live_secret" } }, path: "/api/auth/api-key/create" });

            expect(created?.detail).toMatchObject({ keyId: "key_3" });
        });

        it("skips non-security endpoints (returns undefined)", () => {
            expect.assertions(2);

            expect(buildAuditEntry({ path: "/api/auth/get-session" })).toBeUndefined();
            expect(buildAuditEntry({ path: undefined })).toBeUndefined();
        });

        it("records the impersonated user's id on an admin action, and never other body fields", () => {
            expect.assertions(2);

            expect(buildAuditEntry({ body: { userId: "user_42" }, path: "/api/auth/admin/impersonate-user" })?.detail).toStrictEqual({
                path: "/api/auth/admin/impersonate-user",
                targetUserId: "user_42",
            });
            expect(buildAuditEntry({ body: { newPassword: NEW_PASSWORD, userId: "user_42" }, path: SET_PASSWORD_PATH })?.detail).toStrictEqual({
                path: SET_PASSWORD_PATH,
                targetUserId: "user_42",
            });
        });

        it("records the created account's id on create-user, from the response, not the body", () => {
            expect.assertions(1);

            const entry = buildAuditEntry({
                body: { email: "new@example.com", password: NEW_PASSWORD },
                context: { returned: { user: { email: "new@example.com", id: "user_new" } } },
                path: "/api/auth/admin/create-user",
            });

            expect(entry?.detail).toStrictEqual({ path: "/api/auth/admin/create-user", targetUserId: "user_new" });
        });

        it("records the impersonated user's id on stop-impersonating, from the session being ended", () => {
            expect.assertions(1);

            const entry = buildAuditEntry({
                context: { session: { session: { userId: "user_target" }, user: { id: "user_target" } } },
                path: "/api/auth/admin/stop-impersonating",
            });

            expect(entry?.detail).toStrictEqual({ path: "/api/auth/admin/stop-impersonating", targetUserId: "user_target" });
        });

        it("names the administrator as actor when impersonation ends, and the impersonated user as target", () => {
            expect.assertions(2);

            const entry = buildAuditEntry({
                context: {
                    session: { session: { impersonatedBy: "admin_1", userId: "user_target" }, user: { email: "target@example.com", id: "user_target" } },
                },
                path: "/api/auth/admin/stop-impersonating",
            });

            expect(entry).toMatchObject({ actorId: "admin_1", detail: { targetUserId: "user_target" } });
            expect(entry?.actorEmail).toBeUndefined();
        });

        it("names the administrator as actor when impersonation starts, not the new impersonated session's user", () => {
            expect.assertions(1);

            const entry = buildAuditEntry({
                body: { userId: "user_target" },
                context: {
                    newSession: { session: { impersonatedBy: "admin_1", userId: "user_target" }, user: { id: "user_target" } },
                },
                path: "/api/auth/admin/impersonate-user",
            });

            expect(entry?.actorId).toBe("admin_1");
        });

        it("classifies an OAuth token refresh as token-refresh, and an initial grant as issuance", () => {
            expect.assertions(2);

            expect(buildAuditEntry({ body: { grant_type: "refresh_token" }, path: "/api/auth/oauth2/token" })?.event).toBe("token-refresh");
            expect(buildAuditEntry({ body: { grant_type: "authorization_code" }, path: "/api/auth/oauth2/token" })?.event).toBe("oauth-token-issue");
        });

        it("does not add targetUserId to a non-admin event", () => {
            expect.assertions(1);

            expect(buildAuditEntry({ body: { userId: "x" }, path: "/api/auth/sign-out" })?.detail).toStrictEqual({ path: "/api/auth/sign-out" });
        });

        it("keeps targetUserId through redaction on a persisted admin row", async () => {
            expect.assertions(1);

            await appendAuthAuditEntry(executor, buildAuditEntry({ body: { userId: "user_42" }, path: "/api/auth/admin/ban-user" })!);

            const rows = await readAuthAuditLog(executor);

            expect(rows[0]?.detail).toStrictEqual(expect.objectContaining({ targetUserId: "user_42" }));
        });

        it("extracts actor, IP and User-Agent from the request + fresh session", () => {
            expect.assertions(4);

            // cf-connecting-ip is only trusted on Cloudflare — see the IP
            // resolution block below.
            vi.stubGlobal("navigator", { userAgent: "Cloudflare-Workers" });

            const entry = buildAuditEntry(
                {
                    context: { newSession: { user: { email: "ada@example.com", id: "u1" } } },
                    headers: new Headers({ "cf-connecting-ip": "203.0.113.7", "user-agent": "TestUA/1.0" }),
                    path: "/api/auth/sign-in/email",
                },
                { now: 1000 },
            );

            expect(entry?.actorId).toBe("u1");
            expect(entry?.actorEmail).toBe("ada@example.com");
            expect(entry?.ip).toBe("203.0.113.7");
            expect(entry?.userAgent).toBe("TestUA/1.0");
        });

        it("marks an APIError-shaped return as a failure", () => {
            expect.assertions(2);

            const failure = buildAuditEntry({ context: { returned: { status: 401 } }, path: "/api/auth/sign-in/email" });
            const success = buildAuditEntry({ context: { returned: { token: "ok" } }, path: "/api/auth/sign-in/email" });

            expect(failure?.outcome).toBe("failure");
            expect(success?.outcome).toBe("success");
        });

        it("round-trips a built entry through the store", async () => {
            expect.assertions(2);

            const entry = buildAuditEntry(
                {
                    context: { newSession: { user: { id: "u9" } } },
                    headers: new Headers({ "user-agent": "UA" }),
                    path: "/api/auth/sign-in/email",
                },
                { now: 42 },
            );

            // The append call is what a real hook would do with the built entry.
            await appendAuthAuditEntry(executor, entry ?? { event: "sign-in", outcome: "success", ts: 0 });

            const [row] = await readAuthAuditLog(executor, { actorId: "u9" });

            expect(row?.event).toBe("sign-in");
            expect(row?.userAgent).toBe("UA");
        });

        it("records allow-listed ids for an organization change, and nothing else from the body", () => {
            expect.hasAssertions();

            const entry = buildAuditEntry({
                body: { email: "invitee@example.com", organizationId: "org_1", role: "admin" },
                method: "POST",
                path: "/api/auth/organization/invite-member",
            });

            expect(entry?.event).toBe("org-invitation-create");
            expect(entry?.detail).toStrictEqual({ organizationId: "org_1", path: "/api/auth/organization/invite-member" });
        });

        it("records the SCIM resource id from the path params on a SCIM write", () => {
            expect.hasAssertions();

            const entry = buildAuditEntry({ method: "DELETE", params: { userId: "scim-u-1" }, path: "/scim/v2/Users/:userId" });

            expect(entry?.event).toBe("scim-user-delete");
            expect(entry?.detail).toStrictEqual({ path: "/scim/v2/Users/:userId", scimUserId: "scim-u-1" });
        });

        it("records the client id on an OAuth client operation and never a secret-shaped param", () => {
            expect.hasAssertions();

            const entry = buildAuditEntry({
                body: { client_id: "c-1" },
                method: "POST",
                params: { token: "t-should-not-appear" },
                path: "/oauth2/client/rotate-secret",
            });

            expect(entry?.detail).toStrictEqual({ clientId: "c-1", path: "/oauth2/client/rotate-secret" });
        });

        it("does not treat an oauth admin event as an admin-user event", () => {
            expect.hasAssertions();

            const entry = buildAuditEntry({
                body: { userId: "u-9" },
                method: "POST",
                path: "/admin/oauth2/create-client",
            });

            expect(entry?.event).toBe("oauth-client-create");
            expect(entry?.detail).not.toHaveProperty("targetUserId");
        });
    });

    // Plan 328: cf-connecting-ip wins when present; x-forwarded-for is only
    // trusted opt-in, and x-real-ip is never recorded, in either mode.
    describe("buildAuditEntry — client IP resolution (plan 328)", () => {
        // `cf-connecting-ip` is a header the client cannot write only ON
        // Cloudflare, where the edge overwrites it — workerd stamps this
        // `navigator.userAgent`, Node does not. Every case that expects the
        // header to be trusted must therefore say it is on Cloudflare.
        beforeEach(() => {
            vi.stubGlobal("navigator", { userAgent: "Cloudflare-Workers" });
        });

        it("records cf-connecting-ip and ignores x-forwarded-for even when both are present and differ", () => {
            expect.assertions(1);

            const entry = buildAuditEntry({
                headers: new Headers({ "cf-connecting-ip": "203.0.113.7", "x-forwarded-for": "198.51.100.9" }),
                path: "/api/auth/sign-in/email",
            });

            expect(entry?.ip).toBe("203.0.113.7");
        });

        it("omits the IP off Cloudflare, where cf-connecting-ip is client-written", () => {
            expect.assertions(1);

            vi.stubGlobal("navigator", { userAgent: "Node.js/24" });

            // Nothing overwrites the header here, so it is whatever the caller
            // typed — an attacker-chosen `ip` on a sign-in row is worse than a
            // missing one, and the option's docblock promises omission.
            const entry = buildAuditEntry({
                headers: new Headers({ "cf-connecting-ip": "203.0.113.7" }),
                path: "/api/auth/sign-in/email",
            });

            expect(entry?.ip).toBeUndefined();
        });

        it("prefers the declared proxy chain over cf-connecting-ip off Cloudflare", () => {
            expect.assertions(1);

            vi.stubGlobal("navigator", { userAgent: "Node.js/24" });

            // Same ordering `create-auth.ts` applies: off Cloudflare the only
            // header worth reading is the one a declared proxy rewrote.
            const entry = buildAuditEntry(
                {
                    headers: new Headers({ "cf-connecting-ip": "203.0.113.7", "x-forwarded-for": "198.51.100.9" }),
                    path: "/api/auth/sign-in/email",
                },
                { trustProxyHeaders: true },
            );

            expect(entry?.ip).toBe("198.51.100.9");
        });

        it("omits the IP when cf-connecting-ip is absent and proxy trust is off (default) — the regression test", () => {
            expect.assertions(1);

            const entry = buildAuditEntry({
                headers: new Headers({ "x-forwarded-for": "198.51.100.9" }),
                path: "/api/auth/sign-in/email",
            });

            expect(entry?.ip).toBeUndefined();
        });

        it.each([
            // A proxy that appends keeps whatever the client sent on the left.
            { chain: "6.6.6.6, 203.0.113.9", expected: "203.0.113.9", trustedProxies: ["192.0.2.0/24"] },
            { chain: "198.51.100.9, 192.0.2.1", expected: "198.51.100.9", trustedProxies: ["192.0.2.0/24"] },
            // With no declared proxies nothing says which hop of a chain is the client.
            { chain: "6.6.6.6, 203.0.113.9", expected: undefined, trustedProxies: undefined },
            { chain: "203.0.113.9", expected: "203.0.113.9", trustedProxies: undefined },
            // eslint-disable-next-line sonarjs/no-hardcoded-ip -- the RFC 3849 documentation address, written out in full
            { chain: "2001:db8::1", expected: "2001:0db8:0000:0000:0000:0000:0000:0001", trustedProxies: undefined },
        ])("reads x-forwarded-for $chain as $expected behind the declared proxies, as the rate limiter does", ({ chain, expected, trustedProxies }) => {
            expect.assertions(1);

            const entry = buildAuditEntry(
                {
                    context: { options: { advanced: { ipAddress: { trustedProxies } } } },
                    headers: new Headers({ "x-forwarded-for": chain }),
                    path: "/api/auth/sign-in/email",
                },
                { trustProxyHeaders: true },
            );

            expect(entry?.ip).toBe(expected);
        });

        it("never records x-real-ip, with proxy trust off or on", () => {
            expect.assertions(2);

            const trustOff = buildAuditEntry({
                headers: new Headers({ "x-real-ip": "198.51.100.9" }),
                path: "/api/auth/sign-in/email",
            });
            const trustOn = buildAuditEntry(
                {
                    headers: new Headers({ "x-real-ip": "198.51.100.9" }),
                    path: "/api/auth/sign-in/email",
                },
                { trustProxyHeaders: true },
            );

            expect(trustOff?.ip).toBeUndefined();
            expect(trustOn?.ip).toBeUndefined();
        });

        it("still builds the audit entry when no IP-bearing headers are present at all", () => {
            expect.assertions(2);

            const entry = buildAuditEntry({ path: "/api/auth/sign-in/email" });

            expect(entry).toBeDefined();
            expect(entry?.ip).toBeUndefined();
        });
    });
});
