/**
 * `ctx.db` table accessors inherited from one object shared across dispatches.
 * Each getter must bind over the db it was installed on, which is the telemetry
 * proxy when a sink is configured, not over its `this`.
 */
import { createDatabaseTally, instrumentDatabase } from "@lunora/observability";
import { describe, expect, it } from "vitest";

import type { FacadeWriterLike } from "../src/facade";
import { copyDatabaseEntries, createTableFacades, installTableFacades } from "../src/facade";

const METHODS = ["aggregate", "count", "delete", "findFirst", "findFirstOrThrow", "findMany", "get", "groupBy", "insert", "patch", "replace"];

interface Writer {
    builds: () => number;
    calls: string[];
    db: Record<PropertyKey, any>;
}

/** A writer whose facade builds are countable: `bindTableFacade` reads `relationWrites` once per build. */
const makeWriter = (label: string, calls: string[] = []): Writer => {
    const db: Record<PropertyKey, any> = {};
    let builds = 0;

    for (const method of METHODS) {
        db[method] = async () => {
            calls.push(`${label}.${method}`);

            return method === "findMany" ? { page: [] } : undefined;
        };
    }

    Object.defineProperty(db, "relationWrites", {
        configurable: true,
        enumerable: false,
        get: () => {
            builds += 1;

            return undefined;
        },
    });

    return { builds: () => builds, calls, db };
};

const TABLES = ["messages", "users", "posts"];

describe("installTableFacades", () => {
    it("builds no facade until a table is read, then exactly one with a stable identity", () => {
        expect.assertions(4);

        const { builds, db } = makeWriter("db");

        installTableFacades(db as FacadeWriterLike, createTableFacades(TABLES));

        expect(builds()).toBe(0);

        const first = db["messages"];

        expect(builds()).toBe(1);
        expect(db["messages"]).toBe(first);
        expect(builds()).toBe(1);
    });

    it("lets a db inherit its tables, so they cost it no own key", () => {
        expect.assertions(4);

        const { db } = makeWriter("db");

        installTableFacades(db as FacadeWriterLike, createTableFacades(TABLES));

        const enumerated: string[] = [];

        // eslint-disable-next-line guard-for-in, no-restricted-syntax -- what `for…in` sees is the point
        for (const key in db) {
            enumerated.push(key);
        }

        expect(TABLES.every((table) => table in db)).toBe(true);
        expect(Object.keys(db)).toStrictEqual(METHODS);
        expect(enumerated).toStrictEqual([...METHODS, ...TABLES]);
        expect(typeof db["toString"]).toBe("function");
    });

    it("keeps one db's bindings off its copies and off the object every db shares", () => {
        expect.assertions(4);

        const facades = createTableFacades(TABLES);
        const { db } = makeWriter("db");

        installTableFacades(db as FacadeWriterLike, facades);

        const entry = db["messages"];

        db["users"] = "replaced";

        expect(entry).toBeDefined();
        expect(Object.isFrozen(facades)).toBe(true);
        expect([facades["messages"], facades["users"]]).toStrictEqual([undefined, undefined]);
        expect(Object.getOwnPropertySymbols({ ...db })).toStrictEqual([]);
    });

    it("binds through the telemetry proxy so table calls are counted", async () => {
        expect.assertions(2);

        const { calls, db: raw } = makeWriter("raw");
        const tally = createDatabaseTally();
        const db = instrumentDatabase(raw, {
            anchor: undefined as never,
            functionPath: "f",
            mode: "summary",
            record: () => {},
            shardKey: undefined,
            tally,
            userId: () => undefined,
        });

        installTableFacades(db as FacadeWriterLike, createTableFacades(TABLES));

        await db["messages"].findMany();

        expect(calls).toStrictEqual(["raw.findMany"]);
        expect(tally.perOperation["findMany"]).toBe(1);
    });

    it("resolves through an inheriting object over the holder's owner and caches it on the holder", async () => {
        expect.assertions(6);

        const { calls, db } = makeWriter("db");

        installTableFacades(db as FacadeWriterLike, createTableFacades(TABLES));

        const child = Object.create(db) as Record<PropertyKey, any>;

        child["findMany"] = async () => {
            calls.push("child.findMany");
        };

        const entry = child["messages"];

        await entry.findMany();

        expect(calls).toStrictEqual(["db.findMany"]);
        expect(Object.hasOwn(child, "messages")).toBe(false);
        expect(Object.getOwnPropertyDescriptor(db, "messages")?.value).toBe(entry);

        child["users"] = "replaced";

        expect(child["users"]).toBe("replaced");
        expect(Object.hasOwn(child, "users")).toBe(true);
        expect(typeof db["users"].findMany).toBe("function");
    });

    it("treats constructor, toString and __proto__ as ordinary tables", async () => {
        expect.assertions(2);

        const names = ["constructor", "toString", "__proto__"];
        const { calls, db } = makeWriter("db");

        installTableFacades(db as FacadeWriterLike, createTableFacades(names));

        for (const name of names) {
            // eslint-disable-next-line no-await-in-loop -- one table at a time so the call order is fixed
            await db[name].findMany();
        }

        expect(calls).toStrictEqual(["db.findMany", "db.findMany", "db.findMany"]);
        expect(names.every((name) => typeof Object.getOwnPropertyDescriptor(db, name)?.value?.findMany === "function")).toBe(true);
    });

    it.each([
        ["unread", false],
        ["read", true],
    ])("re-binds a %s table over the wrapper on copyDatabaseEntries", async (_case, readFirst: boolean) => {
        expect.assertions(2);

        const calls: string[] = [];
        const { db } = makeWriter("db", calls);
        const { db: wrapped } = makeWriter("wrapped", calls);

        installTableFacades(db as FacadeWriterLike, createTableFacades(TABLES));

        const preRead = readFirst ? ["messages"] : [];

        for (const table of preRead) {
            Reflect.get(db, table);
        }

        expect(Object.hasOwn(db, "messages")).toBe(readFirst);

        copyDatabaseEntries(wrapped, db, true);
        await wrapped["messages"].findMany();

        expect(calls).toStrictEqual(["wrapped.findMany"]);
    });

    it.each([
        ["unread", []],
        ["read", ["messages"]],
    ])("resolves a %s table to the base facade on copyDatabaseEntries without re-binding", (_case, preRead: string[]) => {
        expect.assertions(1);

        const { db } = makeWriter("db");
        const { db: wrapped } = makeWriter("wrapped");

        installTableFacades(db as FacadeWriterLike, createTableFacades(TABLES));

        const before = preRead.map((table) => db[table]);

        copyDatabaseEntries(wrapped, db, false);

        expect([...before, wrapped["messages"]]).toStrictEqual([...preRead.map(() => db["messages"]), db["messages"]]);
    });

    it("gives two dbs that share one set of accessors their own facades", async () => {
        expect.assertions(2);

        const calls: string[] = [];
        const facades = createTableFacades(TABLES);
        const first = makeWriter("first", calls).db;
        const second = makeWriter("second", calls).db;

        installTableFacades(first as FacadeWriterLike, facades);
        installTableFacades(second as FacadeWriterLike, facades);

        await first["messages"].findMany();
        await second["messages"].findMany();

        expect(first["messages"]).not.toBe(second["messages"]);
        expect(calls).toStrictEqual(["first.findMany", "second.findMany"]);
    });
});
