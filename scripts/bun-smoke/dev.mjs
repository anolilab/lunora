/** `lunora dev --target node` in the scaffold, run by Bun in the background: serve, reload on an edit, stop. */
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";

import { checkClient, expectEqual } from "./client-check.mjs";

const lunora = (...parameters) => execFileSync("bun", ["x", "lunora", ...parameters], { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
const list = async (url) => {
    const response = await fetch(`${url}/_lunora/rpc`, {
        body: JSON.stringify({ args: { channelId: "reload" }, functionPath: "messages:list" }),
        headers: { "content-type": "application/json" },
        method: "POST",
    });

    return (await response.json()).result?.channelId;
};

/** Resolves once the dev server logs that it serves an edit, and rejects when it logs that it cannot. */
const reloaded = async (logFile) => {
    const tail = spawn("tail", ["-n", "+1", "-f", logFile], { stdio: ["ignore", "pipe", "inherit"] });

    try {
        for await (const line of createInterface({ input: tail.stdout })) {
            if (line.includes("node: reloaded")) {
                return;
            }

            if (/node: (?:could not serve|reload failed|reload refused)/u.test(line)) {
                throw new Error(line);
            }
        }
    } finally {
        tail.kill();
    }
};

lunora("dev", "--target", "node", "--background");

try {
    const state = JSON.parse(readFileSync(".lunora/dev.json", "utf8"));
    const url = state.url;

    await checkClient(process.cwd(), url, "dev");

    // The process serving the app is Bun itself, not a Node the CLI found somewhere.
    const command = spawnSync("ps", ["-o", "command=", "-p", String(state.pid)], { encoding: "utf8" }).stdout;

    expectEqual(/(?:^|\/)bun(?:\s|$)/u.test(command), true, `the dev server runs on Bun (${command.trim().split(" ")[0]})`);

    const file = "lunora/messages.ts";
    const source = readFileSync(file, "utf8");

    writeFileSync(file, source.replace("return { channelId: args.channelId, messages };", "return { channelId: `edited ${args.channelId}`, messages };"));

    await reloaded(state.logFile);
    expectEqual(await list(url), "edited reload", "an edited function is served after a reload");
    writeFileSync(file, source);
} catch (error) {
    console.error(lunora("dev", "logs"));

    throw error;
} finally {
    lunora("dev", "stop");
}

process.exit(0);
