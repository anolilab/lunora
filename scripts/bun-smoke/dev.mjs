/** `lunora dev --target node` in the scaffold, run by Bun in the background: serve, reload on an edit, stop. */
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";

import { checkClient, expectEqual, listMessages } from "./client-check.mjs";
import { editFile } from "./edit-file.mjs";

const lunora = (...parameters) => execFileSync("bun", ["x", "lunora", ...parameters], { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });

/** Resolves once the dev server logs that it serves an edit, and rejects when it logs that it cannot, or exits. */
const reloaded = async ({ logFile, pid }) => {
    const tail = spawn("tail", ["-n", "+1", "-f", logFile], { stdio: ["ignore", "pipe", "inherit"] });
    // The server is no child of this process, so its exit can only be looked for. The log is let go then, which ends the loop below.
    const watchdog = setInterval(() => {
        try {
            process.kill(pid, 0);
        } catch {
            tail.kill();
        }
    }, 1000);

    try {
        for await (const line of createInterface({ input: tail.stdout })) {
            if (line.includes("node: reloaded")) {
                return;
            }

            if (/node: (?:could not serve|reload failed|reload refused)/u.test(line)) {
                throw new Error(line);
            }
        }

        throw new Error("the dev server exited before it had reloaded");
    } finally {
        clearInterval(watchdog);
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

    editFile(file, [["return { channelId: args.channelId, messages };", "return { channelId: `edited ${args.channelId}`, messages };"]]);

    await reloaded(state);
    expectEqual((await listMessages(url, "reload")).channelId, "edited reload", "an edited function is served after a reload");
    writeFileSync(file, source);
} catch (error) {
    console.error(lunora("dev", "logs"));

    throw error;
} finally {
    lunora("dev", "stop");
}

process.exit(0);
