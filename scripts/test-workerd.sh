#!/usr/bin/env bash
#
# The `workerd` vitest projects — the gate `pnpm run test` cannot cover.
#
# Every package listed here also has its own CI job ("Workerd integration (<pkg>)"),
# and those jobs are the only ones that run these suites. Locally the suites are
# gated behind LUNORA_WORKERD_TESTS=1 and so absent from `pnpm run test`, for two
# reasons that are not going away:
#
#   - Coverage cannot be on. The v8 provider collects through `node:inspector`,
#     which workerd does not implement, and the suites HANG rather than fail with
#     it enabled. `pnpm run test:coverage` — the target CI's main leg runs — can
#     therefore never include them.
#   - Some environments cannot boot workerd at all. `@cloudflare/vitest-plugin`
#     needs unrestricted localhost-loopback between workerd and the test host;
#     sandboxed CI images and agent harnesses block it.
#
# So a full local sweep can be green while a workerd suite is red — which is
# exactly how a `_creationTime` probe shipped inverted: `node:sqlite` raises on a
# bare double-quoted column that resolves to nothing, workerd's SQLite silently
# reads it as a string literal, and the node suites could not see the difference.
# Run this before pushing anything that touches SQL, storage, or a Durable Object.
#
# Packages are discovered, never listed — the same `name: "workerd"` predicate the
# CI drift guard in .github/workflows/test.yml asserts the job matrix against, over
# packages/*, examples/* and apps/* alike, so the suites here and that matrix are the
# same set by construction.
#
# Suites run ONE AT A TIME on purpose: every package's vitest in parallel fails a
# different arbitrary set each run (resource contention, not real failures), which
# is the same reason `pnpm -r run test` is banned repo-wide.
#
# Exit codes:
#   0  — every suite passed
#   1  — at least one suite failed
#
# Usage:
#   pnpm run test:workerd              # all packages declaring a workerd project
#   pnpm run test:workerd auth do      # just these (a bare name resolves to packages/, examples/ or apps/)
set -euo pipefail

cd "$(dirname "$0")/.."

if [ "$#" -gt 0 ]; then
    # A bare name from the command line resolves to whichever directory holds it.
    packages=()
    for name in "$@"; do
        if [ -d "packages/${name}" ]; then
            packages+=("packages/${name}")
        elif [ -d "examples/${name}" ]; then
            packages+=("examples/${name}")
        elif [ -d "apps/${name}" ]; then
            packages+=("apps/${name}")
        else
            packages+=("${name}")
        fi
    done
else
    # `grep -l` exits 1 when nothing matches, and under `set -e` + `pipefail` that
    # status propagates out of the assignment and kills the script BEFORE the
    # diagnostic below — so the "nothing to run" branch was unreachable and the
    # failure was a bare exit 1 with no output. Capture the status instead, and keep
    # 1 ("no match", explained below) distinct from 2 (a real grep failure, e.g. an
    # unreadable tree), which must not be reported as an empty repo.
    set +e
    # Only paths that exist: an unmatched glob is passed to grep literally, and grep then exits 2.
    configs=()
    for config in packages/*/vitest.config.ts examples/*/vitest.config.ts apps/*/vitest.config.ts; do
        [ -f "$config" ] && configs+=("$config")
    done
    discovered=""
    status=0
    if [ "${#configs[@]}" -gt 0 ]; then
        discovered="$(grep -l 'name: "workerd"' "${configs[@]}" | sed 's|/vitest.config.ts||' | sort)"
        status=$?
    fi
    set -e

    if [ "$status" -gt 1 ]; then
        echo "Could not scan packages/*/, examples/*/ and apps/*/ vitest configs (grep exited ${status})." >&2
        exit 1
    fi

    # shellcheck disable=SC2206 # deliberate word-split: the predicate yields one bare package name per line
    packages=($discovered)
fi

if [ "${#packages[@]}" -eq 0 ]; then
    echo "No package declares a \`workerd\` vitest project — nothing to run." >&2
    exit 1
fi

echo "==> Building packages (the suites import dist, not src)"
pnpm run build:packages

failed=()

for package in "${packages[@]}"; do
    # Filter by the manifest name: `@lunora/<dir>` for packages, `@lunora-example/<dir>` for examples, the app's own name for apps.
    name="$(node -p "require('./${package}/package.json').name")"

    echo
    echo "==> ${name} (workerd)"

    # An app's or example's `lunora/_generated` is gitignored and its suites import it. This runs the
    # package script, not vis, so the `codegen` dependency vis adds to `test` does not apply here.
    case "${package}" in
        apps/* | examples/*)
            if ! pnpm --filter "${name}" run --if-present codegen; then
                echo "FAIL  ${name} (codegen)"
                failed+=("${package}")
                continue
            fi
            ;;
    esac

    if LUNORA_WORKERD_TESTS=1 pnpm --filter "${name}" run test --project workerd; then
        echo "PASS  ${name}"
    else
        echo "FAIL  ${name}"
        failed+=("${package}")
    fi
done

echo
echo "================================================================"

if [ "${#failed[@]}" -gt 0 ]; then
    echo "${#failed[@]} of ${#packages[@]} workerd suites FAILED: ${failed[*]}"
    exit 1
fi

echo "All ${#packages[@]} workerd suites passed."
