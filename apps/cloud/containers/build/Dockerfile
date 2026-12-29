# The Lunora Cloud build box.
#
# One throwaway container per build: it receives a repo tarball, installs the
# project's own dependencies, runs the project's own `lunora build`, and hands
# back the single Worker module the deploy path uploads. It runs UNTRUSTED
# tenant code — a `postinstall` script and a build script are both arbitrary
# code execution by design — so the isolation boundary is the container itself,
# and the container is expected to be started with egress restricted to the
# package registry (`enableInternet: false` + `allowedHosts` on the
# `defineContainer` side) and discarded afterwards.
#
# Debian slim rather than Alpine: native build steps are common in real
# projects, and musl is where they break in ways a tenant cannot diagnose from
# a build log. `node:22-slim` matches the repo's `engines` floor.
FROM node:22.24.0-slim@sha256:c88745c2d38bc82ba20d2bdfdb18423b1d2b8968dbcfc6dbae140044ed14b31e

# `ca-certificates` for TLS to the registry, `tar` to extract the source tarball.
RUN apt-get update \
    && apt-get install --no-install-recommends -y ca-certificates tar \
    && rm -rf /var/lib/apt/lists/*

# Corepack pins the package manager per project from its `packageManager`
# field, so a tenant's build runs the manager their lockfile was written by
# instead of whatever this image happens to ship.
RUN corepack enable

# No install step, and no registry access at image build: the server uses only
# Node built-ins, plus the vendored `acorn.mjs` and `release-manifest.mjs`
# (licences beside them). `shim-runtime.mjs` is never run here: the server reads
# its text and bundles it into each plain Worker (see `worker.mjs`).
WORKDIR /srv
COPY server.mjs run.mjs workspace.mjs release.mjs scan.mjs worker.mjs shim-runtime.mjs ./
COPY scan-alarms.mjs scan-attribution.mjs scan-budget.mjs scan-detect.mjs scan-guards.mjs scan-jumps.mjs scan-loops.mjs scan-queues.mjs scan-report.mjs scan-tree.mjs ./
COPY vendor/acorn.mjs vendor/acorn.LICENSE vendor/release-manifest.mjs vendor/release-manifest.LICENSES ./vendor/

# Builds land under here, one directory per build, owned by the unprivileged
# user. Created in the image so the server never has to mkdir as root.
RUN mkdir -p /workspace && chown node:node /workspace /srv

# Never root. A build script that escapes the sandbox should land on a user
# that owns nothing but its own scratch directory.
USER node

# Where the package managers keep their caches. Left inside the container's own
# filesystem so a build cannot write outside it, and thrown away with the
# instance — a shared cache across tenants would be a cross-tenant channel.
ENV HOME=/workspace \
    NODE_ENV=development \
    npm_config_update_notifier=false

EXPOSE 8080

CMD ["node", "server.mjs"]
