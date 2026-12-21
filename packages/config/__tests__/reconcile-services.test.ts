import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { ServiceBindingIR } from "@lunora/codegen";
import { parse as parseJsonc } from "jsonc-parser";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { applyWranglerBindings, reconcileWranglerBindings } from "../src/cloudflare/apply-bindings";
import { planWranglerBindings } from "../src/cloudflare/reconcile-bindings";
import type { InferredBindings } from "../src/infer-bindings";

const inferred = (services: ServiceBindingIR[] | undefined): InferredBindings => {
    return {
        agents: [],
        containers: [],
        durableObjects: [{ binding: "SHARD", className: "ShardDO" }],
        namedD1Databases: [],
        needsD1: false,
        queues: [],
        services,
        signals: [],
        usesAi: false,
        usesAiSearch: false,
        usesAnalytics: false,
        usesAnalyticsSql: false,
        usesArtifacts: false,
        usesAuth: false,
        usesBrowser: false,
        usesCimdWorkers: false,
        usesFlags: false,
        usesHyperdrive: false,
        usesImages: false,
        usesKv: false,
        usesMail: false,
        usesNotify: false,
        usesNotifyFcm: false,
        usesNotifyFcmTokenSource: false,
        usesNotifyWebPush: false,
        usesRequestSecretTool: false,
        acceptsServiceCalls: false,
        callsWithIdentity: false,
        usesResend: false,
        usesPaymentAutumn: false,
        usesPaymentCreem: false,
        usesPaymentDev: false,
        usesPaymentDodopayments: false,
        usesPaymentPolar: false,
        usesPayments: false,
        usesPaymentStripe: false,
        usesPipelines: false,
        usesR2sql: false,
        usesScheduler: false,
        hostsEventLog: false,
        usesEventLogClient: false,
        hostsShardRegistry: false,
        usesLiveStreams: false,
        usesStorage: false,
        usesWorkerLoader: false,
        usesX402Charge: false,
        usesX402: false,
        workerRoutes: [],
        workflows: [],
    };
};

describe("reconcileServices", () => {
    let root: string;
    let parser: ServiceBindingIR;
    let gateway: ServiceBindingIR;

    const config = (): Record<string, any> => parseJsonc(readFileSync(join(root, "wrangler.jsonc"), "utf8")) as Record<string, any>;
    const lunora = (): unknown => (JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as { lunora?: unknown }).lunora;

    const service = (name: string, worker: string, envWorkers: Record<string, string> = {}, entrypoint?: string): ServiceBindingIR => {
        return {
            binding: `SERVICE_${name.toUpperCase()}`,
            ...(entrypoint === undefined ? {} : { entrypoint, rpcEntrypoint: entrypoint }),
            envWorkers,
            main: join(root, "services", name, "src/index.ts"),
            name,
            publicScopes: [],
            worker,
            wranglerPath: join(root, "services", name, "wrangler.jsonc"),
        };
    };

    beforeEach(() => {
        root = mkdtempSync(join(tmpdir(), "lunora-reconcile-services-"));
        writeFileSync(
            join(root, "wrangler.jsonc"),
            `{
    "name": "app",
    "durable_objects": { "bindings": [{ "name": "SHARD", "class_name": "ShardDO" }] },
    "migrations": [{ "tag": "v1", "new_sqlite_classes": ["ShardDO"] }],
    "observability": { "enabled": true },
    "services": [{ "binding": "LEGACY", "service": "legacy-worker" }],
    "env": { "production": {} },
}
`,
            "utf8",
        );
        writeFileSync(join(root, "package.json"), `{ "name": "app" }\n`, "utf8");
        parser = service("parser", "neore-parser");
        gateway = service("gateway", "neore-gateway", { production: "gateway-prod" }, "Gateway");
    });

    afterEach(() => {
        rmSync(root, { force: true, recursive: true });
    });

    it("writes each declared service at the top level and per env, beside a hand-written entry", () => {
        expect.assertions(3);

        reconcileWranglerBindings(root, inferred([gateway, parser]));

        expect(config()["services"]).toStrictEqual([
            { binding: "LEGACY", service: "legacy-worker" },
            { binding: "SERVICE_GATEWAY", entrypoint: "Gateway", service: "neore-gateway" },
            { binding: "SERVICE_PARSER", service: "neore-parser" },
        ]);
        // The service's own env name wins; otherwise wrangler's `<name>-<env>`.
        expect(config()["env"].production.services).toStrictEqual([
            { binding: "SERVICE_GATEWAY", entrypoint: "Gateway", service: "gateway-prod" },
            { binding: "SERVICE_PARSER", service: "neore-parser-production" },
        ]);
        expect(lunora()).toStrictEqual({
            services: { "env.production.services": ["SERVICE_GATEWAY", "SERVICE_PARSER"], services: ["SERVICE_GATEWAY", "SERVICE_PARSER"] },
        });
    });

    it("carries a hand-written top-level entrypoint into the env copies, so a named entrypoint is not lost on dev", () => {
        expect.assertions(2);

        writeFileSync(
            join(root, "wrangler.jsonc"),
            `{
    "name": "app",
    "observability": { "enabled": true },
    "services": [{ "binding": "SERVICE_GATEWAY", "entrypoint": "InternalApi", "service": "neore-gateway" }],
    "env": { "preview": {} },
}
`,
            "utf8",
        );

        reconcileWranglerBindings(root, inferred([service("gateway", "neore-gateway", { preview: "gateway-preview" })]));

        expect(config()["services"]).toStrictEqual([{ binding: "SERVICE_GATEWAY", entrypoint: "InternalApi", service: "neore-gateway" }]);
        expect(config()["env"].preview.services).toStrictEqual([{ binding: "SERVICE_GATEWAY", entrypoint: "InternalApi", service: "gateway-preview" }]);
    });

    it("drops an entrypoint the env copies inherited from an owned top-level entry once the declaration stops naming it", () => {
        expect.assertions(2);

        reconcileWranglerBindings(root, inferred([gateway]));

        expect(config()["env"].production.services).toStrictEqual([{ binding: "SERVICE_GATEWAY", entrypoint: "Gateway", service: "gateway-prod" }]);

        reconcileWranglerBindings(root, inferred([service("gateway", "neore-gateway", { production: "gateway-prod" })]));

        expect(config()["env"].production.services).toStrictEqual([{ binding: "SERVICE_GATEWAY", service: "gateway-prod" }]);
    });

    it("is idempotent, and removes an owned entry once its declaration goes", () => {
        expect.assertions(3);

        reconcileWranglerBindings(root, inferred([gateway, parser]));

        expect(reconcileWranglerBindings(root, inferred([gateway, parser])).changed).toBe(false);

        reconcileWranglerBindings(root, inferred([parser]));

        expect(config()["services"]).toStrictEqual([
            { binding: "LEGACY", service: "legacy-worker" },
            { binding: "SERVICE_PARSER", service: "neore-parser" },
        ]);

        reconcileWranglerBindings(root, inferred([]));

        expect(lunora()).toBeUndefined();
    });

    it("leaves a hand-written entry holding a declared binding alone, and says so", () => {
        expect.assertions(2);

        writeFileSync(
            join(root, "wrangler.jsonc"),
            `{ "name": "app", "observability": { "enabled": true }, "services": [{ "binding": "SERVICE_PARSER", "service": "elsewhere" }] }\n`,
            "utf8",
        );

        const result = reconcileWranglerBindings(root, inferred([parser]));

        expect(config()["services"]).toStrictEqual([{ binding: "SERVICE_PARSER", service: "elsewhere" }]);
        expect(result.warnings).toContainEqual(expect.stringContaining(`hand-written "SERVICE_PARSER"`));
    });

    it("leaves every entry alone when the declaration is unreadable", () => {
        expect.assertions(2);

        reconcileWranglerBindings(root, inferred([gateway, parser]));

        const before = readFileSync(join(root, "wrangler.jsonc"), "utf8");

        reconcileWranglerBindings(root, inferred(undefined));

        expect(readFileSync(join(root, "wrangler.jsonc"), "utf8")).toBe(before);
        expect(lunora()).toStrictEqual(expect.objectContaining({ services: expect.any(Object) }));
    });

    it("keeps both records when queue tuning and services are recorded in one pass", () => {
        expect.assertions(1);

        const receipt = {
            bindingName: "QUEUE_RECEIPT",
            exportName: "receiptQueue",
            filePath: "queues",
            mode: "push" as const,
            name: "receipt-queue",
            tuning: { maxRetries: 5 },
        };

        reconcileWranglerBindings(root, { ...inferred([parser]), queues: [receipt] });

        expect(Object.keys(lunora() as Record<string, unknown>).toSorted((a, b) => a.localeCompare(b))).toStrictEqual(["queueTuning", "services"]);
    });

    it("writes the bindings into the SvelteKit / Nuxt dev sidecar's wrangler.dev.jsonc too, and removes them with the declaration", () => {
        expect.assertions(3);

        writeFileSync(join(root, "wrangler.dev.jsonc"), `{ "name": "app-dev", "main": "lunora/server.ts" }\n`, "utf8");

        reconcileWranglerBindings(root, inferred([parser]));

        const devConfig = (): Record<string, any> => parseJsonc(readFileSync(join(root, "wrangler.dev.jsonc"), "utf8")) as Record<string, any>;

        expect(devConfig()["services"]).toStrictEqual([{ binding: "SERVICE_PARSER", service: "neore-parser" }]);
        expect((lunora() as { services: Record<string, unknown> }).services["dev:services"]).toStrictEqual(["SERVICE_PARSER"]);

        reconcileWranglerBindings(root, inferred([]));

        expect(devConfig()["services"]).toBeUndefined();
    });

    it("keeps the dev sidecar's ownership while wrangler.dev.jsonc cannot be read", () => {
        expect.assertions(1);

        writeFileSync(join(root, "wrangler.dev.jsonc"), `{ "name": "app-dev", "main": "lunora/server.ts" }\n`, "utf8");
        reconcileWranglerBindings(root, inferred([parser]));
        writeFileSync(join(root, "wrangler.dev.jsonc"), `{ "name": `, "utf8");
        reconcileWranglerBindings(root, inferred([parser]));

        expect((lunora() as { services: Record<string, unknown> }).services["dev:services"]).toStrictEqual(["SERVICE_PARSER"]);
    });

    it("still records what wrangler.jsonc now holds when the dev sidecar's config cannot be written", () => {
        expect.assertions(4);

        writeFileSync(join(root, "wrangler.dev.jsonc"), `{ "name": "app-dev", "main": "lunora/server.ts" }\n`, "utf8");

        const plan = planWranglerBindings(root, inferred([parser]));
        // A directory where the file should be: EISDIR, which root-run CI cannot chmod its way past.
        const unwritable = join(root, "unwritable.jsonc");

        mkdirSync(unwritable);

        const result = applyWranglerBindings(root, { ...plan, devConfig: plan.devConfig && { ...plan.devConfig, path: unwritable } });
        const services = (lunora() as { services?: Record<string, unknown> }).services ?? {};

        expect(config()["services"]).toContainEqual({ binding: "SERVICE_PARSER", service: "neore-parser" });
        // The main config's binding is owned, so a later pass still removes it with its declaration…
        expect(Object.values(services).flat()).toContain("SERVICE_PARSER");
        // …and nothing claims the sidecar binding that never reached disk.
        expect(services["dev:services"]).toBeUndefined();
        expect(result.warnings).toContainEqual(expect.stringContaining(`writing ${unwritable} failed`));
    });

    it("plans the dev sidecar's bindings without writing wrangler.jsonc, wrangler.dev.jsonc or the record", () => {
        expect.assertions(4);

        const sidecar = `{ "name": "app-dev", "main": "lunora/server.ts" }\n`;

        writeFileSync(join(root, "wrangler.dev.jsonc"), sidecar, "utf8");

        const files = ["wrangler.jsonc", "wrangler.dev.jsonc", "package.json"].map((file) => readFileSync(join(root, file), "utf8"));
        const plan = planWranglerBindings(root, inferred([parser]));

        expect(plan.devConfig?.added).toStrictEqual(["services/SERVICE_PARSER → neore-parser"]);
        expect(plan.devConfig?.text).not.toBe(sidecar);
        expect(["wrangler.jsonc", "wrangler.dev.jsonc", "package.json"].map((file) => readFileSync(join(root, file), "utf8"))).toStrictEqual(files);

        reconcileWranglerBindings(root, inferred([parser]));

        expect(readFileSync(join(root, "wrangler.dev.jsonc"), "utf8")).not.toBe(sidecar);
    });
});

describe("dev sidecar resource bindings", () => {
    let root: string;

    const devConfig = (): Record<string, any> => parseJsonc(readFileSync(join(root, "wrangler.dev.jsonc"), "utf8")) as Record<string, any>;
    const lunora = (): Record<string, any> => (JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as { lunora?: Record<string, any> }).lunora ?? {};
    const deployment = (resources: Record<string, unknown>): void => {
        writeFileSync(join(root, "wrangler.jsonc"), JSON.stringify({ name: "app", ...resources }), "utf8");
    };
    const db = { binding: "DB", database_id: "prod-db", database_name: "app" };
    const cache = { binding: "CACHE", id: "kv1" };
    const files = { binding: "FILES", bucket_name: "app-files" };

    beforeEach(() => {
        root = mkdtempSync(join(tmpdir(), "lunora-dev-resources-"));
        writeFileSync(join(root, "package.json"), `{ "name": "app" }\n`, "utf8");
        writeFileSync(
            join(root, "wrangler.dev.jsonc"),
            `{
    // the sidecar's own worker
    "name": "app-lunora-dev",
    "main": "lunora/server.ts",
    "durable_objects": { "bindings": [{ "name": "SHARD", "class_name": "ShardDO" }] },
}
`,
            "utf8",
        );
    });

    afterEach(() => {
        rmSync(root, { force: true, recursive: true });
    });

    it("mirrors the D1 / KV / R2 bindings wrangler.jsonc declares into wrangler.dev.jsonc, and removes one with its declaration", () => {
        expect.assertions(6);

        deployment({ d1_databases: [db], kv_namespaces: [cache], r2_buckets: [files] });
        reconcileWranglerBindings(root, inferred(undefined));

        expect(devConfig()).toMatchObject({ d1_databases: [db], kv_namespaces: [cache], main: "lunora/server.ts", r2_buckets: [files] });
        expect(devConfig()["durable_objects"]).toStrictEqual({ bindings: [{ class_name: "ShardDO", name: "SHARD" }] });
        expect(readFileSync(join(root, "wrangler.dev.jsonc"), "utf8")).toContain("// the sidecar's own worker");
        expect(lunora()["devBindings"]).toStrictEqual({ d1_databases: ["DB"], kv_namespaces: ["CACHE"], r2_buckets: ["FILES"] });

        deployment({ d1_databases: [db], r2_buckets: [files] });
        reconcileWranglerBindings(root, inferred(undefined));

        expect(devConfig()["kv_namespaces"]).toBeUndefined();
        expect(lunora()["devBindings"]).toStrictEqual({ d1_databases: ["DB"], r2_buckets: ["FILES"] });
    });

    it("keeps a binding written into wrangler.dev.jsonc by hand, and says when it differs from wrangler.jsonc's", () => {
        expect.assertions(3);

        const localDb = { binding: "DB", database_id: "local-db", database_name: "app-local" };
        const devOnly = { binding: "DEV_CACHE", id: "dev-kv" };

        writeFileSync(
            join(root, "wrangler.dev.jsonc"),
            JSON.stringify({ d1_databases: [localDb], kv_namespaces: [devOnly], main: "lunora/server.ts" }),
            "utf8",
        );
        deployment({ d1_databases: [db], kv_namespaces: [cache] });

        const result = reconcileWranglerBindings(root, inferred(undefined));

        expect(devConfig()["d1_databases"]).toStrictEqual([localDb]);
        expect(devConfig()["kv_namespaces"]).toStrictEqual([devOnly, cache]);
        expect(result.warnings).toContainEqual(expect.stringContaining("wrangler.dev.jsonc d1_databases/DB"));
    });

    it("keeps a hand-written binding to the same resource without a warning", () => {
        expect.assertions(2);

        const localDb = { ...db, migrations_dir: "drizzle" };

        writeFileSync(join(root, "wrangler.dev.jsonc"), JSON.stringify({ d1_databases: [localDb], main: "lunora/server.ts" }), "utf8");
        deployment({ d1_databases: [db] });

        const result = reconcileWranglerBindings(root, inferred(undefined));

        expect(devConfig()["d1_databases"]).toStrictEqual([localDb]);
        expect(result.warnings.filter((warning) => warning.includes("wrangler.dev.jsonc d1_databases/DB"))).toStrictEqual([]);
    });

    it("leaves a deployment binding out when wrangler.dev.jsonc binds its name in another section by hand", () => {
        expect.assertions(3);

        const localCache = { binding: "CACHE", id: "dev-kv" };

        writeFileSync(join(root, "wrangler.dev.jsonc"), JSON.stringify({ kv_namespaces: [localCache], main: "lunora/server.ts" }), "utf8");
        deployment({ d1_databases: [{ ...db, binding: "CACHE" }] });

        const result = reconcileWranglerBindings(root, inferred(undefined));

        expect(devConfig()["d1_databases"]).toBeUndefined();
        expect(devConfig()["kv_namespaces"]).toStrictEqual([localCache]);
        expect(result.warnings).toContainEqual(expect.stringContaining("wrangler.dev.jsonc kv_namespaces/CACHE"));
    });

    it("drops a binding it mirrored once wrangler.dev.jsonc binds its name in another section by hand", () => {
        expect.assertions(2);

        deployment({ d1_databases: [db] });
        reconcileWranglerBindings(root, inferred(undefined));

        const config = devConfig();

        writeFileSync(join(root, "wrangler.dev.jsonc"), JSON.stringify({ ...config, r2_buckets: [{ binding: "DB", bucket_name: "dev-files" }] }), "utf8");
        reconcileWranglerBindings(root, inferred(undefined));

        expect(devConfig()["d1_databases"]).toBeUndefined();
        expect(lunora()["devBindings"]).toBeUndefined();
    });

    it("leaves a deployment binding out when a service binding planned for wrangler.dev.jsonc takes its name", () => {
        expect.assertions(2);

        const parser: ServiceBindingIR = {
            binding: "PARSER",
            envWorkers: {},
            main: join(root, "services", "parser", "src/index.ts"),
            name: "parser",
            publicScopes: [],
            worker: "parser",
            wranglerPath: join(root, "services", "parser", "wrangler.jsonc"),
        };

        deployment({ kv_namespaces: [{ binding: "PARSER", id: "kv1" }] });

        const result = reconcileWranglerBindings(root, inferred([parser]));

        expect(devConfig()["kv_namespaces"]).toBeUndefined();
        expect(result.warnings).toContainEqual(expect.stringContaining("wrangler.dev.jsonc services/PARSER"));
    });

    it("leaves a project without wrangler.dev.jsonc, and its manifest, alone", () => {
        expect.assertions(2);

        rmSync(join(root, "wrangler.dev.jsonc"));
        deployment({ d1_databases: [db] });
        reconcileWranglerBindings(root, inferred(undefined));

        expect(lunora()["devBindings"]).toBeUndefined();
        expect(readFileSync(join(root, "package.json"), "utf8")).toBe(`{ "name": "app" }\n`);
    });
});
