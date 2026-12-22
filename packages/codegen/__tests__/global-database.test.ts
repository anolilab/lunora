import { Project } from "ts-morph";
import { describe, expect, it } from "vitest";

import { diffSchemaSnapshots } from "../../../shared/schema-snapshot";
import assertGlobalDatabases from "../src/assert-global-databases";
import discoverSchema from "../src/discover/schema";
import { emitGlobalShapeReaderOverride } from "../src/emit/shard-shapes";
import { globalDatabaseOf, namedGlobalDatabases } from "../src/global-backend";
import type { KeyedRelationIR, SchemaIR, TableIR } from "../src/ir";
import { buildSchemaSnapshot } from "../src/schema-drift";

const table = (name: string, extra: Partial<TableIR> = {}): TableIR => {
    return {
        globalBackend: "d1",
        indexes: [],
        name,
        rankIndexes: [],
        relations: [],
        searchIndexes: [],
        shape: { note: { kind: "string" } },
        shardMode: "global",
        vectorIndexes: [],
        ...extra,
    };
};

const schema = (...tables: TableIR[]): SchemaIR => {
    return { tables, vectorIndexes: [] };
};

const holder = (onDelete: KeyedRelationIR["onDelete"]): KeyedRelationIR => {
    return { field: "trailId", kind: "one", name: "trail", onDelete, references: "_id", table: "audit_log" };
};

describe("which database a global table lives in", () => {
    it("is the default one unless the table names another", () => {
        expect.assertions(2);

        expect(globalDatabaseOf(table("users"))).toBe("default");
        expect(globalDatabaseOf(table("audit_log", { globalDatabase: "audit" }))).toBe("audit");
    });

    it("lists the named databases once, sorted, ignoring the default and the Hyperdrive backend", () => {
        expect.assertions(1);

        expect(
            namedGlobalDatabases([
                table("a", { globalDatabase: "zeta" }),
                table("b", { globalDatabase: "audit" }),
                table("c", { globalDatabase: "audit" }),
                table("d"),
                table("e", { globalBackend: "hyperdrive", globalDatabase: "ignored" }),
                table("f", { shardMode: "root" }),
            ]),
        ).toStrictEqual(["audit", "zeta"]);
    });
});

describe("the schema snapshot of a table's database", () => {
    const encoded = (tables: TableIR[]): (string | undefined)[] =>
        Object.values(buildSchemaSnapshot(schema(...tables), []).tables).map((entry) => entry.shardMode);

    it("keeps the default database's encoding byte for byte", () => {
        expect.assertions(1);

        expect(encoded([table("users")])).toStrictEqual(["global:d1"]);
    });

    it("adds the name for a named database", () => {
        expect.assertions(1);

        expect(encoded([table("audit_log", { globalDatabase: "audit" })])).toStrictEqual(["global:d1:audit"]);
    });

    it("reports a table moved between databases as a breaking shard-mode change", () => {
        expect.assertions(2);

        const before = buildSchemaSnapshot(schema(table("audit_log")), []);
        const after = buildSchemaSnapshot(schema(table("audit_log", { globalDatabase: "audit" })), []);
        const { changes } = diffSchemaSnapshots(before, after);

        expect(changes.map((change) => change.type)).toContain("changedShardMode");
        expect(changes.find((change) => change.type === "changedShardMode")?.severity).toBe("breaking");
    });
});

describe("a legacy baseline that predates the backend in the encoding", () => {
    const baselineOf = (mode: string) => {
        const snapshot = buildSchemaSnapshot(schema(table("audit_log")), []);

        return { ...snapshot, tables: { audit_log: { ...snapshot.tables["audit_log"]!, shardMode: mode } } };
    };

    it("still reads as unchanged against the default database's current encoding", () => {
        expect.assertions(1);

        expect(diffSchemaSnapshots(baselineOf("global"), buildSchemaSnapshot(schema(table("audit_log")), [])).changes).toStrictEqual([]);
    });

    it("reports a table that has since moved to a named database", () => {
        expect.assertions(1);

        const { changes } = diffSchemaSnapshots(baselineOf("global"), buildSchemaSnapshot(schema(table("audit_log", { globalDatabase: "audit" })), []));

        expect(changes.map((change) => change.type)).toContain("changedShardMode");
    });
});

describe("assertGlobalDatabases", () => {
    it("accepts a schema that names no database and one that names several", () => {
        expect.assertions(2);

        expect(() => {
            assertGlobalDatabases(schema(table("users")));
        }).not.toThrow();
        expect(() => {
            assertGlobalDatabases(schema(table("users"), table("audit_log", { globalDatabase: "audit" }), table("billing", { globalDatabase: "billing" })));
        }).not.toThrow();
    });

    it.each(["Audit", "audit-log", "1audit", "default", "a".repeat(33)])("refuses the name %j", (name) => {
        expect.assertions(1);

        expect(() => {
            assertGlobalDatabases(schema(table("audit_log", { globalDatabase: name })));
        }).toThrow(/global_database_name_invalid/u);
    });

    it("refuses a named database on the Hyperdrive backend", () => {
        expect.assertions(1);

        expect(() => {
            assertGlobalDatabases(schema(table("audit_log", { globalBackend: "hyperdrive", globalDatabase: "audit" })));
        }).toThrow(/global_database_on_hyperdrive/u);
    });

    it.each(["cascade", "set null", "restrict"] as const)("refuses an onDelete %s between two databases", (action) => {
        expect.assertions(1);

        expect(() => {
            assertGlobalDatabases(schema(table("users", { relations: [holder(action)] }), table("audit_log", { globalDatabase: "audit" })));
        }).toThrow(/global_database_cross_cascade/u);
    });

    it.each([
        ["root", "d1", "cascade"],
        ["root", "hyperdrive", "set null"],
        [{ field: "trailId", kind: "shardBy" }, "d1", "restrict"],
    ] as const)("refuses an onDelete from a %j table to a global one on %s (%s)", (shardMode, globalBackend, action) => {
        expect.assertions(1);

        expect(() => {
            assertGlobalDatabases(
                schema(table("messages", { globalBackend: undefined, relations: [holder(action)], shardMode }), table("audit_log", { globalBackend })),
            );
        }).toThrow(/global_shard_holder_action.*"messages\.trail"/u);
    });

    it("accepts a shard-local table's relation to a global one without an action, and a global holder of a shard-local parent", () => {
        expect.assertions(2);

        expect(() => {
            assertGlobalDatabases(schema(table("messages", { relations: [holder(undefined)], shardMode: "root" }), table("audit_log")));
        }).not.toThrow();
        expect(() => {
            assertGlobalDatabases(schema(table("users", { relations: [holder("cascade")] }), table("audit_log", { shardMode: "root" })));
        }).not.toThrow();
    });

    it("accepts an onDelete between two tables of one database, and a relation with no action across databases", () => {
        expect.assertions(2);

        expect(() => {
            assertGlobalDatabases(
                schema(table("users", { globalDatabase: "audit", relations: [holder("cascade")] }), table("audit_log", { globalDatabase: "audit" })),
            );
        }).not.toThrow();
        expect(() => {
            assertGlobalDatabases(schema(table("users", { relations: [holder(undefined)] }), table("audit_log", { globalDatabase: "audit" })));
        }).not.toThrow();
    });
});

const discover = (body: string): ReturnType<typeof discoverSchema> => {
    const project = new Project({ skipAddingFilesFromTsConfig: true, useInMemoryFileSystem: true });
    const schemaPath = "/virtual/lunora/schema.ts";

    project.createSourceFile(schemaPath, `import { defineSchema, defineTable, v } from "@lunora/server";\n${body}\n`);

    return discoverSchema(project, schemaPath);
};

describe("discovering `.global({ database })`", () => {
    it("reads a literal database name onto the table, and none for a table that names none", () => {
        expect.assertions(2);

        const discovered = discover(
            'export default defineSchema({ audit_log: defineTable({ note: v.string() }).global({ database: "audit" }), users: defineTable({ name: v.string() }).global() });',
        );

        expect(discovered.tables.find((entry) => entry.name === "audit_log")?.globalDatabase).toBe("audit");
        expect(discovered.tables.find((entry) => entry.name === "users")?.globalDatabase).toBeUndefined();
    });

    it.each([
        'const options = { database: "audit" };\nconst schema = defineSchema({ audit_log: defineTable({ note: v.string() }).global(options) });',
        'const options = { database: "audit" };\nconst schema = defineSchema({ audit_log: defineTable({ note: v.string() }).global({ ...options }) });',
    ])("refuses an options argument it cannot read statically, which would silently mean the default database (%#)", (body) => {
        expect.assertions(1);

        expect(() => discover(`${body}\nexport default schema;`)).toThrow(/global_database_name_invalid.*object literal/u);
    });

    it.each([
        'const key = "database";\nexport default defineSchema({ audit_log: defineTable({ note: v.string() }).global({ [key]: "audit" }) });',
        'const name = "audit";\nexport default defineSchema({ audit_log: defineTable({ note: v.string() }).global({ "database": name }) });',
    ])("refuses a computed or quoted database key it cannot resolve to a literal (%#)", (source) => {
        expect.assertions(1);

        expect(() => discover(source)).toThrow(/global_database_name_invalid/u);
    });

    it("reads a quoted database key, and takes the last of two chained .global() calls", () => {
        expect.assertions(3);

        const quoted = discover('export default defineSchema({ audit_log: defineTable({ note: v.string() }).global({ "database": "audit" }) });');
        const chained = discover('export default defineSchema({ audit_log: defineTable({ note: v.string() }).global().global({ database: "audit" }) });');

        expect(quoted.tables.find((entry) => entry.name === "audit_log")?.globalDatabase).toBe("audit");

        const reversed = discover('export default defineSchema({ audit_log: defineTable({ note: v.string() }).global({ database: "audit" }).global() });');

        expect(chained.tables.find((entry) => entry.name === "audit_log")?.globalDatabase).toBe("audit");
        // The runtime replaces the whole mode on each call, so a later bare `.global()` puts the table back in the default database.
        expect(reversed.tables.find((entry) => entry.name === "audit_log")?.globalDatabase).toBeUndefined();
    });

    it("refuses an onDelete it cannot read, which would pass the cross-database check as if there were no action", () => {
        expect.assertions(2);

        const source = (onDelete: string): string =>
            `const action = "cascade";\nexport default defineSchema({ audit_log: defineTable({ note: v.string() }).global({ database: "audit" }).relations((r) => ({ user: r.one("users", { field: "userId", onDelete: ${onDelete} }) })), users: defineTable({ name: v.string() }).global() });`;

        expect(() => discover(source("action"))).toThrow(/onDelete.*string literal/u);
        expect(() => discover(source('"cascade"'))).not.toThrow();
    });

    it("refuses a database name codegen cannot read, rather than take the table for a default-database one", () => {
        expect.assertions(1);

        expect(() =>
            discover('const name = "audit";\nexport default defineSchema({ audit_log: defineTable({ note: v.string() }).global({ database: name }) });'),
        ).toThrow(/global_database_name_invalid.*string literal/u);
    });
});

describe("a replication shape over a named database's table", () => {
    it("is refused by the emitted reader, and only when the schema has such a table", () => {
        expect.assertions(3);

        const refused = emitGlobalShapeReaderOverride(true, "config.d1", ["audit_log"]);

        expect(refused).toContain('["audit_log"].includes(resolved.table)');
        expect(refused).toContain("GLOBAL_DATABASE_PLANE_UNSUPPORTED");
        expect(emitGlobalShapeReaderOverride(true, "config.d1", [])).not.toContain("GLOBAL_DATABASE_PLANE_UNSUPPORTED");
    });
});
