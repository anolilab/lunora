import type { SchemaLike, ValidatorLike } from "@lunora/shard-engine";
import { afterEach, describe, expect, it } from "vitest";

import { prepareGlobalImportRow } from "../src/admin-export-import";
import { createSqlCtxDb, readSqlCdcChanges } from "../src/ctx-db";
import { createSqliteHarness, makeSqliteDialect } from "./_helpers/sqlite";

const column = (kind: string): ValidatorLike => {
    return { _meta: { column: { notNull: true } }, kind };
};

const optionalColumn = (inner: ValidatorLike): ValidatorLike => {
    return { _meta: { column: { notNull: true }, inner }, kind: "optional" };
};

/** `v.optional(v.from(schema))` over a schema that takes `null`: SQL NULL is the only value it has for both answers. */
const external: ValidatorLike = {
    ...optionalColumn({ _meta: { column: { notNull: true } }, kind: "from", parse: (value) => value }),
    parse: (value) => value,
};

const schemaWith = (onUpdate: (document: Record<string, unknown> | undefined) => void): SchemaLike =>
    ({
        tables: {
            items: {
                indexes: [],
                shape: {
                    external,
                    maybe: optionalColumn({ _meta: { column: { notNull: true }, members: [column("string"), column("null")] }, kind: "union" }),
                    name: column("string"),
                    note: optionalColumn(column("string")),
                },
                shardMode: { kind: "global" },
                triggerMap: {
                    record: {
                        handler: (_context: unknown, event: { doc?: Record<string, unknown> }) => {
                            onUpdate(event.doc);
                        },
                        op: "update",
                        timing: "after",
                    },
                },
            },
        },
    }) as never;

/** A `.global()` write returns the document a later `get` reads: a column the patch unset is absent from both. */
describe("createSqlCtxDb — null on an optional column", () => {
    let harness: ReturnType<typeof createSqliteHarness> | undefined;

    const setup = async () => {
        harness = createSqliteHarness();

        const triggered: (Record<string, unknown> | undefined)[] = [];
        const schema = schemaWith((document) => {
            triggered.push(document);
        });
        const writer = createSqlCtxDb({ cdc: true, clock: () => 1, dialect: makeSqliteDialect(), exec: harness.exec, schema });
        const id = await writer.insert("items", { external: "e", maybe: "m", name: "a", note: "x" });

        return { exec: harness.exec, id, triggered, writer };
    };

    afterEach(() => {
        harness?.close();
    });

    it("omits the field from the doc an applied patchIf returns", async () => {
        expect.assertions(3);

        const { id, writer } = await setup();

        const result = await writer.patchIf?.("items", id, { patch: { maybe: null, note: null }, where: { note: "x" } });

        expect(Object.hasOwn(result?.doc ?? {}, "note")).toBe(false);
        expect(result?.doc?.["maybe"]).toBeNull();
        await expect(writer.get("items", id)).resolves.toStrictEqual(result?.doc);
    });

    it("omits it from the document an after-update trigger and the change record carry", async () => {
        expect.assertions(3);

        const { exec, id, triggered, writer } = await setup();

        await writer.patch("items", id, { note: null });

        const { changes } = await readSqlCdcChanges(exec, {}, makeSqliteDialect());
        const recorded = changes.at(-1);

        expect(triggered.map((document) => Object.keys(document ?? {}).includes("note"))).toStrictEqual([false]);
        expect(recorded?.op).toBe("update");
        expect(JSON.stringify(recorded)).not.toContain('"note"');
    });

    it("removes a column whose external schema accepts null, which reads back as absent here", async () => {
        expect.assertions(2);

        const { id, writer } = await setup();
        const result = await writer.patchIf?.("items", id, { patch: { external: null }, where: {} });

        expect(result?.applied).toBe(true);
        expect(Object.hasOwn(result?.doc ?? {}, "external")).toBe(false);
    });
});

describe(prepareGlobalImportRow, () => {
    it("drops an imported null where it means absent, and keeps it where the column accepts it", () => {
        expect.assertions(3);

        const prepared = prepareGlobalImportRow(
            schemaWith(() => {}),
            { doc: { maybe: null, name: "a", note: null }, table: "items" },
            1,
        );

        expect(prepared).toMatchObject({ decoded: { maybe: null, name: "a" }, kind: "ready" });
        expect(prepared.kind).toBe("ready");
        expect(Object.hasOwn((prepared as { decoded: object }).decoded, "note")).toBe(false);
    });
});
