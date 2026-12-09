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
- Run `lunora verify` in the user's project. A type error it reports is not a
  runtime bug.
- Search for an existing issue:

    ```bash
    gh issue list -R anolilab/lunora --state all --search "<error code or key words>"
    ```

    If one matches, show it to the user and offer a comment with the new
    details instead of a new issue.

## Step 2: Collect versions

Run these in the user's project, because that is where the bug happened:

```bash
npx lunora --version        # the CLI version
npx lunora info --format json   # the @lunora/* versions the project resolves
node --version
```

For the OS, use `uname -srm` on macOS and Linux, or `ver` on Windows. Note
the package manager and its version. From `lunora info` keep only package names
and versions; drop the project name, paths and wrangler details.

## Step 3: Build the repro in a temp directory

```bash
cd "$(mktemp -d)"
npx lunora@<version from step 2> init lunora-repro --yes
cd lunora-repro
```

Pinning the version keeps the repro on the release the user runs. Pick the
`-t <template>` that matches their framework only when the bug involves the
client; otherwise the default template is fine.

Then reduce:

1. Add the smallest `lunora/schema.ts` table and the one function that shows
   the bug.
2. `lunora codegen`, then `lunora dev` in the background.
3. Trigger it the shortest way: `lunora run <module>:<fn> --args '{…}'` for a
   server bug, the scaffolded page for a client bug.
4. Remove anything the bug survives without (an index, a field, a provider, a
   registry item) and rerun. Stop when every remaining line is needed.

Record the exact commands and the output you got. If it does not reproduce,
compare versions and setup with the user's project one difference at a time;
report what you found rather than filing.

Stop `lunora dev` by the PID you started it with when you are done.

## Step 4: Draft the issue

Follow the fields of the repo's bug template
(`.github/ISSUE_TEMPLATE/bug_report.yml`):

````markdown
### Describe the bug

<one or two sentences: what you did, what you expected, what happened>

### Minimal reproduction

`npx lunora@<version> init lunora-repro --yes`, then:

```ts
// lunora/schema.ts
…
```

```ts
// lunora/<module>.ts
…
```

```bash
lunora run <module>:<fn> --args '{…}'
```

### Actual output

<the trimmed, scrubbed output>

### Expected

<what should happen>

### Environment

- lunora: <version>
- @lunora/*: <the relevant packages and versions>
- Node: <version>
- OS: <name and version>
- Package manager: <name and version>
````

Title: the symptom in one line, with the error code if there is one, e.g.
`CONFLICT thrown on a single-writer mutation after .shardBy()`. Name the
affected package if you know it.

## Step 5: Show it and wait

Show the title and the full body to the user, and point out anything you
scrubbed in case they want it back. Ask whether to file it. Only after a clear
yes:

```bash
gh issue create -R anolilab/lunora --title "<title>" --body-file <path to the drafted body>
```

Write the body to a file rather than passing it with `--body`: shell quoting
mangles backticks and `$` in code blocks. If `gh` is not logged in, give the
user the text and the URL `https://github.com/anolilab/lunora/issues/new?template=bug_report.yml`
to file it themselves. Report the issue URL `gh` prints.

## Checklist

- [ ] Checked the error reference and existing issues first.
- [ ] Versions collected from the user's project.
- [ ] Repro built from scratch in a temp dir; nothing copied from the project.
- [ ] Repro runs and shows the bug; every line in it is needed.
- [ ] Draft scrubbed of secrets, ids, URLs and local paths.
- [ ] User saw the full text and said yes before `gh issue create`.
