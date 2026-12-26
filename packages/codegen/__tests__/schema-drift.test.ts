import { describe, expect, it } from "vitest";

import { diffSchemaSnapshots, hashSchemaSnapshot, SCHEMA_SNAPSHOT_VERSION, serializeSchemaSnapshot } from "../../../shared/schema-snapshot";
import type { SchemaIR, TableIR } from "../src/ir";
import { buildSchemaSnapshot, evaluateSchemaDrift, parseSchemaSnapshot, SchemaSnapshotParseError } from "../src/schema-drift";

/** Build a minimal `TableIR` with the given field shape; extras (indexes/relations/shardMode) optional. */
const table = (name: string, shape: TableIR["shape"], extra: Partial<TableIR> = {}): TableIR => {
    return {
        indexes: [],
        name,
        rankIndexes: [],
        relations: [],
        searchIndexes: [],
        shape,
        shardMode: "root",
        vectorIndexes: [],
        ...extra,
    };
};

const schema = (tables: TableIR[]): SchemaIR => {
    return { tables, vectorIndexes: [] };
};

const stringField = { kind: "string" } as const;
const numberField = { kind: "number" } as const;
const optionalString = { inner: { kind: "string" }, kind: "optional" } as const;

describe("schema-drift", () => {
    describe("buildSchemaSnapshot", () => {
        it("captures field kinds + optionality, sorts tables and migration ids", () => {
            expect.assertions(4);

            const snapshot = buildSchemaSnapshot(
                schema([table("users", { name: stringField, nickname: optionalString }), table("messages", { text: stringField })]),
                ["m2", "m1"],
            );

            // tables sorted alphabetically (messages before users)
            expect(Object.keys(snapshot.tables)).toStrictEqual(["messages", "users"]);
            expect(snapshot.tables.users?.fields.nickname).toStrictEqual({ kind: "string", nullable: false, optional: true, unique: false });
            expect(snapshot.tables.users?.fields.name).toStrictEqual({ kind: "string", nullable: false, optional: false, unique: false });
            // migration ids sorted
            expect(snapshot.migrationIds).toStrictEqual(["m1", "m2"]);
        });

        it("orders tables and migration ids by code unit, not locale collation", () => {
            expect.assertions(2);

            /*
             * `.lunora-schema.json` is committed, so its byte order must not depend
             * on the machine that generated it. `localeCompare` resolves against the
             * runtime's default locale and ICU version — under ICU collation "a"
             * sorts BEFORE "B", while by code unit "B" (0x42) sorts before "a"
             * (0x61). These fixtures are chosen so the two orderings disagree: a
             * regression to a locale-aware comparator flips both assertions.
             */
            const snapshot = buildSchemaSnapshot(
                schema([table("apples", { x: stringField }), table("Berries", { x: stringField }), table("_hidden", { x: stringField })]),
                ["b_two", "A_one"],
            );

            expect(Object.keys(snapshot.tables)).toStrictEqual(["Berries", "_hidden", "apples"]);
            expect(snapshot.migrationIds).toStrictEqual(["A_one", "b_two"]);
        });

        it("encodes shard mode as a stable string", () => {
            expect.assertions(3);

            const snapshot = buildSchemaSnapshot(
                schema([
                    table("a", { x: stringField }),
                    table("b", { x: stringField }, { shardMode: "global" }),
                    table("c", { x: stringField }, { shardMode: { field: "tenantId", kind: "shardBy" } }),
                ]),
                [],
            );

            expect(snapshot.tables.a?.shardMode).toBe("root");
            // `.global()` carries its BACKEND, because that is which physical
            // store it lives in — see `schema-drift-table-modifiers.test.ts`.
            expect(snapshot.tables.b?.shardMode).toBe("global:d1");
            expect(snapshot.tables.c?.shardMode).toBe("shardBy:tenantId");
        });
    });

    describe("serialize / parse round-trip", () => {
        it("round-trips a snapshot and treats only absent/empty content as undefined", () => {
            expect.assertions(4);

            const snapshot = buildSchemaSnapshot(schema([table("users", { name: stringField })]), ["m1"]);
            const serialized = serializeSchemaSnapshot(snapshot);

            expect(serialized.endsWith("\n")).toBe(true);
            expect(parseSchemaSnapshot(serialized)).toStrictEqual(snapshot);
            // Absent / empty / whitespace ⇒ no baseline yet (a legitimate first capture).
            expect(parseSchemaSnapshot(undefined)).toBeUndefined();
            expect(parseSchemaSnapshot("   \n  ")).toBeUndefined();
        });

        it("throws SchemaSnapshotParseError on present-but-malformed content (so corruption is not a silent first capture)", () => {
            expect.assertions(3);

            // Invalid JSON.
            expect(() => parseSchemaSnapshot("not json")).toThrow(SchemaSnapshotParseError);
            // Right JSON, wrong version.
            expect(() => parseSchemaSnapshot(JSON.stringify({ tables: {}, version: 999 }))).toThrow(SchemaSnapshotParseError);
            // Right version, structurally-invalid table entry (fields not an object).
            expect(() => parseSchemaSnapshot(JSON.stringify({ tables: { users: { fields: "nope" } }, version: SCHEMA_SNAPSHOT_VERSION }))).toThrow(
                SchemaSnapshotParseError,
            );
        });
    });

    describe("diffSchemaSnapshots classification", () => {
        const baseline = buildSchemaSnapshot(schema([table("users", { age: numberField, name: stringField })]), []);

        it("treats a brand-new optional field as safe and a new required field as breaking", () => {
            expect.assertions(2);

            const safe = diffSchemaSnapshots(
                baseline,
                buildSchemaSnapshot(schema([table("users", { age: numberField, bio: optionalString, name: stringField })]), []),
            );
            const breaking = diffSchemaSnapshots(
                baseline,
                buildSchemaSnapshot(schema([table("users", { age: numberField, name: stringField, role: stringField })]), []),
            );

            expect(safe.changes).toStrictEqual([
                {
                    field: "bio",
                    remediation: "none",
                    scope: "table",
                    severity: "safe",
                    summary: "added optional field users.bio",
                    table: "users",
                    type: "addedOptionalField",
                },
            ]);
            expect(breaking.changes.some((c) => c.type === "addedRequiredField" && c.severity === "breaking")).toBe(true);
        });

        it("flags dropped fields, type changes, and optional→required as breaking", () => {
            expect.assertions(3);

            const dropped = diffSchemaSnapshots(baseline, buildSchemaSnapshot(schema([table("users", { name: stringField })]), []));
            const retyped = diffSchemaSnapshots(baseline, buildSchemaSnapshot(schema([table("users", { age: stringField, name: stringField })]), []));
            const tightened = diffSchemaSnapshots(
                buildSchemaSnapshot(schema([table("users", { name: optionalString })]), []),
                buildSchemaSnapshot(schema([table("users", { name: stringField })]), []),
            );

            expect(dropped.changes.some((c) => c.type === "removedField" && c.severity === "breaking")).toBe(true);
            expect(retyped.changes.some((c) => c.type === "changedFieldKind" && c.severity === "breaking")).toBe(true);
            expect(tightened.changes.some((c) => c.type === "fieldOptionalToRequired" && c.severity === "breaking")).toBe(true);
        });

        it("treats required→optional widening and a new table as safe", () => {
            expect.assertions(2);

            const widened = diffSchemaSnapshots(
                buildSchemaSnapshot(schema([table("users", { name: stringField })]), []),
                buildSchemaSnapshot(schema([table("users", { name: optionalString })]), []),
            );
            const newTable = diffSchemaSnapshots(
                baseline,
                buildSchemaSnapshot(schema([table("users", { age: numberField, name: stringField }), table("posts", { title: stringField })]), []),
            );

            expect(widened.changes).toStrictEqual([
                {
                    field: "name",
                    remediation: "none",
                    scope: "table",
                    severity: "safe",
                    summary: "field users.name became optional",
                    table: "users",
                    type: "fieldRequiredToOptional",
                },
            ]);
            expect(newTable.changes.some((c) => c.type === "addedTable" && c.severity === "safe")).toBe(true);
        });

        it("treats an added non-unique index as safe but an added UNIQUE index as breaking", () => {
            // A non-unique index is pure DDL over rows that already satisfy it.
            // A UNIQUE one is a constraint the stored rows may already violate,
            // and `CREATE UNIQUE INDEX` throws inside the shard's cold-start
            // migration when they do — so it needs a de-dup backfill first, the
            // same classification an added `.unique()` COLUMN already gets.
            expect.assertions(2);

            const plain = diffSchemaSnapshots(
                baseline,
                buildSchemaSnapshot(schema([table("users", { age: numberField, name: stringField }, { indexes: [{ fields: ["name"], name: "byName" }] })]), []),
            );
            const unique = diffSchemaSnapshots(
                baseline,
                buildSchemaSnapshot(
                    schema([table("users", { age: numberField, name: stringField }, { indexes: [{ fields: ["name"], name: "byName", unique: true }] })]),
                    [],
                ),
            );

            expect(plain.changes.some((c) => c.type === "addedIndex" && c.severity === "safe" && c.remediation === "none")).toBe(true);
            expect(unique.changes.some((c) => c.type === "addedIndex" && c.severity === "breaking" && c.remediation === "backfill")).toBe(true);
        });

        it("flags a changed shard mode as breaking, and a dropped table, relation and index as safe", () => {
            expect.assertions(4);

            const withExtras = buildSchemaSnapshot(
                schema([
                    table(
                        "users",
                        { name: stringField },
                        {
                            indexes: [{ fields: ["name"], name: "by_name", unique: false }],
                            relations: [{ field: "authorId", kind: "many", name: "posts", references: "_id", table: "posts" }],
                        },
                    ),
                    table("posts", { title: stringField }),
                ]),
                [],
            );

            const dropped = diffSchemaSnapshots(withExtras, buildSchemaSnapshot(schema([table("users", { name: stringField })]), []));
            const reshard = diffSchemaSnapshots(
                buildSchemaSnapshot(schema([table("users", { name: stringField })]), []),
                buildSchemaSnapshot(schema([table("users", { name: stringField }, { shardMode: { field: "tenantId", kind: "shardBy" } })]), []),
            );

            expect(dropped.changes.some((c) => c.type === "removedTable" && c.severity === "safe")).toBe(true);
            expect(dropped.changes.some((c) => c.type === "removedIndex" && c.severity === "safe")).toBe(true);
            expect(dropped.changes.some((c) => c.type === "removedRelation" && c.severity === "safe")).toBe(true);
            expect(reshard.changes.some((c) => c.type === "changedShardMode" && c.severity === "breaking")).toBe(true);
        });
    });

    describe("evaluateSchemaDrift gate", () => {
        const baseline = buildSchemaSnapshot(schema([table("users", { name: stringField })]), []);

        it("passes additive-only drift (new optional field)", () => {
            expect.assertions(2);

            const current = buildSchemaSnapshot(schema([table("users", { bio: optionalString, name: stringField })]), []);
            const decision = evaluateSchemaDrift({ baseline, current, migrations: [] });

            expect(decision.blocked).toBe(false);
            expect(decision.reason).toContain("additive/safe");
        });

        it("blocks breaking drift when no new migration was added", () => {
            expect.assertions(3);

            const current = buildSchemaSnapshot(schema([table("users", { name: numberField })]), []);
            const decision = evaluateSchemaDrift({ baseline, current, migrations: [] });

            expect(decision.blocked).toBe(true);
            expect(decision.reason).toContain("deploy blocked");
            expect(decision.reason).toContain("changed type");
        });

        it("names the command that ran, not `deploy`", () => {
            expect.assertions(3);

            // `lunora build` reaches this gate through `runDeployCommand({ dryRun: true })`.
            // It used to report "deploy blocked:" — sending the operator to look for a
            // deployment that was never attempted.
            const current = buildSchemaSnapshot(schema([table("users", { name: numberField })]), []);
            const decision = evaluateSchemaDrift({ baseline, command: "build", current, migrations: [] });

            expect(decision.blocked).toBe(true);
            expect(decision.reason).toContain("build blocked");
            expect(decision.reason).not.toContain("deploy blocked");
        });

        it("passes breaking drift when a NEW migration covers the affected table", () => {
            expect.assertions(3);

            const current = buildSchemaSnapshot(schema([table("users", { name: numberField })]), ["fix-name-type"]);
            const decision = evaluateSchemaDrift({ baseline, current, migrations: [{ id: "fix-name-type", table: "users" }] });

            expect(decision.blocked).toBe(false);
            expect(decision.newMigrationIds).toStrictEqual(["fix-name-type"]);
            expect(decision.reason).toContain("covered by");
        });

        it("blocks when the only covering migration is an identity, names it, and reports the change as uncovered", () => {
            expect.assertions(3);

            const current = buildSchemaSnapshot(schema([table("users", { name: numberField })]), ["placeholder"]);
            const decision = evaluateSchemaDrift({ baseline, current, migrations: [{ id: "placeholder", identity: true, table: "users" }] });

            expect(decision.blocked).toBe(true);
            expect(decision.reason).toContain("Migration(s) placeholder return each document unchanged");
            expect(decision.uncovered.map((change) => [change.type, change.table, change.field])).toStrictEqual([["changedFieldKind", "users", "name"]]);
        });

        it("blocks when the NEW migration targets a DIFFERENT table than the breaking change", () => {
            // The hole the per-table match closes: counting new ids alone, a
            // backfill on `messages` reported the `users` change as
            // "accompanied by a migration" that would never visit it.
            expect.assertions(2);

            const current = buildSchemaSnapshot(schema([table("users", { name: numberField }), table("messages", { body: stringField })]), [
                "backfill-messages",
            ]);
            const decision = evaluateSchemaDrift({ baseline, current, migrations: [{ id: "backfill-messages", table: "messages" }] });

            expect(decision.blocked).toBe(true);
            expect(decision.reason).toContain("unresolved breaking schema change");
        });

        it("blocks a migration whose table codegen could not lift to a literal, and says so", () => {
            // Failing closed is right; failing closed SILENTLY is not — the
            // operator wrote exactly the `defineMigration` the message asks for.
            expect.assertions(2);

            const current = buildSchemaSnapshot(schema([table("users", { name: numberField })]), ["dynamic"]);
            const decision = evaluateSchemaDrift({ baseline, current, migrations: [{ id: "dynamic", table: "" }] });

            expect(decision.blocked).toBe(true);
            expect(decision.reason).toContain("Migration(s) dynamic declare a non-literal `table`");
        });

        it("a shard-mode change stays blocked, and the message names the migration path with a concrete example", () => {
            expect.assertions(5);

            const current = buildSchemaSnapshot(schema([table("users", { name: stringField }, { shardMode: { field: "tenantId", kind: "shardBy" } })]), []);
            const decision = evaluateSchemaDrift({ baseline, current, migrations: [] });

            expect(decision.blocked).toBe(true);
            expect(decision.reason).toContain("lunora export --tables users --out users.ndjson");
            expect(decision.reason).toContain(
                'defineMigration({ id: "rehome_users", table: "users", covers: { shardMode: "shardBy:tenantId", table: "users" }',
            );
            expect(decision.reason).toContain("lunora import users.ndjson");
            expect(decision.reason).toContain('covers: { shardMode: "shardBy:tenantId", table: "users" }');
        });

        it("a shard-mode flip needs a migration whose `covers` names that table and the mode it moves to", () => {
            expect.assertions(6);

            const current = buildSchemaSnapshot(schema([table("users", { name: stringField }, { shardMode: { field: "tenantId", kind: "shardBy" } })]), [
                "rehome-users",
            ]);
            const covering = { id: "rehome-users", table: "users" };
            const run = (migration: Partial<{ covers: Record<string, unknown>; identity: true; table: string }>) =>
                evaluateSchemaDrift({ baseline, current, migrations: [{ ...covering, ...migration }] });

            expect(run({}).blocked).toBe(true);
            expect(run({ covers: { shardMode: "shardBy:tenantId", table: "users" } }).blocked).toBe(false);
            // An unrelated migration on the table, a wrong mode, a wrong table and an identity `up` all keep the block.
            expect(run({ covers: { shardMode: "global", table: "users" } }).blocked).toBe(true);
            expect(run({ covers: { shardMode: "shardBy:tenantId", table: "messages" } }).blocked).toBe(true);
            expect(run({ covers: { shardMode: "shardBy:tenantId", table: "users" }, identity: true }).blocked).toBe(true);
            expect(run({ covers: { shardMode: "shardBy:tenantId", table: "users" }, table: "messages" }).blocked).toBe(true);
        });

        it("a move into a named database is acknowledged only by its own value, not by the `global` wildcard or the default-database one", () => {
            expect.assertions(4);

            const current = buildSchemaSnapshot(schema([table("users", { name: stringField }, { globalDatabase: "audit", shardMode: "global" })]), [
                "rehome-users",
            ]);
            const run = (shardMode: string) =>
                evaluateSchemaDrift({ baseline, current, migrations: [{ covers: { shardMode, table: "users" }, id: "rehome-users", table: "users" }] });

            expect(run("global").blocked).toBe(true);
            expect(run("global:d1").blocked).toBe(true);
            expect(run("global:d1:audit").blocked).toBe(false);
            expect(run("global:d1:other").blocked).toBe(true);
        });

        it("the blocked message names what the migration must declare, with a one-line example", () => {
            expect.assertions(3);

            const current = buildSchemaSnapshot(schema([table("users", { name: stringField }, { shardMode: "global" })]), []);
            const { reason } = evaluateSchemaDrift({ baseline, current, migrations: [] });

            expect(reason).toContain('covers: { shardMode: "global:d1", table: "users" }');
            expect(reason).toContain("lunora export --tables users --out users.ndjson");
            expect(reason).toContain('defineMigration({ id: "rehome_users", table: "users", covers: { shardMode: "global:d1", table: "users" }');
        });

        it("`global` in covers matches a global table whichever backend it moves to", () => {
            expect.assertions(2);

            const current = buildSchemaSnapshot(schema([table("users", { name: stringField }, { shardMode: "global" })]), ["g"]);
            const decision = (shardMode: string) =>
                evaluateSchemaDrift({ baseline, current, migrations: [{ covers: { shardMode, table: "users" }, id: "g", table: "users" }] });

            expect(decision("global").blocked).toBe(false);
            expect(decision("global:hyperdrive").blocked).toBe(true);
        });

        it("a jurisdiction change is cleared only by a migration whose `covers` names the jurisdiction it moves to", () => {
            expect.assertions(5);

            const before = buildSchemaSnapshot({ jurisdiction: "eu", tables: [table("users", { name: stringField })], vectorIndexes: [] }, []);
            const after = buildSchemaSnapshot({ jurisdiction: "us", tables: [table("users", { name: stringField })], vectorIndexes: [] }, ["move-region"]);
            const run = (migration: Record<string, unknown>) =>
                evaluateSchemaDrift({ baseline: before, current: after, migrations: [{ id: "move-region", table: "users", ...migration }] });

            expect(evaluateSchemaDrift({ baseline: before, current: after, migrations: [] }).blocked).toBe(true);
            // An unrelated migration, even a real transform on a table, does not clear it.
            expect(run({}).blocked).toBe(true);
            expect(run({ covers: { jurisdiction: "eu" } }).blocked).toBe(true);
            expect(run({ covers: { jurisdiction: "us" } }).blocked).toBe(false);
            // No table is involved, so an identity `up` is no obstacle: `covers` alone is the acknowledgement.
            expect(run({ covers: { jurisdiction: "us" }, identity: true }).blocked).toBe(false);
        });

        it('removing the jurisdiction is covered by `jurisdiction: "none"`', () => {
            expect.assertions(2);

            const before = buildSchemaSnapshot({ jurisdiction: "eu", tables: [table("users", { name: stringField })], vectorIndexes: [] }, []);
            const after = buildSchemaSnapshot({ tables: [table("users", { name: stringField })], vectorIndexes: [] }, ["m"]);

            expect(
                evaluateSchemaDrift({ baseline: before, current: after, migrations: [{ covers: { jurisdiction: "none" }, id: "m", table: "" }] }).blocked,
            ).toBe(false);
            expect(
                evaluateSchemaDrift({ baseline: before, current: after, migrations: [{ covers: { jurisdiction: "us" }, id: "m", table: "" }] }).blocked,
            ).toBe(true);
        });

        it("a table turning .memory() needs a migration whose `covers` says so, on that table", () => {
            expect.assertions(3);

            const plain = buildSchemaSnapshot(schema([table("users", { name: stringField }, { memory: false })]), []);
            const memory = buildSchemaSnapshot(schema([table("users", { name: stringField }, { memory: true })]), ["wipe-ok"]);
            const run = (migration: Record<string, unknown>) =>
                evaluateSchemaDrift({ baseline: plain, current: memory, migrations: [{ id: "wipe-ok", table: "users", ...migration }] });

            expect(run({}).blocked).toBe(true);
            expect(run({ covers: { table: "users" } }).blocked).toBe(true);
            expect(run({ covers: { memory: true, table: "users" } }).blocked).toBe(false);
        });

        it("a dropped table passes, with a warning that says its rows are left in place", () => {
            expect.assertions(4);

            const both = buildSchemaSnapshot(schema([table("users", { name: stringField }), table("posts", { title: stringField })]), []);
            const current = buildSchemaSnapshot(schema([table("users", { name: stringField })]), []);
            const decision = evaluateSchemaDrift({ baseline: both, current, migrations: [] });
            const dropped = decision.changes.find((change) => change.type === "removedTable");

            expect(decision.blocked).toBe(false);
            expect(dropped?.table).toBe("posts");
            expect(dropped?.warning).toBe(true);
            expect(dropped?.summary).toContain("left in place");
        });

        it("a dropped relation passes with a warning", () => {
            expect.assertions(3);

            const related = buildSchemaSnapshot(
                schema([
                    table(
                        "users",
                        { name: stringField },
                        { relations: [{ field: "authorId", kind: "many", name: "posts", references: "_id", table: "posts" }] },
                    ),
                    table("posts", { title: stringField }),
                ]),
                [],
            );
            const current = buildSchemaSnapshot(schema([table("users", { name: stringField }), table("posts", { title: stringField })]), []);
            const decision = evaluateSchemaDrift({ baseline: related, current, migrations: [] });

            expect(decision.blocked).toBe(false);
            expect(decision.changes.find((change) => change.type === "removedRelation")?.warning).toBe(true);
            expect(decision.changes.find((change) => change.type === "removedRelation")?.summary).toContain("stay in place");
        });

        describe("a TTL", () => {
            const withTtl = (ttl: { after?: number; field: string } | undefined, migrationIds: string[] = []) =>
                buildSchemaSnapshot(
                    schema([table("sessions", { endsAt: numberField, expiresAt: numberField }, ttl === undefined ? {} : { ttl })]),
                    migrationIds,
                );
            const covering = (covers: Record<string, unknown>, identity = false) => [
                { covers, id: "ttl-ok", ...(identity ? { identity: true as const } : {}), table: "sessions" },
            ];

            it.each([
                ["a new TTL", undefined, { after: 1000, field: "expiresAt" }],
                ["a shorter TTL", { after: 5000, field: "expiresAt" }, { after: 1000, field: "expiresAt" }],
                ["a TTL moved to another column", { after: 1000, field: "expiresAt" }, { after: 1000, field: "endsAt" }],
            ])("%s blocks, carrying the policy so the rows it would delete can be counted", (_label, from, to) => {
                expect.assertions(4);

                const decision = evaluateSchemaDrift({ baseline: withTtl(from), current: withTtl(to), migrations: [] });
                const change = decision.uncovered.find((entry) => entry.type === "changedTtlPolicy");

                expect(decision.blocked).toBe(true);
                expect(change?.expiry?.field).toBe(to.field);
                expect(decision.reason).toContain(
                    `covers: { table: "sessions", ttl: { ${"after" in to ? `after: ${String(to.after)}, ` : ""}field: "${to.field}" } }`,
                );
                expect(decision.reason).toContain("refresh");
            });

            it("is cleared by a migration whose `covers` names that table and TTL, and by nothing else", () => {
                expect.assertions(6);

                const run = (covers: Record<string, unknown>, identity = false) =>
                    evaluateSchemaDrift({
                        baseline: withTtl(undefined),
                        current: withTtl({ after: 1000, field: "expiresAt" }, ["ttl-ok"]),
                        migrations: covering(covers, identity),
                    }).blocked;

                expect(run({ table: "sessions", ttl: { after: 1000, field: "expiresAt" } })).toBe(false);
                // Unrelated, a different offset, a different column and an identity `up` all keep the block.
                expect(run({ table: "sessions" })).toBe(true);
                expect(run({ table: "sessions", ttl: { after: 2000, field: "expiresAt" } })).toBe(true);
                expect(run({ table: "sessions", ttl: { after: 1000, field: "endsAt" } })).toBe(true);
                expect(run({ table: "sessions", ttl: { after: 1000, field: "expiresAt" } }, true)).toBe(true);
                expect(run({ table: "events", ttl: { after: 1000, field: "expiresAt" } })).toBe(true);
            });

            it("treats an absent `after` as 0 when matching `covers`", () => {
                expect.assertions(1);

                const decision = evaluateSchemaDrift({
                    baseline: withTtl(undefined),
                    current: withTtl({ field: "expiresAt" }, ["ttl-ok"]),
                    migrations: covering({ table: "sessions", ttl: { after: 0, field: "expiresAt" } }),
                });

                expect(decision.blocked).toBe(false);
            });

            it.each([
                ["a longer TTL", { after: 1000, field: "expiresAt" }, { after: 5000, field: "expiresAt" }],
                ["a removed TTL", { after: 1000, field: "expiresAt" }, undefined],
            ])("%s keeps every row, so it passes with a warning", (_label, from, to) => {
                expect.assertions(2);

                const decision = evaluateSchemaDrift({ baseline: withTtl(from), current: withTtl(to), migrations: [] });

                expect(decision.blocked).toBe(false);
                expect(decision.changes.find((entry) => entry.type === "changedTtlPolicy")?.warning).toBe(true);
            });
        });

        it("turning .commitOrdered() on is backfilled by a migration that returns each row unchanged, because rewriting stamps the sequence", () => {
            expect.assertions(3);

            const off = buildSchemaSnapshot(schema([table("rows", { n: numberField }, { commitOrdered: false })]), []);
            const on = buildSchemaSnapshot(schema([table("rows", { n: numberField }, { commitOrdered: true })]), ["stamp"]);
            const run = (migration: Record<string, unknown>) =>
                evaluateSchemaDrift({ baseline: off, current: on, migrations: [{ id: "stamp", table: "rows", ...migration }] });

            expect(run({ identity: true }).blocked).toBe(false);
            expect(run({ identity: true, table: "other" }).blocked).toBe(true);
            // The placeholder is not called a no-op when it is exactly the backfill that is owed.
            expect(
                evaluateSchemaDrift({
                    baseline: off,
                    current: buildSchemaSnapshot(schema([table("rows", { n: numberField }, { commitOrdered: true })]), []),
                    migrations: [],
                }).reason,
            ).not.toContain("cover nothing");
        });

        it("turning .commitOrdered() on is not backfilled by a migration that returns nothing, because the runner then writes no row", () => {
            expect.assertions(3);

            const off = buildSchemaSnapshot(schema([table("rows", { n: numberField }, { commitOrdered: false })]), []);
            const on = buildSchemaSnapshot(schema([table("rows", { n: numberField }, { commitOrdered: true })]), ["stamp"]);
            const decision = evaluateSchemaDrift({ baseline: off, current: on, migrations: [{ id: "stamp", identity: true, skipsRows: true, table: "rows" }] });

            expect(decision.blocked).toBe(true);
            expect(decision.reason).toContain("stamp return nothing");
            expect(evaluateSchemaDrift({ baseline: off, current: on, migrations: [{ id: "stamp", identity: true, table: "rows" }] }).blocked).toBe(false);
        });

        it("a dropped index is refused while a query still names it, naming the function, and passes once nothing does", () => {
            expect.assertions(5);

            const indexed = buildSchemaSnapshot(schema([table("users", { name: stringField }, { indexes: [{ fields: ["name"], name: "byName" }] })]), []);
            const current = buildSchemaSnapshot(schema([table("users", { name: stringField })]), []);
            const uses = { file: "users", function: "findByName", index: "byName", line: 12, table: "users" };
            const refused = evaluateSchemaDrift({ baseline: indexed, current, indexReferences: [uses], migrations: [] });
            const unrelated = evaluateSchemaDrift({
                baseline: indexed,
                current,
                indexReferences: [
                    { ...uses, index: "other" },
                    { ...uses, table: "posts" },
                ],
                migrations: [],
            });
            const dynamic = evaluateSchemaDrift({ baseline: indexed, current, indexReferences: [{ ...uses, index: undefined }], migrations: [] });

            expect(refused.blocked).toBe(true);
            expect(refused.reason).toContain("findByName (users:12)");
            expect(unrelated.blocked).toBe(false);
            expect(dynamic.blocked).toBe(true);
            expect(evaluateSchemaDrift({ baseline: indexed, current, migrations: [] }).blocked).toBe(false);
        });

        it("a dropped index, unique or not, is safe: it cannot invalidate a stored row", () => {
            expect.assertions(4);

            const indexed = buildSchemaSnapshot(schema([table("users", { name: stringField }, { indexes: [{ fields: ["name"], name: "byName" }] })]), []);
            const unique = buildSchemaSnapshot(
                schema([table("users", { name: stringField }, { indexes: [{ fields: ["name"], name: "byName", unique: true }] })]),
                [],
            );
            const current = buildSchemaSnapshot(schema([table("users", { name: stringField })]), []);

            for (const from of [indexed, unique]) {
                const decision = evaluateSchemaDrift({ baseline: from, current, migrations: [] });

                expect(decision.blocked).toBe(false);
                expect(decision.reason).toContain("removed index byName");
            }
        });

        it("a new unique index, and an index that becomes unique, are row-checkable constraints that name their fields", () => {
            expect.assertions(4);

            const plain = buildSchemaSnapshot(schema([table("users", { name: stringField })]), []);
            const indexed = buildSchemaSnapshot(schema([table("users", { name: stringField }, { indexes: [{ fields: ["name"], name: "byName" }] })]), []);
            const unique = buildSchemaSnapshot(
                schema([table("users", { name: stringField }, { indexes: [{ fields: ["name"], name: "byName", unique: true }] })]),
                [],
            );
            const added = evaluateSchemaDrift({ baseline: plain, current: unique, migrations: [] });
            const tightened = evaluateSchemaDrift({ baseline: indexed, current: unique, migrations: [] });

            expect(added.blocked).toBe(true);
            expect(added.uncovered[0]?.uniqueOn).toStrictEqual(["name"]);
            expect(tightened.blocked).toBe(true);
            expect(tightened.uncovered[0]?.uniqueOn).toStrictEqual(["name"]);
        });

        it("an index that is reshaped but not unique stays safe", () => {
            expect.assertions(1);

            const before = buildSchemaSnapshot(
                schema([table("users", { age: numberField, name: stringField }, { indexes: [{ fields: ["name"], name: "byName" }] })]),
                [],
            );
            const after = buildSchemaSnapshot(
                schema([table("users", { age: numberField, name: stringField }, { indexes: [{ fields: ["name", "age"], name: "byName" }] })]),
                [],
            );

            expect(evaluateSchemaDrift({ baseline: before, current: after, migrations: [] }).blocked).toBe(false);
        });

        it("prints a paste-ready scaffold command for each table still owed a backfill", () => {
            expect.assertions(3);

            const current = buildSchemaSnapshot(schema([table("users", { name: numberField })]), []);
            const { reason } = evaluateSchemaDrift({ baseline, current, migrations: [] });

            expect(reason).toContain("Scaffold the missing migration(s)");
            expect(reason).toContain("lunora migrate create backfill_users --table users");
            // The generated `up` is `(document) => document`, which would clear the
            // block without backfilling a row. Say so.
            expect(reason).toContain("identity placeholder you must fill in");
        });

        it("suppresses the scaffold line for a table name `migrate create` would reject", () => {
            // Table names are object keys with no identifier constraint; `--table`
            // requires one. Printing a command that cannot run is worse than none.
            expect.assertions(2);

            const odd = buildSchemaSnapshot(schema([table("user-profiles", { name: stringField })]), []);
            const current = buildSchemaSnapshot(schema([table("user-profiles", { name: numberField })]), []);
            const { blocked, reason } = evaluateSchemaDrift({ baseline: odd, current, migrations: [] });

            expect(blocked).toBe(true);
            expect(reason).not.toContain("lunora migrate create");
        });

        it("blocks on only the tables a partial set of migrations left uncovered", () => {
            expect.assertions(4);

            const twoTables = buildSchemaSnapshot(schema([table("users", { name: stringField }), table("posts", { title: stringField })]), []);
            const current = buildSchemaSnapshot(schema([table("users", { name: numberField }), table("posts", { title: numberField })]), ["fix-users"]);
            const { blocked, reason } = evaluateSchemaDrift({ baseline: twoTables, current, migrations: [{ id: "fix-users", table: "users" }] });

            expect(blocked).toBe(true);
            // The covered table is neither listed as a problem nor scaffolded…
            expect(reason).not.toContain("field users.name changed type");
            expect(reason).not.toContain("--table users");
            // …and the uncovered one is.
            expect(reason).toContain("lunora migrate create backfill_posts --table posts");
        });

        it("names only the migrations that covered something, not every new id", () => {
            expect.assertions(2);

            const current = buildSchemaSnapshot(schema([table("users", { name: numberField })]), ["fix-users", "unrelated"]);
            const { blocked, reason } = evaluateSchemaDrift({
                baseline,
                current,
                migrations: [
                    { id: "fix-users", table: "users" },
                    { id: "unrelated", table: "messages" },
                ],
            });

            expect(blocked).toBe(false);
            expect(reason).toContain("covered by 1 new migration(s) (fix-users)");
        });

        it("passes breaking drift when overridden with allowDrift", () => {
            expect.assertions(2);

            const current = buildSchemaSnapshot(schema([table("users", { name: numberField })]), []);
            const decision = evaluateSchemaDrift({ allowDrift: true, baseline, current, migrations: [] });

            expect(decision.blocked).toBe(false);
            expect(decision.reason).toContain("overridden by --allow-schema-drift");
        });

        it("offers the one-run override on every command and no longer offers a baseline flag", () => {
            expect.assertions(10);

            const current = buildSchemaSnapshot(schema([table("users", { name: numberField })]), []);

            for (const command of ["deploy", "prepare", "build", "verify", undefined]) {
                const { reason } = evaluateSchemaDrift({ baseline, command, current, migrations: [] });

                expect(reason).toContain("`--allow-schema-drift`");
                expect(reason).not.toContain("update-schema-baseline");
            }
        });

        it("never blocks a first-ever capture (no baseline)", () => {
            expect.assertions(1);

            const current = buildSchemaSnapshot(schema([table("users", { name: stringField })]), []);
            const decision = evaluateSchemaDrift({ baseline: undefined, current, migrations: [] });

            expect(decision.blocked).toBe(false);
        });

        it("a re-added migration id (already in baseline) does not satisfy the gate", () => {
            expect.assertions(1);

            const withMigration = buildSchemaSnapshot(schema([table("users", { name: stringField })]), ["m1"]);
            // breaking change but the only migration id is the same one the baseline already knew.
            const current = buildSchemaSnapshot(schema([table("users", { name: numberField })]), ["m1"]);
            const decision = evaluateSchemaDrift({ baseline: withMigration, current, migrations: [{ id: "m1", table: "users" }] });

            expect(decision.blocked).toBe(true);
        });
    });

    it("exposes the snapshot version", () => {
        expect.assertions(1);

        expect(SCHEMA_SNAPSHOT_VERSION).toBe(1);
    });

    describe("jurisdiction drift", () => {
        const pinned = (jurisdiction: SchemaIR["jurisdiction"]): SchemaIR => {
            return { jurisdiction, tables: [table("users", { name: stringField })], vectorIndexes: [] };
        };

        it("captures the schema jurisdiction into the snapshot", () => {
            expect.assertions(1);

            expect(buildSchemaSnapshot(pinned("us"), []).jurisdiction).toBe("us");
        });

        it("survives a serialize / parse round-trip", () => {
            expect.assertions(1);

            const parsed = parseSchemaSnapshot(serializeSchemaSnapshot(buildSchemaSnapshot(pinned("eu"), [])));

            expect(parsed?.jurisdiction).toBe("eu");
        });

        it("parses a pre-jurisdiction baseline (field absent) as undefined", () => {
            expect.assertions(1);

            // A v1 baseline written before the field existed: no `jurisdiction` key.
            const legacy = JSON.stringify({ migrationIds: [], tables: {}, version: SCHEMA_SNAPSHOT_VERSION });

            expect(parseSchemaSnapshot(legacy)?.jurisdiction).toBeUndefined();
        });

        it("preserves an unknown jurisdiction string (forward-compat downgrade) instead of dropping it", () => {
            expect.assertions(2);

            // A baseline written by a newer Lunora that supports a jurisdiction this
            // version doesn't know yet. Coercing it to `undefined` would fail open and
            // hide a `changedJurisdiction` drift, so it must round-trip verbatim.
            const future = JSON.stringify({ jurisdiction: "apac", migrationIds: [], tables: {}, version: SCHEMA_SNAPSHOT_VERSION });
            const baseline = parseSchemaSnapshot(future);

            expect(baseline?.jurisdiction).toBe("apac");

            // Removing the (unknown) jurisdiction is still flagged as breaking drift.
            const change = diffSchemaSnapshots(baseline, buildSchemaSnapshot(schema([table("users", { name: stringField })]), [])).changes.find(
                (candidate) => candidate.type === "changedJurisdiction",
            );

            expect(change?.severity).toBe("breaking");
        });

        it("flags adding a jurisdiction as breaking drift", () => {
            expect.assertions(3);

            const baseline = buildSchemaSnapshot(schema([table("users", { name: stringField })]), []);
            const current = buildSchemaSnapshot(pinned("us"), []);

            const change = diffSchemaSnapshots(baseline, current).changes.find((candidate) => candidate.type === "changedJurisdiction");

            expect(change).toBeDefined();
            expect(change?.severity).toBe("breaking");
            expect(change?.summary).toContain("strands all existing");
        });

        it("flags changing the jurisdiction as breaking drift", () => {
            expect.assertions(1);

            const change = diffSchemaSnapshots(buildSchemaSnapshot(pinned("eu"), []), buildSchemaSnapshot(pinned("us"), [])).changes.find(
                (candidate) => candidate.type === "changedJurisdiction",
            );

            expect(change?.severity).toBe("breaking");
        });

        it("reports no jurisdiction drift when it is unchanged", () => {
            expect.assertions(1);

            const { changes } = diffSchemaSnapshots(buildSchemaSnapshot(pinned("us"), []), buildSchemaSnapshot(pinned("us"), []));

            expect(changes.some((candidate) => candidate.type === "changedJurisdiction")).toBe(false);
        });

        it("does not flag jurisdiction on a first-ever capture (no baseline)", () => {
            expect.assertions(1);

            const { changes } = diffSchemaSnapshots(undefined, buildSchemaSnapshot(pinned("us"), []));

            expect(changes.some((candidate) => candidate.type === "changedJurisdiction")).toBe(false);
        });
    });

    /*
     * A snapshot of only `{ kind, optional }` was byte-identical across every
     * change INSIDE a validator, so each of these produced zero drift, an
     * unchanged baseline file, and — because `recordSchemaVersion` keys on the
     * content hash — no ledger row either.
     */
    describe("validator interior", () => {
        /** The three signals a change has to move: a classified drift change, the serialized bytes, and the content hash. */
        const compare = (before: TableIR["shape"], after: TableIR["shape"]) => {
            const baseline = buildSchemaSnapshot(schema([table("users", before)]), []);
            const current = buildSchemaSnapshot(schema([table("users", after)]), []);

            return {
                changes: diffSchemaSnapshots(baseline, current).changes,
                hashMoved: hashSchemaSnapshot(baseline) !== hashSchemaSnapshot(current),
                serializationMoved: serializeSchemaSnapshot(baseline) !== serializeSchemaSnapshot(current),
            };
        };

        it("sees a repointed `v.id()` foreign key", () => {
            expect.assertions(4);

            const { changes, hashMoved, serializationMoved } = compare(
                { owner: { kind: "id", tableName: "users" } },
                { owner: { kind: "id", tableName: "orgs" } },
            );

            expect(changes).toHaveLength(1);
            expect(changes[0]).toMatchObject({ remediation: "backfill", severity: "breaking", type: "changedFieldShape" });
            expect(changes[0]?.summary).toContain("id(users) → id(orgs)");
            expect([hashMoved, serializationMoved]).toStrictEqual([true, true]);
        });

        it("reports only a safe refresh when a baseline object recorded no fields, before its spread shape was resolved", () => {
            expect.assertions(2);

            const { changes } = compare({ profile: { kind: "object", shape: {} } }, { profile: { kind: "object", shape: { name: optionalString } } });

            expect(changes).toHaveLength(1);
            expect(changes[0]).toMatchObject({ remediation: "none", severity: "safe", type: "widenedFieldShape" });
        });

        it("keeps a breaking change when a literal empty object gains a required field", () => {
            expect.assertions(2);

            const { changes } = compare({ profile: { kind: "object", shape: {} } }, { profile: { kind: "object", shape: { name: { kind: "string" } } } });

            expect(changes).toHaveLength(1);
            expect(changes[0]).toMatchObject({ severity: "breaking", type: "changedFieldShape" });
        });

        describe("a `v.from()` output type recorded in another order", () => {
            const gate = (before: string, after: string) =>
                evaluateSchemaDrift({
                    baseline: buildSchemaSnapshot(schema([table("users", { score: { kind: "from", tsType: before } })]), []),
                    current: buildSchemaSnapshot(schema([table("users", { score: { kind: "from", tsType: after } })]), []),
                    migrations: [],
                }).changes;

            // Codegen printed these in the checker's order before it canonicalised
            // them, so a baseline from then differs from a snapshot now in order alone.
            it.each([
                ["union members", `"stat" | "logs" | null`, `"logs" | "stat" | null`],
                ["mapped-type properties", "{ trigger: string; status: string; bytes?: number }[]", "{ status: string; bytes?: number; trigger: string }[]"],
                ["nested", `{ kind: "b" | "a"; rows: Array<{ y: 1; x: 2 }> } | undefined`, `undefined | { rows: Array<{ x: 2; y: 1 }>; kind: "a" | "b" }`],
            ])("is not drift (%s)", (_name, before, after) => {
                expect.assertions(1);

                expect(gate(before, after)).toStrictEqual([]);
            });

            it.each([
                ["a union member added", `"a" | "b"`, `"a" | "b" | "c"`],
                ["a union member removed", `"a" | "b"`, `"a"`],
                ["a property added", "{ a: number }", "{ a: number; b: string }"],
                ["a property removed", "{ a: number; b: string }", "{ a: number }"],
                ["a property made optional", "{ a: number }", "{ a?: number }"],
                ["a property's type changed", "{ a: number }", "{ a: string }"],
                ["a tuple reordered", "[string, number]", "[number, string]"],
                ["function parameters reordered", "(a: string, b: number) => void", "(b: number, a: string) => void"],
            ])("is still drift (%s)", (_name, before, after) => {
                expect.assertions(1);

                expect(gate(before, after)).toHaveLength(1);
            });
        });

        it("sees a `v.from()` schema whose inferred output type changed", () => {
            expect.assertions(4);

            const { changes, hashMoved } = compare({ score: { kind: "from", tsType: "string" } }, { score: { kind: "from", tsType: "number" } });

            expect(changes).toHaveLength(1);
            expect(changes[0]).toMatchObject({ remediation: "backfill", severity: "breaking", type: "changedFieldShape" });
            expect(changes[0]?.summary).toContain("from(string) → from(number)");
            expect(hashMoved).toBe(true);
        });

        it("does not report drift when only one side could resolve a `v.from()` output type", () => {
            expect.assertions(2);

            // A baseline written before the output type was recorded, or one built
            // where the type checker could not resolve it, says nothing about it.
            const { changes: gained } = compare({ score: { kind: "from" } }, { score: { kind: "from", tsType: "number" } });
            const { changes: lost } = compare({ score: { kind: "from", tsType: "number" } }, { score: { kind: "from" } });

            expect(gained).toStrictEqual([]);
            expect(lost).toStrictEqual([]);
        });

        it("does not report drift when a `v.from()` nested in a container lacks a recorded output type on one side", () => {
            expect.assertions(8);

            const recorded = { kind: "from", tsType: "number" } as const;
            const unrecorded = { kind: "from" } as const;
            const containers: ((inner: TableIR["shape"][string]) => TableIR["shape"][string])[] = [
                (inner) => {
                    return { inner, kind: "array" };
                },
                (inner) => {
                    return { kind: "object", shape: { score: inner } };
                },
                (inner) => {
                    return { inner, kind: "optional" };
                },
                (inner) => {
                    return { kind: "record", keyType: { kind: "string" }, valueType: inner };
                },
                (inner) => {
                    return { kind: "union", members: [{ kind: "string" }, inner] };
                },
            ];

            for (const wrap of containers) {
                const { changes: gained } = compare({ score: wrap(unrecorded) }, { score: wrap(recorded) });
                const { changes: lost } = compare({ score: wrap(recorded) }, { score: wrap(unrecorded) });

                expect([gained, lost]).toStrictEqual([[], []]);
            }

            // Mixed shapes: one resolved and one unresolved `v.from()` side by side.
            const pair = (first: typeof recorded | typeof unrecorded, second: typeof recorded | typeof unrecorded) => {
                return {
                    kind: "object" as const,
                    shape: { first, second },
                };
            };

            expect(compare({ score: pair(unrecorded, recorded) }, { score: pair(recorded, recorded) }).changes).toStrictEqual([]);
            expect(compare({ score: pair(recorded, recorded) }, { score: pair(recorded, unrecorded) }).changes).toStrictEqual([]);
            expect(
                compare(
                    { score: { kind: "union", members: [{ kind: "string" }, { kind: "from", tsType: "a" }, unrecorded] } },
                    { score: { kind: "union", members: [{ kind: "string" }, { kind: "from", tsType: "a" }, { kind: "from", tsType: "b" }] } },
                ).changes,
            ).toStrictEqual([]);
        });

        it("still flags a nested `v.from()` whose output type changed when both sides recorded it", () => {
            expect.assertions(4);

            const from = (tsType: string) => ({ kind: "from", tsType }) as const;

            const { changes: inArray } = compare({ score: { inner: from("string"), kind: "array" } }, { score: { inner: from("number"), kind: "array" } });
            const { changes: inObject } = compare(
                { score: { kind: "object", shape: { a: from("string") } } },
                { score: { kind: "object", shape: { a: from("number") } } },
            );

            expect(inArray).toHaveLength(1);
            expect(inArray[0]).toMatchObject({ severity: "breaking", type: "changedFieldShape" });
            expect(inObject).toHaveLength(1);
            expect(inObject[0]).toMatchObject({ severity: "breaking", type: "changedFieldShape" });
        });

        it("flags a union member whose recorded output changed next to a member with none", () => {
            expect.assertions(3);

            const from = (tsType?: string) => (tsType === undefined ? { kind: "from" as const } : { kind: "from" as const, tsType });

            const { changes } = compare(
                { score: { kind: "union", members: [{ kind: "string" }, from("string"), from()] } },
                { score: { kind: "union", members: [{ kind: "string" }, from("number"), from()] } },
            );

            expect(changes).toHaveLength(1);
            expect(changes[0]).toMatchObject({ severity: "breaking", type: "changedFieldShape" });
            expect(changes[0]?.summary).toContain("from(number)");
        });

        it("does not flag a union whose baseline recorded none of its member outputs", () => {
            expect.assertions(2);

            const from = (tsType?: string) => (tsType === undefined ? { kind: "from" as const } : { kind: "from" as const, tsType });
            const wrapped = (inner: ReturnType<typeof from>) => {
                return { kind: "object" as const, shape: { a: inner } };
            };

            const { changes: sibling } = compare(
                { score: { kind: "union", members: [from(), wrapped(from())] } },
                { score: { kind: "union", members: [from("string"), wrapped(from("number"))] } },
            );
            const { changes: lost } = compare(
                { score: { kind: "union", members: [from("string"), wrapped(from("number"))] } },
                { score: { kind: "union", members: [from(), wrapped(from())] } },
            );

            expect(sibling).toStrictEqual([]);
            expect(lost).toStrictEqual([]);
        });

        it("reads a widening to a union as safe when the old column recorded no output type", () => {
            expect.assertions(2);

            const { changes } = compare(
                { score: { kind: "from" } },
                { score: { kind: "union", members: [{ kind: "from", tsType: "number" }, { kind: "string" }] } },
            );

            expect(changes).toHaveLength(1);
            expect(changes[0]).toMatchObject({ severity: "safe", type: "widenedFieldShape" });
        });

        it("does not record a `v.from()` output type that names a file path", () => {
            expect.assertions(2);

            const snapshot = buildSchemaSnapshot(
                schema([
                    table("users", { score: { kind: "from", tsType: 'import("/Users/ci/work/app/schemas").Score' }, tag: { kind: "from", tsType: "string" } }),
                ]),
                [],
            );
            const fields = snapshot.tables.users?.fields;

            expect(fields?.score).not.toHaveProperty("output");
            expect(fields?.tag).toMatchObject({ output: "string" });
        });

        it("records a package-qualified output type and sees it change", () => {
            expect.assertions(4);

            const snapshot = buildSchemaSnapshot(schema([table("users", { score: { kind: "from", tsType: 'import("@acme/schema").OldScore' } })]), []);

            expect(snapshot.tables.users?.fields?.score).toMatchObject({ output: 'import("@acme/schema").OldScore' });

            const { changes, hashMoved } = compare(
                { score: { kind: "from", tsType: 'import("@acme/schema").OldScore' } },
                { score: { kind: "from", tsType: 'import("@acme/schema").NewScore' } },
            );

            expect(changes).toHaveLength(1);
            expect(changes[0]).toMatchObject({ severity: "breaking", type: "changedFieldShape" });
            expect(hashMoved).toBe(true);
        });

        it("still skips a Windows drive path and a UNC path", () => {
            expect.assertions(2);

            const snapshot = buildSchemaSnapshot(
                schema([
                    table("users", {
                        a: { kind: "from", tsType: String.raw`import("C:\work\app\schemas").Score` },
                        b: { kind: "from", tsType: String.raw`import("\\host\share\schemas").Score` },
                    }),
                ]),
                [],
            );

            expect(snapshot.tables.users?.fields?.a).not.toHaveProperty("output");
            expect(snapshot.tables.users?.fields?.b).not.toHaveProperty("output");
        });

        it("sees an array element type change (it moves the storage projection)", () => {
            expect.assertions(3);

            const { changes, hashMoved } = compare(
                { tags: { inner: { kind: "string" }, kind: "array" } },
                { tags: { inner: { kind: "bigint" }, kind: "array" } },
            );

            expect(changes).toHaveLength(1);
            expect(changes[0]).toMatchObject({ severity: "breaking", type: "changedFieldShape" });
            expect(hashMoved).toBe(true);
        });

        it("sees an object property and a record value type change", () => {
            expect.assertions(2);

            const object = compare(
                { profile: { kind: "object", shape: { a: { kind: "string" } } } },
                { profile: { kind: "object", shape: { a: { kind: "number" } } } },
            );
            const record = compare(
                { counts: { keyType: { kind: "string" }, kind: "record", valueType: { kind: "string" } } },
                { counts: { keyType: { kind: "string" }, kind: "record", valueType: { kind: "bigint" } } },
            );

            expect(object.changes.map((change) => change.severity)).toStrictEqual(["breaking"]);
            expect(record.changes.map((change) => change.severity)).toStrictEqual(["breaking"]);
        });

        it("sees a changed literal", () => {
            expect.assertions(2);

            const { changes, hashMoved } = compare({ tier: { kind: "literal", literalValue: '"a"' } }, { tier: { kind: "literal", literalValue: '"b"' } });

            expect(changes.map((change) => change.type)).toStrictEqual(["changedFieldShape"]);
            expect(hashMoved).toBe(true);
        });

        it("flags a swapped union member as breaking but a widened union as safe", () => {
            expect.assertions(3);

            const swapped = compare(
                { value: { kind: "union", members: [{ kind: "string" }, { kind: "number" }] } },
                { value: { kind: "union", members: [{ kind: "string" }, { kind: "boolean" }] } },
            );
            const widened = compare({ value: { kind: "string" } }, { value: { kind: "union", members: [{ kind: "string" }, { kind: "number" }] } });
            const narrowed = compare({ value: { kind: "union", members: [{ kind: "string" }, { kind: "number" }] } }, { value: { kind: "string" } });

            expect(swapped.changes.map((change) => change.severity)).toStrictEqual(["breaking"]);
            // Widening accepts everything the old shape did, so nothing stored becomes invalid.
            expect(widened.changes.map((change) => [change.severity, change.type])).toStrictEqual([["safe", "widenedFieldShape"]]);
            expect(narrowed.changes.map((change) => change.severity)).toStrictEqual(["breaking"]);
        });

        it("does not call a union widened when a retained member gained a refinement or lost its optional", () => {
            expect.assertions(2);

            // Both narrow what the column accepts while keeping the member SET
            // identical. The widening check compared members with their column
            // flags stripped, so each read as an unchanged member set and was
            // reported `widenedFieldShape` — "every stored value stays valid" —
            // for a change that invalidates stored rows.
            const refined = compare(
                { value: { kind: "union", members: [{ kind: "string" }, { kind: "number" }] } },
                { value: { kind: "union", members: [{ hasRefinement: true, kind: "string" }, { kind: "number" }] } },
            );
            const deoptionalized = compare(
                { value: { kind: "union", members: [{ inner: { kind: "string" }, kind: "optional" }, { kind: "number" }] } },
                { value: { kind: "union", members: [{ kind: "string" }, { kind: "number" }] } },
            );

            expect(refined.changes.map((change) => change.severity)).toStrictEqual(["breaking"]);
            expect(deoptionalized.changes.map((change) => change.severity)).toStrictEqual(["breaking"]);
        });

        it("still reads an added union member as a widening when the column is optional", () => {
            expect.assertions(1);

            // The column's own `optional` is diffed on its own and is unchanged
            // here, so it must not stop the shape comparison from matching
            // `v.string()` against the `string` member it became one of.
            const { changes } = compare(
                { value: { inner: { kind: "string" }, kind: "optional" } },
                { value: { inner: { kind: "union", members: [{ kind: "string" }, { kind: "number" }] }, kind: "optional" } },
            );

            expect(changes.map((change) => [change.severity, change.type])).toStrictEqual([["safe", "widenedFieldShape"]]);
        });

        it("reads a refined column folded into a union as a widening, and a member that gained one as not", () => {
            expect.assertions(3);

            // The column's refinement travels WITH it into the union: the member
            // it becomes carries the same `.max(10)`, so nothing on disk stops
            // being valid. Normalizing the old side to `refined: false` made it
            // unable to match its own member, and a change that invalidates no
            // stored row demanded a backfill migration.
            const carried = compare(
                { value: { hasRefinement: true, kind: "string" } },
                { value: { kind: "union", members: [{ hasRefinement: true, kind: "string" }, { kind: "number" }] } },
            );
            // Only the PRESENCE of a predicate is knowable, so dropping one can
            // only widen…
            const dropped = compare(
                { value: { hasRefinement: true, kind: "string" } },
                { value: { kind: "union", members: [{ kind: "string" }, { kind: "number" }] } },
            );
            // …while gaining one narrows the strings the column still accepts,
            // however many members were added alongside it.
            const gained = compare(
                { value: { kind: "string" } },
                { value: { kind: "union", members: [{ hasRefinement: true, kind: "string" }, { kind: "number" }] } },
            );

            expect(carried.changes.map((change) => [change.severity, change.type])).toStrictEqual([
                ["safe", "widenedFieldShape"],
                ["safe", "relaxedFieldConstraint"],
            ]);
            expect(dropped.changes.map((change) => [change.severity, change.type])).toStrictEqual([
                ["safe", "widenedFieldShape"],
                ["safe", "relaxedFieldConstraint"],
            ]);
            expect(gained.changes.map((change) => [change.severity, change.type])).toStrictEqual([["breaking", "changedFieldKind"]]);
        });

        it("treats a reordered union as no change at all — a union is a set", () => {
            expect.assertions(2);

            const { changes, hashMoved } = compare(
                { value: { kind: "union", members: [{ kind: "string" }, { kind: "number" }] } },
                { value: { kind: "union", members: [{ kind: "number" }, { kind: "string" }] } },
            );

            expect(changes).toStrictEqual([]);
            expect(hashMoved).toBe(false);
        });

        it("classifies tightening a constraint as breaking and relaxing it as safe", () => {
            expect.assertions(4);

            const plain = { kind: "string" } as const;
            const unique = { column: { notNull: true, unique: true }, kind: "string" } as const;
            const nullable = { column: { notNull: false }, kind: "string" } as const;

            expect(compare({ email: plain }, { email: unique }).changes.map((change) => [change.severity, change.type])).toStrictEqual([
                ["breaking", "addedFieldConstraint"],
            ]);
            expect(compare({ email: unique }, { email: plain }).changes.map((change) => [change.severity, change.type])).toStrictEqual([
                ["safe", "relaxedFieldConstraint"],
            ]);
            // `.nullable()` removed: every row holding NULL is now invalid.
            expect(compare({ email: nullable }, { email: plain }).changes.map((change) => change.severity)).toStrictEqual(["breaking"]);
            expect(compare({ email: plain }, { email: nullable }).changes.map((change) => change.severity)).toStrictEqual(["safe"]);
        });

        it("reads `.unique()` through `v.optional()` whichever node the chain recorded it on", () => {
            expect.assertions(2);

            const onInner = buildSchemaSnapshot(
                schema([table("users", { email: { inner: { column: { notNull: true, unique: true }, kind: "string" }, kind: "optional" } })]),
                [],
            );
            const onWrapper = buildSchemaSnapshot(
                schema([table("users", { email: { column: { notNull: true, unique: true }, inner: { kind: "string" }, kind: "optional" } })]),
                [],
            );

            expect(onInner.tables.users?.fields.email?.unique).toBe(true);
            expect(onWrapper.tables.users?.fields.email?.unique).toBe(true);
        });

        it("does not report drift for detail a pre-deepening baseline never recorded", () => {
            expect.assertions(1);

            /*
             * The shape a baseline written before the deepening has on disk. Every
             * app has one, and reporting a breaking change per constrained field on
             * the first run after upgrading is how `--allow-schema-drift` becomes
             * reflexive.
             */
            const legacy = {
                jurisdiction: undefined,
                migrationIds: [],
                tables: { users: { fields: { email: { kind: "string", optional: false } }, indexes: {}, relations: {}, shardMode: "root" } },
                version: SCHEMA_SNAPSHOT_VERSION,
            } as const;

            const current = buildSchemaSnapshot(schema([table("users", { email: { column: { notNull: false, unique: true }, kind: "string" } })]), []);

            expect(diffSchemaSnapshots(legacy, current).changes).toStrictEqual([]);
        });

        it("keeps the serialization independent of field, index and object-property declaration order", () => {
            expect.assertions(2);

            const shapeA = { profile: { kind: "object", shape: { a: { kind: "string" }, b: { kind: "number" } } }, zed: { kind: "string" } } as const;
            const shapeB = { profile: { kind: "object", shape: { b: { kind: "number" }, a: { kind: "string" } } }, zed: { kind: "string" } } as const;

            const first = buildSchemaSnapshot(
                schema([
                    table(
                        "users",
                        { ...shapeA },
                        {
                            indexes: [
                                { fields: ["zed"], name: "by_zed" },
                                { fields: ["a"], name: "by_a" },
                            ],
                        },
                    ),
                ]),
                [],
            );
            const second = buildSchemaSnapshot(
                schema([
                    table(
                        "users",
                        // Same columns, declared the other way round.
                        { zed: shapeB.zed, profile: shapeB.profile },
                        {
                            indexes: [
                                { fields: ["a"], name: "by_a" },
                                { fields: ["zed"], name: "by_zed" },
                            ],
                        },
                    ),
                ]),
                [],
            );

            expect(serializeSchemaSnapshot(first)).toBe(serializeSchemaSnapshot(second));
            expect(hashSchemaSnapshot(first)).toBe(hashSchemaSnapshot(second));
        });
    });
});
