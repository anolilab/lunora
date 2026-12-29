import { describe, test } from "vitest";

import Database from "#sqlite";

import { batched } from "../../../tools/bench-batch";
import { createNodeSocketHost } from "../src/node-socket-host";

/**
 * `getSockets(tag)` is how a shard finds the sockets to push a change to: one call per fan-out. Here 10 000 live
 * sockets share the host and 5 carry the tag, the shape of one busy room among many quiet connections. The tag
 * index makes the call proportional to the 5 tagged sockets. Filtering every live socket per call makes it
 * proportional to all 10 000, three orders of magnitude slower here.
 */

const LIVE_SOCKETS = 10_000;
const TAGGED = 5;
const FANOUTS = 200;

const host = createNodeSocketHost(new Database(":memory:"));

for (let index = 0; index < LIVE_SOCKETS; index += 1) {
    host.socket.accept({}, undefined, index < TAGGED ? ["room:hot", `user:${String(index)}`] : [`user:${String(index)}`]);
}

describe("getSockets(tag) — 10 000 live sockets, 5 tagged", () => {
    test("200 fan-outs to the tagged room ×1000", async ({ bench }) => {
        await bench(
            "200 fan-outs to the tagged room ×1000",
            batched(1000, () => {
                for (let index = 0; index < FANOUTS; index += 1) {
                    if (host.socket.getSockets("room:hot").length !== TAGGED) {
                        throw new Error(`expected ${String(TAGGED)} tagged sockets`);
                    }
                }
            }),
        ).run();
    });
});
