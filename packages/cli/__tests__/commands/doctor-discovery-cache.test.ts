import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { DiscoveryCache } from "@lunora/config";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { runDoctor } from "../../src/commands/doctor/handler";

interface CacheRecord {
    computed: string[];
    requested: string[];
}

const { records } = vi.hoisted(() => {
    return { records: [] as CacheRecord[] };
});

// Each schema parse builds its own ts program, so doctor's three schema readers must share one memo.
vi.mock(import("@lunora/config"), async (importOriginal) => {
    const actual = await importOriginal();

    return {
        ...actual,
        createDiscoveryCache: (): DiscoveryCache => {
            const inner = actual.createDiscoveryCache();
            const record: CacheRecord = { computed: [], requested: [] };

            records.push(record);

            return {
                clear: inner.clear,
                memo: <T>(key: string, compute: () => T): T => {
                    record.requested.push(key);

                    return inner.memo(key, () => {
                        record.computed.push(key);

                        return compute();
                    });
                },
            };
        },
    };
});

const WRANGLER = JSON.stringify({
    compatibility_date: "2026-10-01",
    d1_databases: [{ binding: "DB", database_id: "11111111-2222-3333-4444-555555555555" }],
    durable_objects: { bindings: [{ class_name: "ShardDO", name: "SHARD" }] },
    migrations: [{ new_sqlite_classes: ["ShardDO"], tag: "v1" }],
    name: "demo",
});

const SCHEMA = `import { defineSchema, defineTable, v } from "@lunora/server";

export const schema = defineSchema({
    docs: defineTable({ body: v.string() }),
});
`;

let workdir: string;

describe("runDoctor discovery cache", () => {
    beforeEach(() => {
        workdir = mkdtempSync(join(tmpdir(), "lunora-cli-doctor-cache-"));
        records.length = 0;
    });

    afterEach(() => {
        rmSync(workdir, { force: true, recursive: true });
    });

    it("parses the schema once for every check that reads it", async () => {
        expect.assertions(3);

        writeFileSync(join(workdir, "wrangler.jsonc"), WRANGLER, "utf8");
        mkdirSync(join(workdir, "lunora"));
        writeFileSync(join(workdir, "lunora", "schema.ts"), SCHEMA, "utf8");

        const silent = (): number => 0;

        await runDoctor({ cwd: workdir, logger: { error: silent, info: silent, success: silent, warn: silent } });

        const schemaKeys = (keys: ReadonlyArray<string>): ReadonlyArray<string> => keys.filter((key) => key.startsWith("schema:"));

        expect(records).toHaveLength(1);
        // The wrangler validator, the Vectorize metadata check and binding inference.
        expect(schemaKeys(records[0]?.requested ?? []).length).toBeGreaterThanOrEqual(3);
        expect(schemaKeys(records[0]?.computed ?? [])).toHaveLength(1);
    });
});
