import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { externalSqlBindings, isLocalConnectionString } from "../src/cloudflare/external-sql";

describe("externalSqlBindings", () => {
    let root: string;
    let configPath: string;

    const config = (value: unknown): void => {
        writeFileSync(configPath, JSON.stringify(value), "utf8");
    };

    beforeEach(() => {
        root = mkdtempSync(join(tmpdir(), "lunora-external-sql-"));
        configPath = join(root, "wrangler.jsonc");
    });

    afterEach(() => {
        rmSync(root, { force: true, recursive: true });
    });

    it("names a remote D1 binding, unless the session starts no remote proxy", () => {
        expect.assertions(2);

        config({ d1_databases: [{ binding: "DB", remote: true }, { binding: "LOCAL" }] });

        expect(externalSqlBindings({ configPath, env: {}, projectRoot: root })).toStrictEqual(["DB (D1)"]);
        expect(externalSqlBindings({ configPath, env: {}, projectRoot: root, remoteProxy: false })).toStrictEqual([]);
    });

    it("names a Hyperdrive binding whose configured database is on another host", () => {
        expect.assertions(1);

        config({
            hyperdrive: [
                { binding: "SHARED", localConnectionString: "postgres://db.example.com:5432/app" },
                { binding: "LOOPBACK", localConnectionString: "postgres://127.0.0.1:5432/app" },
                { binding: "EMBEDDED" },
            ],
        });

        expect(externalSqlBindings({ configPath, env: {}, projectRoot: root })).toStrictEqual(["SHARED (Hyperdrive)"]);
    });

    it("names a Hyperdrive binding that the environment points at another host", () => {
        expect.assertions(2);

        config({ hyperdrive: [{ binding: "PG" }] });

        expect(
            externalSqlBindings({
                configPath,
                env: { CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_PG: "postgres://staging.example.com/app" },
                projectRoot: root,
            }),
        ).toStrictEqual(["PG (Hyperdrive)"]);
        expect(
            externalSqlBindings({ configPath, env: { CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_PG: "postgres://localhost:6543/app" }, projectRoot: root }),
        ).toStrictEqual([]);
    });

    it("names a remote Hyperdrive binding, which has no connection string to read, unless no remote proxy starts", () => {
        expect.assertions(2);

        config({ hyperdrive: [{ binding: "PG", remote: true }] });

        expect(externalSqlBindings({ configPath, env: {}, projectRoot: root })).toStrictEqual(["PG (Hyperdrive)"]);
        expect(externalSqlBindings({ configPath, env: {}, projectRoot: root, remoteProxy: false })).toStrictEqual([]);
    });

    it("cannot tell, rather than reporting none, for a config it cannot read", () => {
        expect.assertions(2);

        writeFileSync(configPath, "{ not jsonc", "utf8");

        expect(externalSqlBindings({ configPath, env: {}, projectRoot: root })).toBeUndefined();
        expect(externalSqlBindings({ configPath: join(root, "missing.jsonc"), env: {}, projectRoot: root })).toBeUndefined();
    });

    it("finds the project's own config, and cannot tell when wrangler would load a wrangler.toml instead", () => {
        expect.assertions(3);

        config({ d1_databases: [{ binding: "DB", remote: true }] });

        expect(externalSqlBindings({ configPath: undefined, env: {}, projectRoot: root })).toStrictEqual(["DB (D1)"]);

        rmSync(configPath);

        expect(externalSqlBindings({ configPath: undefined, env: {}, projectRoot: root })).toStrictEqual([]);

        writeFileSync(join(root, "wrangler.toml"), '[[d1_databases]]\nbinding = "DB"\nremote = true\n', "utf8");

        expect(externalSqlBindings({ configPath: undefined, env: {}, projectRoot: root })).toBeUndefined();
    });

    it("finds the project's config as wrangler dev does: wrangler.json first, looked up through the parents", () => {
        expect.assertions(2);

        config({ d1_databases: [{ binding: "DB" }] });
        writeFileSync(join(root, "wrangler.json"), JSON.stringify({ d1_databases: [{ binding: "DB", remote: true }] }), "utf8");

        expect(externalSqlBindings({ configPath: undefined, env: {}, projectRoot: root })).toStrictEqual(["DB (D1)"]);

        rmSync(configPath);
        mkdirSync(join(root, "app"));

        expect(externalSqlBindings({ configPath: undefined, env: {}, projectRoot: join(root, "app") })).toStrictEqual(["DB (D1)"]);
    });

    it("cannot tell when wrangler would follow a build's .wrangler/deploy/config.json redirect", () => {
        expect.assertions(2);

        config({ d1_databases: [{ binding: "DB" }] });
        mkdirSync(join(root, ".wrangler", "deploy"), { recursive: true });
        writeFileSync(join(root, ".wrangler", "deploy", "config.json"), JSON.stringify({ configPath: "../../dist/wrangler.json" }), "utf8");

        expect(externalSqlBindings({ configPath: undefined, env: {}, projectRoot: root })).toBeUndefined();
        expect(externalSqlBindings({ configPath, env: {}, projectRoot: root })).toStrictEqual([]);
    });

    it("names a remote binding a trigger can write deployed data through, unless the session starts no remote proxy", () => {
        expect.assertions(2);

        config({
            ai: { binding: "AI", remote: true },
            kv_namespaces: [{ binding: "CACHE", id: "x", remote: true }, { binding: "LOCAL_KV" }],
            queues: { producers: [{ binding: "JOBS", queue: "jobs", remote: true }] },
            r2_buckets: [{ binding: "FILES", remote: true }],
            send_email: [{ destination_address: "ops@example.com", name: "EMAIL", remote: true }, { name: "LOCAL_EMAIL" }],
            services: [{ binding: "MAILER", remote: true, service: "mailer" }],
            vectorize: [{ binding: "INDEX", remote: true }],
        });

        expect(externalSqlBindings({ configPath, env: {}, projectRoot: root })).toStrictEqual([
            "CACHE (KV)",
            "FILES (R2)",
            "JOBS (Queue)",
            "MAILER (Service)",
            "INDEX (Vectorize)",
            "EMAIL (send_email)",
        ]);
        expect(externalSqlBindings({ configPath, env: {}, projectRoot: root, remoteProxy: false })).toStrictEqual([]);
    });

    it("names AI Search and Artifacts bindings, which reach the deployed service without remote: true", () => {
        expect.assertions(2);

        config({
            ai_search: [{ binding: "SEARCH", instance_name: "docs" }],
            ai_search_namespaces: [{ binding: "AI_SEARCH", namespace: "default" }],
            artifacts: [{ binding: "ARTIFACTS", namespace: "app" }],
        });

        expect(externalSqlBindings({ configPath, env: {}, projectRoot: root })).toStrictEqual([
            "SEARCH (AI Search)",
            "AI_SEARCH (AI Search namespace)",
            "ARTIFACTS (Artifacts)",
        ]);
        expect(externalSqlBindings({ configPath, env: {}, projectRoot: root, remoteProxy: false })).toStrictEqual([
            "SEARCH (AI Search)",
            "AI_SEARCH (AI Search namespace)",
            "ARTIFACTS (Artifacts)",
        ]);
    });

    it("reads the selected wrangler environment's own arrays", () => {
        expect.assertions(1);

        config({ d1_databases: [{ binding: "DB" }], env: { staging: { d1_databases: [{ binding: "DB", remote: true }] } } });

        expect(externalSqlBindings({ configPath, env: {}, environment: "staging", projectRoot: root })).toStrictEqual(["DB (D1)"]);
    });
});

describe("isLocalConnectionString", () => {
    it("takes loopback addresses, localhost and a Unix socket as local", () => {
        expect.assertions(1);

        expect(
            [
                "postgres://127.0.0.1:5432/app",
                "postgres://127.10.0.2/app",
                "postgres://localhost/app",
                "postgres://[::1]:5432/app",
                "postgres:///app",
                "postgres:///app?host=%2Fvar%2Frun%2Fpostgresql",
                "postgres://localhost/app?host=127.0.0.1",
                "postgres:///app?hostaddr=127.0.0.1",
            ].map((value) => isLocalConnectionString(value)),
        ).toStrictEqual([true, true, true, true, true, true, true, true]);
    });

    it("does not take a DNS name that starts with 127. or a remote ?host= or ?hostaddr= as local", () => {
        expect.assertions(1);

        expect(
            [
                "postgres://127.example.com/app",
                "postgres://127.0.0.1.nip.io/app",
                "postgres://127.0.0.256/app",
                "postgres:///app?host=db.example.com",
                "postgres://localhost/app?host=db.example.com",
                "postgres:///app?hostaddr=203.0.113.5",
                "postgres://localhost/app?hostaddr=203.0.113.5",
                "not a url",
            ].map((value) => isLocalConnectionString(value)),
        ).toStrictEqual([false, false, false, false, false, false, false, false]);
    });
});
