import { LunoraProvider } from "@lunora/react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import ApiReferencePanel from "../../../src/features/api/api-reference-panel";
import type { MockClientHooks } from "../../mock-client";
import { createMockClient } from "../../mock-client";

const SPEC_WITH_PATHS: Record<string, unknown> = {
    info: { title: "Lunora API", version: "1.0.0" },
    openapi: "3.1.0",
    paths: {
        "/_lunora/rpc#messages:list": {
            post: { operationId: "messages:list", summary: "query: messages:list", tags: ["messages"], "x-lunora-function-kind": "query" },
        },
    },
};

const SPEC_WITH_RESPONSE: Record<string, unknown> = {
    info: { title: "Lunora API", version: "1.0.0" },
    openapi: "3.1.0",
    paths: {
        "/_lunora/rpc#messages:list": {
            post: {
                operationId: "messages:list",
                responses: {
                    "200": { content: { "application/json": { schema: { properties: { id: { type: "string" } }, type: "object" } } }, description: "OK" },
                },
                summary: "query: messages:list",
                tags: ["messages"],
                "x-lunora-function-kind": "query",
            },
        },
    },
};

/** Codegen's shape for `GET /users/:id` declared on the app's `httpRouter()`. */
const SPEC_WITH_PARAMETERS: Record<string, unknown> = {
    info: { title: "Lunora API", version: "1.0.0" },
    openapi: "3.1.0",
    paths: {
        "/users/{id}": {
            get: {
                operationId: "get_users",
                parameters: [
                    { in: "query", name: "limit", required: false, schema: { type: "number" } },
                    { in: "query", name: "tag", required: false, schema: { items: { type: "string" }, type: "array" } },
                    { in: "path", name: "id", required: true, schema: { type: "string" } },
                ],
                summary: "GET /users/:id",
                tags: ["users"],
            },
        },
    },
};

/** Codegen's shape for a query exposed with `.expose({ rest: true })`: its arguments are JSON in the query string. */
const SPEC_WITH_EXPOSED_QUERY: Record<string, unknown> = {
    info: { title: "Lunora API", version: "1.0.0" },
    openapi: "3.1.0",
    paths: {
        "/_lunora/rest/users/find": {
            get: {
                operationId: "rest_users_find",
                parameters: [
                    { in: "query", name: "ids", required: true, schema: { items: { type: "string" }, type: "array" } },
                    { in: "query", name: "name", required: true, schema: { type: "string" } },
                    { in: "query", name: "zip", required: true, schema: { type: "string" } },
                ],
                summary: "GET /_lunora/rest/users/find",
                tags: ["users"],
                "x-lunora-function-kind": "query",
            },
        },
    },
};

const stubFetch = (response: Response): ReturnType<typeof vi.fn> => {
    const stub = vi.fn<typeof fetch>().mockResolvedValue(response);

    vi.stubGlobal("fetch", stub);

    return stub;
};

/** Mount `spec`, type `args` into the console and press Send. */
const sendWithArgs = async (spec: unknown, args: Record<string, unknown>): Promise<void> => {
    // eslint-disable-next-line @typescript-eslint/no-use-before-define -- called from the tests, once the module has loaded
    render(renderPanel(createMockClient(), spec));

    fireEvent.change(await screen.findByTestId("api-try-args"), { target: { value: JSON.stringify(args) } });
    fireEvent.click(screen.getByTestId("api-try-send"));

    await screen.findByTestId("api-response-tab-live");
};

const EMPTY_SPEC: Record<string, unknown> = { info: { title: "Lunora API", version: "0.0.0" }, openapi: "3.1.0", paths: {} };

const renderPanel = (mock: MockClientHooks, spec?: unknown): ReactElement => (
    <LunoraProvider client={mock.asClient}>
        <ApiReferencePanel spec={spec} />
    </LunoraProvider>
);

describe("apiReferencePanel", () => {
    it("renders the native reference over a spec fetched from the worker", async () => {
        expect.assertions(2);

        const mock = createMockClient({ fetchOpenApi: () => SPEC_WITH_PATHS });

        render(renderPanel(mock));

        // The reference view mounts and the fetched operation appears in the nav.
        await expect(screen.findByTestId("api-reference")).resolves.toBeDefined();
        expect(screen.getByTestId("api-nav-messages:list")).toBeDefined();
    });

    it("renders an inline spec directly without fetching", async () => {
        expect.assertions(2);

        const mock = createMockClient();

        render(renderPanel(mock, SPEC_WITH_PATHS));

        await expect(screen.findByTestId("api-reference")).resolves.toBeDefined();
        // The inline path never hits the client's fetch accessor.
        expect(mock.fetchOpenApi).not.toHaveBeenCalled();
    });

    it("renders a documented response example as a status tab in the right rail before any send", async () => {
        expect.assertions(2);

        const mock = createMockClient();

        render(renderPanel(mock, SPEC_WITH_RESPONSE));

        // The 200 response surfaces as a tab on the right-rail response panel…
        await expect(screen.findByTestId("api-response-tab-200")).resolves.toBeDefined();
        // …and its body is the example seeded from the response schema (no request sent).
        expect(screen.getByTestId("api-response-body").textContent).toContain('"id"');
    });

    it("renders nested fields and constraint badges in the response schema", async () => {
        expect.assertions(4);

        const SPEC_WITH_SCHEMA: Record<string, unknown> = {
            info: { title: "Lunora API", version: "1.0.0" },
            openapi: "3.1.0",
            paths: {
                "/_lunora/rpc#planets:get": {
                    post: {
                        operationId: "planets:get",
                        responses: {
                            "200": {
                                content: {
                                    "application/json": {
                                        schema: {
                                            properties: {
                                                id: { format: "int64", type: "integer" },
                                                physicalProperties: { properties: { mass: { type: "number" } }, type: "object" },
                                                type: { anyOf: [{ const: "terrestrial" }, { const: "gas_giant" }] },
                                            },
                                            required: ["id"],
                                            type: "object",
                                        },
                                    },
                                },
                                description: "OK",
                            },
                        },
                        summary: "query: planets:get",
                        tags: ["planets"],
                        "x-lunora-function-kind": "query",
                    },
                },
            },
        };

        const mock = createMockClient();

        render(renderPanel(mock, SPEC_WITH_SCHEMA));

        const table = await screen.findByTestId("api-response-200");

        expect(table.textContent).toContain("int64"); // Format badge value
        expect(table.textContent).toContain("Value in"); // enum (anyOf of consts) badge
        expect(table.textContent).toContain("physicalProperties"); // nested object field
        expect(table.textContent).toContain("mass"); // recursed sub-field
    });

    it("shows the not-configured empty state for a pathless spec", async () => {
        expect.assertions(1);

        const mock = createMockClient({ fetchOpenApi: () => EMPTY_SPEC });

        render(renderPanel(mock));

        await expect(screen.findByTestId("api-reference-empty")).resolves.toBeDefined();
    });

    it("shows an error state when the fetch fails", async () => {
        expect.hasAssertions();

        const mock = createMockClient();

        mock.fetchOpenApi.mockRejectedValueOnce(new Error("403 forbidden"));

        render(renderPanel(mock));

        await waitFor(() => {
            expect(screen.getByTestId("api-reference-error")).toBeDefined();
        });
    });

    it("fetches the spec once, whatever identity the caller's fetcher has", async () => {
        expect.assertions(1);

        const mock = createMockClient({ fetchOpenApi: () => SPEC_WITH_PATHS });

        render(renderPanel(mock));

        await screen.findByTestId("api-reference");

        // The resolved spec is classified into a fresh object, so a re-render was
        // always going to follow the fetch. If the fetch is keyed on the caller's
        // callback identity, that re-render mints a new one and refetches — forever.
        await act(async () => {
            await Promise.resolve();
            await Promise.resolve();
        });

        expect(mock.fetchOpenApi).toHaveBeenCalledTimes(1);
    });

    describe("rest console", () => {
        afterEach(() => {
            vi.unstubAllGlobals();
        });

        it("lists a route's path and query parameters as its arguments", async () => {
            expect.assertions(2);

            render(renderPanel(createMockClient(), SPEC_WITH_PARAMETERS));

            const table = await screen.findByTestId("api-operation-args");

            expect(table.textContent).toContain("id*");
            expect(table.textContent).toContain("limit?");
        });

        it("fills the path and the query string from the arguments", async () => {
            expect.assertions(2);

            const stub = stubFetch(Response.json({ id: "a/b" }));

            await sendWithArgs(SPEC_WITH_PARAMETERS, { id: "a/b", limit: 5, tag: ["x", "y"] });

            const url = "http://127.0.0.1:8787/users/a%2Fb?limit=5&tag=x&tag=y";

            expect(stub).toHaveBeenCalledWith(url, expect.objectContaining({ body: undefined, method: "GET" }));
            // No `servers` entry in the spec, so the sample is origin-relative.
            expect(screen.getByTestId("api-sample-source").textContent).toBe('curl -X GET "/users/a%2Fb?limit=5&tag=x&tag=y"');
        });

        it("keeps path parameters out of the JSON body", async () => {
            expect.assertions(2);

            const stub = stubFetch(Response.json({}));
            const spec = {
                openapi: "3.1.0",
                paths: {
                    "/users/{id}": {
                        patch: {
                            operationId: "patch_users",
                            parameters: [{ in: "path", name: "id", required: true, schema: { type: "string" } }],
                            requestBody: { content: { "application/json": { schema: { properties: { name: { type: "string" } }, type: "object" } } } },
                        },
                    },
                },
            };

            await sendWithArgs(spec, { id: "u1", name: "O'Hara" });

            expect(stub).toHaveBeenCalledWith("http://127.0.0.1:8787/users/u1", expect.objectContaining({ body: '{"name":"O\'Hara"}', method: "PATCH" }));
            // The sample quotes the body for a POSIX shell, where a bare apostrophe would end it.
            expect(screen.getByTestId("api-sample-source").textContent).toContain(String.raw`O'\''Hara`);
        });

        it("encodes an exposed query's arguments the way its endpoint decodes them", async () => {
            expect.assertions(1);

            const stub = stubFetch(Response.json([]));

            await sendWithArgs(SPEC_WITH_EXPOSED_QUERY, { ids: ["a", "b"], name: "ada", zip: "12345" });

            const { searchParams } = new URL(String(stub.mock.calls[0]?.[0]));

            // 12345 unquoted would come back as a number, so a string that reads as JSON travels quoted.
            expect([...searchParams.entries()]).toStrictEqual([
                ["ids", '["a","b"]'],
                ["name", "ada"],
                ["zip", '"12345"'],
            ]);
        });

        it("refuses to send while a path parameter is blank", async () => {
            expect.assertions(2);

            const stub = stubFetch(Response.json({}));

            await sendWithArgs(SPEC_WITH_PARAMETERS, { id: "" });

            expect(screen.getByTestId("api-response-error").textContent).toContain("id");
            expect(stub).not.toHaveBeenCalled();
        });

        it("shows a refused request under its own status, not as a success", async () => {
            expect.assertions(3);

            stubFetch(Response.json({ error: { code: "NOT_FOUND" } }, { status: 404 }));

            await sendWithArgs(SPEC_WITH_PARAMETERS, { id: "missing" });

            const tab = screen.getByTestId("api-response-tab-live");

            expect(tab.textContent).toContain("404");
            expect(tab.className).toContain("text-red-600");
            expect(screen.getByTestId("api-response-body").textContent).toContain("NOT_FOUND");
        });
    });
});
