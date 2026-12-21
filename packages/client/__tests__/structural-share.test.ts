import { describe, expect, it } from "vitest";

import { LunoraClient } from "../src/lunora-client";
import shareStructure from "../src/structural-share";
import { createSocketHarness, fnRef, jsonResponse } from "./lib/harness";

const row = (index: number, version = 0): Record<string, unknown> => {
    return { _id: `row_${index.toString()}`, nested: { tags: ["a", "b"], version }, text: `todo ${index.toString()}` };
};
const rows = (count: number, changed?: number): Record<string, unknown>[] =>
    Array.from({ length: count }, (_v, index) => row(index, index === changed ? 1 : 0));

describe(shareStructure, () => {
    it("keeps the previous reference for every subtree that did not change", () => {
        expect.hasAssertions();

        const previous = rows(50);
        const next = shareStructure(previous, rows(50, 10)) as Record<string, unknown>[];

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

        expect(shareStructure(previous, rows(20))).toBe(previous);
    });

    it("returns the decoded tree itself for a changed snapshot instead of copying it", () => {
        expect.hasAssertions();

        const previous = rows(20);
        const decoded = rows(20, 5);
        const changedRow = decoded[5]!;
        const next = shareStructure(previous, decoded) as Record<string, unknown>[];

        expect(next).toBe(decoded);
        expect(next[5]).toBe(changedRow);
        expect(next[4]).toBe(previous[4]);
    });

    it("matches id-bearing rows by `_id`, so a row that moved keeps its identity", () => {
        expect.hasAssertions();

        const previous = rows(20);
        const next = shareStructure(previous, [row(99), ...rows(20)]) as Record<string, unknown>[];

        expect(next).toHaveLength(21);
        expect(next.slice(1).every((entry, index) => entry === previous[index])).toBe(true);
    });

    it("reflects removed and added keys and a shorter list", () => {
        expect.hasAssertions();

        expect(shareStructure({ a: 1, b: 2 }, { a: 1 })).toStrictEqual({ a: 1 });
        expect(shareStructure({ a: 1 }, { a: 1, b: 2 })).toStrictEqual({ a: 1, b: 2 });
        expect(shareStructure([1, 2, 3], [1, 2])).toStrictEqual([1, 2]);
        expect(shareStructure([1, 2], [1, 2, 3])).toStrictEqual([1, 2, 3]);
    });

    it("delivers a record whose keys only changed order in the new order, keeping each value", () => {
        expect.hasAssertions();

        const tags = ["x"];
        const previous = { a: { tags }, b: 2 };
        const next = shareStructure(previous, { b: 2, a: { tags: ["x"] } }) as Record<string, unknown>;

        expect(next).not.toBe(previous);
        expect(Object.keys(next)).toStrictEqual(["b", "a"]);
        expect(next["a"]).toBe(previous.a);
    });

    it("takes anything that is not a plain object or array as it is", () => {
        expect.hasAssertions();

        const date = new Date(0);
        const next = { when: new Date(0) };

        expect((shareStructure({ when: date }, next) as { when: Date }).when).toBe(next.when);
        expect(shareStructure({ a: 1 }, null)).toBeNull();
        expect(shareStructure(undefined, 1)).toBe(1);
        expect(shareStructure([1], { 0: 1 })).toStrictEqual({ 0: 1 });
    });

    it("keeps a `__proto__` field an own field and never reads an inherited key as a previous value", () => {
        expect.hasAssertions();

        // `decodeWire` installs a wire `__proto__` key as an own property, like `JSON.parse`.
        const previous = JSON.parse('{"__proto__":{"x":1},"a":1}') as Record<string, unknown>;
        const changed = shareStructure(previous, JSON.parse('{"__proto__":{"x":1},"a":2}')) as Record<string, unknown>;

        expect(Object.getPrototypeOf(changed)).toBe(Object.prototype);
        // The shared `__proto__` value lands in the own field, not on the prototype chain.
        expect(Object.getOwnPropertyDescriptor(changed, "__proto__")?.value).toBe(Object.getOwnPropertyDescriptor(previous, "__proto__")?.value);
        expect(changed["a"]).toBe(2);

        const added = shareStructure({ a: 1 }, JSON.parse('{"__proto__":{"x":1},"a":1,"constructor":{"y":1}}')) as Record<string, unknown>;

        expect(Object.getPrototypeOf(added)).toBe(Object.prototype);
        expect(Object.getOwnPropertyDescriptor(added, "__proto__")?.value).toStrictEqual({ x: 1 });
        expect(Object.getOwnPropertyDescriptor(added, "constructor")?.value).toStrictEqual({ y: 1 });
    });
});

describe("a full data frame on a live subscription", () => {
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
