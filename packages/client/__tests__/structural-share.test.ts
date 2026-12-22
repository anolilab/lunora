import { decodeWire, encodeWire, WIRE_TAG } from "@lunora/wire";
import { describe, expect, it, vi } from "vitest";

import { resolveDataPayload } from "../src/delta-merge";
import { LunoraClient } from "../src/lunora-client";
import decodeShared from "../src/structural-share";
import { createSocketHarness, fnRef, jsonResponse } from "./lib/harness";

vi.mock(import("@lunora/wire"), async (importOriginal) => {
    const actual = await importOriginal();

    return { ...actual, decodeWire: vi.fn<typeof actual.decodeWire>(actual.decodeWire) };
});

const row = (index: number, version = 0): Record<string, unknown> => {
    return { _id: `row_${index.toString()}`, nested: { tags: ["a", "b"], version }, text: `todo ${index.toString()}` };
};
const rows = (count: number, changed?: number): Record<string, unknown>[] =>
    Array.from({ length: count }, (_v, index) => row(index, index === changed ? 1 : 0));

describe(decodeShared, () => {
    it("keeps the previous reference for every subtree that did not change", () => {
        expect.hasAssertions();

        const previous = rows(50);
        const next = decodeShared(previous, rows(50, 10)) as Record<string, unknown>[];

        expect(next).not.toBe(previous);
        expect(next.filter((entry, index) => entry !== previous[index])).toHaveLength(1);
        expect(next[10]).toStrictEqual(row(10, 1));
        // Inside the changed row, what did not change is still shared.
        expect(next[10]!["nested"]).not.toBe(previous[10]!["nested"]);
        expect((next[10]!["nested"] as { tags: string[] }).tags).toBe((previous[10]!["nested"] as { tags: string[] }).tags);
    });

    it("returns the previous value itself when nothing changed", () => {
        expect.hasAssertions();

        const previous = rows(20);

        expect(decodeShared(previous, rows(20))).toBe(previous);
    });

    it("returns the wire tree itself for a changed snapshot instead of copying it", () => {
        expect.hasAssertions();

        const previous = rows(20);
        const wire = rows(20, 5);
        const changedRow = wire[5]!;
        const next = decodeShared(previous, wire) as Record<string, unknown>[];

        expect(next).toBe(wire);
        expect(next[5]).toBe(changedRow);
        expect(next[4]).toBe(previous[4]);
    });

    it("decodes tagged values and the wire tag escape, and shares around them", () => {
        expect.hasAssertions();

        const previous = { list: ["$escaped"], plain: { a: 1 }, when: new Date(0) };
        const wire = encodeWire({ list: [WIRE_TAG, "x"], plain: { a: 1 }, when: new Date(0) }) as Record<string, unknown>;
        const next = decodeShared(previous, wire) as Record<string, unknown>;

        expect(next["when"]).toStrictEqual(new Date(0));
        expect(next["when"]).not.toBe(previous.when);
        expect(next["list"]).toStrictEqual([WIRE_TAG, "x"]);
        expect(next["plain"]).toBe(previous.plain);
    });

    it("refuses what decodeWire refuses below the part it compares", () => {
        expect.hasAssertions();

        const nest = (levels: number): unknown => (levels === 0 ? 1 : { next: nest(levels - 1) });
        const nestList = (levels: number): unknown => (levels === 0 ? 1 : [nestList(levels - 1)]);

        // `decodeWire` takes 64 levels and refuses the 65th; the walk hands over at the depth it reached.
        expect(() => decodeWire(nest(64))).not.toThrow();
        expect(() => decodeWire(nest(65))).toThrow(RangeError);
        expect(() => decodeShared(nest(10), nest(64))).not.toThrow();
        expect(() => decodeShared(nest(10), nest(65))).toThrow(RangeError);
        expect(() => decodeShared(nestList(10), nestList(64))).not.toThrow();
        expect(() => decodeShared(nestList(10), nestList(65))).toThrow(RangeError);
        expect(() => decodeShared({ a: [] }, { a: [WIRE_TAG, "bytes", null] })).toThrow(TypeError);
    });

    it("matches id-bearing rows by `_id`, so a row that moved keeps its identity", () => {
        expect.hasAssertions();

        const previous = rows(20);
        const next = decodeShared(previous, [row(99), ...rows(20)]) as Record<string, unknown>[];

        expect(next).toHaveLength(21);
        expect(next.slice(1).every((entry, index) => entry === previous[index])).toBe(true);
    });

    it("reflects removed and added keys and a shorter list", () => {
        expect.hasAssertions();

        expect(decodeShared({ a: 1, b: 2 }, { a: 1 })).toStrictEqual({ a: 1 });
        expect(decodeShared({ a: 1 }, { a: 1, b: 2 })).toStrictEqual({ a: 1, b: 2 });
        expect(decodeShared([1, 2, 3], [1, 2])).toStrictEqual([1, 2]);
        expect(decodeShared([1, 2], [1, 2, 3])).toStrictEqual([1, 2, 3]);
    });

    it("delivers a record whose keys only changed order in the new order, keeping each value", () => {
        expect.hasAssertions();

        const tags = ["x"];
        const previous = { a: { tags }, b: 2 };
        const next = decodeShared(previous, { b: 2, a: { tags: ["x"] } }) as Record<string, unknown>;

        expect(next).not.toBe(previous);
        expect(Object.keys(next)).toStrictEqual(["b", "a"]);
        expect(next["a"]).toBe(previous.a);
    });

    it("takes a leaf or a change of shape as it is", () => {
        expect.hasAssertions();

        expect(decodeShared({ a: 1 }, null)).toBeNull();
        expect(decodeShared(undefined, 1)).toBe(1);
        expect(decodeShared([1], { 0: 1 })).toStrictEqual({ 0: 1 });
    });

    it("keeps a `__proto__` field an own field and never reads an inherited key as a previous value", () => {
        expect.hasAssertions();

        // `decodeWire` installs a wire `__proto__` key as an own property, like `JSON.parse`.
        const previous = JSON.parse('{"__proto__":{"x":1},"a":1}') as Record<string, unknown>;
        const changed = decodeShared(previous, JSON.parse('{"__proto__":{"x":1},"a":2}')) as Record<string, unknown>;

        expect(Object.getPrototypeOf(changed)).toBe(Object.prototype);
        // The shared `__proto__` value lands in the own field, not on the prototype chain.
        expect(Object.getOwnPropertyDescriptor(changed, "__proto__")?.value).toBe(Object.getOwnPropertyDescriptor(previous, "__proto__")?.value);
        expect(changed["a"]).toBe(2);

        const added = decodeShared({ a: 1 }, JSON.parse('{"__proto__":{"x":1},"a":1,"constructor":{"y":1}}')) as Record<string, unknown>;

        expect(Object.getPrototypeOf(added)).toBe(Object.prototype);
        expect(Object.getOwnPropertyDescriptor(added, "__proto__")?.value).toStrictEqual({ x: 1 });
        expect(Object.getOwnPropertyDescriptor(added, "constructor")?.value).toStrictEqual({ y: 1 });
    });
});

describe("a full data frame on a live subscription", () => {
    it("compares the rows of a snapshot it already holds instead of decoding them again", () => {
        expect.hasAssertions();

        const previous = rows(50);

        vi.mocked(decodeWire).mockClear();

        expect(resolveDataPayload({ data: rows(50), id: "s", type: "data" }, previous)).toBe(previous);
        expect((resolveDataPayload({ data: rows(50, 7), id: "s", type: "data" }, previous) as unknown[])[8]).toBe(previous[8]);
        expect(decodeWire).not.toHaveBeenCalled();
    });

    it("hands subscribers the same row objects for the rows the snapshot did not change", () => {
        expect.hasAssertions();

        const { sockets, WebSocket } = createSocketHarness();
        const client = new LunoraClient({ fetch: async () => jsonResponse({ result: null }), heartbeatIntervalMs: 0, url: "http://app.test", WebSocket });
        const seen: Record<string, unknown>[][] = [];

        client.subscribe(fnRef("todos:list"), {}, (value) => {
            seen.push(value as Record<string, unknown>[]);
        });

        const socket = sockets[0]!;

        socket.open();

        const id = socket.frames().find((frame) => frame.type === "subscribe")!.id!;

        socket.receive({ id, type: "ack" });
        socket.receive({ cursor: 1, data: rows(200), epoch: "e", id, type: "data" });
        socket.receive({ cursor: 2, data: rows(200, 100), epoch: "e", id, type: "data" });
        // The same result again: nothing moved, so nobody is told.
        socket.receive({ cursor: 3, data: rows(200, 100), epoch: "e", id, type: "data" });

        expect(seen).toHaveLength(2);
        expect(seen[1]!.filter((entry, index) => entry !== seen[0]![index])).toHaveLength(1);
    });
});
