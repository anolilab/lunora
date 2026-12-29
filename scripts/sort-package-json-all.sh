#!/usr/bin/env bash
#
# `vis sort-package-json` over EVERY tracked manifest, not just the workspaces.
#
# The sorter takes its file set from `pnpm-workspace.yaml`, so on its own it skips `templates/*`.
# Those cannot join the workspace (`lunora init` ships their `@lunora/*` ranges), so this widens the
# file set for one run and restores `pnpm-workspace.yaml` on any exit path.
#
# npm's `sort-package-json` is not an alternative: it disagrees with vis on key order.
#
# Usage:
#   scripts/sort-package-json-all.sh --check   # exit 1 when anything is unsorted
#   scripts/sort-package-json-all.sh           # sort in place
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WORKSPACE="${REPO_ROOT}/pnpm-workspace.yaml"
BACKUP="$(mktemp)"

cp "${WORKSPACE}" "${BACKUP}"

# Restore on success, failure and interrupt alike: leaving the widened workspace
# behind would make the next `pnpm install` try to resolve the templates' deps.
restore() {
    cp "${BACKUP}" "${WORKSPACE}"
    rm -f "${BACKUP}"
}
trap restore EXIT INT TERM

# Append the extra globs to the `packages:` list. Anchored on the last workspace
# entry rather than a line number so a reordering of that list cannot silently
# turn this into a no-op.
if ! grep -q '^  - "tests/\*"$' "${WORKSPACE}"; then
    echo "pnpm-workspace.yaml no longer lists 'tests/*' — update the anchor in $(basename "${BASH_SOURCE[0]}")." >&2
    exit 2
fi

awk '{ print } /^  - "tests\/\*"$/ { print "  - \"templates/*\"" }' "${BACKUP}" > "${WORKSPACE}"

# `pnpm exec` would run a deps-status check first and fail on the templates'
# unresolvable workspace deps, so call the binary.
npm_config_verify_deps_before_run=false "${REPO_ROOT}/node_modules/.bin/vis" sort-package-json "$@"
