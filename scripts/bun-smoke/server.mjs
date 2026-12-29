/** Run the generated Bun server in the working directory, use it, stop it with SIGTERM, and find the data there after a restart. */
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync } from "node:fs";
import { createServer } from "node:net";
import { join } from "node:path";

import { checkClient, expectEqual } from "./client-check.mjs";

const project = process.argv[2];

expectEqual(existsSync("node_modules"), false, "the server's directory has no node_modules");

const port = await new Promise((resolve) => {
    const probe = createServer().listen(0, "127.0.0.1", () => {
        const { port: free } = probe.address();

        probe.close(() => resolve(free));
    });
});
const url = `http://127.0.0.1:${port}`;
// Beside the server, in the scratch directory the caller removes.
const data = mkdtempSync(join("..", "data-"));

const start = async () => {
    const child = spawn("bun", ["server.mjs"], {
        env: { ...process.env, HOST: "127.0.0.1", LUNORA_DATA_DIR: data, LUNORA_ORIGIN_URL: url, PORT: String(port) },
        stdio: ["ignore", "pipe", "inherit"],
    });
    const exited = new Promise((resolve) => {
        child.once("exit", resolve);
    });

    await new Promise((resolve, reject) => {
        let output = "";

        child.stdout.on("data", (chunk) => {
            output += chunk;

            if (output.includes("lunora: listening on")) {
                resolve();
            }
        });
        exited.then((code) => reject(new Error(`the server exited with ${code} before listening`)));
    });

    return async () => {
        child.kill("SIGTERM");

        return exited;
    };
};

/** Run `work` against a started server, and stop it however that ends. Resolves with the server's exit code. */
const withServer = async (work) => {
    const stop = await start();
    let code;

    try {
        await work();
    } finally {
        code = await stop();
    }

    return code;
};

expectEqual(await withServer(async () => checkClient(project, url, "first-run")), 0, "SIGTERM drained the server and it exited 0");

await withServer(async () => {
    const response = await fetch(`${url}/_lunora/rpc`, {
        body: JSON.stringify({ args: { channelId: "smoke-first-run" }, functionPath: "messages:list" }),
        headers: { "content-type": "application/json" },
        method: "POST",
    });
    const { result } = await response.json();

    expectEqual(
        result.messages.map((message) => message.text),
        ["first-run"],
        "the data is there after a restart",
    );
});
process.exit(0);
