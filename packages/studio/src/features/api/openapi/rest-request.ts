import type { ApiOperation } from "./openapi-model";

/** A REST operation's arguments, sorted into where each one travels. */
interface RestRequest {
    /** What is left for the JSON body. */
    readonly body: unknown;

    /**
     * Path parameters whose value is exactly `.` or `..`. The URL parser collapses such a segment,
     * even percent-encoded, so the request would reach another route; their `{name}` stays in
     * {@link RestRequest.path}.
     */
    readonly invalid: ReadonlyArray<string>;
    /** Path parameters with no value yet; their `{name}` stays in {@link RestRequest.path}. */
    readonly missing: ReadonlyArray<string>;
    /** The path with its parameters filled in and the query string appended. */
    readonly path: string;
}

const asText = (value: unknown): string => (typeof value === "string" ? value : JSON.stringify(value));

const isJson = (text: string): boolean => {
    try {
        JSON.parse(text);

        return true;
    } catch {
        return false;
    }
};

/**
 * The query-string occurrences of one argument. An exposed procedure (which names
 * its function kind) JSON-decodes each value, so there a string that reads as JSON
 * must travel quoted. An `httpRouter()` route reads raw text, and a list as a
 * repeated key.
 */
const queryValues = (value: unknown, exposed: boolean): string[] => {
    if (value === undefined || value === null) {
        return [];
    }

    if (exposed) {
        return [typeof value === "string" && !isJson(value) ? value : JSON.stringify(value)];
    }

    return Array.isArray(value) ? value.map((item) => asText(item)) : [asText(value)];
};

/** Build the request a REST operation makes for `args`, one flat object of parameters and body fields. */
const buildRestRequest = (operation: ApiOperation, args: unknown): RestRequest => {
    if (operation.parameters.length === 0) {
        return { body: args, invalid: [], missing: [], path: operation.httpPath };
    }

    const values = (typeof args === "object" && args !== null ? args : {}) as Record<string, unknown>;
    const bodyFields = operation.requestSchema?.properties ?? {};
    const parameterNames = new Set(operation.parameters.map((parameter) => parameter.name));
    const invalid: string[] = [];
    const missing: string[] = [];
    const search = new URLSearchParams();
    let path = operation.httpPath;

    for (const { in: location, name } of operation.parameters) {
        const value = values[name];

        if (location === "query") {
            for (const text of queryValues(value, operation.kind !== undefined)) {
                search.append(name, text);
            }

            continue;
        }

        if (value === undefined || value === null || value === "") {
            missing.push(name);

            continue;
        }

        const text = asText(value);

        if (text === "." || text === "..") {
            invalid.push(name);
        } else {
            path = path.replace(`{${name}}`, () => encodeURIComponent(text));
        }
    }

    return {
        body: Object.fromEntries(Object.entries(values).filter(([name]) => !parameterNames.has(name) || Object.hasOwn(bodyFields, name))),
        invalid,
        missing,
        path: search.size === 0 ? path : `${path}?${search.toString()}`,
    };
};

export default buildRestRequest;
