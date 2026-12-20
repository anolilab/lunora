/**
 * `.renamedFrom("old")` — a table or column the schema DECLARES renamed.
 *
 * Without the declaration a renamed name is a removal plus an addition: `removedField` and a breaking
 * `addedRequiredField` for a column, `removedTable` and `addedTable` for a table, and the deploy gate blocks the
 * column pair. With it, the gate reads one `renamedField` / `renamedTable`, which is safe because the stored data
 * moves in place. Nothing is inferred: a removed name next to an added one with no declaration stays exactly that.
 */
import { Project } from "ts-morph";
import { describe, expect, it } from "vitest";

import type { DriftChange } from "../../../shared/schema-snapshot";
import { diffSchemaSnapshots, serializeSchemaSnapshot } from "../../../shared/schema-snapshot";
import discoverSchema from "../src/discover/schema";
import type { SchemaIR } from "../src/ir";
import { buildSchemaSnapshot } from "../src/schema-drift";

const discover = (source: string): SchemaIR => {
    const project = new Project({ skipAddingFilesFromTsConfig: true, useInMemoryFileSystem: true });
    const schemaPath = "/virtual/lunora/schema.ts";

    project.createSourceFile(schemaPath, source);

    return discoverSchema(project, schemaPath);
};

const schemaSource = (tables: string): string =>
    `import { defineSchema, defineTable } from "@lunora/server";\nimport { v } from "@lunora/values";\nexport default defineSchema({\n${tables}\n});`;

const snapshotOf = (tables: string) => buildSchemaSnapshot(discover(schemaSource(tables)), []);

const driftOf = (before: string, after: string): ReadonlyArray<DriftChange> => diffSchemaSnapshots(snapshotOf(before), snapshotOf(after)).changes;

const types = (changes: ReadonlyArray<DriftChange>): string[] => changes.map((change) => change.type);

describe("codegen — .renamedFrom() discovery", () => {
    it("reads a column's previous name, on the validator or on the v.optional it wraps", () => {
        expect.assertions(2);

        const ir = discover(
            schemaSource(`notes: defineTable({ body: v.string().renamedFrom("text"), memo: v.optional(v.string()).renamedFrom("note"), title: v.string() }),`),
        );
        const shape = ir.tables[0]?.shape ?? {};

        expect(shape["body"]?.column?.renamedFrom).toBe("text");
        expect(shape["memo"]?.column?.renamedFrom).toBe("note");
    });

    it("reads a table's previous name wherever it sits in the chain", () => {
        expect.assertions(1);

        const ir = discover(schemaSource(`notes: defineTable({ title: v.string() }).index("by_title", ["title"]).renamedFrom("memos").global(),`));

        expect(ir.tables[0]?.renamedFrom).toBe("memos");
    });

    it("prefixes an extension table's previous name with the extension key, as it does the table's own", () => {
        expect.assertions(2);

        const ir = discover(
            `import { defineSchema, defineSchemaExtension, defineTable } from "@lunora/server";
import { v } from "@lunora/values";
export default defineSchema({ todos: defineTable({ title: v.string() }) }).extend(
    defineSchemaExtension("audit", { tables: { entries: defineTable({ text: v.string() }).renamedFrom("log") } }),
);`,
        );
        const entries = ir.tables.find((table) => table.name === "audit_entries");

        expect(entries).toBeDefined();
        expect(entries?.renamedFrom).toBe("audit_log");
    });

    it("refuses a name codegen cannot read, rather than guess which column or table to rename", () => {
        expect.assertions(2);

        expect(() => discover(schemaSource(`notes: defineTable({ body: v.string().renamedFrom(OLD) }),`))).toThrow(/string literal/u);
        expect(() => discover(schemaSource(`notes: defineTable({ body: v.string() }).renamedFrom(OLD),`))).toThrow(/string literal/u);
    });
});

describe("deploy gate — a declared rename", () => {
    it("reads a column rename as one safe change, not a removal plus a breaking addition", () => {
        expect.assertions(4);

        const changes = driftOf(`notes: defineTable({ body: v.string() }),`, `notes: defineTable({ text: v.string().renamedFrom("body") }),`);

        expect(types(changes)).toStrictEqual(["renamedField"]);
        expect(changes[0]).toMatchObject({ field: "text", remediation: "none", severity: "safe", table: "notes" });
        expect(changes[0]?.summary).toContain("notes.body to notes.text");
        expect(changes.some((change) => change.severity === "breaking")).toBe(false);
    });

    it("does not read a renamed shard-key column as a change of shard mode, since no row moves", () => {
        expect.assertions(2);

        const changes = driftOf(
            `notes: defineTable({ orgId: v.string(), title: v.string() }).shardBy("orgId"),`,
            `notes: defineTable({ organizationId: v.string().renamedFrom("orgId"), title: v.string() }).shardBy("organizationId"),`,
        );

        expect(types(changes)).toStrictEqual(["renamedField"]);
        expect(changes.some((change) => change.type === "changedShardMode")).toBe(false);
    });

    it("still reports a real change to the renamed column", () => {
        expect.assertions(1);

        const changes = driftOf(`notes: defineTable({ body: v.string() }),`, `notes: defineTable({ text: v.number().renamedFrom("body") }),`);

        expect(types(changes)).toStrictEqual(["renamedField", "changedFieldKind"]);
    });

    it("reads a table rename as one safe change and follows the `v.id` references and indexes to the new name", () => {
        expect.assertions(2);

        const changes = driftOf(
            `notes: defineTable({ title: v.string() }).index("by_title", ["title"]),
             pins: defineTable({ note: v.id("notes") }),`,
            `memos: defineTable({ title: v.string() }).index("by_title", ["title"]).renamedFrom("notes"),
             pins: defineTable({ note: v.id("memos") }),`,
        );

        expect(types(changes)).toStrictEqual(["renamedTable"]);
        expect(changes[0]).toMatchObject({ severity: "safe", table: "memos" });
    });

    it("keeps the removal plus the breaking addition when nothing declares the rename", () => {
        expect.assertions(2);

        const changes = driftOf(`notes: defineTable({ body: v.string() }),`, `notes: defineTable({ text: v.string() }),`);

        expect(types(changes)).toStrictEqual(expect.arrayContaining(["removedField", "addedRequiredField"]));
        expect(types(changes)).not.toContain("renamedField");
    });

    it("keeps removedTable plus addedTable when nothing declares the table rename", () => {
        expect.assertions(2);

        const changes = driftOf(`notes: defineTable({ title: v.string() }),`, `memos: defineTable({ title: v.string() }),`);

        expect(types(changes)).toStrictEqual(expect.arrayContaining(["removedTable", "addedTable"]));
        expect(types(changes)).not.toContain("renamedTable");
    });

    it("ignores a hint left in the schema once the baseline holds the new name, so a later edit is not masked", () => {
        expect.assertions(2);

        const renamed = `notes: defineTable({ text: v.string().renamedFrom("body") }),`;

        expect(driftOf(renamed, renamed)).toStrictEqual([]);
        // Dropping the hint afterwards is not drift either: it is not part of the column's shape.
        expect(driftOf(renamed, `notes: defineTable({ text: v.string() }),`)).toStrictEqual([]);
    });

    it("ignores a hint naming something the baseline never held", () => {
        expect.assertions(1);

        expect(
            types(
                driftOf(
                    `notes: defineTable({ body: v.string() }),`,
                    `notes: defineTable({ body: v.string(), text: v.optional(v.string()).renamedFrom("ghost") }),`,
                ),
            ),
        ).toStrictEqual(["addedOptionalField"]);
    });

    it("records a column's own declaration only: a hint inside a `v.object` member renames nothing", () => {
        expect.assertions(1);

        expect(serializeSchemaSnapshot(snapshotOf(`notes: defineTable({ meta: v.object({ title: v.string().renamedFrom("name") }) }),`))).not.toContain(
            "renamedFrom",
        );
    });

    it("writes no `renamedFrom` key for a schema that declares none, so a committed baseline stays byte-identical", () => {
        expect.assertions(1);

        expect(serializeSchemaSnapshot(snapshotOf(`notes: defineTable({ body: v.string() }),`))).not.toContain("renamedFrom");
    });
});
