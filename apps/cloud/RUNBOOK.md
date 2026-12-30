# Lunora Cloud — ops runbook: from merged code to a live cell

The code for the control plane, push-to-deploy and customer boxes (plan 458,
G2–G18) is in the repo. Nothing runs until the steps below are done, and none
of them can be done from a pull request: they create resources in a Cloudflare
account, secrets in GitHub, and a signing key that only a maintainer may hold.

Do them in order, once per cell. "Staging" names are shown; for production,
drop the `-staging` suffix and use `--env production`. Each step says how to
check it worked. The detail behind each step lives in [`README.md`](./README.md)
§ Deploy; this file is the order to do them in.

## 0. Prerequisites

- A Cloudflare account per cell, with **Workers Paid** (which Containers need),
  **Workers for Platforms** and **R2** enabled. Staging and production are two
  accounts: `vars.CLOUDFLARE_ACCOUNT_ID` in `wrangler.jsonc` names each cell's.
- For production, the zone the dispatcher routes (`lunora.run` in
  `dispatcher.wrangler.jsonc`) on that account. Staging has no zone: its control
  plane is `https://lunora-cloud-staging.lunora-staging.workers.dev`, and no tenant
  hostname reaches it until a zone is added to the staging account.
- `wrangler` logged in to that account (`npx wrangler whoami`).
- Admin on `anolilab/lunora` (to create GitHub Environments and an App).
- Docker with `buildx` on the machine that runs the first deploy: `wrangler
deploy` builds both container images (build box, provision box) locally.

## 1. Cloudflare resources

`pnpm --filter @lunora/cloud run bootstrap:cell staging --dry-run` lists what is
missing or not enabled yet, and without `--dry-run` it creates everything below
except the pipeline. By hand:

```bash
cd apps/cloud
export CLOUDFLARE_ACCOUNT_ID=…   # the cell's account
npx wrangler d1 create lunora-cloud-staging
npx wrangler r2 bucket create lunora-cloud-telemetry-staging
npx wrangler r2 bucket create lunora-cloud-releases-staging
npx wrangler r2 bucket create lunora-cloud-tenant-backups-staging
npx wrangler r2 bucket create lunora-cloud-backups-staging
npx wrangler pipelines setup # name the pipeline lunora_cloud_telemetry_staging
npx wrangler dispatch-namespace create lunora-staging
```

The setup names the stream after the pipeline (`lunora_cloud_telemetry_staging_stream`).
Set `pipelines[].stream` to that stream's id (`npx wrangler pipelines streams list`):
the binding does not take its name. Paste the D1 id, the account id and the control-plane URL over the
`<replace-with-…>` placeholders in `wrangler.jsonc`, `dispatcher.wrangler.jsonc`
and `tail.wrangler.jsonc` (staging blocks only). The D1 id goes in twice in
`wrangler.jsonc`: as the `DB` binding's `database_id` and as
`vars.CONTROL_PLANE_DATABASE_ID`, which the control-plane backup sweep exports
into `lunora-cloud-backups-staging` ([docs/RESTORE.md](./docs/RESTORE.md)).

**Check:** `pnpm --filter @lunora/cloud run deploy:check staging` lists no
placeholder for the cell.

Bootstrap the Alchemy state store once, so two first deploys cannot race to
create it ([`containers/provision/README.md`](./containers/provision/README.md)):

```bash
CI=true CLOUDFLARE_ACCOUNT_ID=… CLOUDFLARE_API_TOKEN=… \
  npx alchemy@2.0.0-beta.79 provider cloudflare bootstrap
```

Keep the store's URL (`https://alchemy-state-store.<subdomain>.workers.dev`) and
its bearer token: a cell that converges into customers' own accounts
(`cloudflare-workers`) needs both as Worker secrets (`LUNORA_STATE_STORE_URL`,
`LUNORA_STATE_STORE_TOKEN`, step 4), so that state stays here and never lands in
a customer's account.

The token lives in the account's Secrets Store, whose values the API never
returns. Bootstrap caches both values on the machine that ran it, in
`~/.alchemy/credentials/default/cloudflare-state-store.json`
(`{ "url", "authToken", "accountId" }`) — read them from there, set the two
secrets, then delete the file:

```bash
jq -r .url ~/.alchemy/credentials/default/cloudflare-state-store.json   # LUNORA_STATE_STORE_URL
jq -r .authToken ~/.alchemy/credentials/default/cloudflare-state-store.json | \
  npx wrangler secret put LUNORA_STATE_STORE_TOKEN --env staging
```

**Check:** `curl -H "Authorization: Bearer <token>" <url>/state/stacks` answers a
JSON array (`["CloudflareStateStore", …]`).

## 2. API tokens (Cloudflare dashboard — cannot be scripted from here)

Two tokens, both scoped to this account:

| Token                            | Where it goes                                                            | Permissions                                                                                                                                                                                                                                                                                  |
| -------------------------------- | ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **CI deploy token**              | GitHub Environment `cloud-staging` → secret `CLOUDFLARE_API_TOKEN`       | Workers Scripts:Edit, Workers KV:Edit, D1:Edit, R2:Edit, Queues:Edit, Workers for Platforms:Edit, Account Analytics:Read, Zone → Workers Routes:Edit (routed zone)                                                                                                                           |
| **Cell token** (provision + DNS) | Worker secret `CLOUDFLARE_API_TOKEN` on `lunora-cloud` (`--env staging`) | the provision box's set (Workers Scripts incl. WfP, D1, R2, KV, Queues, Secrets Store, Workers subdomain read) **plus Account Analytics:Read** (usage metering, below) **plus Zone → DNS:Edit on the box zone** (step 6) **and Zone → SSL and Certificates:Edit on the SaaS zone** (step 6a) |

Also set `CLOUDFLARE_ACCOUNT_ID` on the GitHub Environment.

The cell token's **Account Analytics:Read** is what the hourly usage readback
needs: the dispatcher's request counts (Analytics SQL API) and the D1 and
Durable Object row counts (GraphQL Analytics API) that the spend cap prices.
Without it, the sweep logs `[usage] cloudflare-wfp scope <cell>: storage
metering unavailable: …` (or `request metering …`) every hour, records it in
`usageSourceStatus`, and the Usage tab tells every organization that storage
is not counted toward its spend cap. D1 rows also need the D1 permission the
token already holds (to list databases), and Durable Object rows may need
Workers Scripts read (to list namespaces).

**Check:** `wrangler tail lunora-cloud --env staging` across the top of an
hour shows no `metering unavailable` line, and `SELECT * FROM
usageSourceStatus WHERE unavailableReason IS NOT NULL OR failingSince IS NOT
NULL` on the control-plane D1 is empty.

The same table is the operator's view of what the readback could not bill:
`lastError`/`failingSince` for a source whose reads keep failing (a 429, a 5xx,
a result at the 10,000-row limit), `gapNote` for a span older than Cloudflare
keeps that was skipped, and `unattributedQuantity` for volume read for
resources no deployment matches — the platform's own Workers are already
excluded, so a steady non-zero value there (also logged hourly as `[usage]
cloudflare-wfp <cell>#durableObjects: N read for resources no deployment
matches`) means tenant usage is going unbilled: typically Durable Object
namespaces of the dispatch namespace that the namespace list does not report,
or a script name two environments share in one account. A one-off value can
also be a window that spanned an alias passing from one organization to
another, which is not billed to either; after a read that failed for a while,
that is the whole catch-up window.

Tokens an organization pastes for its own account (the `cloudflare-workers`
target, Cloudflare accounts tab) are not operator tokens and never go here.
Their permissions are `CLOUDFLARE_TOKEN_PERMISSIONS` in
`src/provision-contract.ts`: Workers Scripts:Edit (required); D1, Workers KV,
R2 and Queues:Edit as the app's bindings need them; Account Analytics:Read for
the usage chart; Billing:Read for the Cloudflare costs tab. The costs tab has
no token of its own any more — it reads a connected account that holds
Billing:Read.

**Check:** `curl -H "Authorization: Bearer <token>" https://api.cloudflare.com/client/v4/user/tokens/verify`
answers `"status": "active"` for each.

## 3. GitHub App (browser — cannot be scripted from here)

Register an App on the `anolilab` org (Settings → Developer settings → GitHub
Apps → New):

- **Webhook URL:** `https://<staging control-plane origin>/v1/github/webhook`;
  **secret:** a random value, also stored as Worker secret
  `GITHUB_WEBHOOK_SECRET`.
- **Repository permissions:** Contents: Read (source tarballs and push diffs),
  Commit statuses: Read & write (build / release status), Metadata: Read.
- **Setup URL:** `https://<staging control-plane origin>/v1/github/setup`, with
  "Redirect on update" left off. An installation is bound to an organization only
  when GitHub returns the browser here carrying the signed state that
  `/v1/github/install` issued, so this URL must match exactly.
- **Subscribe to events:** Push, Pull request.
- Generate a private key. Store the App id as `GITHUB_APP_ID` and the PEM as
  `GITHUB_APP_PRIVATE_KEY` (Worker secrets, `--env staging`). Store the App's
  URL slug (the last part of `github.com/apps/<slug>`) as `GITHUB_APP_SLUG`.
- Generate `GITHUB_SETUP_STATE_SECRET` (`openssl rand -hex 32`) as a Worker
  secret. Without it, no installation can be bound to an organization.

Fork pull requests are built but never deployed (plan 458 Thermos fix), so the
App can be installed on public repositories.

**Check:** install the App on a test repo, push to its default branch, and see a
`builds` row plus a commit status within a minute.

## 4. Worker secrets

Two sources, and the list says which one each secret comes from.

**Set in the GitHub Environment** (`cloud-staging`, `cloud-production`). The deploy
writes each Worker's secrets from there with `wrangler deploy --secrets-file`, so
nothing is typed into a shell. `bootstrap:cell <cell>` generates the first group
and lists the second:

- Generated by the bootstrap: `AUTH_SECRET`, `SECRET_ENCRYPTION_KEY`,
  `LUNORA_ADMIN_TOKEN`, `LUNORA_TAIL_SECRET`, `LUNORA_LINEAGE_SECRET`,
  `CLOUD_GITHUB_WEBHOOK_SECRET`, `CLOUD_GITHUB_SETUP_STATE_SECRET`.
- Provided by you, with `gh secret set <NAME> --env cloud-<cell>`:
  `CLOUDFLARE_API_TOKEN` (the CI deploy token, on the environment),
  `CELL_CLOUDFLARE_API_TOKEN` (the runtime token the control plane uses),
  `CREEM_API_KEY`, `CREEM_WEBHOOK_SECRET`, `CLOUD_GITHUB_APP_ID`,
  `CLOUD_GITHUB_APP_PRIVATE_KEY`, `CLOUD_GITHUB_APP_SLUG`.

GitHub does not allow a secret name starting with `GITHUB_`, so the GitHub-side
names carry a `CLOUD_` prefix. The Worker still gets the `GITHUB_*` name.

Which Worker gets which value:

- `lunora-cloud`: `AUTH_SECRET`, `SECRET_ENCRYPTION_KEY`, `LUNORA_ADMIN_TOKEN`,
  `LUNORA_TAIL_SECRET`, `GITHUB_WEBHOOK_SECRET`, `GITHUB_SETUP_STATE_SECRET`,
  `CREEM_API_KEY`, `CREEM_WEBHOOK_SECRET`, `GITHUB_APP_ID`,
  `GITHUB_APP_PRIVATE_KEY`, `GITHUB_APP_SLUG`, and `CLOUDFLARE_API_TOKEN` (the
  runtime token).
- `lunora-dispatcher`: `CONTROL_PLANE_TOKEN` (the value of `LUNORA_ADMIN_TOKEN`)
  and `LUNORA_LINEAGE_SECRET`. Without the first, the per-plan runtime limits are
  not applied.
- Outbound Worker: `LUNORA_LINEAGE_SECRET`, the same value as the dispatcher's.
- `lunora-log-tail`: `LUNORA_TAIL_SECRET`, the same value as the control plane.

**Still set with `wrangler secret put <NAME> --env <cell>`**, because the workflow
does not forward them yet: `LUNORA_STATE_STORE_URL` and `LUNORA_STATE_STORE_TOKEN`
(step 1, for `cloudflare-workers`), the four `BACKUP_OFFSITE_*` values,
`R2_SQL_TOKEN`, `RESEND_API_KEY`, `POSTHOG_PROJECT_TOKEN`, the social sign-in pairs,
and the other optional values in [`.dev.vars.example`](./.dev.vars.example), which
documents the symptom of leaving each one unset. Run the command against the Worker
the value belongs to.

`--secrets-file` is additive. Cloudflare keeps any secret the file does not name,
so a value set by hand survives every deploy. Only `wrangler secret delete`
removes one.

## 5. First deploy and smoke

Run the `deploy-cloud` workflow (`workflow_dispatch`, target `staging`), or push
to `alpha`. Set `CLOUD_HEALTH_URL` as a variable on the `cloud-staging`
environment so every deploy is probed.

**Check:**

1. Sign in with the seeded invitation (registration is invite-only — README §
   Auth).
2. `POST /v1/cells` with the admin token registers the cell; create an org and a
   project.
3. `lunora cloud deploy` from a sample app goes `live`, then a push through the
   GitHub App does the same with no CLI involved.

## 6. Box zone (customer servers)

Pick a zone on the account for box hostnames, e.g. `boxes.lunora.run` as a
subdomain of `lunora.run`. Then:

- Worker var `LUNORA_BOX_DOMAIN` = that name (defaults to `boxes.lunora.run`).
- Worker secret or var `LUNORA_BOX_ZONE_ID` = the zone's id.
- Confirm the cell token has Zone → DNS:Edit on it (step 2).

It is deliberately **not** a `<replace-with-…>` placeholder: without it, boxes
still enrol, with `dnsError` set and no hostnames, so a cell without boxes is not
blocked from deploying.

**Check:** after a box enrols, `<slug>.<domain>` and `*.<slug>.<domain>` resolve
to its address; the hourly box sweep logs no orphan deletions.

## 6a. Custom-domain certificates (Cloudflare for SaaS)

Custom domains on `cloudflare-wfp` get their certificates as Cloudflare-for-SaaS
custom hostnames on the zone tenants are served under (`LUNORA_APP_DOMAIN`,
e.g. `lunora.run` — customers CNAME their hostnames to it). Once per cell:

- Enable **SSL for SaaS** on that zone and set its **fallback origin** to a
  proxied hostname in it that the dispatcher Worker's route covers (e.g.
  `fallback.lunora.run`), so a custom hostname's traffic reaches the
  dispatcher, which routes it by hostname (`domains.routeForHostname`).
- Worker var or secret `LUNORA_SAAS_ZONE_ID` = that zone's id.
- Give the cell token **Zone → SSL and Certificates:Edit** on it (step 2): the
  control plane creates a custom hostname when a domain verifies, reads its
  certificate status hourly, and deletes it when the domain is removed.

Unset, verified domains record that no certificate could be requested
(`certificateStatus: "unconfigured"`) and a cell still deploys.

**Check:** verify a test domain in the studio's Domains tab; its row shows
"certificate pending", then "certificate active" within the hour, and
`https://<that hostname>` serves the project.

## 6b. Edge-block suspension (optional)

A suspended organization (spend cap, dunning, overage, support) is refused by
the dispatcher with a 503, but that 503 is itself a billed Workers-for-Platforms
request. The hourly edge-block sweep moves the stop in front of the Worker
(`src/targets/cloudflare-wfp/edge-block.ts`). A cell runs in one of three
modes (`src/domains/edge-block-mode.ts`), and the Domains tab says which:

- **`dispatcher` (the default): nothing to set up.** With neither setting
  below, the edge block does nothing and the dispatcher's 503 is the block.
  Nothing about a customer's domains changes. Every request to a suspended
  tenant is still billed.
- **`delete-hostnames`: opt in with `LUNORA_EDGE_BLOCK_DELETE_HOSTNAMES=1`**
  (needs the SaaS zone, step 6a). A suspended org's custom hostnames are
  deleted and recreated when it recovers. Cloudflare has no API to deactivate
  a custom hostname, so deletion is the only edge stop without a WAF list.
  **The trade-off:** this turns a billing suspension into a destructive change
  to the customer's domains. Recovery re-issues every certificate (HTTP DV, a
  few minutes while the CNAME is in place). If the customer moved their CNAME
  while suspended, or the re-create fails, the domain stays broken until the
  restore succeeds (retried hourly, shown on the domain). Turn it on only where
  the requests a 503 costs outweigh that risk. Platform hostnames
  (`{alias}.lunora.run`) keep the 503. Turning the setting off later stops new
  deletions; domains it already blocked are still restored on recovery.
- **`list`: the Enterprise suspended-hostnames list.** This covers platform
  hostnames too, and certificates stay as they are. Once per cell:
    1. Account → Manage Account → Configurations → Lists: create a list of type
       **Hostname**, e.g. `lunora_suspended`. Nothing else may write to it: the
       sweep removes every item it did not put there.
    2. On the zone of `LUNORA_APP_DOMAIN`, add a WAF custom rule
       `http.host in $lunora_suspended` → **Block**, with a custom JSON response
       (status 503, e.g. `{"error":"this deployment is suspended — see your billing page"}`).
    3. Worker var `LUNORA_SUSPENDED_HOSTS_LIST_ID` = the list's id, and give the
       cell token **Account → Account Filter Lists:Edit**.

Every block and restore writes an audit entry on the organization
(`domain.edge_block` / `domain.edge_unblock`, or `organization.edge_block` /
`organization.edge_unblock` for the list). A failed step never changes the
suspension. It is retried every hour and logged as `[edge-block]` in Workers
Logs. A failed custom-hostname step is also recorded on the domain row
(`edgeBlockError`), which the Domains tab shows.

The list takes precedence when both are set, and needs no deletion.

**Check:** the Domains tab's note names the mode. In `list` or
`delete-hostnames` mode, suspend a test org with a verified custom domain
(support: `suspendedAt` set). Within the hour `https://<that domain>` fails at
the edge. In `delete-hostnames` mode the domain also reads "blocked:
suspended". Lift the suspension and, within the hour, the domain serves again
(in `delete-hostnames` mode, with a fresh certificate).

## 6c. Emergency stop (halt and resume)

A suspension blocks new requests but does not stop code already running in a
tenant. A Durable Object alarm that re-arms itself keeps billing. A halt
converges the tenant onto a stub that keeps all data, parks alarms an hour at a
time and runs none of the tenant's code (README § Emergency stop). Nothing to
set up: the every-minute halt sweep runs wherever `RELEASES` is bound.

**Which classes are kept.** Every converge onto a Cloudflare tenant records the
Durable Object classes it puts on the alias's Worker
(`aliasOwnership.workerClasses`, and `pendingClasses` for one whose outcome is
unknown). The stub binds exactly those, and a resume is refused onto any
release that does not bind every one. Deployment rows and retained bundles do
not decide this, so no edit to a deployment row can make a halt or a resume
drop a class. An alias deployed before the record falls back to its live
release and every newer release that may have reached the Worker, until its
next converge records it. One case stays unknown there: a newer release that
failed before verifying, whose bundle was already pruned. Its classes are
skipped. If such an alias is halted, ask the customer whether that release
added a Durable Object class before you resume it.

**Halt an organization (support).** For a runaway tenant, an abuse case, or a
customer asking for it:

```bash
curl -X POST "https://$CONTROL_PLANE/v1/halts" \
  -H "authorization: Bearer $LUNORA_ADMIN_TOKEN" -H "content-type: application/json" \
  -d '{"organizationId":"<org id>","action":"halt"}'
```

The answer names the aliases asked to halt and those it cannot reach (box
projects; stop those on the machine). Each alias converges within a minute or
two. The org's Usage tab shows each one's state, and the audit log records
`halt.requested`, then `halt.halted` per alias. A support halt holds the whole
organization (`organizations.supportHaltedAt`), so a deploy of an alias that has
no live release yet is refused too. No owner or admin can lift it, and no
suspension change touches it. Only support's resume does.

**Resume.** The same call with `"action":"resume"`. It is refused while a
`spend-cap` or `overage` suspension still halts the org with
`haltOnSuspension` on, because the sweep would halt it again on the next tick.
Lift the suspension first, or have the owner turn the setting off. Each alias
converges back onto its live release (`halt.resumed` in the audit log), with
crons, queue consumers and secrets as on a deploy. Durable Object alarms that
were parked run the tenant's code again within the hour.

**Resume onto a chosen release.** Add `"deploymentId":"<release id>"` to a
resume to converge that release's alias onto it instead of its live release. It
must be a live or retained (superseded) release of the organization. The same
class check applies: it is refused unless the release binds every class that
may be on the Worker. On success it becomes the alias's live release, as after a
rollback.

**Failures.** A converge that fails keeps its row and its error (`lastError`,
shown on the card as "Retrying: …"). It is retried with backoff (1, 2, 4, …
minutes, at most an hour). It is logged as `[halt]` in Workers Logs every time,
and audit-logged (`halt.halt_failed` / `halt.resume_failed`) and alerted over
the org's `deploy` rules once per run of failures. A failure never touches the
suspension. Causes, by message:

- `resuming onto release … would delete the data of class(es) …, which may be on
the Worker`: the release you resume onto does not bind a class the Worker may
  run. That is typically a newer release whose converge failed after it may
  have uploaded the script (its health check failed and its revert failed too,
  or the job died mid-way). The alias stays halted. Resume it onto a release
  that binds every named class with `deploymentId` (usually that newer
  release). Once it runs again, fix forward with a deploy. Never edit
  `aliasOwnership.workerClasses` or `pendingClasses` by hand to get past this:
  they are the only record of which classes hold data.
- `release … is no longer retained, so the classes its Worker runs are unknown`:
  only for an alias deployed before the class record. A release that reached
  that Worker is pruned. Support can still stop the tenant at its source: ask
  the customer which release runs and resume onto it, or wait for the
  customer's next converge to record the Worker.
- `alias … has no ownership row`: the alias was released while a converge ran.
  It retries, then forgets the halt once the alias has no live release.
- `the job carries no token` or a Cloudflare 401/403 on `cloudflare-workers`:
  the customer's connected token is revoked or lacks Workers Scripts: Edit. It
  retries until they reconnect the account.
- A provision-box 409 (`SERVICE_UNAVAILABLE`): another job for the alias was
  running. This is not a failure: no attempt or alert is recorded, and the next
  try is a minute out.

**Check:** halt a test org with one `cloudflare-wfp` project that has a Durable
Object with a pending alarm. Within two minutes `https://<alias>.<app domain>/`
answers `503 {"error":"project halted: support"}`, and its object's alarm is an
hour out. Deploy to it: refused with "project halted — resume it first". Resume.
The app serves again, and its data is intact.

## 7. `hostd` release signing key

Exact steps in [`../hostd/README.md`](../hostd/README.md) § Releases & signing:

1. `openssl genpkey -algorithm ed25519 -out hostd-release.pem` on a trusted
   machine.
2. `cargo run --release --bin hostd-release -- public-key hostd-release.pem` (in
   `apps/hostd`) prints the public key entry; commit it to
   `HOSTD_TRUSTED_RELEASE_KEYS` and delete the placeholder (a pull request —
   the control plane refuses every release until this lands).
3. Create GitHub Environment `hostd-release` **with a required reviewer**; store
   the whole PEM as secret `HOSTD_RELEASE_SIGNING_KEY`.
4. Keep an offline backup; delete the local copy.
5. Set the Worker var `LUNORA_OPERATOR_ORGANIZATION_IDS` on `lunora-cloud` to
   the comma-separated ids of the organizations whose boxes you run yourself.
   A rollout canaries one of their boxes first and halts entirely if it fails.
   Unset, no box gates the whole run: each organization's failures halt only
   that organization.

**Check:** run `hostd-release.yml` (`workflow_dispatch`); it builds, signs and
publishes `hostd-v<version>`. Then `POST /v1/hostd/releases` (admin token) with
the release's `manifest.json` is accepted.

## 8. Not covered here

- The `lunora-hostd` daemon that runs on a customer box (plan 458 W4/W8) is
  built on its own branch; until it ships, no box can enrol, whatever is set up
  above.
- Production: repeat 1–7 with production names and the `cloud-production`
  environment (give it a required reviewer, and limit its deployment refs to the
  `cloud-v*` tag pattern). Limit `cloud-staging`'s deployment branches to `alpha`:
  the workflow's own ref check is only a backstop, as a branch runs its own copy.
