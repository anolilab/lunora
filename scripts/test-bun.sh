#!/usr/bin/env bash
#
# Everything that proves Lunora on Bun, on the `bun` that is on PATH (or BUN=/path/to/bun):
#
#   1. the suites of the packages a Bun user runs on Bun, with vitest itself and every worker on Bun
#      (tools/assert-test-runtime.mjs fails a worker that is not);
#   2. the Bun-only user journey, scripts/bun-smoke.sh.
#
# PREREQUISITE: `pnpm run build:packages`.

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BUN="${BUN:-$(command -v bun)}"
export LUNORA_TEST_RUNTIME=bun

run_suite() {
    echo "==> $1 on Bun $("$BUN" --version)"
    # `native`: Vite's own config loader hooks `import.meta.resolve` in a way Bun does not support, and Bun reads TypeScript itself.
    (cd "$REPO_ROOT/packages/$1" && "$BUN" --bun node_modules/vitest/vitest.mjs run --configLoader native "${@:2}")
}

# With coverage, since the Bun drivers cannot load in the Node suite that reports the rest.
run_suite platform-node --coverage
run_suite testing
# What the CLI does on Bun beyond parsing arguments: serve, watch, bundle and check. The rest of its suite is runtime-neutral.
run_suite cli __tests__/commands/dev-node-target.test.ts __tests__/commands/deploy-node-container.test.ts \
    __tests__/commands/doctor.test.ts __tests__/util/codegen-watch.test.ts __tests__/util/spawn.test.ts __tests__/util/workerd-node.test.ts

unset LUNORA_TEST_RUNTIME
BUN="$BUN" "$REPO_ROOT/scripts/bun-smoke.sh"
