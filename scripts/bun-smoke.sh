#!/usr/bin/env bash
#
# What a user who has Bun and no Node does with Lunora, end to end, against this
# tree: scaffold, `bun install`, codegen, typecheck, doctor, a credential-free
# deploy dry run, the refusal `lunora dev` owes a Cloudflare app without Node,
# `lunora dev` on the Node target, and a self-hosted server on Bun that a client
# talks to over HTTP and WebSocket.
#
# Node and pnpm pack the workspace; from there on PATH holds Bun and the system
# tools only, and the script refuses to go on if a `node` is still reachable, so
# no step can quietly fall back to it.
#
#   BUN=/path/to/bun ./scripts/bun-smoke.sh      # default: the `bun` on PATH
#
# PREREQUISITE: `pnpm run build:packages`.

set -euo pipefail

REAL_HOME="$HOME"
DOCKER_BIN="$(dirname "$(command -v docker || echo /usr/bin/docker)")"

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BUN="${BUN:-$(command -v bun || true)}"

if [[ -z "$BUN" ]]; then
    echo "ERROR: no bun on PATH. Install it, or name one: BUN=/path/to/bun $0" >&2
    exit 1
fi

SCRATCH="$(mktemp -d "${TMPDIR:-/tmp}/lunora-bun-XXXXXX")"

cleanup() {
    if [[ "${KEEP_SCRATCH:-0}" != "1" ]]; then
        rm -rf "$SCRATCH"
    fi
}
trap cleanup EXIT

echo "==> Packing the workspace packages"
mkdir -p "$SCRATCH/tarballs"
node "$REPO_ROOT/scripts/pack-workspace.mjs" "$SCRATCH/tarballs" > "$SCRATCH/overrides.json"

# From here on: Bun and the system tools, no Node.
mkdir -p "$SCRATCH/bin"
ln -s "$BUN" "$SCRATCH/bin/bun"
ln -s bun "$SCRATCH/bin/bunx"
export PATH="$SCRATCH/bin:/usr/bin:/bin:/usr/sbin:/sbin"
export CI=true DO_NOT_TRACK=1
# What `pnpm run` adds to the environment says that pnpm and Node are here: `lunora init` would scaffold for pnpm, and
# `bun install` would not give install scripts the `node` stand-in it provides on a machine without Node.
unset NODE INIT_CWD "${!npm_@}" "${!pnpm_@}" "${!PNPM_@}"

# A home of its own, so nothing here can find or use the Cloudflare login of whoever runs it. The package cache stays shared.
export BUN_INSTALL_CACHE_DIR="${BUN_INSTALL_CACHE_DIR:-$HOME/.bun/install/cache}"
export HOME="$SCRATCH/home"
mkdir -p "$HOME"

if command -v node >/dev/null; then
    echo "ERROR: node is still on PATH at $(command -v node), so this run would not prove anything about a Bun-only machine" >&2
    exit 1
fi

echo "==> Bun $(bun --version), no Node"
cd "$SCRATCH"

echo "==> Scaffolding the standalone template"
bun "$REPO_ROOT/packages/cli/dist/bin.mjs" init app -t standalone --from "$REPO_ROOT/templates" --yes --ci github
cd app
grep -q "commit your bun.lock\." .github/workflows/deploy.yml

echo "==> Pointing it at this tree's packages"
bun "$REPO_ROOT/scripts/bun-smoke/use-tarballs.mjs" "$SCRATCH/overrides.json"

echo "==> bun install"
bun install

# An override that did not apply means this run tests the published package, yet looks like success.
leaked="$(grep -oE '\["(@lunora/[a-z0-9-]+|lunorash)@[0-9][^"]*"' bun.lock || true)"

if [[ -n "$leaked" ]]; then
    echo "ERROR: these base packages came from the registry instead of the packed tarballs:" >&2
    echo "$leaked" >&2
    exit 1
fi

echo "==> codegen, typecheck, doctor"
bun run codegen
bun x tsc --noEmit
bun x lunora doctor --format json > "$SCRATCH/doctor.json" || true
grep -q '"runtime-bun-ok"' "$SCRATCH/doctor.json"

echo "==> bun test"
cp "$REPO_ROOT/scripts/bun-smoke/messages.test.ts" .
bun test messages.test.ts
rm messages.test.ts

# The template is a demo without auth, which the open-shard gate refuses to deploy.
echo "==> lunora deploy --dry-run"
bun x lunora deploy --dry-run --allow-open-shards

# wrangler cannot serve a Worker under Bun, so this has to fail with the reason instead of starting a server that answers 503.
if bun x lunora dev --background > "$SCRATCH/dev.log" 2>&1 || ! grep -q "needs Node.js" "$SCRATCH/dev.log"; then
    cat "$SCRATCH/dev.log" >&2
    echo "ERROR: lunora dev for Cloudflare did not refuse to start without Node" >&2
    exit 1
fi

bun "$REPO_ROOT/scripts/bun-smoke/for-node-target.mjs"
# Brings wrangler.jsonc in line with the target now: `lunora dev` would do it as it starts, and reload under the client check.
bun x lunora codegen --target node

echo "==> lunora dev --target node: serve, reload on an edit, stop"
bun "$REPO_ROOT/scripts/bun-smoke/dev.mjs"

echo "==> Self-hosted server on Bun"
bun x lunora deploy --target node --runtime bun --allow-open-shards
# Copied out of the project, so nothing the project installed can stand in for something the bundle lacks.
cp -R .lunora/deploy/node "$SCRATCH/server"
cd "$SCRATCH/server"
bun "$REPO_ROOT/scripts/bun-smoke/server.mjs" "$SCRATCH/app"

# Opt-in: it needs a Docker engine and pulls the base image.
if [[ "${LUNORA_SMOKE_IMAGE:-0}" == "1" ]]; then
    echo "==> The Bun image"
    # With the real home, where Docker keeps which engine it talks to. No Lunora command runs in there.
    HOME="$REAL_HOME" PATH="$PATH:$DOCKER_BIN" "$REPO_ROOT/scripts/bun-smoke/image.sh"
fi

echo "==> OK"
