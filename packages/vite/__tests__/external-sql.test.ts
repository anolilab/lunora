import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import viteExternalSql from "../src/external-sql";

describe("viteExternalSql", () => {
    let root: string;

    beforeEach(() => {
        root = mkdtempSync(join(tmpdir(), "lunora-vite-external-sql-"));
        writeFileSync(join(root, "wrangler.jsonc"), JSON.stringify({ d1_databases: [{ binding: "DB" }] }), "utf8");
    });

    afterEach(() => {
        rmSync(root, { force: true, recursive: true });
    });

    it("reads a custom configPath, the config the worker boots, rather than the project's own", () => {
        expect.assertions(2);

        writeFileSync(join(root, "wrangler.custom.jsonc"), JSON.stringify({ d1_databases: [{ binding: "DB", remote: true }] }), "utf8");

        expect(viteExternalSql({ configPath: "wrangler.custom.jsonc" }, root, undefined)).toStrictEqual(["DB (D1)"]);
        expect(viteExternalSql({}, root, undefined)).toStrictEqual([]);
    });

    it("cannot tell, rather than reading the file, when a config customizer can change the bindings", () => {
        expect.assertions(2);

        expect(
            viteExternalSql(
                {
                    config: () => {
                        return { d1_databases: [{ binding: "DB", database_id: "x", remote: true }] };
                    },
                },
                root,
                undefined,
            ),
        ).toBeUndefined();
        expect(viteExternalSql({ config: { d1_databases: [{ binding: "DB", database_id: "x", remote: true }] } }, root, undefined)).toBeUndefined();
    });
});
