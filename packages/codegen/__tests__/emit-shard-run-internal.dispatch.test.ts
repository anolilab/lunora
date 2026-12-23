/**
 * Who can reach an `internal` function, through the REAL generated shard over the real `@lunora/do`: the visibility gate
 * is generated code and the admin plane is shipped code, so neither side alone shows that only the root token gets in.
 */
import { randomUUID } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { ADMIN_SIGNAL_HEADER, mintAdminSignal } from "../../../shared/admin-token";
import { makeGeneratedShard, transactionalHost } from "./_helpers/generated-composition";

const ROOT = "root-admin-token"; // gitleaks:allow -- fixture token, matched against the shard's own env value below
const TARGET = "action:run";
const RUN_INTERNAL = "__lunora_admin__:runInternal";

describe.each([{ lazyFunctions: false }, { lazyFunctions: true }])("an internal function on a generated shard: %j", ({ lazyFunctions }) => {
    const key = `__runInternal${randomUUID()}`;
    const seen: { args: unknown; userId: unknown }[] = [];
    let call: (functionPath: string, args: Record<string, unknown>, headers?: Record<string, string>) => Promise<{ body: unknown; status: number }>;
    let database: DatabaseSync;
    let root: string;

    beforeEach(async () => {
        seen.length = 0;
        Reflect.set(globalThis, key, seen);
        root = mkdtempSync(join(tmpdir(), "lunora-run-internal-"));
        mkdirSync(join(root, "lunora"));
        writeFileSync(
            join(root, "lunora", "action.ts"),
            `export const run = { args: {}, kind: "mutation", visibility: "internal", handler: async (ctx, args) => {
    globalThis[${JSON.stringify(key)}].push({ args, userId: ctx.auth.userId });
    if (args.fail) { throw new Error("backfill failed"); }
    return "ran";
} };`,
        );

        for (const [file, name] of [
            ["cold", "write"],
            ["blocker", "block"],
        ] as const) {
            writeFileSync(join(root, "lunora", `${file}.ts`), `export const ${name} = { args: {}, kind: "mutation", handler: async () => null };`);
        }

        const Shard = await makeGeneratedShard(root, lazyFunctions, {}, "mutation", undefined, undefined, undefined, undefined, "internal");

        database = new DatabaseSync(":memory:");

        const shard = new Shard(transactionalHost(database).state, { LUNORA_ADMIN_TOKEN: ROOT });

        call = async (functionPath, args, headers = {}) => {
            const response = await shard.fetch(
                new Request("https://shard.internal/rpc", {
                    body: JSON.stringify({ args, functionPath }),
                    headers: { "content-type": "application/json", ...headers },
                    method: "POST",
                }),
            );

            return { body: await response.json(), status: response.status };
        };
    });

    afterEach(() => {
        database.close();
        Reflect.deleteProperty(globalThis, key);
        rmSync(root, { force: true, recursive: true });
    });

    const asRoot = { authorization: `Bearer ${ROOT}` };

    it("runs for the root admin token, as the system and with no user, and is audited", async () => {
        expect.assertions(3);

        await expect(call(RUN_INTERNAL, { args: { batch: 1 }, functionPath: TARGET }, asRoot)).resolves.toMatchObject({
            body: { result: "ran" },
            status: 200,
        });
        expect(seen).toStrictEqual([{ args: { batch: 1 }, userId: null }]);

        const audit = await call("__lunora_admin__:getAuditLog", {}, asRoot);

        expect(audit.body).toMatchObject({ result: { entries: [{ detail: { functionPath: TARGET, ok: true }, op: "runInternal" }] } });
    });

    it("answers a function that throws with the error envelope, and audits the failed run without its args", async () => {
        expect.assertions(3);

        const failed = await call(RUN_INTERNAL, { args: { fail: true, note: "operator data" }, functionPath: TARGET }, asRoot);

        expect(failed).toMatchObject({ body: { error: { code: expect.any(String) } }, status: 500 });

        const audit = await call("__lunora_admin__:getAuditLog", {}, asRoot);

        expect(audit.body).toMatchObject({ result: { entries: [{ detail: { functionPath: TARGET, ok: false }, op: "runInternal" }] } });
        expect(JSON.stringify(audit.body)).not.toContain("operator data");
    });

    it("stays FUNCTION_NOT_FOUND on the public path, with or without the admin token, and through runAs", async () => {
        expect.assertions(5);

        const notFound = { body: { error: { code: "FUNCTION_NOT_FOUND" } }, status: 404 };

        await expect(call(TARGET, {})).resolves.toMatchObject(notFound);
        await expect(call(TARGET, {}, asRoot)).resolves.toMatchObject(notFound);

        // The system flag belongs to the one dispatch that raised it: the next public call must not find it still set.
        await call(RUN_INTERNAL, { functionPath: TARGET }, asRoot);

        await expect(call(TARGET, {})).resolves.toMatchObject(notFound);
        await expect(call("__lunora_admin__:runAs", { functionPath: TARGET, userId: "alice" }, asRoot)).rejects.toMatchObject({ code: "FUNCTION_NOT_FOUND" });
        expect(seen).toHaveLength(1);
    });

    it("refuses a caller without the root token before the function runs", async () => {
        expect.assertions(4);

        const payload = { args: {}, functionPath: TARGET };

        await expect(call(RUN_INTERNAL, payload)).resolves.toMatchObject({ body: { error: { code: "ADMIN_FORBIDDEN" } }, status: 403 });
        await expect(call(RUN_INTERNAL, payload, { authorization: "Bearer wrong" })).resolves.toMatchObject({
            body: { error: { code: "ADMIN_FORBIDDEN" } },
            status: 403,
        });
        await expect(call(RUN_INTERNAL, payload, { [ADMIN_SIGNAL_HEADER]: await mintAdminSignal(ROOT, "ci") })).resolves.toMatchObject({
            body: { error: { code: "ADMIN_ROOT_REQUIRED" } },
            status: 403,
        });
        expect(seen).toHaveLength(0);
    });

    it.each([
        ["a reserved admin path", { functionPath: "__lunora_admin__:clearTable" }],
        ["no function", {}],
        ["an identity", { functionPath: TARGET, userId: "alice" }],
        ["args that are not an object", { args: [1], functionPath: TARGET }],
    ])("refuses %s", async (_label, args) => {
        expect.assertions(2);

        await expect(call(RUN_INTERNAL, args, asRoot)).resolves.toMatchObject({ body: { error: { code: "BAD_REQUEST" } }, status: 400 });
        expect(seen).toHaveLength(0);
    });
});
