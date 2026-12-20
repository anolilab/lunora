import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { CodegenDiagnosticError, runCodegen } from "@lunora/codegen";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { handleSchemaEditRequest } from "../../src/studio-host/schema-edit-handler";
import { consumeStudioWrite } from "../../src/studio-host/studio-writes";

// The real codegen, wrapped so a test can make one run fail.
vi.mock(import("@lunora/codegen"), async (importOriginal) => {
    const actual = await importOriginal();

    return { ...actual, runCodegen: vi.fn<typeof actual.runCodegen>(actual.runCodegen) };
});

const SCHEMA = `import { defineSchema, defineTable, v } from "@lunora/server";

export default defineSchema({
    todos: defineTable({
        text: v.string(),
        done: v.boolean(),
    }).index("by_text", ["text"]),
});
`;

describe("handleSchemaEditRequest", () => {
    let projectRoot: string;
    let schemaPath: string;

    const writeSchema = (source: string): void => {
        mkdirSync(join(projectRoot, "lunora"), { recursive: true });
        writeFileSync(schemaPath, source, "utf8");
    };

    beforeEach(() => {
        projectRoot = mkdtempSync(join(tmpdir(), "lunora-schema-edit-"));
        schemaPath = join(projectRoot, "lunora", "schema.ts");
    });

    afterEach(() => {
        rmSync(projectRoot, { force: true, recursive: true });
    });

    it("returns the parsed schema tables on GET", () => {
        expect.assertions(2);

        writeSchema(SCHEMA);

        const result = handleSchemaEditRequest({ method: "GET", projectRoot });
        const body = result.body as { ok: boolean; tables: ReadonlyArray<{ name: string }> };

        expect(result.status).toBe(200);
        expect(body.tables.map((table) => table.name)).toStrictEqual(["todos"]);
    });

    it("returns 404 on GET when there is no schema file", () => {
        expect.assertions(1);

        expect(handleSchemaEditRequest({ method: "GET", projectRoot }).status).toBe(404);
    });

    it("applies an additive edit on POST, writes the file, and returns the new schema", () => {
        expect.assertions(3);

        writeSchema(SCHEMA);

        const result = handleSchemaEditRequest({
            body: { column: "due", kind: "addOptionalColumn", table: "todos", validator: "v.number()" },
            method: "POST",
            projectRoot,
        });
        const body = result.body as { ok: boolean; tables: ReadonlyArray<{ columns: ReadonlyArray<{ name: string }>; name: string }> };

        expect(result.status).toBe(200);
        // The on-disk source was rewritten with the new column.
        expect(readFileSync(schemaPath, "utf8")).toContain("v.optional(v.number())");
        // The returned schema reflects the new column.
        expect(body.tables.find((table) => table.name === "todos")?.columns.some((column) => column.name === "due")).toBe(true);
    });

    it("regenerates from the current source on every edit, reusing one codegen project", () => {
        expect.assertions(3);

        writeSchema(SCHEMA);

        const edit = (column: string): number =>
            handleSchemaEditRequest({ body: { column, kind: "addOptionalColumn", table: "todos", validator: "v.number()" }, method: "POST", projectRoot })
                .status;

        expect(edit("due")).toBe(200);
        expect(edit("priority")).toBe(200);
        // The second run sees the second edit, not the source the reused Project first parsed.
        expect(readFileSync(join(projectRoot, "lunora", "_generated", "dataModel.ts"), "utf8")).toContain("priority");
    });

    it("regenerates with the host's apiSpec instead of the default", () => {
        expect.assertions(2);

        writeSchema(SCHEMA);

        // Codegen writes the spec its mode names and REMOVES the other, so an edit
        // that defaulted to "openapi" deleted the `openrpc.json` an
        // `apiSpec: "openrpc"` project had just generated — and the next watcher
        // run put it back, once per edit.
        const result = handleSchemaEditRequest({
            apiSpec: "openrpc",
            body: { column: "due", kind: "addOptionalColumn", table: "todos", validator: "v.number()" },
            method: "POST",
            projectRoot,
        });

        expect(result.status).toBe(200);
        expect(existsSync(join(projectRoot, "lunora", "_generated", "openrpc.json"))).toBe(true);
    });

    it("regenerates from the wrangler config the dev worker runs, not the project's own", () => {
        expect.assertions(2);

        writeSchema(SCHEMA);
        writeFileSync(
            join(projectRoot, "wrangler.jsonc"),
            `{ "name": "app", "queues": { "producers": [{ "binding": "QUEUE_JOBS", "queue": "jobs" }] } }`,
            "utf8",
        );
        mkdirSync(join(projectRoot, "worker"), { recursive: true });
        writeFileSync(
            join(projectRoot, "worker", "wrangler.jsonc"),
            `{ "name": "app", "queues": { "producers": [{ "binding": "QUEUE_JOBS", "queue": "jobs-renamed" }] } }`,
            "utf8",
        );

        const result = handleSchemaEditRequest({
            body: { column: "due", kind: "addOptionalColumn", table: "todos", validator: "v.number()" },
            method: "POST",
            projectRoot,
            workerConfigPath: join(projectRoot, "worker", "wrangler.jsonc"),
        });

        expect(result.status).toBe(200);
        expect(vi.mocked(runCodegen)).toHaveBeenLastCalledWith(
            expect.objectContaining({ wranglerQueueProducers: [{ binding: "QUEUE_JOBS", queue: "jobs-renamed" }] }),
        );
    });

    it("writes the source but skips codegen when the codegen switch is off", () => {
        expect.assertions(3);

        writeSchema(SCHEMA);

        // `lunora dev --no-codegen` travels as LUNORA_CODEGEN=0 and promises that
        // `_generated/` is written only by an explicit `lunora codegen`. The studio
        // endpoints regenerate in-process, so without reading the switch one "add
        // column" rewrote the whole generated tree the flag had just excluded.
        process.env.LUNORA_CODEGEN = "0";

        try {
            const result = handleSchemaEditRequest({
                body: { column: "due", kind: "addOptionalColumn", table: "todos", validator: "v.number()" },
                method: "POST",
                projectRoot,
            });

            expect(result.status).toBe(200);
            expect(readFileSync(schemaPath, "utf8")).toContain("v.optional(v.number())");
            expect(existsSync(join(projectRoot, "lunora", "_generated"))).toBe(false);
        } finally {
            delete process.env.LUNORA_CODEGEN;
        }
    });

    /**
     * A recorded write tells the dev watcher it may skip codegen for the write's
     * own event. That is only true once this handler's codegen emitted: a run
     * that failed has to be left to the watcher, which retries it and shows the
     * failure the way a source save would.
     */
    describe("the write record the dev watcher skips codegen for", () => {
        const addColumn = () =>
            handleSchemaEditRequest({
                body: { column: "due", kind: "addOptionalColumn", table: "todos", validator: "v.number()" },
                method: "POST",
                projectRoot,
            });

        it("records the write once codegen has emitted from it", () => {
            expect.assertions(2);

            writeSchema(SCHEMA);

            expect(addColumn().status).toBe(200);
            expect(consumeStudioWrite(schemaPath)).toBe(true);
        });

        it("does not record the write when codegen throws", () => {
            expect.assertions(2);

            writeSchema(SCHEMA);
            vi.mocked(runCodegen).mockImplementationOnce(() => {
                throw new Error("codegen exploded");
            });

            expect(addColumn().status).toBe(500);
            expect(consumeStudioWrite(schemaPath)).toBe(false);
        });

        it("does not record the write when codegen reports a diagnostic", () => {
            expect.assertions(2);

            writeSchema(SCHEMA);
            vi.mocked(runCodegen).mockImplementationOnce(() => {
                throw new CodegenDiagnosticError("index references an unknown field", schemaPath, 1, 1);
            });

            expect((addColumn().body as { diagnostics: ReadonlyArray<string> }).diagnostics).toHaveLength(1);
            expect(consumeStudioWrite(schemaPath)).toBe(false);
        });
    });

    it("returns 409 needsMigration on a destructive POST and does NOT write the file", () => {
        expect.assertions(3);

        writeSchema(SCHEMA);
        const before = readFileSync(schemaPath, "utf8");

        const result = handleSchemaEditRequest({
            body: { column: "text", kind: "dropColumn", table: "todos" },
            method: "POST",
            projectRoot,
        });
        const body = result.body as { needsMigration?: boolean };

        expect(result.status).toBe(409);
        expect(body.needsMigration).toBe(true);
        // The source is untouched — destructive edits route to the migration handoff.
        expect(readFileSync(schemaPath, "utf8")).toBe(before);
    });

    it("explains a refused column rename by what to declare instead, and writes nothing", () => {
        expect.assertions(4);

        writeSchema(SCHEMA);
        const before = readFileSync(schemaPath, "utf8");

        const result = handleSchemaEditRequest({
            body: { column: "text", kind: "renameColumn", newName: "title", table: "todos" },
            method: "POST",
            projectRoot,
        });
        const body = result.body as { message?: string; needsMigration?: boolean };

        expect(result.status).toBe(409);
        expect(body.needsMigration).toBe(true);
        expect(body.message).toContain('.renamedFrom("text")');
        expect(readFileSync(schemaPath, "utf8")).toBe(before);
    });

    it("rejects a POST body without a kind", () => {
        expect.assertions(1);

        writeSchema(SCHEMA);

        expect(handleSchemaEditRequest({ body: { table: "todos" }, method: "POST", projectRoot }).status).toBe(400);
    });

    it("reports a duplicate table without touching the source", () => {
        expect.assertions(2);

        writeSchema(SCHEMA);
        const before = readFileSync(schemaPath, "utf8");

        const result = handleSchemaEditRequest({ body: { kind: "addTable", table: "todos" }, method: "POST", projectRoot });

        expect(result.status).toBe(409);
        expect(readFileSync(schemaPath, "utf8")).toBe(before);
    });

    it("reports an aliased define-schema as unsupported (422)", () => {
        expect.assertions(2);

        writeSchema(`import { defineSchema as ds, defineTable, v } from "@lunora/server";\nexport default ds({ a: defineTable({ x: v.string() }) });\n`);
        const before = readFileSync(schemaPath, "utf8");

        const result = handleSchemaEditRequest({ body: { kind: "addTable", table: "b" }, method: "POST", projectRoot });

        expect(result.status).toBe(422);
        expect(readFileSync(schemaPath, "utf8")).toBe(before);
    });

    it("rejects a POST body of literal null with a 400 (not a 500 TypeError)", () => {
        expect.assertions(2);

        writeSchema(SCHEMA);

        // `typeof null === "object"`, so a naive guard dereferences null and 500s.
        const result = handleSchemaEditRequest({ body: null, method: "POST", projectRoot });

        expect(result.status).toBe(400);
        expect(result.body).toStrictEqual({ error: "invalid-edit", ok: false });
    });

    it("rejects an unsupported HTTP method", () => {
        expect.assertions(1);

        expect(handleSchemaEditRequest({ method: "DELETE", projectRoot }).status).toBe(405);
    });
});
