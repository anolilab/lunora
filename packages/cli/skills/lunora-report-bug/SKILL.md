---
name: lunora-report-bug
description: Turns a Lunora bug the user hit into a minimal standalone reproduction and a drafted GitHub issue for anolilab/lunora. Scaffolds a fresh app with `lunora init` in a temp directory, rebuilds the smallest schema or function that shows the bug (nothing copied from the user's project, no secrets, no local paths), runs it to confirm, collects `lunora --version`, Node and OS versions, then shows the issue text and files it with `gh issue create` only after the user says yes. Use when the user says "report this bug", "file an issue for Lunora", "this looks like a Lunora bug", or "make a repro". Not for debugging the user's own code; confirm it is a Lunora bug first.
---

# Lunora Report Bug

A good report is one a maintainer can run in a minute: a fresh `lunora init`
app, a few lines of schema or function, one command that shows the wrong
behaviour. This skill builds that app, proves it reproduces, and drafts the
issue. It never files anything without the user's explicit yes.

## Rules for the whole run

- **Nothing from the user's project leaves the machine.** Rebuild the bug in new
  code with generic names (`items`, `posts`, `title`). Do not copy files,
  schema, rows, logs or stack traces from their project. Retype the smallest
  part that matters.
- **Scrub before showing.** Remove tokens, `.dev.vars` values, account and
  database ids, worker URLs, email addresses, usernames and absolute paths
  (`/Users/<name>/…`, `C:\Users\…`). Replace a path with one relative to
  the repro app.
- **Repro first, issue second.** A bug that does not reproduce in a fresh app is
  not ready to report. Say so and help narrow it down instead.
- **Ask before filing.** Show the full issue text and wait for an explicit yes.
  Anything else, including silence or "looks good, but…", means not yet.

## Step 1: Confirm it is a Lunora bug

- Look up the error code with the MCP `lunora_explain_error` tool or at
  https://lunora.sh/docs/errors. A documented error with a fix is usually a
  usage problem, not a bug.
- Run `lunora verify` in the directory that holds the Lunora app (in a
  workspace, its package, not the repository root). A type error it reports is
  not a runtime bug. It and the version commands in step 2 run the project's
  own tooling (its `tsc`, its package manager), so run them only in a checkout
  the user trusts; otherwise read the files and ask.
- Search for an existing issue. The query leaves the machine, so build it only
  from the published error code and generic product words (`shardBy`,
  `useQuery`, `migrate`), never from the project's messages, names or paths.
  If no such query fits, skip the search and ask the user to search the
  issues themselves: the "Searched for an existing issue" box is ticked, and
  the issue filed, only once they have.

    ```bash
    gh issue list -R anolilab/lunora --state all --search 'CONFLICT shardBy'
    ```

    If one matches, show it to the user and offer a comment with the new
    details instead of a new issue. The comment is public too: show its exact
    text and post it only after the user says yes to that text.

## Step 2: Collect versions

The commands below are bash (`pipefail`, `env -u`); run them in bash, not
`sh` or PowerShell. On Windows use Git Bash with the Windows Node the app runs
on: WSL runs Linux Node, which misses a Windows-only bug.

Run `lunora --version` in the package that installs `@lunora/cli` (in a
monorepo often the backend package, not the app where the bug shows) and the
rest in the user's project, each with its own package manager (`pnpm exec`,
`npm exec --no --`, `yarn`; without the `--`, `npm exec lunora --version` prints
npm's own version, and without `--no` npm fetches a binary the project does not
have instead of failing; a missing `lunora` takes the lockfile fallback below,
a missing `wrangler` is recorded as not installed), because that is where the bug happened. Do not use a bare
`npx lunora`: outside the project it fetches an unrelated npm package.

```bash
pnpm exec lunora --version            # the @lunora/cli version
set -o pipefail                       # a failed listing fails the line instead of printing nothing
pnpm ls --depth Infinity | grep -E "@lunora/|lunorash|wrangler|@cloudflare/vite-plugin" | sort -u   # installed Lunora, Wrangler and Cloudflare Vite plugin versions, transitive ones included
pnpm exec wrangler --version
node --version
```

The block is written for pnpm; in an npm, Yarn or Bun project use that
manager's listing instead (`npm ls --all`, `yarn why <package>`,
`bun pm ls --all`). If the listing fails or prints nothing, stop and find out why before
going on: the repro pins come from it. The exception is a bug in the install
itself, which the end of step 3 covers: with no CLI installed, scaffold
with the CLI version the lockfile records for that package if it has one,
else the newest `@lunora/cli` the user's range allows, and name that version
in the issue, since it is what the failing install would have resolved.
Read the range as data (a `catalog:` reference through `pnpm-workspace.yaml`)
and check that it holds only version characters (letters, digits, spaces and
`.-+^~<>=|*`) before passing it, single-quoted, to
`npm view '@lunora/cli@<range>' version --json`, run from a new empty temp
directory so the checkout's `.npmrc` is not read. It prints one version or an
array of them; take the one npm would install: the `latest` tag (`npm view
@lunora/cli dist-tags.latest`) when the range allows it, else the highest. If
the range fails the check or matches no release, stop and ask. Run them in the workspace package where the bug happens (each one, if it spans
several). Take versions from what is installed (`pnpm ls`, `npm ls`, the
lockfile), not from `package.json` ranges or `catalog:` references. For the OS, use
`uname -srm` on macOS and Linux, or `cmd.exe //c ver` in Git Bash on Windows. Note the package
manager and its version, and the Lunora target the failing command used: its
`--target` flag, else the project config's `target`, else Cloudflare.

## Step 3: Build the repro in a temp directory

The repro uses pnpm; if the user has none, ask them to install it
(`corepack enable pnpm` where Corepack is installed, else pnpm's own install
instructions) and check `pnpm --version` before going on. Only a bug that depends on the package manager is
built with theirs, as the end of this step describes.

Pin the templates too: `init` fetches them from the release channel's branch
(`alpha`, `beta` or `next` for a pre-release CLI on that channel, `main` for a
stable one), which moves. Take
that branch's current commit with
`git ls-remote https://github.com/anolilab/lunora refs/heads/<branch> | cut -f1`,
pass it as `--ref <commit>`, and name it in the issue. Where the project's
agent rules need approval for git commands, ask first, or read the same commit
with `gh api --hostname github.com repos/anolilab/lunora/commits/<branch> --jq .sha`.

```bash
repro_dir=$(mktemp -d) && cd "$repro_dir" &&
  pnpm dlx --package "@lunora/cli@<cli version from step 2>" lunora init lunora-repro --yes -t standalone --ref <template commit> &&
  cd ./lunora-repro
```

Run it in a shell that holds no live credentials: the downloaded CLI and the
install scripts see that environment, so unset deploy and provider tokens such
as `CLOUDFLARE_API_TOKEN` first.

If `lunora init` itself is the bug, rerun the user's own invocation instead
(their flags, and their answers when the bug is in a prompt, run in an
interactive terminal without `--yes`), still inside a new temp directory and
never in the user's checkout; for `--here`, first build a minimal stand-in
project there. For a local `--from` template, do not point the rerun at the user's
template: init copies its scripts and package-manager settings and can run
an install from them. Retype the smallest template that still fails into the
temp directory first, without lifecycle scripts, `packageManager` or `.npmrc`
settings unless the bug is in them, read it, and pass that path; it goes in the issue as the
fixture, since the maintainer does not have the original. Decline the install
prompt unless the bug needs it. Make any other relative path in their flags
absolute, since the rerun resolves it against the temp directory. Its command and output are the repro:
skip to step 4. Otherwise the `&&` chain stops at the first failure; check that the shell ended up in
`lunora-repro` under the temp directory before going on, because a failed `cd`
leaves it in the user's project. Swap `standalone` for the template that matches their framework only when
the bug involves the client. The React, Vue, Solid, Svelte and vanilla ones
lay Lunora over a create-vite base that `init` fetches from `vitejs/vite` at
its current commit, whatever `--ref` says, so rerunning `init` later builds
a different base. For those, trim the repro to the files the bug needs, put
that whole tree in the issue (scrubbed like the rest), and write the steps to
start from it (create the files, install, run) rather than from `init`; name
the commit `init` logged for the base only as provenance. Check the steps
from a second empty directory before drafting.

Launching `init` through pnpm makes it write the build-script allowlist pnpm
needs; through `npx` it would not, and `pnpm install` would refuse the scaffold.
`init --yes` skips installing, and the packages take whatever the release
channel currently resolves. So before installing, set `lunorash`, `wrangler`,
`@cloudflare/vite-plugin` (the two only work in matching pairs) and the
`@lunora/*` packages in the repro's `package.json` to the exact versions from
step 2. A package the scaffold adds that the user's project does not have
(Studio in `standalone`, for one) has no version there: remove it if the repro
does not need it, else pin the version you tested and say in the issue that it
is not from the user's project. Pin the transitive ones (`@lunora/runtime` under
`lunorash`, for one) under `overrides:` in the repro's `pnpm-workspace.yaml`,
where pnpm reads them. Then install (`pnpm install`) and confirm with
`pnpm ls --depth Infinity` that those versions resolved. For a bug that
depends on how packages resolve (two copies of `@lunora/react`, say), matching
versions is not enough: keep the workspace layout and the bundler settings
(deduplication, aliases) that produce it, and check in the running repro which
copy each side loads (for example by logging `import.meta.resolve` from the
provider's and the hook's package), comparing with the user's app. A repro on other versions proves nothing about the user's.
If the bug may depend on the package manager (an install or resolution
failure), build the repro with the user's manager and version instead: scaffold
with `npm exec --package @lunora/cli@<version> -- lunora init …`, `yarn dlx -p
@lunora/cli@<version> lunora init …` (Yarn 2 and later; Yarn 1 has no `dlx`, so
scaffold with the npm line and install with Yarn 1) or `bunx --package
@lunora/cli@<version> lunora init …`, install with `npm install`, `yarn install` or
`bun install`, and run the CLI below with `npm exec -- lunora …` (without the `--`, npm
takes flags such as `--url` for itself), `yarn lunora …` or `bun lunora …`.
npm and Bun read pins from `overrides` and Yarn from `resolutions` in `package.json`.
Name that manager, its version and the pins in the issue. When the install
itself fails, add no pin the user's setup did not have: retype the
`package.json` constraints that matter (scrubbed) and the workspace settings
the install reads (`pnpm-workspace.yaml` catalogs and build allowlist,
`.npmrc`), replacing the ones `init` generated, so the scaffold's own settings
do not mask the failure. The failing install command and its output are the
repro.

Then reduce, running the repro's own CLI (`pnpm exec lunora …`):

1. Add the smallest `lunora/schema.ts` table and the one function that shows
   the bug.
2. `lunora codegen`, then `lunora dev --background` (both with the user's
   `--target` when it is not Cloudflare, named in the issue's steps; for
   `node`, pin `@lunora/platform-node` to the user's version and add its native
   `better-sqlite3` to `allowBuilds` in `pnpm-workspace.yaml` before installing,
   or pnpm refuses the install; `celld` needs the `celld` and `esbuild`
   binaries on the host, so name both versions in the issue) with `VITE_LUNORA_URL`
   and `LUNORA_REMOTE` unset (`env -u VITE_LUNORA_URL -u LUNORA_REMOTE pnpm exec
lunora dev --background`, and no binding marked `remote: true`) and no
   `.env*` file in the repro setting it: the generated client prefers it over
   the page's origin, so a deployed URL would send the browser's calls there. It returns once the server is
   ready and prints the URL; use that URL, not a default port, which another
   server may hold. When `dev` also starts a worker sidecar (`wrangler dev`, as in a Nuxt app), that
   URL serves the frontend: take the sidecar's own URL from its `Ready on` line
   in `lunora dev logs` for `lunora run`, `lunora import` and other direct worker
   calls, and stop and ask if it prints none. An Rsbuild template (`rspack-react`, `tanstack-start-react-rspack`)
   writes no record for `--background` to wait on: run
   `env -u PUBLIC_LUNORA_URL pnpm dev` (no `.env*` file setting it either, for
   the same reason) as a background task instead, take the URL from its output, and stop that task when done.
   If `--background` reports a timeout instead of a URL, read `lunora dev status`
   and `lunora dev logs`, and trigger nothing until the server is reported
   ready, not still starting, and its own log shows the URL. For the `expo`
   template, use a simulator or emulator, which reaches the worker on loopback
   (`10.0.2.2` from the Android emulator): start the app with
   `EXPO_PUBLIC_LUNORA_URL` set to the full worker URL on that host (for
   example `http://10.0.2.2:<worker port>`), and check that its calls
   arrive there. A physical device cannot reach a worker listening on loopback.
   The `next` template serves its pages from a separate `next dev`: start it
   with `NEXT_PUBLIC_LUNORA_URL` set to the worker URL, let the worker accept
   its origin (`LUNORA_ALLOWED_ORIGINS=<next dev URL>` in the repro's
   `.dev.vars`, then restart the worker), open its URL for a client bug, and
   stop it with the worker. On the `node` target `lunora dev` serves only the
   worker, so for a client bug start the template's frontend dev server the
   same way, with its Lunora URL variable set to the worker URL, open the
   frontend's URL, and stop both when done.
   For a bug in connecting or reconnecting, match the app's socket auth too: a
   bearer header, or a ticket provider (`setWsTicket`) with a local ticket
   endpoint and test identities.
3. Trigger it the shortest way: `lunora run <module>:<fn> --url <that URL>
--args '{…}'` for a query, mutation or action, that URL in a browser for a
   client bug. `lunora run` refuses a `.stream()` procedure before its handler
   runs: open the stream from a few lines of client code, or request an HTTP
   route directly with `curl`, and put that trigger in the issue. For a
   tenant-scoped function, pass `--shard <key>`; `--as` sets a synthetic
   caller through an admin path that skips the shard gate, so a bug in that
   gate or in a real session needs a signed-in client instead. Name the auth
   and routing setup in the issue. A `'` inside the JSON ends the shell's
   quoting: put the JSON in a variable with a quoted heredoc and pass
   `--args "$args"`:

    ```bash
    args=$(cat <<'EOF'
    {"title": "it's here"}
    EOF
    )
    ```

4. Remove anything the bug survives without (an index, a field, a provider, a
   registry item) and rerun. Stop when every remaining line is needed.

If `lunora codegen` (or another command before the server starts) is what
fails, stop there: that command and its output are the repro.

Record the exact commands and the output you got. If it does not reproduce,
compare versions and setup with the user's project one difference at a time;
report what you found rather than filing.

Stop the server with `lunora dev stop` in the repro directory when you are
done, and also when you give up, even if the start returned no URL. Stop any
process you started beside it too (an Expo or Rsbuild dev server).

## Step 4: Draft the issue

Follow the fields of the repo's bug template
(`.github/ISSUE_TEMPLATE/bug_report.yml`):

````markdown
### Describe the bug

<one or two sentences: what you did, what you expected, what happened>

### Minimal reproduction

<the commands that reproduced it in step 3, in order and with the package
manager used there; for the usual pnpm repro:> In an empty directory,
`pnpm dlx --package "@lunora/cli@<version>" lunora init lunora-repro --yes -t <template> --ref <template commit>`,
`cd ./lunora-repro` (stop if `init` or the `cd` fails), set <packages> to <versions> in `package.json` and <overrides> under
`overrides:` in `pnpm-workspace.yaml`, `pnpm install`, then:

```ts
// lunora/schema.ts
…
```

```ts
// lunora/<module>.ts
…
```

```bash
pnpm exec lunora codegen
env -u VITE_LUNORA_URL -u LUNORA_REMOTE pnpm exec lunora dev --background
pnpm exec lunora run <module>:<fn> --url <dev URL> --args '{…}'
```

### Actual output

<the trimmed, scrubbed output>

### Expected

<what should happen>

### Affected package(s)

<e.g. @lunora/runtime, or Unsure>

### Where does the bug occur?

<Cloudflare Workers (production) | Wrangler dev (local) | Miniflare / workerd
(vitest pool) | Vite dev server | Build / codegen step | CLI command>

### Environment info

- @lunora/cli: <version>
- lunorash: <version, if installed>
- @lunora/*: <the relevant installed packages and versions>
- Wrangler: <version>
- Node: <version>
- OS: <name and version>
- Package manager: <name and version>

### Pre-Checks

- [ ] Follows the Code of Conduct.
- [ ] Read the Contributing Guidelines.
- [ ] Searched for an existing issue reporting the same bug.
- [ ] A Lunora issue, not a Cloudflare Workers, Wrangler or other upstream problem.
- [ ] A concrete bug, not a question.
- [ ] The reproduction is a minimal example of the bug.
````

Title: the symptom in one line, with the error code if there is one, e.g.
`CONFLICT thrown on a single-writer mutation after .shardBy()`. Name the
affected package if you know it.

## Step 5: Show it and wait

Show the title and the full body to the user, and point out anything you
scrubbed in case they want it back. `gh issue create` bypasses the form that
enforces the Pre-Checks, so ask the user to confirm each one and tick only
those they confirm; file only when all are ticked. Ask whether to file it. Only after a clear
yes:

```bash
gh issue create -R anolilab/lunora --label "c: bug" --label "s: pending triage" \
  --title '<title>' --body-file '<path to the drafted body>'
```

The labels are the ones the web form applies. Write the body to a file rather
than passing it with `--body`, and single-quote the title and path (escape an
`'` in them as `'\''`): inside double quotes the shell still expands
backticks and `$`, which error messages often contain. If `gh` is not logged in, give the
user the text and the URL `https://github.com/anolilab/lunora/issues/new?template=bug_report.yml`
to file it themselves. Report the issue URL `gh` prints.

## Checklist

- [ ] Checked the error reference and existing issues first.
- [ ] Versions collected from the user's project.
- [ ] Repro built from scratch in a temp dir; nothing copied from the project.
- [ ] Repro shows the bug (a failing `init` or `codegen` counts); every line in it is needed.
- [ ] Draft scrubbed of secrets, ids, URLs and local paths.
- [ ] User confirmed every Pre-Check, saw the full text and said yes before `gh issue create`.
