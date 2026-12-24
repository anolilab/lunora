import { describe, expect, it } from "vitest";

import type { ApiOperation, ApiParameter } from "../../../../src/features/api/openapi/openapi-model";
import buildRestRequest from "../../../../src/features/api/openapi/rest-request";

const operation = (overrides: Partial<ApiOperation>): ApiOperation => {
    return {
        functionPath: "todos:get",
        httpPath: "/todos/{id}",
        key: "get /todos/{id}",
        method: "GET",
        operationId: "todos_get",
        parameters: [],
        responses: [],
        summary: "Get a todo",
        tags: [],
        title: "Get a todo",
        ...overrides,
    };
};

const idParameter: ApiParameter = { in: "path", name: "id" };

describe("buildRestRequest", () => {
    it("sends the arguments as the body when the operation declares no parameters", () => {
        expect.assertions(1);

        expect(buildRestRequest(operation({ httpPath: "/todos" }), ["a"])).toStrictEqual({ body: ["a"], invalid: [], missing: [], path: "/todos" });
    });

    it("encodes a path parameter and leaves the rest for the body", () => {
        expect.assertions(1);

        expect(buildRestRequest(operation({ parameters: [idParameter] }), { id: "a/b", title: "x" })).toStrictEqual({
            body: { title: "x" },
            invalid: [],
            missing: [],
            path: "/todos/a%2Fb",
        });
    });

    it.each([".", ".."])("reports a %j path parameter, which would resolve to another route", (id) => {
        expect.assertions(1);

        expect(buildRestRequest(operation({ parameters: [idParameter] }), { id })).toMatchObject({ invalid: ["id"], missing: [], path: "/todos/{id}" });
    });

    it.each(["a..b", "..."])("encodes a %j path parameter that is not a dot segment", (id) => {
        expect.assertions(1);

        expect(buildRestRequest(operation({ parameters: [idParameter] }), { id })).toMatchObject({ invalid: [], path: `/todos/${id}` });
    });

    it.each([undefined, null, "", { id: "" }, { id: null }])("reports a path parameter without a value (%j)", (args) => {
        expect.assertions(1);

        expect(buildRestRequest(operation({ parameters: [idParameter] }), args)).toMatchObject({ missing: ["id"], path: "/todos/{id}" });
    });

    it("keeps a parameter in the body when the request schema names it too", () => {
        expect.assertions(1);

        const { body } = buildRestRequest(operation({ parameters: [idParameter], requestSchema: { properties: { id: { type: "string" } } } }), { id: "a" });

        expect(body).toStrictEqual({ id: "a" });
    });

    it("quotes a query string that reads as JSON for an exposed procedure, which decodes each value", () => {
        expect.assertions(1);

        const { path } = buildRestRequest(
            operation({
                httpPath: "/todos",
                kind: "query",
                parameters: ["count", "digits", "tags", "text", "unset"].map((name) => {
                    return { in: "query", name };
                }),
            }),
            { count: 5, digits: "5", tags: ["a", "b"], text: "plain" },
        );

        expect([...new URLSearchParams(path.split("?")[1])]).toStrictEqual([
            ["count", "5"],
            ["digits", '"5"'],
            ["tags", '["a","b"]'],
            ["text", "plain"],
        ]);
    });

    it("sends raw text and repeats the key of a list for an http route", () => {
        expect.assertions(1);

        const { path } = buildRestRequest(
            operation({
                httpPath: "/todos",
                parameters: [
                    { in: "query", name: "digits" },
                    { in: "query", name: "tags" },
                ],
            }),
            { digits: "5", tags: ["a", 2] },
        );

        expect(path).toBe("/todos?digits=5&tags=a&tags=2");
    });
});
