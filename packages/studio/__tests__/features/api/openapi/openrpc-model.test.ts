import { describe, expect, it } from "vitest";

import { parseOpenRpc } from "../../../../src/features/api/openapi/openrpc-model";

describe("parseOpenRpc", () => {
    it("falls back to an empty, titled model when there is no document", () => {
        expect.assertions(1);

        expect(parseOpenRpc(undefined)).toStrictEqual({ groups: [], operationByKey: new Map(), title: "API reference", version: undefined });
    });

    it("groups methods by tag, else by file prefix, else at the root, each sorted by name", () => {
        expect.assertions(1);

        const { groups } = parseOpenRpc({
            methods: [{ name: "todos:remove" }, { name: "ping" }, { name: "todos:add" }, { name: "admin:purge", "x-tags": [{ name: "ops" }] }],
        });

        expect(groups.map(({ name, operations }) => [name, operations.map((operation) => operation.key)])).toStrictEqual([
            ["", ["ping"]],
            ["ops", ["admin:purge"]],
            ["todos", ["todos:add", "todos:remove"]],
        ]);
    });

    it("leaves out a stream, which opens a socket instead of a request", () => {
        expect.assertions(1);

        const { operationByKey } = parseOpenRpc({
            methods: [
                { name: "todos:watch", "x-lunora-function-kind": "stream" },
                { name: "todos:list", "x-lunora-function-kind": "query" },
            ],
        });

        expect([...operationByKey.keys()]).toStrictEqual(["todos:list"]);
    });

    it("takes the argument schema from `args`, else from the first parameter", () => {
        expect.assertions(2);

        const { operationByKey } = parseOpenRpc({
            info: { title: "Todos", version: "1.2.3" },
            methods: [
                { name: "named", params: [{ name: "context" }, { name: "args", schema: { type: "object" } }], summary: "Named" },
                { name: "first", params: [{ name: "input", schema: { type: "string" } }], result: { name: "out", schema: { type: "number" } } },
            ],
        });

        expect(operationByKey.get("named")).toMatchObject({ requestSchema: { type: "object" }, title: "Named" });
        expect(operationByKey.get("first")).toMatchObject({
            requestSchema: { type: "string" },
            responses: [{ description: "out", schema: { type: "number" }, status: "200" }],
            title: "first",
        });
    });
});
