import { mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import viteSessionWorker from "../src/external-sql";

describe("viteSessionWorker", () => {
    let root: string;

    const select = (wranglerConfigPath?: string) => {
        return { environment: undefined, root, wranglerConfigPath };
    };

    beforeEach(() => {
        root = mkdtempSync(join(tmpdir(), "lunora-vite-external-sql-"));
        writeFileSync(join(root, "wrangler.jsonc"), JSON.stringify({ d1_databases: [{ binding: "DB" }] }), "utf8");
        writeFileSync(join(root, "wrangler.custom.jsonc"), JSON.stringify({ d1_databases: [{ binding: "DB", remote: true }] }), "utf8");
    });

    afterEach(() => {
        rmSync(root, { force: true, recursive: true });
    });

    it("reads a custom configPath, the config the worker boots, rather than the project's own", () => {
        expect.assertions(2);

        expect(viteSessionWorker({ configPath: "wrangler.custom.jsonc" }, select()).externalSql).toStrictEqual(["DB (D1)"]);
        expect(viteSessionWorker({}, select())).toStrictEqual({ configStamp: expect.any(String), devVariablesDirectory: root, externalSql: [] });
    });

    it("stamps the configs it read, so an edit that is reverted before the next reading still shows", () => {
        expect.assertions(2);

        const before = viteSessionWorker({}, select());

        // The same content written again: only the write itself tells the readings apart.
        utimesSync(join(root, "wrangler.jsonc"), new Date(1_000_000), new Date(1_000_000));

        const after = viteSessionWorker({}, select());

        expect(after.externalSql).toStrictEqual(before.externalSql);
        expect(after.configStamp).not.toBe(before.configStamp);
    });

    it("reads the config the plugin's config-path variable names under Vite's root when configPath is unset", () => {
        expect.assertions(2);

        expect(viteSessionWorker({}, select("wrangler.custom.jsonc")).externalSql).toStrictEqual(["DB (D1)"]);
        expect(viteSessionWorker({ configPath: "wrangler.jsonc" }, select("wrangler.custom.jsonc")).externalSql).toStrictEqual([]);
    });

    it("reads each auxiliary Worker's config, and cannot tell for one with a customizer or no configPath", () => {
        expect.assertions(3);

        writeFileSync(join(root, "mailer.jsonc"), JSON.stringify({ r2_buckets: [{ binding: "FILES", remote: true }] }), "utf8");

        expect(viteSessionWorker({ auxiliaryWorkers: [{ configPath: "mailer.jsonc" }] }, select()).externalSql).toStrictEqual(["FILES (R2)"]);
        expect(viteSessionWorker({ auxiliaryWorkers: [{ config: {}, configPath: "wrangler.jsonc" }] }, select()).externalSql).toBeUndefined();
        expect(viteSessionWorker({ auxiliaryWorkers: [{ config: {} }] }, select()).externalSql).toBeUndefined();
    });

    it("cannot tell, rather than reading the file, when a config customizer can change the bindings", () => {
        expect.assertions(2);

        expect(
            viteSessionWorker(
                {
                    config: () => {
                        return { d1_databases: [{ binding: "DB", database_id: "x", remote: true }] };
                    },
                },
                select(),
            ).externalSql,
        ).toBeUndefined();
        expect(viteSessionWorker({ config: { d1_databases: [{ binding: "DB", database_id: "x", remote: true }] } }, select()).externalSql).toBeUndefined();
    });
});
