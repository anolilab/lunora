/** `lunora dev --target node` in the scaffold, run by Bun in the background: serve, reload on an edit, stop. */
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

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

    let answer;

    // The reload closes the port for a moment, so a refused connection is part of the wait.
    for (let attempt = 0; attempt < 100 && answer !== "edited reload"; attempt += 1) {
        await new Promise((resolve) => {
            setTimeout(resolve, 100);
        });
        answer = await list(url).catch(() => undefined);
    }

    writeFileSync(file, source);
    expectEqual(answer, "edited reload", "an edited function is served after a reload");
} catch (error) {
    console.error(lunora("dev", "logs"));

    throw error;
} finally {
    lunora("dev", "stop");
}

process.exit(0);
