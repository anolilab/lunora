# Plan 695 — the consent server in `@lunora/privacy`: a c15t-compatible consent API on Lunora

**Baseline:** `d8b81f2f3` on `alpha` (2026-11-29)
**Status:** IN PROGRESS. WS 0 and A to E, and L are built; F to K are open.

## 0. Headline finding

Lunora can host the c15t 3.3.0 wire protocol itself, so the docs site's consent client talks to an
app-owned store instead of a third-party backend. The store becomes a Lunora table, so consent records
show in Studio and fall under `@lunora/privacy`'s export and erasure like any other table. That removes
the main blocker of reading consent from a hosted backend (no DELETE in the c15t API, so erasure could not reach its records).

The size is the contract, not the storage: c15t 3.3.0 adds identity tokens, consent receipts, vendor choice,
experiments and policy snapshots. v1 implements the cookie-banner path, the identity link and the read paths
the docs site uses, and nothing else.

## 1. Current state (audit)

Checked against this baseline and against the upstream sources at the tags named below.

- **No server exists.** `apps/docs/src/routes/__root.tsx:59-72` runs `@c15t/react` in `mode: "offline"`.
  Consent lives in the browser; no request leaves the page.
- **Client pin.** `pnpm-workspace.yaml:861` pins `@c15t/react` 2.3.0. Latest is `@c15t/react` 3.3.0 and
  `@c15t/core` 3.3.0 (2026-11-26). `@c15t/core` 3.3.0 depends on `@c15t/schema` 3.2.0 exactly.
- **Upstream backend.** `@c15t/backend` 3.3.0 is at tag `@c15t/backend@3.3.0`, commit
  `ed37d408935f75916141e6b8fe3742b3d791cf5f`. It is built on `effect` 4.0.0 with Node SQL drivers
  (`@effect/sql-pg`, `-mysql2`, `-sqlite-node`) and `hono` 4. It does not run on Workers as shipped.
- **Upstream wire routes (3.3.0).** `packages/backend/src/http/routes/`: `init.ts`, `subject.ts`, `consent.ts`,
  `session.ts`, `status.ts`, `script.ts`, `manifest.ts`, `legal-document.ts`, `experiment.ts`.
- **Upstream table set (3.3.0, `packages/backend/src/db/schema.ts`):** `subject`, `domain`, `consentPolicy`,
  `consentPurpose`, `runtimePolicyDecision`, `consent`, `auditLog`. Migrations 3, 4, 6 and 9 add to `consent`:
  `choice` (receipts), `vendorChoice`, `addtlConsent`, `experimentId`, `experimentArm`, `timeToDecisionMs`.
- **Client modes (3.3.0 core).** `hosted` calls `GET {backendURL}/init` and `POST|GET|PATCH {backendURL}/subjects[/:id]`
  (`packages/core/dist/transports/hosted*.js`). Overrides travel as request headers
  (`buildRequestContextSentHeaders`).
- **Base path (3.3.0 client).** `backendURL` may be an absolute URL or a root-relative path that starts with `/`;
  a bare relative string is rejected (`libs/request-context.js`, `canonicalizeBrowserBackendURL`). The client
  derives `${base}/init`, `${base}/subjects` and `${base}/subjects/:id`. `initURL` overrides only `/init`.
  `@c15t/react` 3.3.0 documents the same pattern: `ConsentProvider options={{ mode: hosted({ backendURL: '/api/c15t' }) }}`.
  So the client can reach the consent API under a sub-path of the site's own origin, away from the app's API routes.
- **Lunora seams that exist:**
    - HTTP: `httpRouter()` and `httpAction` (`packages/server/src/http.ts`); `ctx.runQuery`, `runMutation`,
      `runAction` are available inside `httpAction`. Mounted through `createWorker({ httpRouter })`
      (`packages/runtime/src/create-worker.ts`), as `examples/privacy/src/server/worker.ts` does for `/privacy/files`.
    - CORS: deny by default; allowlist via `security.cors.allowedOrigins` (`create-worker.ts`, the `security` option doc).
    - User tools: `functionTool` (`packages/agent/src/function-tool.ts`), `defineAgentTool`
      (`packages/agent/src/define-agent.ts`), MCP `ToolDefinition` (`packages/mcp/src/tools.ts`).
    - Studio: `packages/studio/src/features/privacy/privacy-requests-panel.tsx` reads through a
      `PrivacyRequestsSource`; `tab-gates.tsx` shows the tab only when the app declares the package. Its
      operator functions are `examples/privacy/lunora/admin.ts`, internal-only.
    - Privacy: `defineDataset` and `retain()` (`packages/privacy`; `examples/privacy` uses `retain` on `invoices`).
    - Generated OpenAPI: `codegen/src/openapi.ts` (the privacy example already loads `openApiSpec`).

## 2. Existing seams (do not reinvent)

- The c15t contract itself: `@c15t/schema` 3.2.0 exports the valibot schemas for every request and response.
  Use them as the contract rather than re-declaring shapes.
- `httpRouter` for routes; `defineTable` for storage; `defineDataset` for privacy; the Studio tab-gate and
  source pattern for visibility; `functionTool`/`defineAgentTool` for user tools.
- `packages/privacy` owns erasure and export. The consent package must not reimplement either.
- Plan 532 WS A (signed `/privacy/files` route) is reused for consent-record exports, not rebuilt.

## 3. The behavioural contract to preserve

The wire contract is what 3.3.0 clients send and expect, pinned by `@c15t/schema` 3.2.0. A contract test
validates every response against the schema and asserts each request shape the client sends.

The route paths below are relative to a base path the app chooses. The default is `/c15t` (D11).
The 3.3.0 client's requests were captured in `plans/695-fixtures/`. The default flows send only `GET /init`
and `POST /subjects`, with the 16-key body described there.

| Route                                                                                                                                                                   | Auth                                        | v1                           | Notes                                                                                                                                                                                                                                                                                            |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `GET /c15t/init`                                                                                                                                                        | none                                        | yes                          | `initOutputSchema`. Geo from headers, then the policy resolution.                                                                                                                                                                                                                                |
| `POST /c15t/subjects`                                                                                                                                                   | none (identity token optional)              | yes, `type: "cookie_banner"` | Append-only, stored with its audit entry in one transaction. A named policy must be the one the location gets (`POLICY_MISMATCH`). Models `opt-in`, `opt-out` and `none`; IAB is refused. Open to any caller (§8).                                                                               |
| `GET /c15t/subjects/:id`                                                                                                                                                | none                                        | yes                          | `getSubjectOutputSchema`. The subject ID is the only credential for consent state (§8). The link fields are returned only to the API key (§8).                                                                                                                                                   |
| `PATCH /c15t/subjects/:id`                                                                                                                                              | identity token and proof cookie, or API key | yes                          | Links `externalId`. A verified token names the user and the provider, and the body may name a provider only when the token names the same one. A repeat link to the same user and provider changes nothing; another user or provider is refused (409).                                           |
| `GET /c15t/subjects?externalId=`                                                                                                                                        | API key                                     | yes                          | `listSubjectsOutputSchema`.                                                                                                                                                                                                                                                                      |
| `GET /c15t/consents/check`                                                                                                                                              | API key                                     | yes                          | API-key only, as in 3.3.0.                                                                                                                                                                                                                                                                       |
| `GET /c15t/status`                                                                                                                                                      | none                                        | yes                          | `statusOutputSchema`.                                                                                                                                                                                                                                                                            |
| `POST /c15t/sessions`                                                                                                                                                   | server-to-server                            | no                           | Rejects browser origins, as upstream does. Out of v1.                                                                                                                                                                                                                                            |
| `GET /c15t/manifest`, `PUT /c15t/legal-documents/:type/current`, `GET /c15t/experiments/:id/summary`, the scripts `/c15t.js`, `/c15t.iab.js` and `/c15t.headless.js`    | —                                           | no                           | Out of v1. The paths are the 3.3.0 backend's (`http/routes/`).                                                                                                                                                                                                                                   |
| `POST /c15t/subjects` with a type other than `cookie_banner` (`privacy_policy`, `dpa`, `terms_and_conditions`, `marketing_communications`, `age_verification`, `other`) | —                                           | no                           | Refused with 400 `INPUT_VALIDATION_FAILED`. Out of v1.                                                                                                                                                                                                                                           |
| `POST /subjects` with `choice`, `metadata.experiment`, `metadata.timeToDecisionMs`                                                                                      | —                                           | accepted and stored          | `choice` is its own column. The experiment and timing fields stay inside `metadata` as sent; v1 has no columns for them. The banner schema also accepts `vendorChoice`, `addtlConsent` and `tcString`, which belong to the IAB model that v1 refuses; they are accepted and dropped, not stored. |

Behaviour that must hold:

- **Append-only.** A withdrawal is a new `consent` row with `purposeIds` empty. No consent row is updated or deleted
  through the API. The subject's link fields (`externalId`, `identityProvider`) are the one mutable part; each link writes
  an audit row that names the provider, not the user.
- **Deterministic ID.** `consentId` derives from subject, domain, policy and `givenAt`, so a retried POST
  returns the same record (upstream `consent-idempotency.ts`).
- **`givenAt` refusal.** A client clock more than 10 minutes ahead of the server is refused with 400 `INPUT_VALIDATION_FAILED`, as the c15t 3.3.0 backend does (`checkTimestamp`, `DECISION_CLOCK_TOLERANCE_SECONDS` = 600). The receipt is never adjusted. Decided 2026-12-01: a clamp would break retry idempotency, because the consent id hashes `givenAt`.
- **Lookup by link.** `consents/check` and `GET /subjects?externalId=` match only linked subjects.
- **One transaction per decision.** The record, its audit entry and any subject or domain it needs are written together.
  A retry that races the first attempt returns the stored record and writes nothing. A link and its audit entry are
  written together too, and a link that conflicts with the stored one writes nothing.
- **Latest decision.** `isValid` and `consents/check` judge the newest decision of each type by the server's receipt
  time (`recordedAt`), then consent ID ascending on a tie. A client's `givenAt` does not order decisions, so a withdrawal
  received last wins even when its clock lags (decided 2026-12-02).
- **Location from the edge.** The policy comes from `cf-ipcountry` and `cf-region-code`, which Cloudflare sets and
  overwrites. Client headers such as `x-c15t-country` are not read (D9).
- **GPC.** When the request sends `gpc: true`, the pack's `privacySignals.gpc.denyCategories` are stored as refused
  whatever the client sent. The default California and US state packs refuse `marketing` and `measurement`.
- **Error bodies** use `{ message, cause: { code } }`, the upstream shape the client parses.

## 4. Design decisions

**D1 — Target c15t 3.3.0, latest, for client, schema and wire.** Chosen by the owner. Alternative: stay on
2.3.0 to match the docs pin. Rejected: it is the older contract and would be replaced in the same year.

**D2 — Build a Lunora-native implementation of the wire contract, not a port of `@c15t/backend`.**
The upstream backend uses Effect and Node SQL drivers, so it does not run on `workerd`, and its storage is
not Lunora's. The contract is small enough to implement directly, and `@c15t/schema` keeps it honest.
_Spike S0 result (2026-11-29, scratch harness, not in the repo):_ `@c15t/backend` 3.3.0 bundles for `workerd`
(3.5 MB raw, 645 KB gzip) once its three optional Node SQL drivers are aliased to a stub. It does not run on D1:
`migrate()` fails with "transactions are not supported in D1", and subject save, legal-document and subject
linking all use `withTransaction`. A Durable Object SQLite adapter was not built, so that variant is untested. The spike ran in a scratch harness outside the repo, so it does not settle that variant.
On Node with `@effect/sql-sqlite-node` the backend runs end to end: `GET /c15t/init`, `GET /c15t/status`,
`POST /c15t/subjects` and `GET /c15t/subjects/:id` return 200 with the 3.3.0 shapes. The upstream backend is
therefore viable only as a separate Node service, outside Lunora's Worker and Studio. D2 rests on the D1 failure and
the Node run. The Durable Object SQLite variant was spiked on 2026-12-02 and runs for the routes it was tested on (§8).

**D3 — One package for the GDPR and legal parts: `@lunora/privacy`.** Owner decision (2026-11-30): no developer
should rebuild consent, export, erasure or retention on their own, so all of it ships in one package. The consent
module lives in `packages/privacy/src/consent*.ts`. It owns the tables, the routes under a configurable base path
(default `/c15t`, D11), the operator functions, the Studio source and the user-facing functions. It is reached as
`@lunora/privacy/consent`, and its `defineDataset` over the consent tables is part of the same package, but an app must
register it in its `definePrivacy({ datasets })` config, or its coverage check and erasure do not see the consent
tables (§8). This widens plan 468 §4.1, which scoped privacy to rights
only; that plan's owner must accept the widening. The earlier alternative (a separate `@lunora/consent` package) was
rejected for the same reason: the GDPR parts would split across two packages.

**D4 — Use `@c15t/schema` as a runtime dependency, pinned exactly.** It is the contract. Re-declaring the
valibot shapes would drift on the next release. Add the version to a `catalog:` entry, not a literal in
`package.json`. Exact-pin rather than a range, because the contract moves between minor versions.
_Alternative rejected:_ re-declare with `@lunora/values`. Lunora's `v.*` is not valibot, so the shapes would be
copied by hand.

**D5 — Withdrawal and erasure follow the same append-only record.** A withdrawal writes a new row. Erasure of a
subject goes through `@lunora/privacy`, which decides retention per dataset. This matches c15t's model and
GDPR Art. 7(3). _Alternative rejected:_ update the row in place. It destroys the proof of the earlier grant.

**D6 — Linking uses an HS256 identity token signed by the app's sign-in.** Claims as upstream
`identity-token.ts`: `iss` `c15t`, `aud` `c15t-identity`, `sub` = external ID, `idp`, `exp`. Signing key at least
32 bytes, from a Lunora secret. WebCrypto verifies it on `workerd`. `requireVerifiedLinks` defaults to `true`.
A link also needs the subject's proof (decided 2026-12-02): `POST /subjects` sets an HttpOnly `c15t_proof` cookie,
scoped to the route prefix, with `subjectId.secret` as its value. The subject stores a digest of the secret, and
`PATCH` refuses any caller without the matching cookie, unless the request carries the API key. The cookie is set only
for the subject a request creates. A visitor whose response is lost before the cookie arrives cannot link that subject.
_Alternative rejected:_ API-key-only linking. A browser cannot hold the key.

**D7 — Studio: a read-only "Consent" tab in v1.** It lists subjects, consent rows, purposes, policies and the
linked external IDs, and shows the `consents/check` result for a chosen ID. Writes (withdrawal, erasure) stay
in the privacy flows. The tab uses the privacy tab's pattern: a `ConsentSource`, an internal operator function,
and a tab gate on the app declaring the package. _Alternative rejected:_ a writable editor now. The operator
actions need the same legal review as erasure first.

**D8 — "Write your own tool" means a Lunora function, wrapped as an agent or MCP tool.** The consent module
exports typed queries and mutations (`subject`, `checkConsent`, `recordConsent`, `linkSubject`) that the
transports call. A user wraps them with `functionTool` or `defineAgentTool` for `@lunora/agent`, or exposes
them through `@lunora/mcp`. The HTTP routes are also in the generated OpenAPI spec. _Alternative rejected:_ a
separate client SDK for consent. It would be a second surface beside the functions.

**D9 — Geo from the edge's headers only.** The jurisdiction comes from `cf-ipcountry` and `cf-region-code`, which
Cloudflare sets and overwrites on every request. Upstream reads `x-c15t-country`, `x-c15t-region` and `x-c15t-gpc`
first, and any visitor can send those, so they are not read here. The `@c15t/schema` location helper reads them
first, so the server does not use it for location. Without the edge headers the jurisdiction is unknown, and the
policy falls back to the strict default pack. Behind another CDN the deployment must set an equivalent header in
its own code. This is a deliberate change from upstream.

**D10 — Store IP and user agent only as the policy's proof config allows.** Upstream writes them per
`proof.storeIp` and `proof.storeUserAgent`. The default here is off. Whether the proof needs them is a legal
question, so the default is recorded as LEGAL REVIEW (§10). Decided 2026-12-02: a record keeps the client address
(`cf-connecting-ip`) and user agent only when its matched pack's proof config asks for them. The `europe_opt_in` pack
asks for both, so its records keep both; the `world_none` pack asks for neither. The legal basis for storing either
field is still LEGAL REVIEW (§10), and the status route still returns no address. The pack's `proof.storeLanguage` gates the visitor's language the same way and is off by default.

**D11 — The consent API sits under a same-origin base path the app chooses; default `/c15t`.** The client never
needs the app's own API origin, because `backendURL` is a root-relative path (§1). Three ways to serve the path
to the docs site:

- **(a) Same-origin path on the docs host, bound to the consent Worker with a Cloudflare route** (for example
  `docs.example.com/c15t/*`). No CORS and first-party cookies. **Recommended for production.** The route binding
  is to verify in WS I.
- **(b) The consent routes on the same Lunora Worker as the app, under the prefix.** Simple in dev. The docs
  site must then share that origin.
- **(c) A separate host, `consent.example.com`.** Needs CORS with credentials and cross-site cookies. Rejected for v1.

The prefix is configurable. `/privacy` (the prefix suggested in review) is accepted by the client, but
`@lunora/privacy` already serves `/privacy/files` (`examples/privacy/lunora/http.ts`), so a consent API under it
blurs which package owns the route. Default stays `/c15t`; the owner decides (§9.7).
_Alternative rejected:_ a consent API on the app's own API prefix. It shares routing and error handling with
user code.

## 5. Workstreams

Sized S/M/L. Each lands independently and records its status inline here.

| WS  | Size | Work                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Blocked by         |
| --- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| 0   | S    | Done. Spike S0 (§4 D2: not on D1, runs on Node). Docs-client capture in `plans/695-fixtures/`: four flows, two routes, 16-key POST body, and the `consentCategories` finding.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | —                  |
| A   | M    | Done. Consent module in `@lunora/privacy` (`src/consent*.ts`): tables `subject`, `domain`, `record`, `audit` (prefixed `consent_`). Append-only write, deterministic ID, 7 unit tests, sabotage checked. Deviations: the `consent` table is named `record` to avoid `consent_consent`; the `policy` table was removed because no path wrote it. The packs are code (`consent-policy.ts`), and a record names its pack by id.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | 0                  |
| B   | M    | Done. `packages/privacy/src/consent-api.ts`: `createConsentApi` serves POST `/subjects` (cookie banner, opt-in model), GET `/subjects/:id` and GET `/status`, validated with `@c15t/schema` 3.2.0. Contract tests replay the 11 captured banner POSTs and check each response, plus retries, a withdrawal, validation and routing. A workerd test runs one POST. Not in B: `consents/check` (API key, WS C); `isValid` is "has any record" until WS E. The `givenAt` refusal (§3) is built. The handler echoes the request preferences as `appliedPreferences`, which matches all 12 captured responses; a policy that projects them differently is not captured. Sabotage: a POST that returns `givenAt` as a number fails 11 contract tests.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | A                  |
| C   | S    | Done. `packages/privacy/src/consent-identity.ts` verifies the D6 token (HS256 via WebCrypto; `iss` `c15t`, `aud` `c15t-identity`, `exp`, `sub`, optional `idp`; key at least 32 bytes). PATCH `/subjects/:id` links with a verified token or the API key, with `requireVerifiedLinks` on by default. Re-linking to another user is refused (409). `GET /subjects?externalId=` and `GET /consents/check` need `Authorization: Bearer <apiKey>`. `hasConsent` is true when the latest record of the type grants a category other than `necessary`. Tests: 8 verifier, 16 route, 1 workerd. Sabotage: accepting any signature fails the two forged-token tests.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | B                  |
| D   | M    | Done. `GET /c15t/init` in `packages/privacy/src/consent-api.ts`; the packs and location logic in `consent-policy.ts`. The default packs are `recommendedPolicyRules()` from `@c15t/schema` (EU, EEA and UK opt-in; Quebec opt-in; US opt-out states; a world default). `policyRules` replaces the old `latestPolicyId`: a record is the latest when its pack is one being served, and a POST that names no policy gets the pack its location gets (`POLICY_UNRESOLVED` when none applies). Matching, fingerprints and the body come from `@c15t/schema` 3.2.0 and the strings from `@c15t/translations` 3.2.2, the versions `@c15t/backend` 3.3.0 pins. Tests: the three captured init bodies (en-US, de-DE, fr-FR) deep-equal, fingerprints included; 13 tests cover resolution, locale fallback, the failed resolution of a rule set that needs IAB, geo-resolved POSTs and retired packs. Sabotage: removing `hosting` fails the three captured-body tests. Not in D: `policySnapshotToken` (needs a signing key) and its `POLICY_SNAPSHOT_*` errors, the policy-contract header and its `unsupported-contract` answer, `country` and `region` query overrides (D9 reads headers only), and IAB packs. Every locale of `@c15t/translations/all` costs about 643 KB minified, 113 KB gzipped, in the app's Worker bundle (measured with esbuild on 2026-12-01). Per-locale imports are the follow-up if the Worker size budget needs it.                                                                                                                                                                                                                                                                                                                                                                                                        | B                  |
| E   | S    | Done. `GET /subjects/:id` takes `?type=` and returns only those consents. `isValid` is true when the newest decision of every requested type is under a pack being served; with no type requested it is true, as the c15t backend answers it. Not done: `validUntil` is not on the 3.3.0 wire (`consentItemSchema` has no such field), and the backend's `isValid` ignores expiry, so v1 keeps no expiry. The `givenAt` refusal (§3) is built in WS E.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | B                  |
| F   | M    | Studio "Consent" tab (D7) and its operator functions.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | A, E               |
| G   | S    | User-tool surface (D8): exported functions, an example `functionTool` and MCP exposure, and the docs page.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | A, E               |
| H   | S    | `consent` dataset in `@lunora/privacy` over the consent tables. The app registers it in `definePrivacy` (D3), and the WS H test checks that the registration covers the consent rows. Retention decision recorded as LEGAL REVIEW (§10).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | A, legal answer    |
| I   | M    | Docs app: upgrade `@c15t/react` to 3.3.0, replace `ConsentManagerProvider` `mode: "offline"` with `ConsentProvider` and `hosted({ backendURL })` on the same-origin base path (D11), pass `consentCategories` (without it only "necessary" renders), and map `offlinePolicy` to a server policy pack.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | B, D, C            |
| J   | S    | Gates: api snapshot, `dist:check`, `lint:package-json`, `test:workerd`, sabotage checks (§7).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | all                |
| K   | S    | Plan 532: mark WS D–H superseded by this plan. Keep WS A, B, C, I as done.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | this plan accepted |
| L   | M    | Done. The write-path checks of the 3.3.0 backend (`consent-submission.js`) that WS B left out, in `consent-decision.ts`. (1) A pack with `scopeMode: "strict"` refuses a grant outside its scope with 400 `PURPOSE_NOT_ALLOWED` when the client sent a receipt for it or sent no receipts, drops a grant it never claimed a receipt for, and stores the filtered set as `appliedPreferences`; a `false` is always kept. (2) A `choice` receipt is checked per optional category: `confirmedAt` against the server clock (400 `INPUT_VALIDATION_FAILED`), agreement with the preference (400 `CHOICE_PREFERENCE_MISMATCH`), scope (400 `CHOICE_OUT_OF_SCOPE`, for every pack). The check runs before the Global Privacy Control override, so an honest receipt of a grant that GPC then withholds is accepted. (3) A named policy has to be the one the edge location gets now, with its current fingerprint: a mismatch or a policy without fingerprint (or the reverse) is 422 `STALE_POLICY` with `cause.reason` `decision-mismatch` or `incomplete-inputs`. This replaces the 400 `POLICY_MISMATCH` of WS B, because the 3.3.0 client treats a 422 `STALE_POLICY` as final, drops the queued save and reloads `/init`, and retries any other failure. Deviation from upstream: a POST that names neither policy nor fingerprint is decided by the location alone, where upstream's `hasAssertedInputs` refuses one that carries `country`, `region`, `language` or `gpc` without them. The captured client always sends the policy and the fingerprint, so no real request differs. Not built: receipts synthesised from preferences when a banner POST carries no `choice` (every 3.3.0 client request has one), the policy snapshot token, and the vendor-scope header. Sabotage: each of the three checks, disabled, fails its three tests. | B                  |

**Package and dependency changes:**

- No new package. The consent module is added to the existing `packages/privacy/` (D3), with the standard
  layout already there. Its subpath export is `./consent` in `packages/privacy/package.json`.
- Runtime: `@c15t/schema` (exact pin, catalog). It adds a runtime dependency to `@lunora/privacy`, so review its
  size in the bundle. Dev: `@c15t/translations`, `@c15t/react` 3.3.0 for the contract tests.
- `@lunora/privacy`'s peer and optional dependencies do not change. The consent routes need no sign-in package:
  the identity token (D6) is verified with WebCrypto.

## 6. Platform parity

This plan adds no `ctx.*` surface and no provider binding. It adds tables and `httpRouter` routes, which
inherit the host's support. Geo is read from request headers and `request.cf`, which are host-neutral when a
proxy sets `cf-ipcountry`. Before phase 2, check that `httpRouter` mounts on `node` and `celld`, and record the
result here:

| Feature                           | `cloudflare` | `node`      | `celld`     | Notes                                                                           |
| --------------------------------- | ------------ | ----------- | ----------- | ------------------------------------------------------------------------------- |
| `httpRouter` routes under `/c15t` | native       | to verify   | to verify   | Mounted through `createWorker`; the `node` and `celld` hosts must mount it too. |
| Consent tables                    | native       | native      | native      | Ordinary `defineTable`.                                                         |
| Geo from `request.cf`             | native       | unsupported | unsupported | Header fallback still works behind a proxy that sets `cf-ipcountry`.            |

If `httpRouter` is unsupported on a target, the consent server is unavailable there and codegen should say so
(`platform_unsupported_feature`). It must not fail silently.

## 7. Phasing & ordering

| Phase | Work       | Gate                                                                                                                                                                |
| ----- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0     | WS 0       | Done: request fixtures in `plans/695-fixtures/` for the default hosted flows, and the S0 result in §4 D2.                                                           |
| 1     | WS A, B    | `pnpm run test:workerd` green. Sabotage: make the write path update in place, and the append-only test fails.                                                       |
| 2     | WS C, D, E | Every response parses with the `@c15t/schema` 3.2.0 schema in a contract test. A forged identity token is refused (sabotage: accept any signature, the test fails). |
| 3     | WS F, G    | Studio renders the tab from the example app's data. The example `functionTool` returns the same result as the function.                                             |
| 4     | WS I       | Docs app builds, and in a browser the banner appears, a choice is stored, and the row shows in Studio.                                                              |
| 5     | WS H       | Erasure test on the example: the consent rows are erased or retained as the recorded decision says. Blocked until the legal answer.                                 |
| 6     | J, K       | `api:check`, `dist:check`, `lint:package-json` green.                                                                                                               |

## 8. Risks & STOP conditions

- **STOP** if the 3.3.0 docs client needs a route not listed in §3 for a default configuration. Re-scope the
  route list before building; do not guess the shape.
- **STOP** if S0 shows `@c15t/backend` runs on `workerd` with a Lunora-compatible store. Re-plan WS B and C around it.
  S0 (2026-11-29): not triggered for D1, which fails on transactions. The Node route works but is not Lunora-hosted.
  Durable Object SQLite variant (spike S0b, 2026-12-02, scratch harness outside the repo): the backend runs on `wrangler dev`
  with a DO SQLite adapter that maps transactions onto `storage.transaction`. Migrations 1 to 9 apply, and `/init`,
  `/status`, `POST /subjects`, `GET /subjects/:id` and a PATCH link return 200 with the 3.3.0 shapes. Not tested: concurrent
  load, an interrupted transaction, and `/script`. The D1 STOP stays triggered; the DO variant is viable pending those tests.
- **STOP** if the docs origin cannot send credentialed requests to the Worker under `security.cors`. Fix the
  origin model first; do not widen CORS to `*`.
- **STOP** if the retention answer (§10) is not in before phase 5. Erasure then ships with a visible
  "retained, basis pending" state, not a silent skip.
- **Risk:** c15t moves its contract again. Mitigate with the exact pin of `@c15t/schema` and the contract
  test; a version bump is a deliberate change with its own fixtures.
- **Risk:** scope creep into IAB TCF, experiments and policy snapshots. Mitigate: §3 marks them out of v1, and
  the store accepts those fields without interpreting them.
- **Risk:** `/init` runs on every page load. Mitigate: cache the policy per jurisdiction and language.
  Perf watch: the `/init` p95 under `wrangler dev` load, recorded in the phase 2 PR.
- **Open decision: fast device clocks.** A decision whose clock runs more than 10 minutes ahead is refused, so the
  choice is not stored and the banner returns. Upstream does the same, and the owner chose refusal on 2026-12-01
  (§3). Revisit if support reports it.
- **Subject reads (decided 2026-12-02).** `GET /subjects/:id` returns consent state to anyone holding the subject ID,
  and returns `externalId` and `identityProvider` only to the API key. The client's `GET` sends no identity token, so
  a browser cannot prove a link on it, and the client merges the server record into its own subject, so the browser
  keeps the link it has. `POST /subjects` refuses an ID shorter than `sub_` plus 17 base58 characters. The client's
  generator puts 96 random bits in each ID, and the floor only rejects guessable IDs; it cannot verify randomness.
  The identity token is not accepted on `GET`: it would need a header the c15t 3.3.0 client does not send.
- **Unauthenticated writes and reads, by design.** The docs client has no credential, so `POST /subjects` and the
  subject read take none. The POST's `domain` is the client's claim and is not checked against `Origin`. The handler
  refuses a body over 64 KiB with 413 before parsing it. It has no per-IP or per-subject rate limit; the app's edge
  owns that, and a deployment that does not set one can be flooded with append-only rows.
- **Claiming another visitor's subject (decided 2026-12-02: cookie-bound).** A link needs the browser that holds the
  subject's proof cookie (D6), so a signed-in user who learns an unlinked subject ID cannot attach it. The cookie is
  not sent to other sites (SameSite=Lax, same-origin route). Still open: `POST /subjects` on an existing subject needs
  no cookie, so anyone who knows a subject ID can still append decisions to it. That is the unauthenticated-write risk
  below, and it is not closed by this decision.
- **Backdated grants (decided 2026-12-02: order by receipt time).** The latest decision is the newest by the server's
  receipt time (§3). A client's `givenAt` is recorded as sent and does not order decisions. A grant with a far-future
  `givenAt` no longer masks a later withdrawal either, so the `givenAt` refusal in §3 is now about the clock check only.
- **Jurisdiction from Cloudflare's headers only (D9).** Behind another CDN, the policy falls back to the strict default
  until the deployment sets the equivalent header.
- **Consent dataset registration (D3).** Erasure and export see the consent tables only if the app registers the
  dataset. Forgetting it leaves consent rows out of erasure, so WS H tests the registration.
- **Risk:** IP and user agent in consent rows widen the personal data held. Mitigate: D10's default off, plus LEGAL REVIEW.

## 9. Open questions (answer during execution)

1. Does the 3.3.0 docs client call any route outside §3 under the default `hosted` config? **Answered (WS 0):
   no.** The default flows use `GET /init` and `POST /subjects` only. Identity, IAB and experiment flows are not
   yet captured.
2. Does `httpRouter` mount on `node` and `celld`? (§6.)
3. Who issues the identity token: `@lunora/auth`'s session, or the app? **Answered (WS C): the app signs it.** The package only verifies, so the signing key stays with the app's sign-in.
4. Which policy packs does the docs site need on day one? The current `offlinePolicy` is "opt-in everywhere".
5. Does Studio's privacy tab show consent rows, or only requests? (Affects F.)
6. Which user tools ship as examples: a `functionTool` only, or also MCP?
7. Base path (D11): **decided 2026-11-30: `/c15t`**, served by option (a), a Cloudflare route to the consent
   Worker. `/privacy/*` already belongs to `@lunora/privacy`. The route binding is still to verify in WS I.

## 10. Items needing legal (LR) review

- **LEGAL REVIEW:** retention of consent records after an erasure request (Art. 7(1), Art. 17(3)(b)/(e)).
  Blocks WS H.
- **LEGAL REVIEW:** storing IP address and user agent in consent rows (Art. 5(1)(c), data minimisation). D10 default off.
- **LEGAL REVIEW:** whether a consent-check result counts as personal data the export must list (Art. 15).
