import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import Database from "#sqlite";

import { claimRuntime } from "../src/claim-runtime";
import { createNodeGlobalStore } from "../src/node-global-store";
import { createNodeShardKvStore } from "../src/node-kv-store";
import { createNodeMailHost } from "../src/node-mail-host";
import { createNodeQueueHost } from "../src/node-queue-host";
import { createNodeShardRegistry } from "../src/node-shard-registry";
import prepareDatabase from "../src/prepare-database";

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

    it("refuses a shard the other runtime wrote, naming the file, both runtimes and the way out", () => {
        expect.assertions(4);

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

        expect(again.prepare("SELECT name FROM sqlite_master").all()).toStrictEqual([{ name: "_lunora_runtime" }]);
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

    it("records the runtime in a caller's own database, so the host after the first still knows it", () => {
        expect.assertions(3);

        const own = new Database(":memory:");

        own.exec("PRAGMA application_id = 42; CREATE TABLE lunora_free (a)");
        claimRuntime(own, "Bun");
        own.exec("CREATE TABLE _lunora_queue_messages (a)");

        expect(() => {
            claimRuntime(own, "Bun");
        }).not.toThrow();
        expect(() => {
            claimRuntime(own, "Node");
        }).toThrow("was written by a server running on Bun");
        expect(own.pragma("application_id", { simple: true })).toBe(42);

        own.close();
    });

    it("refuses a new file the other runtime records itself in at the same moment", () => {
        expect.assertions(1);

        const path = join(directory, "a.sqlite3");
        const mine = new Database(path);
        const theirs = new Database(path);
        const begin = mine.transaction.bind(mine);

        vi.spyOn(mine, "transaction").mockImplementationOnce((work) => {
            claimRuntime(theirs, ELSEWHERE);

            return begin(work);
        });

        expect(() => {
            claimRuntime(mine);
        }).toThrow(`was written by a server running on ${ELSEWHERE}`);

        mine.close();
        theirs.close();
    });

    it("reads this runtime's file through a read-only connection", async () => {
        expect.assertions(1);

        const path = join(directory, "a.sqlite3");
        const writer = new Database(path);

        await createNodeShardKvStore(writer).put("key", 42);
        writer.close();

        const reader = new Database(path, { fileMustExist: true, readonly: true });

        await expect(createNodeShardKvStore(reader).get("key")).resolves.toBe(42);

        reader.close();
    });

    it("takes a file from before the runtime was recorded without writing to it", () => {
        expect.assertions(1);

        const path = join(directory, "a.sqlite3");
        const writer = new Database(path);

        writer.exec("CREATE TABLE _lunora_kv (key TEXT PRIMARY KEY, value BLOB NOT NULL)");
        writer.close();

        const reader = new Database(path, { fileMustExist: true, readonly: true });

        expect(() => {
            claimRuntime(reader, "Node");
        }).not.toThrow();

        reader.close();
    });

    it("closes the global tables' connection when the file is refused", () => {
        expect.assertions(2);

        const path = join(directory, "global.sqlite3");
        const other = new Database(path);

        claimRuntime(other, ELSEWHERE);
        other.close();

        const close = vi.spyOn(Database.prototype as { close: () => unknown }, "close");

        try {
            expect(() => createNodeGlobalStore({ path })).toThrow(`was written by a server running on ${ELSEWHERE}`);
            expect(close).toHaveBeenCalledTimes(1);
        } finally {
            close.mockRestore();
        }
    });

    it("leaves a database free for either runtime when the mail settings are refused", () => {
        expect.assertions(2);

        const database = new Database(":memory:");

        expect(() => createNodeMailHost(database, { env: { NODE_ENV: "production" } })).toThrow("MAIL_FROM");
        expect(database.prepare("SELECT name FROM sqlite_master").all()).toStrictEqual([]);

        database.close();
    });

    it.each(["wal", "delete"])("sets a queue up inside a transaction the caller has open, in journal mode %s", (mode) => {
        expect.assertions(2);

        const database = new Database(join(directory, "queue.sqlite3"));

        database.pragma(`journal_mode = ${mode}`);

        expect(() => {
            database.transaction(() => createNodeQueueHost(database, { onBatch: () => undefined, queues: {} }))();
        }).not.toThrow();
        expect(database.pragma("journal_mode", { simple: true })).toBe(mode);

        database.close();
    });

    it("records again after the transaction it recorded in was rolled back", () => {
        expect.assertions(2);

        const database = new Database(join(directory, "a.sqlite3"));
        const recorded = (): unknown[] => database.prepare("SELECT name FROM sqlite_master WHERE name = '_lunora_runtime'").all();

        expect(() => {
            database.transaction(() => {
                claimRuntime(database);
                throw new Error("rolled back");
            })();
        }).toThrow("rolled back");

        claimRuntime(database);

        expect(recorded()).toHaveLength(1);

        database.close();
    });

    it("switches a new file to WAL before it writes the record, and a refused one not at all", () => {
        expect.assertions(3);

        const fresh = new Database(join(directory, "fresh.sqlite3"));
        const pragma = vi.spyOn(fresh, "pragma");
        const transaction = vi.spyOn(fresh, "transaction");

        prepareDatabase(fresh);

        // In the journal a new file starts with, the record alone waits for the drive twice.
        expect(pragma.mock.invocationCallOrder[pragma.mock.calls.findIndex(([source]) => source === "journal_mode = WAL")]).toBeLessThan(
            transaction.mock.invocationCallOrder[0] as number,
        );

        fresh.close();

        const other = new Database(join(directory, "other.sqlite3"));

        claimRuntime(other, ELSEWHERE);

        expect(() => {
            prepareDatabase(other);
        }).toThrow(`was written by a server running on ${ELSEWHERE}`);
        expect(other.pragma("journal_mode", { simple: true })).toBe("delete");

        other.close();
    });

    it("opens a new file another process is switching to WAL at the same moment", () => {
        expect.assertions(3);

        const database = new Database(join(directory, "shared.sqlite3"));
        const pragma = vi.spyOn(database, "pragma").mockImplementationOnce(() => {
            throw Object.assign(new Error("database is locked"), { code: "SQLITE_BUSY" });
        });

        prepareDatabase(database);
        pragma.mockRestore();

        expect(database.pragma("journal_mode", { simple: true })).toBe("wal");
        expect(database.pragma("synchronous", { simple: true })).toBe(1);
        expect(() => {
            claimRuntime(database, ELSEWHERE);
        }).toThrow(`was written by a server running on ${HERE}`);

        database.close();
    });
});
