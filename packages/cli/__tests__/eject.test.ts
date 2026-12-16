import type { WranglerConfigShape } from "@lunora/config/cloudflare";
import { describe, expect, it } from "vitest";

import type { EjectPorts } from "../src/util/eject";
import { byoConfig, runEject } from "../src/util/eject";

/** `lunora cloud eject` — the no-lock-in exit hatch (GAPS.md D2). */

const target = {
    projectSlug: "acme-app",
    scriptName: "acme-app-v3",
    url: "https://acme-app.lunora.app",
};

/** A project that binds more than the old hard-coded template knew about. */
const PROJECT: Record<string, unknown> & WranglerConfigShape = {
    account_id: "old-account",
    assets: { binding: "ASSETS", directory: "./dist/client" },
    compatibility_date: "2026-06-10",
    d1_databases: [{ binding: "GLOBAL_DB", database_id: "d1-old", database_name: "acme-db" }],
    durable_objects: { bindings: [{ class_name: "ShardDO", name: "SHARD" }] },
    env: { staging: { kv_namespaces: [{ binding: "CACHE", id: "kv-staging" }] } },
    kv_namespaces: [{ binding: "CACHE", id: "kv-old" }],
    main: "src/worker.ts",
    migrations: [{ new_sqlite_classes: ["ShardDO"], tag: "v1" }],
    name: "acme-local",
    queues: { consumers: [{ queue: "jobs" }], producers: [{ binding: "JOBS", queue: "jobs" }] },
    r2_buckets: [{ binding: "UPLOADS", bucket_name: "acme-uploads" }],
    services: [{ binding: "AUTH", service: "auth-worker" }],
};

const SNAPSHOT = '{"table":"users","row":{}}\n{"end":true,"rows":1}\n';

/** `text` as the control plane streams it, in chunks that split its lines. */
const streamOf = (text: string): ReadableStream<Uint8Array> => {
    const bytes = new TextEncoder().encode(text);

    return new ReadableStream({
        start: (controller) => {
            for (let offset = 0; offset < bytes.length; offset += 7) {
                controller.enqueue(bytes.slice(offset, offset + 7));
            }

            controller.close();
        },
    });
};

const fakePorts = (written: Map<string, string>, over: Partial<EjectPorts> = {}): EjectPorts => {
    return {
        fetchPackage: () => Promise.resolve({ ...target, snapshot: streamOf(SNAPSHOT) }),
        outputDirectory: "eject",
        project: { config: PROJECT, configDirectory: ".." },
        // Like the CLI's writer: a stream that errors leaves no file.
        writeFile: async (name, content) => {
            written.set(name, typeof content === "string" ? content : await new Response(content).text());
        },
        ...over,
    };
};

describe(byoConfig, () => {
    it("keeps every binding the project has and replaces the old account's ids with create commands", () => {
        expect.assertions(6);

        const config = byoConfig(PROJECT, target) as Record<string, unknown>;

        expect(config["name"]).toBe("acme-app-v3");
        expect(config["account_id"]).toBeUndefined();
        expect(config["d1_databases"]).toStrictEqual([
            { binding: "GLOBAL_DB", database_id: "<create with: wrangler d1 create acme-db>", database_name: "acme-db" },
        ]);
        expect(config["kv_namespaces"]).toStrictEqual([{ binding: "CACHE", id: "<create with: wrangler kv namespace create CACHE>" }]);
        // A wrangler environment names resources in the old account just the same.
        expect(JSON.stringify(config["env"])).not.toContain("kv-staging");
        expect(config["r2_buckets"]).toStrictEqual(PROJECT.r2_buckets);
    });

    it("does not mutate the project's config", () => {
        expect.assertions(1);

        byoConfig(PROJECT, target);

        expect(PROJECT.kv_namespaces?.[0]?.id).toBe("kv-old");
    });
});

describe(runEject, () => {
    it("writes the snapshot, the BYO config, the Alchemy program and the README", async () => {
        expect.assertions(8);

        const written = new Map<string, string>();
        const result = await runEject(fakePorts(written));

        expect(result.files).toStrictEqual(["export.ndjson", "wrangler.jsonc", "alchemy.run.ts", "README.md"]);
        expect(written.get("export.ndjson")).toBe(SNAPSHOT);

        const wrangler = JSON.parse(written.get("wrangler.jsonc") ?? "") as WranglerConfigShape;

        // The file moved into ./eject, so its relative paths are rebased onto the project.
        expect([wrangler.main, wrangler.assets?.directory]).toStrictEqual(["../src/worker.ts", "../dist/client"]);

        const program = written.get("alchemy.run.ts") ?? "";

        // eslint-disable-next-line no-secrets/no-secrets -- emitted Alchemy source, not a credential
        expect(program).toContain(`Cloudflare.R2.Bucket("UPLOADS", { name: "acme-uploads" })`);
        expect(program).toContain(`Cloudflare.Queues.Consumer("jobs-consumer"`);
        // Alchemy runs from the project directory, so the program keeps the config's own paths.
        expect(program).toContain(`main: "src/worker.ts",`);

        const readme = written.get("README.md") ?? "";

        expect(readme).toContain("wrangler r2 bucket create acme-uploads");
        expect(readme).toContain("https://acme-app.lunora.app");
    });

    it("keeps a bucket's and a database's jurisdiction in the program and in the create commands", async () => {
        expect.assertions(5);

        const written = new Map<string, string>();
        const project = {
            ...PROJECT,
            d1_databases: [{ binding: "GLOBAL_DB", database_id: "d1-old", database_name: "acme-db", jurisdiction: "eu" }],
            r2_buckets: [{ binding: "UPLOADS", bucket_name: "acme-uploads", jurisdiction: "eu" }],
        };

        await runEject(fakePorts(written, { project: { config: project, configDirectory: ".." } }));

        const program = written.get("alchemy.run.ts") ?? "";
        const readme = written.get("README.md") ?? "";

        expect(program).toContain(`{ name: "acme-uploads", jurisdiction: "eu" }`);
        expect(program).toContain(`{ name: "acme-db", jurisdiction: "eu" }`);
        expect(readme).toContain("wrangler r2 bucket create acme-uploads --jurisdiction=eu");
        expect(readme).toContain("wrangler d1 create acme-db --jurisdiction=eu");
        expect(readme).toContain("alchemy@2.0.0-beta.88");
    });

    it("asks for a bucket name instead of printing a create command with none", async () => {
        expect.assertions(1);

        const written = new Map<string, string>();
        const project = { ...PROJECT, r2_buckets: [{ binding: "UPLOADS", bucket_name: "" }] };

        await runEject(fakePorts(written, { project: { config: project, configDirectory: ".." } }));

        expect(written.get("README.md")).toContain("wrangler r2 bucket create '<bucket name>'");
    });

    it("puts the jurisdiction in the config's database placeholder, top level and per environment", () => {
        expect.assertions(2);

        const project: Record<string, unknown> & WranglerConfigShape = {
            ...PROJECT,
            d1_databases: [{ binding: "DB", database_id: "d1-old", database_name: "acme-db", jurisdiction: "eu" }],
            env: { staging: { d1_databases: [{ binding: "DB", database_id: "d1-staging", database_name: "acme-staging", jurisdiction: "eu" }] } },
        };
        const config = byoConfig(project, target) as Record<string, unknown>;

        expect(JSON.stringify(config["d1_databases"])).toContain("<create with: wrangler d1 create acme-db --jurisdiction=eu>");
        expect(JSON.stringify(config["env"])).toContain("<create with: wrangler d1 create acme-staging --jurisdiction=eu>");
    });

    it("keeps a jurisdiction with shell syntax one literal argument in the README commands", async () => {
        expect.assertions(2);

        const written = new Map<string, string>();
        const project = { ...PROJECT, r2_buckets: [{ binding: "UPLOADS", bucket_name: "acme-uploads", jurisdiction: "eu; touch pwned" }] };

        await runEject(fakePorts(written, { project: { config: project, configDirectory: ".." } }));

        const readme = written.get("README.md") ?? "";

        expect(readme).toContain("wrangler r2 bucket create acme-uploads --jurisdiction='eu; touch pwned'");
        expect(readme).not.toContain("--jurisdiction=eu; touch pwned");
    });

    it("lists the create commands for resources declared only under an environment, one per namespace", async () => {
        expect.assertions(3);

        const written = new Map<string, string>();
        const project: Record<string, unknown> & WranglerConfigShape = {
            ...PROJECT,
            env: {
                production: {
                    kv_namespaces: [{ binding: "CACHE", id: "kv-production" }],
                    r2_buckets: [{ binding: "VAULT", bucket_name: "acme-vault", jurisdiction: "eu" }],
                },
            },
        };

        await runEject(fakePorts(written, { project: { config: project, configDirectory: ".." } }));

        const readme = written.get("README.md") ?? "";

        expect(readme).toContain("wrangler r2 bucket create acme-vault --jurisdiction=eu");
        // PROJECT also binds a `CACHE` namespace, but it is a different one, so the command appears twice.
        expect(readme.split("wrangler kv namespace create CACHE").length - 1).toBe(2);
        expect(readme).toContain("wrangler queues create jobs");
    });

    it("lists a resource named in two sections once, a dead-letter queue, and placeholders that paste into a shell", async () => {
        expect.assertions(5);

        const written = new Map<string, string>();
        const project: Record<string, unknown> & WranglerConfigShape = {
            ...PROJECT,
            // `acme-uploads` is also the top-level bucket: the same name is the same bucket.
            env: {
                production: {
                    queues: { consumers: [{ dead_letter_queue: "jobs-dlq", queue: "jobs" }] },
                    r2_buckets: [{ binding: "UPLOADS", bucket_name: "acme-uploads" }],
                },
            },
            hyperdrive: [{ binding: "PG", id: "hd" }],
            vectorize: [{ binding: "SEARCH", index_name: "posts" }],
        };

        await runEject(fakePorts(written, { project: { config: project, configDirectory: ".." } }));

        const readme = written.get("README.md") ?? "";

        expect(readme.split("wrangler r2 bucket create acme-uploads").length - 1).toBe(1);
        expect(readme.split("wrangler queues create jobs\n").length - 1).toBe(1);
        expect(readme).toContain("wrangler queues create jobs-dlq");
        expect(readme).toContain("wrangler vectorize create posts --dimensions='<n>' --metric=cosine");
        expect(readme).toContain("wrangler hyperdrive create PG --connection-string='<your database url>'");
    });

    it("names a database with a blank name after its binding, in the README and the config placeholder, and pins exact versions", async () => {
        expect.assertions(4);

        const written = new Map<string, string>();
        const project: Record<string, unknown> & WranglerConfigShape = {
            ...PROJECT,
            d1_databases: [{ binding: "DB", database_id: "d1-old", database_name: "", jurisdiction: "eu" }],
        };

        await runEject(fakePorts(written, { project: { config: project, configDirectory: ".." } }));

        const readme = written.get("README.md") ?? "";

        expect(readme).toContain("wrangler d1 create DB --jurisdiction=eu");
        expect(readme).not.toContain("wrangler d1 create '' ");
        expect(written.get("wrangler.jsonc")).toContain("<create with: wrangler d1 create DB --jurisdiction=eu>");
        expect(readme).toContain("npm install -D --save-exact @alchemy.run/cloudflare@2.0.0-beta.88");
    });

    it("quotes resource names with shell syntax and skips malformed entries instead of failing after writing", async () => {
        expect.assertions(3);

        const written = new Map<string, string>();
        // What a hand-edited wrangler.jsonc can hold, which the config type does not.
        const hostile = JSON.parse(
            '{"r2_buckets":[{"binding":"A","bucket_name":"a; touch pwned"}],"env":{"staging":{"r2_buckets":[null,"x",{"binding":"B","bucket_name":"b"}]}}}',
        ) as WranglerConfigShape;
        const project: Record<string, unknown> & WranglerConfigShape = { ...PROJECT, ...hostile };

        await runEject(fakePorts(written, { project: { config: project, configDirectory: ".." } }));

        const readme = written.get("README.md") ?? "";

        expect(readme).toContain("wrangler r2 bucket create 'a; touch pwned'");
        expect(readme).not.toContain("bucket create a; touch pwned");
        expect(readme).toContain("wrangler r2 bucket create b");
    });

    it("rejects a jurisdiction that is not a string before fetching or writing anything", async () => {
        expect.assertions(4);

        // What a hand-edited wrangler.jsonc can hold, which the config type does not.
        const topLevel = JSON.parse('{"r2_buckets":[{"binding":"UPLOADS","bucket_name":"u","jurisdiction":null}]}') as WranglerConfigShape;
        const inEnvironment = JSON.parse('{"env":{"staging":{"d1_databases":[{"binding":"DB","jurisdiction":5}]}}}') as WranglerConfigShape;
        const written = new Map<string, string>();
        let fetched = false;
        const ports = (config: WranglerConfigShape): EjectPorts =>
            fakePorts(written, {
                fetchPackage: () => {
                    fetched = true;

                    return Promise.resolve({ ...target, snapshot: streamOf(SNAPSHOT) });
                },
                project: { config, configDirectory: ".." },
            });

        await expect(runEject(ports(topLevel))).rejects.toThrow("r2_buckets[0].jurisdiction must be a string, got null");
        await expect(runEject(ports(inEnvironment))).rejects.toThrow("env.staging.d1_databases[0].jurisdiction must be a string, got 5");
        expect(written.size).toBe(0);
        expect(fetched).toBe(false);
    });

    it("reports what the Alchemy program cannot carry, in the result and the README", async () => {
        expect.assertions(2);

        const written = new Map<string, string>();
        const result = await runEject(fakePorts(written));

        expect(result.unsupported).toStrictEqual([
            'd1_databases "GLOBAL_DB" (the program applies no SQL migrations: run lunora migrate apply once the Worker is deployed)',
            "env",
            "services",
        ]);
        expect(written.get("README.md")).toContain("- services");
    });

    /**
     * A half-written eject directory is worse than none: it looks like a backup
     * and is not one. The fetch therefore has to complete before the first write.
     */
    it("writes nothing when the export fails", async () => {
        expect.assertions(2);

        const written = new Map<string, string>();

        await expect(runEject(fakePorts(written, { fetchPackage: () => Promise.reject(new Error("export failed")) }))).rejects.toThrow("export failed");
        expect(written.size).toBe(0);
    });

    it.each([
        ["no end marker", '{"table":"users","row":{}}\n'],
        ["a marker counting more rows than arrived", '{"table":"users","row":{}}\n{"end":true,"rows":2}\n'],
        ["nothing at all", ""],
    ])("writes nothing when the streamed snapshot has %s — it was cut short after the 200", async (_case, body) => {
        expect.assertions(2);

        const written = new Map<string, string>();

        await expect(runEject(fakePorts(written, { fetchPackage: () => Promise.resolve({ ...target, snapshot: streamOf(body) }) }))).rejects.toThrow(
            /no end marker with a matching row count/,
        );
        expect(written.size).toBe(0);
    });
});
