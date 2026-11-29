/**
 * `ctx.db` table accessors installed from one descriptor map shared across
 * dispatches. Each getter must bind over the db it was installed on, which is
 * the telemetry proxy when a sink is configured, not over its `this`.
 */
import { createDatabaseTally, instrumentDatabase } from "@lunora/observability";
import { describe, expect, it } from "vitest";

import type { FacadeWriterLike } from "../src/facade";
import { copyDatabaseEntries, installTableFacades, tableFacadeDescriptors } from "../src/facade";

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

        installTableFacades(db as FacadeWriterLike, tableFacadeDescriptors(TABLES));

        expect(builds()).toBe(0);

        const first = db["messages"];

        expect(builds()).toBe(1);
        expect(db["messages"]).toBe(first);
        expect(builds()).toBe(1);
    });

    it("installs own enumerable table keys and keeps the owner out of keys, spreads and JSON", () => {
        expect.assertions(5);

        const { db } = makeWriter("db");

        installTableFacades(db as FacadeWriterLike, tableFacadeDescriptors(TABLES));

        expect(TABLES.every((table) => Object.getOwnPropertyDescriptor(db, table)?.enumerable === true)).toBe(true);
        expect(Object.keys(db)).toStrictEqual([...METHODS, ...TABLES]);
        expect(Object.getOwnPropertySymbols(db).map((symbol) => Object.getOwnPropertyDescriptor(db, symbol)?.enumerable)).toStrictEqual([false]);
        expect(Object.getOwnPropertySymbols({ ...db })).toStrictEqual([]);

        const json = JSON.stringify(db);

        expect(Object.keys(JSON.parse(json) as object)).toStrictEqual(TABLES);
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

        installTableFacades(db as FacadeWriterLike, tableFacadeDescriptors(TABLES));

        await db["messages"].findMany();

        expect(calls).toStrictEqual(["raw.findMany"]);
        expect(tally.perOperation["findMany"]).toBe(1);
    });

    it("resolves through an inheriting object over the holder's owner and caches it on the holder", async () => {
        expect.assertions(6);

        const { calls, db } = makeWriter("db");

        installTableFacades(db as FacadeWriterLike, tableFacadeDescriptors(TABLES));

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
        expect.assertions(4);

        const names = ["constructor", "toString", "__proto__"];
        const { calls, db } = makeWriter("db");

        installTableFacades(db as FacadeWriterLike, tableFacadeDescriptors(names));

        expect(Object.keys(db).slice(-3)).toStrictEqual(names);

        for (const name of names) {
            // eslint-disable-next-line no-await-in-loop -- one table at a time so the call order is fixed
            await (Object.getOwnPropertyDescriptor(db, name)?.get?.call(db) as { findMany: () => Promise<unknown> }).findMany();
        }

        expect(calls).toStrictEqual(["db.findMany", "db.findMany", "db.findMany"]);
        expect(Object.getPrototypeOf(db)).toBe(Object.prototype);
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

        installTableFacades(db as FacadeWriterLike, tableFacadeDescriptors(TABLES));

        const preRead = readFirst ? ["messages"] : [];

        for (const table of preRead) {
            Reflect.get(db, table);
        }

        expect("value" in (Object.getOwnPropertyDescriptor(db, "messages") as PropertyDescriptor)).toBe(readFirst);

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

        installTableFacades(db as FacadeWriterLike, tableFacadeDescriptors(TABLES));

        const before = preRead.map((table) => db[table]);

        copyDatabaseEntries(wrapped, db, false);

        expect([...before, wrapped["messages"]]).toStrictEqual([...preRead.map(() => db["messages"]), db["messages"]]);
    });

    it("binds a descriptor copied onto an object with no owner over that object", async () => {
        expect.assertions(2);

        const { calls, db } = makeWriter("plain");
        const descriptors = tableFacadeDescriptors(TABLES);

        Object.defineProperty(db, "messages", descriptors["messages"] as PropertyDescriptor);

        await db["messages"].findMany();

        expect(calls).toStrictEqual(["plain.findMany"]);
        expect(Object.getOwnPropertyDescriptor(db, "messages")?.value).toBe(db["messages"]);
    });

    it("gives two dbs installed from one map their own facades", async () => {
        expect.assertions(2);

        const calls: string[] = [];
        const descriptors = tableFacadeDescriptors(TABLES);
        const first = makeWriter("first", calls).db;
        const second = makeWriter("second", calls).db;

        installTableFacades(first as FacadeWriterLike, descriptors);
        installTableFacades(second as FacadeWriterLike, descriptors);

        await first["messages"].findMany();
        await second["messages"].findMany();

        expect(first["messages"]).not.toBe(second["messages"]);
        expect(calls).toStrictEqual(["first.findMany", "second.findMany"]);
    });
});
