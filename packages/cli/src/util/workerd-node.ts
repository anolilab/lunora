import { spawnSync } from "node:child_process";

/**
 * What `node` on `PATH` is. A machine with Bun alone still has one while a script runs: Bun puts a `node` of its own first on
 * `PATH`, so finding the command proves nothing and it has to be asked.
 */
const nodeOnPathIsNode = (): boolean => {
    // No space or quote in the expression: the shell Windows needs for a `node.cmd` shim would split or strip it.
    // eslint-disable-next-line sonarjs/no-os-command-from-path -- whatever `node` the PATH gives is the question; fixed arguments
    const { status, stdout } = spawnSync("node", ["-p", "process.versions.bun"], { encoding: "utf8", shell: process.platform === "win32", timeout: 10_000 });

    return status === 0 && stdout.trim() === "undefined";
};

/**
 * Why nothing here can run a Worker in local workerd, or `undefined` when it can. wrangler and the Cloudflare Vite plugin reach
 * workerd through Miniflare, whose requests Bun's `fetch` cannot route (https://github.com/oven-sh/bun/issues/39247): under Bun the
 * server starts, says it is ready, and answers every request with a 503.
 *
 * Asked only when this CLI itself runs on Bun, since otherwise the Node it runs on is there to use.
 */
const missingNodeForWorkerd = (bunVersion: string | undefined = process.versions["bun"], hasNode: () => boolean = nodeOnPathIsNode): string | undefined =>
    bunVersion === undefined || hasNode()
        ? undefined
        : "running a Worker locally needs Node.js: wrangler and the Cloudflare Vite plugin cannot forward requests to it under Bun (https://github.com/oven-sh/bun/issues/39247), and no Node.js was found";

export default missingNodeForWorkerd;
