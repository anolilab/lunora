import { describe, expect, it } from "vitest";

import type { WranglerConfigShape } from "../src/cloudflare/wrangler-to-alchemy";
import { wranglerToAlchemy } from "../src/cloudflare/wrangler-to-alchemy";

const BASE: WranglerConfigShape = { main: "src/server/index.ts", name: "my-app" };

describe("wranglerToAlchemy", () => {
    it("emits an Alchemy 2 stack program for a config with no bindings", () => {
        expect.assertions(6);

        const { source, unsupported } = wranglerToAlchemy(BASE);

        expect(source).toContain(`import { AdoptPolicy, Stack } from "alchemy";`);
        expect(source).toContain(`import { localState } from "alchemy/State";`);
        expect(source).toContain(`import * as Cloudflare from "@alchemy.run/cloudflare";`);
        expect(source).toContain(`    "my-app",\n    { providers: Cloudflare.providers(), state: localState() },`);
        expect(source).toContain(
            `const worker = yield* Cloudflare.Workers.Worker("Worker", {\n            name: "my-app",\n            main: "src/server/index.ts",\n        });`,
        );
        expect(unsupported).toStrictEqual([]);
    });

    it("adopts existing resources rather than creating alongside them", () => {
        expect.assertions(3);

        const { source } = wranglerToAlchemy({
            ...BASE,
            d1_databases: [{ binding: "DB", database_id: "abc123", database_name: "my-app-db" }],
        });

        // Alchemy 2 adopts on `read`, which matches the physical name — so the
        // name must be the one wrangler created, never a generated one.
        expect(source).toContain(`const DB = yield* Cloudflare.D1.Database("DB", { name: "my-app-db" });`);
        // A wrangler-deployed Worker reads as unowned; without the adopt policy
        // the planner fails with OwnedBySomeoneElse instead of taking it over.
        expect(source).toContain(".pipe(AdoptPolicy.adopt(true)),");
        // `database_id` is Cloudflare's handle, not an Alchemy input.
        expect(source).not.toContain("abc123");
    });

    it("declares every provisioned kind by its physical name and binds it on env", () => {
        expect.assertions(6);

        const { source } = wranglerToAlchemy({
            ...BASE,
            kv_namespaces: [{ binding: "CACHE", id: "kv-id" }],
            queues: { producers: [{ binding: "JOBS", queue: "jobs" }] },
            r2_buckets: [{ binding: "FILES", bucket_name: "files" }],
            vectorize: [{ binding: "SEARCH", index_name: "posts" }],
        });

        expect(source).toContain(`Cloudflare.R2.Bucket("FILES", { name: "files" })`);
        expect(source).toContain(`Cloudflare.Queues.Queue("JOBS", { name: "jobs" })`);
        // eslint-disable-next-line no-secrets/no-secrets -- emitted Alchemy source, not a credential
        expect(source).toContain(`Cloudflare.Vectorize.Index("SEARCH", { name: "posts" })`);
        // KV adopts by title and wrangler has only the id — the emitted source says so.
        expect(source).toContain(`Cloudflare.KV.Namespace("CACHE", { title: "CACHE" })`);
        expect(source).toMatch(/Adopted by title/u);
        expect(source).toContain("                FILES,\n");
    });

    it("carries a D1 and R2 jurisdiction, which cannot be changed once the resource exists", () => {
        expect.assertions(3);

        const { source, unsupported } = wranglerToAlchemy({
            ...BASE,
            d1_databases: [{ binding: "DB", database_name: "db", jurisdiction: "eu" }],
            r2_buckets: [
                { binding: "SHOTS", bucket_name: "shots", jurisdiction: "eu" },
                { binding: "PLAIN", bucket_name: "plain" },
            ],
        });

        expect(source).toContain(`Cloudflare.D1.Database("DB", { name: "db", jurisdiction: "eu" })`);
        expect(source).toContain(`Cloudflare.R2.Bucket("SHOTS", { name: "shots", jurisdiction: "eu" })`);
        expect(unsupported).toStrictEqual([`d1_databases "DB" (the program applies no SQL migrations: run lunora migrate apply once the Worker is deployed)`]);
    });

    it("stops on a jurisdiction that is not a string rather than creating the resource in the default one", () => {
        expect.assertions(2);

        // What a hand-edited wrangler.jsonc can hold, which the config type does not.
        const buckets = JSON.parse('{"r2_buckets":[{"binding":"SHOTS","bucket_name":"shots","jurisdiction":null}]}') as WranglerConfigShape;
        const databases = JSON.parse('{"d1_databases":[{"binding":"DB","database_name":"db","jurisdiction":5}]}') as WranglerConfigShape;

        expect(() => wranglerToAlchemy({ ...BASE, ...buckets })).toThrow('r2_buckets "SHOTS".jurisdiction must be a string, got null');
        expect(() => wranglerToAlchemy({ ...BASE, ...databases })).toThrow('d1_databases "DB".jurisdiction must be a string, got 5');
    });

    it("reports a database that has a real id but no name, since adoption matches the name", () => {
        expect.assertions(2);

        const { source, unsupported } = wranglerToAlchemy({
            ...BASE,
            d1_databases: [
                { binding: "DB", database_id: "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d" },
                { binding: "NAMED", database_id: "1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e", database_name: "named-db" },
                // Eject and `lunora init` leave a placeholder: no database exists yet, so there is nothing to mismatch.
                { binding: "FRESH", database_id: "<create with: wrangler d1 create FRESH>" },
            ],
        });

        expect(unsupported).toContain(`d1_databases "DB" (has a database_id but no database_name, so Alchemy would look for a database named "DB")`);
        expect(source).toContain(`Cloudflare.D1.Database("DB", { name: "DB" })`);
    });

    it("treats a blank database name as missing and keeps a multiline binding on one line", () => {
        expect.assertions(3);

        const { source, unsupported } = wranglerToAlchemy({
            ...BASE,
            d1_databases: [
                { binding: "BLANK", database_id: "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d", database_name: "" },
                { binding: "TWO\nLINES", database_id: "1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e" },
            ],
        });

        expect(unsupported).toHaveLength(4);
        expect(unsupported.some((entry) => entry.includes("\n"))).toBe(false);
        expect(source).toContain(`Cloudflare.D1.Database("BLANK", { name: "BLANK" })`);
    });

    it("reports a list entry that is not an object, and a list that is not a list, instead of stopping on it", () => {
        expect.assertions(5);

        const config = JSON.parse(
            '{"d1_databases":[null,{"binding":"DB","database_name":"db"}],"kv_namespaces":"oops","durable_objects":{"bindings":[null]},"queues":{"producers":[null]}}',
        ) as WranglerConfigShape;
        const { source, unsupported } = wranglerToAlchemy({ ...BASE, ...config });

        expect(source).toContain(`Cloudflare.D1.Database("DB", { name: "db" })`);
        expect(unsupported).toContain(`d1_databases[0] (not an object, so it was left out: correct or remove it)`);
        expect(unsupported).toContain("kv_namespaces (not a list, so it was left out: correct or remove it)");
        expect(unsupported).toContain("durable_objects.bindings[0] (not an object, so it was left out: correct or remove it)");
        expect(unsupported).toContain("queues.producers[0] (not an object, so it was left out: correct or remove it)");
    });

    it("reports the D1 and R2 entries of a resources-only program without stopping on a null one", () => {
        expect.assertions(2);

        const config = JSON.parse('{"d1_databases":[null],"r2_buckets":[null,{"binding":"FILES","bucket_name":"files"}]}') as WranglerConfigShape;
        const { source, unsupported } = wranglerToAlchemy({ ...BASE, ...config }, { resourcesOnly: true });

        expect(source).toContain(`Cloudflare.R2.Bucket("FILES", { name: "files" })`);
        expect(unsupported).toContain("d1_databases[0] (not an object, so it was left out: correct or remove it)");
    });

    it("reports minify, keep_names and keep_vars, which the program does not set, instead of dropping them", () => {
        expect.assertions(3);

        const { source, unsupported } = wranglerToAlchemy({ ...BASE, keep_names: false, keep_vars: true, minify: true } as WranglerConfigShape);

        expect(unsupported).toStrictEqual([
            "keep_names (not emitted: the program does not set how the Worker is bundled)",
            "keep_vars (not emitted, and whether Alchemy keeps dashboard-set vars on deploy is not checked)",
            "minify (not emitted: the program does not set the Worker's bundle minification)",
        ]);
        expect(source).not.toContain("minify");
        expect(source).not.toContain("keep_vars");
    });

    it("reports account_id in a full program too, since the account comes from CLOUDFLARE_ACCOUNT_ID there as well", () => {
        expect.assertions(2);

        const { source, unsupported } = wranglerToAlchemy({ ...BASE, account_id: "acct-1" } as WranglerConfigShape);

        expect(unsupported).toStrictEqual(["account_id (the program selects the account through CLOUDFLARE_ACCOUNT_ID, so deploy it with that account's id)"]);
        expect(source).not.toContain("acct-1");
    });

    it("names the Alchemy version pair the program runs on", () => {
        expect.assertions(3);

        const { source } = wranglerToAlchemy(BASE);

        expect(source).toContain("alchemy@2.0.0-beta.88");
        expect(source).toContain("@alchemy.run/cloudflare@2.0.0-beta.88");
        expect(source).toContain("effect@4.2.1");
    });

    it("binds the binding-only kinds as env descriptors", () => {
        expect.assertions(4);

        const { source } = wranglerToAlchemy({
            ...BASE,
            ai: { binding: "AI" },
            analytics_engine_datasets: [{ binding: "EVENTS", dataset: "events" }],
            browser: { binding: "BROWSER" },
            images: { binding: "IMAGES" },
        });

        expect(source).toContain(`AI: Cloudflare.Workers.AI("AI"),`);
        expect(source).toContain(`BROWSER: Cloudflare.Workers.Browser("BROWSER"),`);
        expect(source).toContain(`IMAGES: Cloudflare.Images.Images("IMAGES"),`);
        // eslint-disable-next-line no-secrets/no-secrets -- emitted Alchemy source, not a credential
        expect(source).toContain(`EVENTS: Cloudflare.AnalyticsEngine.Dataset("EVENTS", { dataset: "events" }),`);
    });

    it("binds Durable Objects and flags a KV-backed class, since Alchemy 2 creates new classes on SQLite", () => {
        expect.assertions(4);

        const { source, unsupported } = wranglerToAlchemy({
            ...BASE,
            durable_objects: {
                bindings: [
                    { class_name: "ShardDO", name: "SHARD" },
                    { class_name: "PlainDO", name: "PLAIN" },
                    { class_name: "OtherDO", name: "OTHER", script_name: "other-worker" },
                ],
            },
            migrations: [{ new_sqlite_classes: ["ShardDO"] }, { new_classes: ["PlainDO"] }],
        });

        // eslint-disable-next-line no-secrets/no-secrets -- emitted Alchemy source, not a credential
        expect(source).toContain(`SHARD: Cloudflare.Workers.DurableObject("SHARD", { className: "ShardDO" }),`);
        expect(source).toMatch(/"PlainDO" is KV-backed/u);
        // eslint-disable-next-line no-secrets/no-secrets -- emitted Alchemy source, not a credential
        expect(source).toContain(`OTHER: Cloudflare.Workers.DurableObject("OTHER", { className: "OtherDO", scriptName: "other-worker" }),`);
        expect(unsupported).toStrictEqual([]);
    });

    it("attaches queue consumers to the worker, declaring a consumed queue nothing produces to", () => {
        expect.assertions(3);

        const { source } = wranglerToAlchemy({
            ...BASE,
            queues: {
                consumers: [{ dead_letter_queue: "dlq", max_batch_size: 5, max_batch_timeout: 2, queue: "jobs" }, { queue: "inbound" }],
                producers: [{ binding: "JOBS", queue: "jobs" }],
            },
        });

        // Wrangler's batch timeout is seconds; Alchemy's is milliseconds.
        expect(source).toContain(
            `yield* Cloudflare.Queues.Consumer("jobs-consumer", { queueId: JOBS.queueId, scriptName: worker.workerName, deadLetterQueue: "dlq", settings: { batchSize: 5, maxWaitTimeMs: 2000 } });`,
        );
        expect(source).toContain(`const queue_inbound = yield* Cloudflare.Queues.Queue("inbound", { name: "inbound" });`);
        expect(source).toContain(`Cloudflare.Queues.Consumer("inbound-consumer", { queueId: queue_inbound.queueId, scriptName: worker.workerName });`);
    });

    it("reports a pull consumer rather than attaching the worker to it", () => {
        expect.assertions(2);

        const { source, unsupported } = wranglerToAlchemy({ ...BASE, queues: { consumers: [{ queue: "pulled", type: "http_pull" }] } });

        expect(unsupported).toStrictEqual([`queues.consumers "pulled" (http_pull)`]);
        expect(source).not.toContain("Consumer(");
    });

    it("carries workflows, assets, crons, compatibility, tail consumers and workers_dev onto the worker", () => {
        expect.assertions(6);

        const { source } = wranglerToAlchemy({
            ...BASE,
            assets: { binding: "ASSETS", directory: "./dist/client", not_found_handling: "single-page-application" },
            compatibility_date: "2026-04-07",
            compatibility_flags: ["nodejs_compat"],
            tail_consumers: [{ service: "logs-worker" }],
            triggers: { crons: ["0 * * * *"] },
            workers_dev: false,
            workflows: [{ binding: "FLOW", class_name: "MyFlow", name: "my-flow" }],
        });

        expect(source).toContain(`assets: { directory: "./dist/client", notFoundHandling: "single-page-application" },`);
        expect(source).toContain(`compatibility: { date: "2026-04-07", flags: ["nodejs_compat"] },`);
        expect(source).toContain(`crons: ["0 * * * *"],`);
        expect(source).toContain(`tailConsumers: ["logs-worker"],`);
        expect(source).toContain("workersDev: false,");
        expect(source).toContain(`FLOW: Cloudflare.Workflows.Workflow("MyFlow", { className: "MyFlow" }),`);
    });

    // Alchemy resolves a tail consumer to its script name alone, so an `environment` has nowhere to go: emitting the bare service
    // would attach the production Worker where the config named another environment's.
    it("reports a tail consumer that names an environment instead of attaching the wrong Worker", () => {
        expect.assertions(3);

        const { source, unsupported } = wranglerToAlchemy({
            ...BASE,
            tail_consumers: [{ service: "logs-worker" }, { environment: "staging", service: "audit-worker" }],
        });

        expect(source).toContain(`tailConsumers: ["logs-worker"],`);
        expect(source).not.toContain("audit-worker");
        expect(unsupported).toStrictEqual([`tail_consumers "audit-worker" (environment "staging": Alchemy 2 attaches a tail consumer by script name only)`]);
    });

    it("leaves off a tail consumer whose environment is blank or null, and says it is not a name", () => {
        expect.assertions(3);

        const config = JSON.parse('{"tail_consumers":[{"service":"a","environment":""},{"service":"b","environment":null}]}') as WranglerConfigShape;
        const { source, unsupported } = wranglerToAlchemy({ ...BASE, ...config });

        expect(source).not.toContain("tailConsumers");
        expect(unsupported).toHaveLength(2);
        expect(unsupported[0]).toContain("is not a name");
    });

    it("omits the tailConsumers prop when every entry names an environment", () => {
        expect.assertions(1);

        const { source } = wranglerToAlchemy({ ...BASE, tail_consumers: [{ environment: "staging", service: "audit-worker" }] });

        expect(source).not.toContain("tailConsumers");
    });

    it("reports every section it cannot carry over instead of dropping it silently", () => {
        expect.assertions(2);

        const { source, unsupported } = wranglerToAlchemy({
            ...BASE,
            ai_search: [{ binding: "BLOG_SEARCH", instance_name: "blog" }],
            ai_search_namespaces: [{ binding: "AI_SEARCH", namespace: "default" }],
            analytics: { binding: "ANALYTICS_SQL" },
            assets: { binding: "STATIC", directory: "./public" },
            flagship: [{ app_id: "app-abc", binding: "FLAGS" }],
            hyperdrive: [{ binding: "PG", id: "hd-1" }],
            k2: [{ binding: "EVENTS", stream: "events" }],
            secrets_store_secrets: [{ binding: "WALLET_KEY", secret_name: "wallet", store_id: "store-1" }],
            send_email: [{ name: "MAILER" }],
            services: [{ binding: "AUTH", service: "auth-worker" }],
            worker_loaders: [{ binding: "LOADER" }],
        } as WranglerConfigShape);

        expect(unsupported.toSorted((a, b) => a.localeCompare(b))).toStrictEqual([
            "ai_search",
            "ai_search_namespaces",
            "analytics",
            `assets.binding "STATIC" (Alchemy 2 always binds assets as ASSETS)`,
            "flagship",
            "hyperdrive (Alchemy creates a Hyperdrive config from origin credentials wrangler.jsonc does not carry)",
            "k2",
            "secrets_store_secrets",
            "send_email",
            "services",
            "worker_loaders",
        ]);
        expect(source).not.toContain("AUTH");
    });

    it("carries observability onto the worker and reports the settings Alchemy 2 cannot set", () => {
        expect.assertions(2);

        const { source, unsupported } = wranglerToAlchemy({
            ...BASE,
            observability: {
                enabled: true,
                head_sampling_rate: 0.1,
                issues: { enabled: true },
                logs: { destinations: ["otel"], persist: false },
                redact_query_string: true,
                traces: { enabled: true, head_sampling_rate: 0.5 },
            },
        });

        expect(source).toContain(
            `observability: { enabled: true, headSamplingRate: 0.1, logs: { enabled: true, invocationLogs: true, destinations: ["otel"], persist: false }, traces: { enabled: true, headSamplingRate: 0.5 } },`,
        );
        expect(unsupported).toStrictEqual([
            "observability.redact_query_string (Alchemy 2 cannot set it; enable query-string redaction in the dashboard)",
            "observability.issues (Alchemy 2 cannot set it; configure Workers Issues in the dashboard)",
        ]);
    });

    it("carries a disabled observability block instead of falling back to Alchemy's logs-on default", () => {
        expect.assertions(2);

        const { source, unsupported } = wranglerToAlchemy({ ...BASE, observability: { enabled: false, redact_query_string: false } });

        expect(source).toContain("observability: { enabled: false },");
        expect(unsupported).toStrictEqual([]);
    });

    it("keeps request logs on for an observability block without a top-level switch, as wrangler does", () => {
        expect.assertions(3);

        expect(wranglerToAlchemy({ ...BASE, observability: {} }).source).toContain("observability: { enabled: true },");
        expect(wranglerToAlchemy({ ...BASE, observability: { head_sampling_rate: 0.2 } }).source).toContain(
            "observability: { enabled: true, headSamplingRate: 0.2 },",
        );
        expect(wranglerToAlchemy({ ...BASE, observability: { logs: { enabled: true } } }).source).toContain(
            "observability: { enabled: true, logs: { enabled: true, invocationLogs: true } },",
        );
    });

    it("leaves logs off when the block turns observability off without a logs override", () => {
        expect.assertions(1);

        const { source } = wranglerToAlchemy({ ...BASE, observability: { enabled: false, logs: { invocation_logs: false } } });

        expect(source).toContain("observability: { enabled: false, logs: { enabled: false, invocationLogs: false } },");
    });

    it("reports module rules and source-map upload, which the emitted worker does not carry", () => {
        expect.assertions(1);

        const { unsupported } = wranglerToAlchemy({
            ...BASE,
            rules: [{ globs: ["**/*.wasm"], type: "CompiledWasm" }],
            upload_source_maps: true,
        } as WranglerConfigShape);

        expect(unsupported.toSorted((a, b) => a.localeCompare(b))).toStrictEqual(["rules", "upload_source_maps"]);
    });

    it("tells the operator a credential-named JSON var must be parsed once it is a secret", () => {
        expect.assertions(2);

        const { unsupported } = wranglerToAlchemy({ ...BASE, vars: { SIGNING_KEY: { kid: "1" } } });

        expect(unsupported).toHaveLength(1);
        expect(unsupported[0]).toContain("a secret is text and this var is JSON");
    });

    it("preserves a var's JSON type instead of stringifying it", () => {
        expect.assertions(3);

        // Alchemy binds a non-string literal as `json`, so a numeric var stays a number.
        const { source } = wranglerToAlchemy({ ...BASE, vars: { DEBUG: false, LIMITS: { soft: 1 }, MAX: 5 } });

        expect(source).toContain("MAX: 5,");
        expect(source).toContain("DEBUG: false,");
        expect(source).toContain(`LIMITS: {"soft":1},`);
    });

    // The value still lands in the program, so the report is the only place the operator learns it is in source control.
    it("leaves a credential-shaped var out of the program, and reports it by name without echoing its value", () => {
        expect.assertions(5);

        const { source, unsupported } = wranglerToAlchemy({
            ...BASE,
            vars: { API_TOKEN: "hunter2", LOG_LEVEL: "info", PUBLIC_KEY: "pk-1234" },
        });

        expect(source).not.toContain("hunter2");
        expect(source).toContain(`// "API_TOKEN" is credential-shaped, so its value is not written here: set it as a secret.`);
        expect(source).toContain(`LOG_LEVEL: "info",`);
        expect(unsupported).toStrictEqual([
            `vars "API_TOKEN" (credential-shaped name: its value is left out of the program, so set it as a secret, and take it out of wrangler.jsonc, since setting a secret rewrites neither file)`,
        ]);
        expect(unsupported.join(" ")).not.toContain("hunter2");
    });

    it("never puts the Cloudflare token on a command line in the header", () => {
        expect.assertions(2);

        const full = wranglerToAlchemy(BASE).source;
        const resources = wranglerToAlchemy(BASE, { resourcesOnly: true }).source;

        expect(full).not.toContain("CLOUDFLARE_API_TOKEN=");
        expect(resources).not.toContain("CLOUDFLARE_API_TOKEN=");
    });

    it("reports a var name that would break out of a line as one quoted line", () => {
        expect.assertions(2);

        const { unsupported } = wranglerToAlchemy({ ...BASE, vars: { "DB_PASSWORD_\nrm-rf_TOKEN": "x" } });

        expect(unsupported).toHaveLength(1);
        expect(unsupported[0]).not.toContain("\n");
    });

    it("reports an R2 entry with no bucket_name, since Alchemy would look for a bucket named after the binding", () => {
        expect.assertions(4);

        const { source, unsupported } = wranglerToAlchemy({
            ...BASE,
            r2_buckets: [
                { binding: "FILES" },
                { binding: "BLANK", bucket_name: "" },
                { binding: "SPACE", bucket_name: "  " },
                { binding: "OK", bucket_name: "ok" },
            ],
        });

        expect(source).toContain(`Cloudflare.R2.Bucket("FILES", { name: "FILES" })`);
        expect(source).toContain(`Cloudflare.R2.Bucket("BLANK", { name: "BLANK" })`);
        expect(source).toContain(`Cloudflare.R2.Bucket("SPACE", { name: "SPACE" })`);
        expect(unsupported).toStrictEqual([
            `r2_buckets "FILES" (no bucket_name, so Alchemy would look for a bucket named "FILES")`,
            `r2_buckets "BLANK" (no bucket_name, so Alchemy would look for a bucket named "BLANK")`,
            `r2_buckets "SPACE" (no bucket_name, so Alchemy would look for a bucket named "SPACE")`,
        ]);
    });

    it("treats a null bucket_name like a missing one", () => {
        expect.assertions(2);

        const config = JSON.parse('{"r2_buckets":[{"binding":"FILES","bucket_name":null}]}') as WranglerConfigShape;
        const { source, unsupported } = wranglerToAlchemy({ ...BASE, ...config });

        expect(source).toContain(`Cloudflare.R2.Bucket("FILES", { name: "FILES" })`);
        expect(unsupported).toStrictEqual([`r2_buckets "FILES" (no bucket_name, so Alchemy would look for a bucket named "FILES")`]);
    });

    it("quotes a binding name that is not a valid identifier", () => {
        expect.assertions(2);

        const { source } = wranglerToAlchemy({ ...BASE, r2_buckets: [{ binding: "my-bucket", bucket_name: "b" }] });

        expect(source).toContain(`"my-bucket": binding_my_bucket,`);
        expect(source).toContain("const binding_my_bucket =");
    });

    // A module is strict, and strict mode refuses `const eval` and `const arguments`.
    it.each(["eval", "arguments"])("does not declare a const named %s", (binding) => {
        expect.assertions(2);

        const { source } = wranglerToAlchemy({ ...BASE, kv_namespaces: [{ binding, id: "abc" }] });

        expect(source).not.toContain(`const ${binding} =`);
        expect(source).toContain(`const binding_${binding} =`);
    });

    it("gives bindings that sanitise to the same identifier distinct consts", () => {
        expect.assertions(5);

        const { source } = wranglerToAlchemy({
            ...BASE,
            d1_databases: [{ binding: "worker", database_name: "w" }],
            kv_namespaces: [{ binding: "binding_foo_bar" }],
            queues: { consumers: [{ queue: "inbound" }], producers: [{ binding: "queue_inbound", queue: "other" }] },
            r2_buckets: [{ binding: "foo-bar", bucket_name: "b" }],
        });

        expect(source).toContain(`const worker_2 = yield* Cloudflare.D1.Database("worker", { name: "w" });`);
        expect(source).toContain(`const binding_foo_bar = yield* Cloudflare.R2.Bucket("foo-bar", { name: "b" });`);
        expect(source).toContain("const binding_foo_bar_2 =");
        expect(source).toContain(`Cloudflare.Queues.Consumer("inbound-consumer", { queueId: queue_inbound_2.queueId, scriptName: worker.workerName });`);
        expect(source).toContain(
            `env: {\n                worker: worker_2,\n                "foo-bar": binding_foo_bar,\n                binding_foo_bar: binding_foo_bar_2,`,
        );
    });

    it("omits an empty env block rather than emitting an empty object", () => {
        expect.assertions(1);

        expect(wranglerToAlchemy(BASE).source).not.toContain("env:");
    });

    it("emits each var binding exactly once", () => {
        expect.assertions(1);

        const { source } = wranglerToAlchemy({ ...BASE, vars: { PUBLIC_URL: "https://example.com", SECRET_KEY: "s3cr3t" } });

        expect([(source.match(/PUBLIC_URL:/gu) ?? []).length, (source.match(/SECRET_KEY:/gu) ?? []).length]).toStrictEqual([1, 0]);
    });

    describe("resourcesOnly", () => {
        const WITH_RESOURCES: WranglerConfigShape = {
            ...BASE,
            d1_databases: [{ binding: "DB", database_name: "app-db" }],
            durable_objects: { bindings: [{ class_name: "ShardDO", name: "SHARD" }] },
            kv_namespaces: [{ binding: "CACHE", id: "kv-id" }],
            queues: { consumers: [{ queue: "jobs" }], producers: [{ binding: "JOBS", queue: "jobs" }] },
            r2_buckets: [{ binding: "FILES", bucket_name: "files" }],
            send_email: [{ name: "SEND_EMAIL" }],
            vars: { LOG_LEVEL: "info" },
        } as WranglerConfigShape;

        it("declares the provisioned resources and returns the ids wrangler.jsonc needs, with no Worker or consumer", () => {
            expect.assertions(8);

            const { source } = wranglerToAlchemy(WITH_RESOURCES, { resourcesOnly: true });

            expect(source).toContain(`Cloudflare.D1.Database("DB", { name: "app-db" })`);
            expect(source).toContain(`Cloudflare.R2.Bucket("FILES", { name: "files" })`);
            expect(source).toContain(`Cloudflare.Queues.Queue("JOBS", { name: "jobs" })`);
            expect(source).toContain(`return { DB: DB.databaseId, CACHE: CACHE.namespaceId };`);
            expect(source).not.toContain("Workers.Worker");
            expect(source).not.toContain("Queues.Consumer");
            expect(source).toContain("resources only");
            expect(source).toContain(".pipe(AdoptPolicy.adopt(true))");
        });

        it("does not report a Worker-only section as dropped, since no Worker is emitted", () => {
            expect.assertions(2);

            expect(wranglerToAlchemy(WITH_RESOURCES, { resourcesOnly: true }).unsupported).toStrictEqual([
                `d1_databases "DB" (the program applies no SQL migrations: run lunora migrate apply once the Worker is deployed)`,
            ]);
            expect(wranglerToAlchemy(WITH_RESOURCES).unsupported).toContain("send_email");
        });

        // The app already has that database's id; a lookup by a guessed name could hand back another one to paste over it.
        it("returns no id for a database that has a real id but no name", () => {
            expect.assertions(3);

            const config = { ...BASE, d1_databases: [{ binding: "DB", database_id: "3f2c9a1e-8b47-4d65-9a1b-6c0e5d7f2a10" }] } as WranglerConfigShape;
            const { d1Ids, source, unsupported } = wranglerToAlchemy(config, { resourcesOnly: true });

            expect(source).toContain("return {};");
            expect(unsupported.join(" ")).toContain("has a database_id but no database_name");
            expect(d1Ids).toStrictEqual([]);
        });

        it("reports the account_id the program does not read, since it selects the account through CLOUDFLARE_ACCOUNT_ID", () => {
            expect.assertions(2);

            const config = { ...WITH_RESOURCES, account_id: "acct-1" } as WranglerConfigShape;
            const { unsupported } = wranglerToAlchemy(config, { resourcesOnly: true });

            expect(unsupported).toContainEqual(expect.stringContaining("account_id (the program selects the account through CLOUDFLARE_ACCOUNT_ID"));
            expect(unsupported.join(" ")).not.toContain("acct-1");
        });

        it("reports a queue only a consumer names, once, whatever the consumer type", () => {
            expect.assertions(2);

            const config = {
                ...BASE,
                queues: {
                    consumers: [{ queue: "jobs" }, { queue: "inbox" }, { queue: "inbox", type: "http_pull" }, { queue: "inbox" }],
                    producers: [{ binding: "JOBS", queue: "jobs" }],
                },
            } as WranglerConfigShape;
            const { source, unsupported } = wranglerToAlchemy(config, { resourcesOnly: true });

            expect(source).not.toContain(`"inbox"`);
            expect(unsupported).toStrictEqual([`queues.consumers "inbox" (a queue only a consumer names is not declared here, so create it yourself)`]);
        });

        it("still generates when the consumer list or an entry is malformed, and reports the valid ones", () => {
            expect.assertions(3);

            const notAnArray = JSON.parse('{"queues":{"consumers":"inbox"}}') as WranglerConfigShape;
            const mixed = JSON.parse('{"queues":{"consumers":[null,{"queue":"inbox"},{"queue":7}]}}') as WranglerConfigShape;

            expect(wranglerToAlchemy({ ...BASE, ...notAnArray }, { resourcesOnly: true }).unsupported).toStrictEqual([
                "queues.consumers (not a list, so it was left out: correct or remove it)",
            ]);
            expect(() => wranglerToAlchemy({ ...BASE, ...mixed }, { resourcesOnly: true })).not.toThrow();
            expect(wranglerToAlchemy({ ...BASE, ...mixed }, { resourcesOnly: true }).unsupported).toStrictEqual([
                "queues.consumers[0] (not an object, so it was left out: correct or remove it)",
                `queues.consumers "inbox" (a queue only a consumer names is not declared here, so create it yourself)`,
            ]);
        });

        it("reports a dead-letter queue no producer declares", () => {
            expect.assertions(1);

            const config = {
                ...BASE,
                queues: { consumers: [{ dead_letter_queue: "jobs-dlq", queue: "jobs" }], producers: [{ binding: "JOBS", queue: "jobs" }] },
            } as WranglerConfigShape;

            expect(wranglerToAlchemy(config, { resourcesOnly: true }).unsupported).toStrictEqual([
                `queues.consumers "jobs-dlq" (a queue only a consumer names is not declared here, so create it yourself)`,
            ]);
        });

        it("does not report a queue a producer binding without a queue name declares under its binding", () => {
            expect.assertions(1);

            const config = { ...BASE, queues: { consumers: [{ queue: "JOBS" }], producers: [{ binding: "JOBS" }] } } as WranglerConfigShape;

            expect(wranglerToAlchemy(config, { resourcesOnly: true }).unsupported).toStrictEqual([]);
        });

        it("warns that the two shapes share state, so one is used per stage", () => {
            expect.assertions(1);

            expect(wranglerToAlchemy(WITH_RESOURCES, { resourcesOnly: true }).source).toContain("Use one shape per stage");
        });

        it("still reports a named environment, whose resources are not translated in either shape", () => {
            expect.assertions(1);

            const config = { ...WITH_RESOURCES, env: { staging: {} } } as WranglerConfigShape;

            expect(wranglerToAlchemy(config, { resourcesOnly: true }).unsupported).toContain("env");
        });

        it("reports a Hyperdrive config, which no resource here covers", () => {
            expect.assertions(1);

            const config = { ...BASE, hyperdrive: [{ binding: "PG", id: "abc" }] } as unknown as WranglerConfigShape;

            expect(wranglerToAlchemy(config, { resourcesOnly: true }).unsupported.join(" ")).toContain("hyperdrive");
        });

        it("still stops on a malformed jurisdiction", () => {
            expect.assertions(1);

            const config = { ...BASE, r2_buckets: [{ binding: "FILES", jurisdiction: 3 }] } as unknown as WranglerConfigShape;

            expect(() => wranglerToAlchemy(config, { resourcesOnly: true })).toThrow(/jurisdiction must be a string/u);
        });

        it("returns an empty object for a config that provisions nothing", () => {
            expect.assertions(1);

            expect(wranglerToAlchemy(BASE, { resourcesOnly: true }).source).toContain("return {};");
        });
    });

    // `wrangler.jsonc` is data from whoever last edited it: no value may end a comment or a string and start code in the program.
    describe("config values that try to break out of the program", () => {
        const sourceLinesStartingWith = (source: string, word: string): string[] => source.split("\n").filter((line) => line.trimStart().startsWith(word));

        it("keeps a value in a comment on that comment's line", () => {
            expect.assertions(3);

            const { source } = wranglerToAlchemy({
                ...BASE,
                durable_objects: { bindings: [{ class_name: "Plain\nthrow new Error('class')", name: "PLAIN" }] },
                workflows: [{ binding: "FLOW", class_name: "Flow", name: "x\nthrow new Error('workflow')" }],
            });

            expect(sourceLinesStartingWith(source, "throw")).toStrictEqual([]);
            expect(source).toContain(String.raw`// Workflow "x\nthrow new Error('workflow')"`);
            expect(source).toContain(String.raw`// "Plain\nthrow new Error('class')"`);
        });

        // JSON leaves U+2028 and U+2029 raw, and JavaScript ends a `//` comment at either of them.
        it("escapes the line separators JSON leaves raw, so a name cannot end its comment", () => {
            expect.assertions(3);

            const { source } = wranglerToAlchemy({
                ...BASE,
                durable_objects: { bindings: [{ class_name: "Plain\u2028throw new Error('class')", name: "PLAIN" }] },
                workflows: [{ binding: "FLOW", class_name: "Flow", name: "x\u2029throw new Error('workflow')" }],
            });

            expect(source).not.toMatch(/[\u2028\u2029]/u);
            expect(source).toContain(String.raw`// "Plain\u2028throw new Error('class')"`);
            expect(source).toContain(String.raw`// Workflow "x\u2029throw new Error('workflow')"`);
        });

        it("keeps a __proto__ binding as an own key, and a reserved word as a valid local name", () => {
            expect.assertions(4);

            const { source } = wranglerToAlchemy(
                {
                    ...BASE,
                    d1_databases: [
                        { binding: "__proto__", database_name: "data" },
                        { binding: "class", database_name: "classes" },
                    ],
                },
                { resourcesOnly: true },
            );

            expect(source).toContain('["__proto__"]: __proto__.databaseId');
            expect(source).toContain("const binding_class = yield* Cloudflare.D1.Database");
            expect(source).not.toMatch(/\bconst class\b/u);
            expect(source).toContain("class: binding_class.databaseId");
        });

        it("quotes a setting that is not the number or boolean it should be", () => {
            expect.assertions(3);

            const config = {
                ...BASE,
                observability: { enabled: "true, evil: process.exit(1)" },
                queues: { consumers: [{ max_batch_size: "1, evil: process.exit(1)", queue: "jobs" }], producers: [{ binding: "JOBS", queue: "jobs" }] },
                workers_dev: "false); process.exit(1" as unknown as boolean,
            } as unknown as WranglerConfigShape;
            const { source } = wranglerToAlchemy(config);

            expect(source).toContain('batchSize: "1, evil: process.exit(1)"');
            expect(source).toContain('workersDev: "false); process.exit(1"');
            expect(source).toContain('enabled: "true, evil: process.exit(1)"');
        });
    });
});
