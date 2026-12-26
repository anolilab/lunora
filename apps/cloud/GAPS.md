# Lunora Cloud — open gaps

Checked against the code on 2026-12-26. Only open items are listed; for shipped work and how it was
designed, see `git log -p -- apps/cloud/GAPS.md`. Code comments cite the IDs used here (A1, C2, …),
and the [key](#section-ids) at the end names all of them.

## Needs code

- **C3 — Buying credit packs.** `applyCreditPurchase` (`src/billing/creem-credits.ts`) has no caller:
  the billing webhook delegates wholly to `ctx.payments.handleWebhook`. It needs a Creem event seam
  and live credit-pack product ids. Until then accounts are funded out of band.
- **C2 — Suspension notices.** A spend-cap suspension raises a `spend` alert. A dunning suspension
  (`lunora/billing.ts`) sends no email or alert; the studio banner is the only notice. An
  exhausted-credit suspension (`src/billing/reconcile.ts`) sends no notice of its own: it reaches an
  organization only through its `deploy` alert rules, when its Workers are halted.
- **F — SSO and SCIM for the studio.** `@lunora/auth` has OIDC SSO and SCIM Users, but `src/auth.ts`
  loads neither, and SAML has not shipped (`plans/166-enterprise-auth-saml-scim.md`). The Enterprise
  plan card (`src/client/plan-catalog.ts`) already offers "SAML single sign-on".
- **E4 — Forced runtime re-release for managed tenants.** The planner in `src/fleet/upgrade.ts` is
  called only for customer boxes (`src/boxes/rollout.ts`).
- **E2 — Dispatcher canary.** `deploy-cloud.yml` ships the dispatcher with a plain `wrangler deploy`,
  so a bad push reaches a whole cell at once. Use gradual deployments.
- **B2 — Issue to trace link.** Telemetry ingest stores `sampleTraceId` on each issue, and the studio
  never reads it.
- **B2 — OTLP/gRPC.** Workers can host gRPC, but the ingest has no gRPC route.
- **Ring 3 #9 — Integrations.** The Integrations tab lists GitHub App installations only; there is no
  Creem connect card.

## Bindings `cloudflare-wfp` refuses

`BINDING_SUPPORT` in `src/provision-contract.ts` is the authority, per target.

| Binding                            | What is missing                                                         |
| ---------------------------------- | ----------------------------------------------------------------------- |
| `ai_search`, `ai_search_namespace` | the provision box does not create or bind them                          |
| `analytics_sql`, `media`, `stream` | not bound to dispatch-namespace scripts                                 |
| `artifacts`                        | the provision box does not create or bind the namespace                 |
| `container`                        | needs a per-deploy image build and push, which WfP cannot run           |
| `hyperdrive`                       | bring-your-own database origins are not supported                       |
| `pipeline`                         | `wrangler.jsonc` carries no stream or sink config                       |
| `service`                          | a deploy does not ship the sibling Worker                               |
| `vectorize`                        | `wrangler.jsonc` carries no dimensions or metric                        |
| `vpc_network`, `vpc_service`       | bring-your-own infrastructure is not supported                          |
| `workflow`                         | no registration for a dispatch-namespace script; works on other targets |

## No live run recorded

The repo cannot show whether these have been set up or run.

- **A3, A4 — Push-to-deploy.** Needs `GITHUB_APP_ID`, `GITHUB_APP_PRIVATE_KEY`, `LUNORA_ADMIN_TOKEN`,
  the `RELEASES` bucket and the pushed build-box image.
- **B1 — Custom-domain certificates.** Needs SSL for SaaS on the zone with a fallback origin,
  `LUNORA_SAAS_ZONE_ID` and the certificate permission on the cell token (`RUNBOOK.md` step 6a).
- **B2 — Logs and traces end to end** against a live dispatch namespace with `LUNORA_OTLP_ENDPOINT`,
  including reading archived spans back, which does nothing without the R2 SQL token.
- **WebSockets through dispatch.** `plans/cloud-spikes/ws-dispatch` has no recorded result.
- **E4 — Fat-versus-thin probe** (`plans/cloud-spikes/runtime-versioning`).
- **C2, C3 — Real charges** against a Creem account.
- **D1 — Off-site backups.** Until the `BACKUP_OFFSITE_*` secrets are set, losing the account loses
  the backups.
- **D1 — Restore drill.** Not run (`docs/RESTORE.md`).
- **E1 — SLOs, alert destination, external status page and on-call rota.**
- **E3 — Staging cell.** Config and deploy workflow exist (`alpha` → `cloud-staging`).
- **End-to-end deploy validation.**

## Needs a decision

- **D4 — Cross-cell disaster recovery.** Proposed: cross-account backups plus documented
  re-provisioning. Moving a tenant between cells would create the replacement, health-gate it, swap,
  then delete the old one.
- **F — SOC 2, DPA and sub-processor list** (including PostHog).
- **Deploy-key scope ceiling.** A key scoped below production gets a 403 on a production deploy
  (`lunora/authz.ts`). Keep or relax.

## Known limits

- **A1 — Staged rollouts are refused** on Workers for Platforms: a canary cannot share the project's
  Durable Object data. Revisit if Cloudflare documents cross-script Durable Object bindings in a
  dispatch namespace, or gradual deployments for user Workers.
- **A3 — Release size and time.** A release near 100 MiB exceeds Worker memory, and build plus release
  must finish within the 30-minute lease.
- **A3 — Yarn PnP projects are not supported** by the build box, which runs
  `node_modules/.bin/lunora`.
- **D1 — Tenant snapshots** are capped at 4 GiB compressed.
- **Infrastructure alerts.** Alert rules watch app telemetry. For Worker errors, CPU overruns and
  sustained 5xx, use Cloudflare Notifications and Health Checks.

## Section IDs

An ID, or part of one, with no entry above has shipped.

| ID       | Subject                                                                |
| -------- | ---------------------------------------------------------------------- |
| A1       | releases on one Worker, health check, rollback                         |
| A2       | deployment phase timestamps                                            |
| A3       | server-side builds                                                     |
| A4       | push-to-deploy through a GitHub App                                    |
| B1       | custom domains                                                         |
| B2       | tenant logs, traces and metrics                                        |
| B3       | debug header                                                           |
| B-series | preview deployment protection                                          |
| C1       | spend caps and suspension                                              |
| C2       | dunning                                                                |
| C3       | Creem as merchant of record, prepaid overage                           |
| D1       | backups and restore                                                    |
| D2       | `lunora cloud eject`                                                   |
| D3       | right to erasure                                                       |
| D4       | cross-cell disaster recovery                                           |
| E1       | platform self-observability                                            |
| E2       | dispatcher canary                                                      |
| E3       | staging cell                                                           |
| E4       | fleet runtime versioning                                               |
| F        | enterprise: SSO, compliance, data residency                            |
| Ring 3   | studio: alerting, metrics, onboarding, key roll, MCP, integrations, UI |
