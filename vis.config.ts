import { defineConfig } from "@visulima/vis/config";

export default defineConfig({
    // `alpha` is the development branch, not `main`. vis only derives the
    // affected base from CI env vars for `pull_request`/`push` events — it has
    // no `merge_group` handling at all — so in the merge queue it falls through
    // to `origin/<defaultBase>`. Left unset that fallback is `main`, which sits
    // ~2340 commits behind `alpha`: every queue run then marked all 50 packages
    // affected and `vis affected build` died with `spawn E2BIG`. This also
    // fixes local `vis affected`, which merge-bases against the same default.
    defaultBase: "alpha",
    // Paths outside every project root that change nothing any project builds or
    // tests. Without this, each of them marks EVERY project affected (above), so a
    // PR that only updates an API snapshot ran the whole suite: anolilab/lunora#1051
    // went from 29 affected projects to all 78 because of `api-snapshots/`.
    // Matched only against files no project owns, so a pattern can never hide a
    // change inside a package. `api-snapshots/` has its own `api:check` job; `*.md`
    // is root-level only (`*` doesn't cross `/`). Never list `shared/`,
    // `protocol/`, `registry/`, `tools/` or `.vis/`: their changes do affect
    // projects.
    affectedIgnore: ["api-snapshots/**", "marketing/**", "plans/**", "*.md"],
    namedInputs: {
        default: ["sharedGlobals", "{projectRoot}/**/*", "!{projectRoot}/**/*.md"],
        production: ["default", "workspaceSources", "!{projectRoot}/**/?(*.)+(spec|test).[jt]s?(x)?(.snap)"],
        testing: ["default", "workspaceSources", "{projectRoot}/**/?(*.)+(spec|test).[jt]s?(x)?(.snap)"],
        // Hashed, not affected-scoped: CI restores the task cache between runs, so a
        // change here must invalidate builds and tests that inline or import it.
        workspaceSources: ["{workspaceRoot}/shared/**/*", "{workspaceRoot}/protocol/**/*", "{workspaceRoot}/registry/**/*", "{workspaceRoot}/tools/**/*"],
        public: [
            "default",
            "{workspaceRoot}/dist",
            "!{workspaceRoot}/**/?(*.)+(spec|test).[jt]s?(x)?(.snap)",
            "!{workspaceRoot}/vite.config.ts",
            "!{workspaceRoot}/.storybook/**/*",
            "!{workspaceRoot}/**/*.stories.@(js|jsx|ts|tsx|mdx)",
        ],
        // Keep `shared/`, `protocol/`, `registry/` and `tools/` out of `sharedGlobals`:
        // they sit outside every project root, so a change already marks every project
        // affected. They are hashed through `workspaceSources` instead. A dirty but
        // uncommitted edit there selects nothing locally (`--uncommitted` drops
        // non-project paths); commit or pass `--base origin/alpha` first.
        sharedGlobals: ["{workspaceRoot}/.nvmrc", "{workspaceRoot}/package.json", "{workspaceRoot}/tsconfig.json", "{workspaceRoot}/tsconfig.base.json"],
    },
    tasks: {
        build: {
            cache: true,
            dependsOn: ["^build"],
            inputs: ["production", "^production"],
            outputs: ["{projectRoot}/dist"],
        },
        "build:prod": {
            cache: true,
            dependsOn: ["^build:prod"],
            inputs: ["production", "^production"],
            outputs: ["{projectRoot}/dist"],
        },
        // App codegen (docs: fumadocs-mdx; playground: lunora codegen) emits the
        // generated dirs the apps' source imports. `lunora codegen` loads
        // @lunora/codegen + the @lunora deps, so build the upstream packages first.
        // The outputs are what a cache hit restores. Without them a hit skips the
        // command and leaves the gitignored generated dir missing, so the app's
        // lint and tests run against imports that do not exist.
        codegen: {
            cache: true,
            dependsOn: ["^build"],
            // Declared so a cache HIT restores the generated dirs too. Without it a hit replays the log and
            // leaves the checkout without them: the playground's tests import its gitignored `_generated`.
            outputs: ["{projectRoot}/lunora/_generated", "{projectRoot}/.source"],
        },
        // fallow (codebase-intelligence CLI) is pure static analysis over each
        // project's source — no dist needed, so no ^build dependency. health and
        // dead-code are deterministic over the source tree → cacheable. audit
        // diffs against git state (not just the input files), so it isn't cached.
        "fallow:health": {
            cache: true,
            inputs: ["default"],
        },
        "fallow:dead-code": {
            cache: true,
            inputs: ["default"],
        },
        "fallow:audit": {
            cache: false,
        },
        "lint:eslint": {
            cache: true,
            // Type-aware ESLint rules (no-unsafe-*, no-unnecessary-condition) need the
            // upstream packages' declarations built, same as lint:types — without ^build
            // cross-package @lunora types resolve to `any` and trigger a no-unsafe cascade.
            // `codegen` (self) emits each app's generated dir (.source / lunora/_generated)
            // that its source imports — vis runs eslint via its own integration (not the
            // package's lint:eslint script), so the codegen must come through dependsOn.
            dependsOn: ["codegen", "^build", "default", "^public"],
            inputs: ["default"],
        },
        "lint:eslint:fix": {
            cache: true,
            dependsOn: ["codegen", "^build", "default", "^public"],
            inputs: ["default"],
        },
        "lint:package-json": {
            cache: true,
            dependsOn: ["default"],
        },
        "lint:types": {
            cache: true,
            // `codegen` (self) first: the apps and examples import their own gitignored `lunora/_generated`,
            // so a type check on a fresh checkout has nothing to resolve until codegen has written it.
            dependsOn: ["codegen", "^build", "default", "^public"],
        },
        test: {
            cache: true,
            // `codegen` (self) emits each app's generated dir that its tests import
            // (the playground's `lunora/_generated` is gitignored, so a fresh CI
            // checkout has none of it until codegen runs). Same reason as lint:eslint.
            dependsOn: ["codegen", "^build"],
            // A package's vitest config picks its suites by this variable, so a node-only pass must not be
            // replayed for a run that opts in to the workerd projects.
            inputs: ["testing", "^production", "{projectRoot}/vite.config.ts", "{projectRoot}/vitest.config.ts", "env://LUNORA_WORKERD_TESTS"],
        },
        "test:coverage": {
            cache: true,
            // Mirror `test`: build upstream @lunora/* deps so coverage runs resolve
            // their dist entries (vitest imports the built package, not src), and
            // run the app's own codegen first for the same reason as `test`.
            dependsOn: ["codegen", "^build"],
            inputs: ["testing", "^production", "{projectRoot}/vite.config.ts", "{projectRoot}/vitest.config.ts"],
            outputs: ["{projectRoot}/coverage"],
        },
        "test:bench": {
            cache: true,
            inputs: ["default", "^production", "{projectRoot}/vitest.bench.config.ts"],
        },
        e2e: {
            cache: false,
            dependsOn: ["^build"],
            inputs: ["default", "^production", "{projectRoot}/playwright.config.ts", "{projectRoot}/tests/**/*", "{projectRoot}/fixtures/**/*"],
        },
    },
    // Every project that actually has tests declares an explicit `test` script
    // (`vitest run`) in its package.json. The vitest detector would otherwise
    // synthesize a phantom `test` target on any project that merely owns a
    // `vite.config.ts` for its build (the docs + studio apps), then fail it with
    // "No test files found". Turn the detector off so a `test` target exists only
    // where a real script declares one — no no-op `--passWithNoTests` shims needed.
    inferTargets: { vitest: false },
    taskRunner: {
        parallel: 5,
    },
    // Released by `vis release ci release` in .github/workflows/semantic-release.yml.
    release: {
        acknowledgeUnstable: true,
        // `vis release generate` merge-bases against this on a PR branch.
        baseBranch: "alpha",
        // The experimental tier publishes as `0.x`: a breaking change bumps the minor there. Without
        // this, one breaking commit takes a `0.1.0-alpha.N` package to `1.0.0-alpha.0`.
        bumpMinorPreMajor: true,
        // vis's default formatter. Its flat entry list is not grouped by commit type, so apps/docs
        // cannot read section kinds from it; see .agents/docs/workflow.md.
        // `repo` is pinned: otherwise vis looks it up with `gh repo view`, and a failed lookup drops
        // every compare link from the headings without any error.
        changelog: ["default", { heading: "## {name} [{version}]({compareUrl}) ({date})", repo: "anolilab/lunora" }],
        channels: {
            alpha: { mode: "auto-publish", prerelease: "alpha", tag: "alpha" },
            beta: { mode: "auto-publish", prerelease: "beta", tag: "beta" },
            main: { mode: "auto-publish", tag: "latest" },
            next: { mode: "auto-publish", prerelease: "next", tag: "next" },
        },
        // The manifests, which every release commit writes. "git-tag" takes the HIGHEST tag, so it would
        // ignore a line started below it (`0.1.0-alpha.0` after `1.0.0-alpha.296`) or beside it
        // (scripts/start-release-line.mjs).
        currentVersionResolver: "disk",
        defaultManaged: true,
        formatChangedFiles: true,
        // vis would release every other type as a patch; breaking commits bypass this pattern.
        ignoreCommitPattern: ["^(build|chore|ci|deps|docs|refactor|style|test|translation)(\\([^)]*\\))?:"],
        // Keeps promotion-safe sibling ranges (`>=1.0.0-alpha.76 <2.0.0-0`) that still admit
        // the new version; the default rewrite drops the ceiling.
        internalDependencyRanges: "preserve-satisfying",
        gitUser: { email: "github-actions[bot]@users.noreply.github.com", name: "github-actions-shell" },
        publish: {
            catalogResolution: "auto",
            cleanPackageJson: true,
            packManager: "auto",
            protocolResolution: "pack",
            publishArgs: ["--provenance"],
            publishStrategy: "native",
        },
        // Rebase-and-retry the release commit when the branch moved mid-run.
        pushRetries: 5,
        // vis's stock walk skips prerelease channels, and every release here is one.
        successWalk: { skipPrerelease: false },
        // Tags go on the planned commit, which is already on the branch, so a lost or
        // rebased release commit never strands a tag (#1054).
        tagTarget: "source",
        // A satisfied sibling peer range does not release its consumer; asserted by
        // scripts/check-sibling-peer-ranges.js.
        updateInternalDependencies: "out-of-range",
    },
    staged: {
        // Reject a raw NUL byte (which turns a source file binary, hiding it from
        // diff/blame/review), then format the staged code and data files with oxfmt.
        // oxfmt skips TOML and Markdown by config, so those stay out of its glob. A staged
        // lockfile is ignored by .prettierignore, which leaves oxfmt nothing to format; that
        // must not fail the commit.
        "**/*.{cjs,js,mjs,cts,ts,mts,jsx,tsx,yml,yaml,toml,json,json5,jsonc}": ["node scripts/no-nul-bytes.mjs"],
        "**/*.{cjs,js,mjs,cts,ts,mts,jsx,tsx,yml,yaml,json,json5,jsonc,svelte}": ["pnpm exec oxfmt --no-error-on-unmatched-pattern"],
        // ESLint lives only in packages/* (each owns an eslint.config.js).
        // @anolilab/eslint-config picks plugins from the cwd's package.json, so
        // staged package files must be linted from INSIDE their package.
        // `perPackage` runs the command once per owning workspace package with
        // cwd = that package dir (replacing the old scripts/staged-eslint.mjs
        // wrapper). Running eslint from the repo root would load the wrong
        // plugin set and break rules + disable directives.
        // The type-aware rules read @lunora/* types from each dependency's dist/, so
        // `dependsOn` builds the staged packages' dependencies before eslint starts.
        // Unbuilt, those types resolve to `any`, which gives false errors and lets
        // `--fix` rewrite code against the wrong types (#1456).
        // `eslint --fix` rewrites code the formatter had already laid out (arrow bodies, member order), and the repo gate
        // is `oxfmt --check`, so oxfmt runs again after it. Without that, a committed file fails Lint (oxfmt) in CI.
        "packages/**/*.{cjs,js,mjs,cts,ts,mts,jsx,tsx}": [
            { command: "pnpm exec eslint --fix", perPackage: true, dependsOn: ["^build"] },
            "pnpm exec oxfmt --no-error-on-unmatched-pattern",
        ],
        // Prettier fails on a symlink named on its command line (`CLAUDE.md` -> `AGENTS.md`); the flag makes it skip the link.
        "**/*.{md,mdx}": ["pnpm exec prettier --write --no-error-on-unmatched-pattern"],
    },
    secrets: {
        config: {
            inline: {
                // `packages/auth-ui/src/angular/auth-cards.ts` binds an Angular template
                // attribute to a translation key — `[description]="t.resetPasswordOtpDescription"`
                // — whose dotted, camelCased identifier reads as passable entropy to
                // `kingfisher.generic.5` (Generic Password). It carries no value at all (no
                // `=` assignment, no literal), so there is nothing here for the rule to have
                // found — same "credential-shaped name, no value" false-positive class as the
                // api-snapshots exclude below. Scoped to the exact secret text the rule
                // extracted, not the file, so it can't shadow an unrelated real finding
                // anywhere else in the tree.
                allowlists: [
                    {
                        description: "Angular translation-key binding misread as a generic secret by kingfisher.generic.5",
                        regexes: ["^t\\.resetPasswordOtpDescription$"],
                    },
                    // The collapsed single-line JSX in auth-ui cards puts
                    // `autoComplete="new-password"` and `field="confirmPassword"` (or
                    // `field="currentPassword"`) on one line; kingfisher.generic.5
                    // extracts the field-name binding as the "secret" — it is a prop
                    // name, not a credential value. Scoped to the exact extracted
                    // text so it can't mask a real secret elsewhere.
                    {
                        // secret-scanner:allow -- regex matches credential-shaped prop names
                        description: "Form field name misread as a generic secret by kingfisher.generic.5",
                        regexes: ["^confirmPassword$", "^currentPassword$", "^newPassword$"], // secret-scanner:allow
                    },
                    // A plan document describing an auth change quotes the code it
                    // is about, and `kingfisher.generic.4` (Generic Password) reads
                    // two of those quotations as secrets: a backticked source path
                    // with a line range, and a backticked type name. Neither is a
                    // value at all — same "credential-shaped name, no value" class
                    // as the two above.
                    //
                    // The line range is matched as `\d+-\d+` rather than the exact
                    // digits the scanner extracted. Pinning the digits would be
                    // truer to the extracted text, but it would also re-break this
                    // gate for the whole repository the next time someone edits
                    // `admin.ts` and updates the citation — and a scanner that
                    // fails on an unrelated line-number change teaches people to
                    // stop reading it.
                    {
                        description: "Source path with a line range, quoted in a plan document, misread as a generic secret by kingfisher.generic.4",
                        regexes: ["^/auth/src/admin\\.ts:\\d+-\\d+`\\)$"],
                    },
                    {
                        description: "Error-type name quoted in a plan document, misread as a generic secret by kingfisher.generic.4",
                        regexes: ["^`LunoraAuthAdminError`$"],
                    },
                    // `kingfisher.cypress.2` (Cypress Project ID) matches whatever
                    // follows `projectId:` and treats it as a dashboard id. In
                    // `apps/cloud` that is a TypeScript field — `projectId: ProjectId`
                    // in an interface, `projectId: PROJECT` in a test fixture — so the
                    // rule extracts a type or constant NAME, not a value. There is no
                    // Cypress anywhere in this repo (nothing depends on it, nothing in
                    // the lockfile), so the rule can only ever fire this way here.
                    //
                    // Scoped to the names it actually extracts (identifier fragments
                    // after `projectId:`, truncated to eight characters) rather than
                    // excluding the rule outright: if a real Cypress id is ever
                    // committed, it still gets caught.
                    {
                        description: "TypeScript `projectId` field misread as a Cypress project id by kingfisher.cypress.2",
                        regexes: [
                            "^PROJECT$",
                            "^ProjectC$",
                            "^ProjectI$",
                            "^deployme$",
                            "^install$",
                            "^project$",
                            "^projectI$",
                            "^request$",
                            "^selected$",
                            "^string$",
                            "^undefine$",
                        ],
                    },
                    // `kingfisher.s3uri.1` flags any `s3://` URI. hostd's `--bucket` flag
                    // takes one, so its help text, README, installer and tests spell out
                    // placeholder buckets. A URI names a bucket and carries no credential;
                    // scoped to the placeholder names so a real customer bucket still trips it.
                    {
                        description: "Placeholder bucket in hostd's `--bucket` docs and tests, flagged by kingfisher.s3uri.1",
                        regexes: ["^s3://(name|test|my-bucket|customer-bucket)(/[\\w./-]*)?$"],
                    },
                    // `apps/cloud/lunora/_generated/drizzle.global.ts` declares the
                    // `projects.previewPasswordHash` / `previewPasswordSalt` columns as
                    // `text("previewPasswordHash")` — a column NAME, generated by
                    // codegen, so it cannot carry an inline `secret-scanner:allow`.
                    // `kingfisher.generic.5` reads the name as a password. Scoped to
                    // the two names it extracts.
                    {
                        description: "Generated Drizzle column name misread as a generic password by kingfisher.generic.5",
                        regexes: ["^previewPassword(?:Hash|Salt)$"],
                    },
                ],
            },
        },
        walk: {
            // `api-snapshots/**` is wholesale-regenerated by `pnpm run api:update`
            // (see `scripts/api-snapshot.js`) — re-printed type declarations, not
            // hand-authored code, so it can't carry a hand-committed secret any
            // more than `CHANGELOG.md` can. A credential-shaped field or union
            // member name reads as a low-confidence generic-secret hit to the
            // scanner despite holding no value at all — same false-positive
            // class as the excludes already here, just triggered by a snapshot
            // that didn't exist until the auth-ui surface got API-snapshot
            // coverage.
            excludePatterns: [
                ".pnpm-store/**",
                "**/.vis/**",
                "**/__fixtures__/**",
                "**/CHANGELOG.md",
                ".agents/**",
                ".claude/skills/**",
                "registry/**",
                "api-snapshots/**",
                // `lunora/.lunora-registry.json` is the registry lockfile
                // `lunora registry add` writes (`packages/cli/src/util/registry-lock.ts`):
                // copied-file paths with their SHA-256 content hashes, and the names of
                // the resources each item declares (env var names among them). A
                // path like `.../core/reset-password.ts` puts a credential-shaped
                // word next to 64 hex characters, which is exactly the shape
                // `kingfisher.generic.5` looks for — but the hash is a digest of a
                // file in this repo, not a value anyone could authenticate with.
                // Same wholesale-generated, cannot-carry-a-hand-committed-secret
                // class as `api-snapshots/**` above.
                "**/.lunora-registry.json",
            ],
        },
    },
});
