import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import Database from "#sqlite";

import claimRuntime from "../src/claim-runtime";
import { createNodeShardRegistry } from "../src/node-shard-registry";

const HERE = process.versions["bun"] === undefined ? "Node" : "Bun";
const ELSEWHERE = HERE === "Node" ? "Bun" : "Node";

describe(claimRuntime, () => {
    let directory: string;

    beforeEach(() => {
        directory = mkdtempSync(join(tmpdir(), "lunora-claim-runtime-"));
    });

    afterEach(() => {
        rmSync(directory, { force: true, recursive: true });
    });

    it("refuses a shard the other runtime wrote, naming the file, both runtimes and the way out", async () => {
        expect.assertions(3);

        const path = join(directory, "tenant.sqlite3");
        const other = new Database(path);

        claimRuntime(other, ELSEWHERE);
        other.close();

        const registry = createNodeShardRegistry({ directory });

        try {
            expect(() => registry.shardFor("tenant")).toThrow(`${path} was written by a server running on ${ELSEWHERE}, and this one runs on ${HERE}`);
            expect(() => registry.shardFor("tenant")).toThrow(expect.objectContaining({ hint: expect.stringContaining("lunora export") }));
        } finally {
            registry.close();
        }

        // The refused file is untouched, so its own runtime still opens it.
        const again = new Database(path);

        expect(() => {
            claimRuntime(again, ELSEWHERE);
        }).not.toThrow();

        again.close();
    });

    it("reopens its own shard", async () => {
        expect.assertions(1);

        const first = createNodeShardRegistry({ directory });

        await first.shardFor("tenant").kv.put("key", new Date(5));
        first.close();

        const second = createNodeShardRegistry({ directory });

        await expect(second.shardFor("tenant").kv.get("key")).resolves.toStrictEqual(new Date(5));

        second.close();
    });

    it("takes a file from before the runtime was recorded as Node's", () => {
        expect.assertions(2);

        const legacy = new Database(":memory:");

        legacy.exec("CREATE TABLE _lunora_kv (key TEXT PRIMARY KEY, value BLOB)");

        expect(() => {
            claimRuntime(legacy, "Bun");
        }).toThrow("was written by a server running on Node");
        expect(() => {
            claimRuntime(legacy, "Node");
        }).not.toThrow();

        legacy.close();
    });

    it("leaves a caller's own database its application id, and opens it", () => {
        expect.assertions(1);

        const own = new Database(":memory:");

        own.exec("PRAGMA application_id = 42; CREATE TABLE lunora_free (a)");
        claimRuntime(own);

        expect(own.pragma("application_id", { simple: true })).toBe(42);

        own.close();
    });
});
