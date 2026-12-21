# @lunora/e2e

End-to-end Playwright + Miniflare test suite covering the full client →
Vite → Worker → DO → response pipeline of the Lunora playground app.

## Quick start

```bash
# from repo root
pnpm install
pnpm e2e
```

The first run downloads Playwright browsers (~250 MB). Subsequent runs
re-use the local browser cache.

## What this suite covers

| File                      | What it proves                                                                                                 |
| ------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `auth.spec.ts`            | Sign-up / sign-in / sign-out / weak-password rejection via `@lunora/auth`                                      |
| `auth-rls.spec.ts`        | Two users, RLS-guarded `notes` — one user's rows never reach the other, over live WS subscriptions AND raw RPC |
| `subscriptions.spec.ts`   | Real-time WS deltas between tabs, offline queue + replay                                                       |
| `offline-replay.spec.ts`  | Several mutations queued offline replay in authored order on reconnect; a second tab converges                 |
| `sharding.spec.ts`        | `shardBy("channelId")` isolates state across DOs; two clients on the SAME shard converge both ways             |
| `optimistic.spec.ts`      | `useMutation` shows pending instantly, then either confirms or rolls back                                      |
| `r2-storage.spec.ts`      | Signed URL PUT/GET round-trip through Miniflare R2, expiry returns 403                                         |
| `scaffold.spec.ts`        | `lunora init` (BUILT CLI bin, offline `--from templates`) → `lunora codegen` → the scaffold typechecks         |
| `scheduler.spec.ts`       | A scheduled job's SchedulerDO alarm fires and dispatches it back into the worker within the wall-clock budget  |
| `auth-ui-screens.spec.ts` | The copy-in `lunora add auth-ui` cards in a real browser: sign-up/in, validation, profile, password, sessions  |
| `mail-reset.spec.ts`      | better-auth's password reset through `@lunora/mail`: captured mail → reset link → the new password signs in    |

A second config, `playwright.examples.config.ts`, drives `examples/*` in a real
browser (`pnpm run e2e:examples`). Its `todo-app` spec runs the local replica
(`@lunora/replica`: SQLite compiled to WebAssembly over the origin-private file system) in
Chromium, with the other examples, and in Firefox as the project `todo-app-firefox`, which a
plain run leaves out because it provisions only Chromium (`--project todo-app-firefox`, or
`E2E_FIREFOX=true`). A browser that has no `createWritable` on the origin-private file system, or
no Web Locks, skips those scenarios with that reason. `feedback-board` needs a Cloudflare account
for its Workers AI binding, so on a tokenless CI runner its dev server is not
started and its tests report as **skipped** — visibly, in the run's skip count,
rather than being dropped from the project list.

## How the harness boots

`globalSetup.ts` starts the playground exactly like `pnpm dev`: one `vite
--port <playground port> --strictPort` whose embedded `@cloudflare/vite-plugin` worker
(Miniflare under the hood) is the **single** backend for auth, RPC, WebSockets,
R2, and the `/test/*` helpers — all on one D1, same origin. There is no second
standalone worker (a separate one would have its own D1 and split auth state
from the RPC/WS state).

The worker's env comes from a deterministic `.dev.vars` the harness writes on
boot (and restores on teardown): `AUTH_SECRET`, `STORAGE_SECRET`,
`LUNORA_ORIGIN_URL` (the worker origin), and
`LUNORA_E2E=true`. The `LUNORA_E2E` flag gates the
`/test/reset`, `/test/sign`, `/test/schedule`, and `/test/job-status` routes the
suite relies on — see
[`apps/playground/src/server/index.ts`](../../apps/playground/src/server/index.ts).
Storage is ephemeral (`persistState: false`) so each run starts from a clean
DO / D1 / R2.

Boot reliability (each item below was an observed failure mode):

- The Vite child's output is captured into a ring buffer and included in any
  boot-failure error (`E2E_VERBOSE=true` streams it instead).
- The boot budget is 180 s — a cold Vite dep-optimizer cache plus the first
  wrangler/Miniflare init can exceed a minute on constrained runners.
- If the child exits during boot, setup fails immediately with its output
  rather than polling a dead port for the whole budget.
- The playground port (5173 in the main checkout, derived per worktree) is probed **before** spawning: a stale server (leaked child of a
  crashed run, a dev's `pnpm dev`) fails the run with an explicit conflict
  error instead of silently testing against unknown state. Set
  `LUNORA_E2E_EXTERNAL=true` to intentionally target an already-running
  playground — that server must carry `LUNORA_E2E="true"` in its own
  `apps/playground/.dev.vars` (the harness only writes that file for a server it
  started itself), or the `/test/*` routes 404. Setup checks and says so.
- The origin lives in one place, `origin.ts`. Override it with
  `LUNORA_E2E_BASE_URL` — the Playwright `baseURL`, the port the harness starts
  Vite on, and every direct `fetch` in the fixtures and specs all read it.

`globalTeardown.ts` kills the whole process **group** (pnpm → node → vite →
workerd; SIGTERM, then SIGKILL after 5 s), waits for the real `exit` event,
and restores the developer's `.dev.vars`. The group kill matters: signalling
only the direct child used to orphan workerd, which kept the playground port bound and broke
the next run's boot.

## Running variants

```bash
# Headed mode — see the browser
pnpm --filter @lunora/e2e e2e:headed

# Playwright inspector / step debugger
pnpm --filter @lunora/e2e e2e:debug

# Time-travel viewer for the latest run
pnpm --filter @lunora/e2e exec playwright show-trace test-results/**/trace.zip
```

## Speed and stability

- **Wall-clock target:** ~60 s for the full Chromium run on a modern dev box.
  Cold start adds Vite + worker boot time.
- **`workers: 1` / `fullyParallel: false`** — every spec talks to ONE shared
  backend (one Vite worker, one D1, shared DO namespaces) and each test starts
  with `/test/reset` wiping that shared state; parallel workers would race
  each other's resets. This is the stability boundary, not a workaround.
- **Firefox** runs when its browser binary is installed (CI installs it);
  otherwise the project is dropped with a warning instead of hard-failing
  every Firefox test on a Chromium-only machine.
- **No hard sleeps** except where wall-clock time is itself under test
  (`scheduler.spec.ts` cron timing, `r2-storage.spec.ts` signed-URL expiry).
- **`/test/reset`** is called before every test that touches shared D1 state,
  so they are order-independent. `scaffold.spec.ts` is the exception: it only
  runs the CLI against a temp directory and never reaches the worker.

## The control-plane suite (`apps/cloud`)

```bash
pnpm --filter @lunora/e2e run e2e:cloud
```

A second config (`playwright.cloud.config.ts` + `cloud/`) for the Lunora Cloud
control plane, split out for the same reason `playwright.examples.config.ts` is:
it drives a different app on a different origin, so Playwright's own `webServer`
boots `apps/cloud` on **:5374** (its own port — a developer's `pnpm dev` owns the
app's default 5174) and the only setup left is seeding.

- `cloud-setup.ts` writes a deterministic `.dev.vars` **only if the app has
  none** (`AUTH_SECRET`, `LUNORA_ADMIN_TOKEN`, `MAIL_FROM` — the worker 500s on
  every route without the first, and cannot register a cell without the second),
  and reports why the suite cannot run when it still can't.
- `cloud-seed.ts` runs `apps/cloud`'s own idempotent `pnpm run seed` once the
  server answers (`webServer` starts before `globalSetup`). A cold control plane
  has no **cell**, and with no cell an organization cannot be created at all.
- `cloud/control-plane.spec.ts` signs in as the seeded dev account, checks the
  org picker and the sidebar switcher (both reads of `organizations.list`), a
  project's Deployments table, and that the server-rendered Traffic tab hydrates
  with no hydration error on the console.

Unlike the playground suite this one **skips rather than fails** when the app is
absent from the checkout or its `.dev.vars` is missing a required secret: those
are inputs the harness cannot manufacture for a developer who already has that
file. Everything past boot still fails loudly, seeding included.

It needs built packages (`pnpm run build:packages`) like the rest of the suite,
and is not wired into CI — the control plane is not on the default branch yet.

## CI gate

The `e2e` job in `.github/workflows/test.yml` runs the suite on pull requests
when e2e-relevant paths change (the `files-changed` paths filter). It is _not_
part of `pnpm test`, so unit-test runs stay fast. `nightly.yml` runs the suite
unconditionally every night. There is deliberately **no** skip escape hatch —
a red suite is a signal to fix, not to mute.

## Limitations

- The suite is offline-only — no Cloudflare account, no real WAF / Argo /
  Workers AI. Tests that would require those features (e.g. real OAuth
  callbacks, real Workers AI inference) are not present.
- **`scaffold.spec.ts` does not run a real `pnpm install`**: the template's
  `@lunora/*`/`lunorash` versions aren't on npm from a monorepo checkout, so
  the workspace packages are symlinked in (their built `dist/`) and the
  scaffold is verified with `lunora codegen` + `tsc --noEmit`. The remote
  registry path is covered by `scripts/clean-machine-smoke.sh`.
- **`optimistic.spec.ts` does not assert the rollback's intermediate paint**:
  when the failing mutation is mocked via Playwright's `route`, the insert and
  the rollback collapse into a single paint, so the optimistic row is never
  observable. The test asserts the settled state instead; the optimistic
  _render_ path is covered by the sibling assertion. There is no `skip` or
  `fixme` anywhere in this suite — see the CI gate note above.
- There is no Vite-overlay test: `@visulima/vite-overlay` only renders real,
  source-mappable errors, which a synthetic event can't drive — the overlay is
  third-party (with its own tests) and is exercised by real dev usage.
