/** The argv a detached daemon `lunora dev` re-invocation is started with (`--background`). */
import { resolveLazyFunctions } from "@lunora/config/cli";

import type { DevOptions } from "./index";
import { normalizeAllowMail } from "./tunnel";

/** The flags that pick where the session's data comes from: local, remote bindings, or a deployed environment's shards. */
const dataSourceArguments = (options: DevOptions): string[] => {
    const args: string[] = [];

    // Only the flag itself: the daemon reads LUNORA_REMOTE and the project's `lunora.config` default again, so a default
    // reaches it as a default. Forwarded as `--remote` it would become an explicit request, which the Node target refuses.
    // (`--remote` with `--local` is refused before a daemon starts, so the flag always means remote here.)
    if (options.remote === true) {
        args.push("--remote");
    }

    if (options.local === true) {
        args.push("--local");
    }

    // The daemon runs the proxy that carries the deployed admin token, so the environment must reach it; it reads the
    // token from the LUNORA_ADMIN_TOKEN it inherits, never from argv.
    if (options.remoteData !== undefined) {
        args.push("--remote-data", options.remoteData);
    }

    if (options.allowRemoteWrites === true) {
        args.push("--allow-remote-writes");
    }

    // The linked worker and any --allow-remote-writes were confirmed in the foreground before the daemon starts: the
    // daemon has no terminal to ask, so the confirmation travels as --yes.
    if (options.remoteData !== undefined) {
        args.push("--yes");
    }

    return args;
};

/**
 * Rebuild the argv a detached daemon `lunora dev` re-invocation needs, from the
 * already-parsed options. `--background`/`--json` are deliberately NOT
 * forwarded: the daemon must run the foreground path (its detachment marker is
 * `DEV_DAEMON_ENV`), and JSON logging travels as `LUNORA_LOG_JSON=1` env.
 *
 * KEEP IN SYNC with the `dev` option table in `./index.ts`: any new flag that
 * must reach the detached daemon has to be forwarded here explicitly, or a
 * background start will silently drop it.
 */
const daemonArguments = (options: DevOptions): string[] => {
    const args = ["dev"];

    if (options.apiSpec !== undefined) {
        args.push("--api-spec", options.apiSpec);
    }

    if (resolveLazyFunctions(options.lazyFunctions)) {
        args.push("--lazy-functions");
    }

    if (options.port !== undefined) {
        args.push("--port", String(options.port));
    }

    if (options.workerPort !== undefined) {
        args.push("--worker-port", String(options.workerPort));
    }

    // The daemon is the process that spawns `wrangler dev`, so an unforwarded
    // `--inspector-port` would leave the background run on wrangler's own
    // upward walk — the exact failure the flag exists to stop.
    if (options.inspectorPort !== undefined) {
        args.push("--inspector-port", String(options.inspectorPort));
    }

    // Forwarded, or a `--background` run would emit nothing: the daemon child is
    // the process that knows the resolved origin, and the supervisor asking for
    // the manifest is the same one that wanted the server detached.
    if (options.emitBindings !== undefined) {
        args.push("--emit-bindings", options.emitBindings);
    }

    if (options.codegen === false) {
        args.push("--no-codegen");
    }

    if (options.studio === false) {
        args.push("--no-studio");
    }

    if (options.worker === false) {
        args.push("--no-worker");
    }

    // Forwarded explicitly, like every other flag here: the daemon is a fresh
    // process that re-parses argv, so an unforwarded flag is silently dropped.
    // `lunora.config.*`'s target still reaches it (the daemon re-reads the config),
    // which is what makes a missing `--target` look accepted and do nothing.
    if (options.target !== undefined) {
        args.push("--target", options.target);
    }

    // The daemon owns the tunnel's cloudflared child, so both halves must reach it;
    // an unforwarded `--allow-mail` would turn a protected tunnel into a public one.
    if (options.tunnel === true) {
        args.push("--tunnel");

        for (const entry of normalizeAllowMail(options.allowMail).entries) {
            args.push("--allow-mail", entry);
        }
    }

    args.push(...dataSourceArguments(options));

    return args;
};

export default daemonArguments;
