/** A fake Cloudflare account for the `lunora cloudflare alerts` tests: REST and GraphQL replies, and the calls made. */
import type { Policy } from "../../src/commands/cloudflare/alerts/plan";
import type { Logger } from "../../src/util/logger";

const ACCOUNT = "acc123";
const REST_PREFIX = `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT}`;
const GRAPHQL_URL = "https://api.cloudflare.com/client/v4/graphql";

/**
 * The `GET /alerting/v3/available_alerts` example from Cloudflare's OpenAPI
 * schema (`components.schemas["aaa_alerts-response_collection"]`, result
 * example), copied verbatim: PascalCase filter-option keys.
 * @see https://raw.githubusercontent.com/cloudflare/api-schemas/main/openapi.json
 */
const OPENAPI_AVAILABLE_ALERTS_EXAMPLE = {
    "Origin Monitoring": [
        {
            description: "High levels of 5xx HTTP errors at your origin.",
            display_name: "Origin Error Rate Alert",
            filter_options: [
                { AvailableValues: null, ComparisonOperator: "==", Key: "zones", Range: "1-n" },
                {
                    AvailableValues: [
                        { Description: "Service-Level Objective of 99.7", ID: "99.7" },
                        { Description: "Service-Level Objective of 99.8", ID: "99.8" },
                    ],
                    ComparisonOperator: ">=",
                    Key: "slo",
                    Range: "0-1",
                },
            ],
            type: "http_alert_origin_error",
        },
    ],
};

/**
 * A `billing_usage_alert` entry in the same PascalCase shape (constructed — the
 * OpenAPI example has none), offering two of the documented product ids and
 * one undocumented one.
 */
const billingAlertType = (values: { Description: string; ID: string }[] | null): unknown => {
    return {
        description: "Usage Based Billing",
        display_name: "Usage Based Billing",
        filter_options: [
            { AvailableValues: values, ComparisonOperator: "==", Key: "product", Range: "1-1" },
            { AvailableValues: null, ComparisonOperator: ">", Key: "limit", Range: "1-1" },
        ],
        type: "billing_usage_alert",
    };
};

const availableAlerts = (values: { Description: string; ID: string }[] | null = null): unknown => {
    return { ...OPENAPI_AVAILABLE_ALERTS_EXAMPLE, Billing: [billingAlertType(values)] };
};

interface FakeReply {
    body: unknown;
    status: number;
}

interface FakeAccount {
    availableAlerts: unknown;
    graphqlMessage?: string;
    graphqlStatus?: number;
    /** Notification history, one array per page. */
    historyPages: unknown[][];
    policies: Policy[];
    /** `METHOD /path` → a canned failure, checked before the default routes. */
    restOverrides?: Record<string, FakeReply>;
    /** Simulate Cloudflare normalising a written limit. */
    storeLimitAs?: string[];
    /** Simulate Cloudflare storing a different name / product than the one written. */
    storeNameAs?: string;
    storeProductAs?: string[];
    /** Per dataset, the `sum` fields the schema exposes. */
    sumFields: Record<string, string[]>;
    /** Per `dataset.field` usage; absent means an empty result (a real zero). */
    usage: Record<string, number>;
    webhooks: { id: string; last_failure?: string; last_success?: string; name: string; type?: string }[];
}

interface Call {
    body: unknown;
    method: string;
    url: string;
}

const ok = (result: unknown, extra: Record<string, unknown> = {}): FakeReply => {
    return { body: { errors: [], messages: [], result, success: true, ...extra }, status: 200 };
};

/** Introspection answers for the path viewer → accounts → dataset → sum. */
const typeFields = (account: FakeAccount, typeName: string): { name: string; type: unknown }[] | undefined => {
    // Wrapped like a real schema: NON_NULL(LIST(NON_NULL(Named))) — the reader must unwrap.
    const wrapped = (name: string): unknown => {
        return { name: null, ofType: { name: null, ofType: { name: null, ofType: { name } } } };
    };

    if (typeName === "Query") {
        return [{ name: "viewer", type: { name: "viewer", ofType: null } }];
    }

    if (typeName === "viewer") {
        return [{ name: "accounts", type: wrapped("account") }];
    }

    if (typeName === "account") {
        return Object.keys(account.sumFields).map((dataset) => {
            return { name: dataset, type: wrapped(`${dataset}Group`) };
        });
    }

    if (typeName.endsWith("Group")) {
        return [{ name: "sum", type: { name: `${typeName.slice(0, -"Group".length)}Sum` } }];
    }

    if (typeName.endsWith("Sum")) {
        return (account.sumFields[typeName.slice(0, -"Sum".length)] ?? []).map((name) => {
            return { name, type: { name: "uint64" } };
        });
    }

    return undefined;
};

const graphqlReply = (account: FakeAccount, query: string): FakeReply => {
    if (query.includes("__schema")) {
        return { body: { data: { __schema: { queryType: { name: "Query" } } } }, status: 200 };
    }

    const typeName = /__type\(name: "(?<name>[^"]+)"\)/u.exec(query)?.groups?.["name"];

    if (typeName !== undefined) {
        const fields = typeFields(account, typeName);

        return { body: { data: { __type: fields === undefined ? null : { fields } } }, status: 200 };
    }

    // `… <dataset>(limit: 1, filter: …) { sum { <field> } } …`
    const beforeArguments = query.slice(0, query.indexOf("(limit: 1"));
    const dataset = beforeArguments.slice(beforeArguments.lastIndexOf(" ") + 1);
    const field = query.slice(query.indexOf("sum { ") + "sum { ".length).split(" ")[0] ?? "";

    if (!(account.sumFields[dataset] ?? []).includes(field)) {
        return { body: { data: null, errors: [{ message: `unknown field "${field}"` }] }, status: 200 };
    }

    const value = account.usage[`${dataset}.${field}`];

    return { body: { data: { viewer: { accounts: [{ [dataset]: value === undefined ? [] : [{ sum: { [field]: value } }] }] } } }, status: 200 };
};

const store = (account: FakeAccount, body: unknown, id: string): Policy => {
    const written = { ...(body as Policy), id };
    const policy = account.storeNameAs === undefined ? written : { ...written, name: account.storeNameAs };
    const filters = {
        ...policy.filters,
        ...(account.storeLimitAs === undefined ? {} : { limit: account.storeLimitAs }),
        ...(account.storeProductAs === undefined ? {} : { product: account.storeProductAs }),
    };

    return { ...policy, filters };
};

const POLICY_PATH = "/alerting/v3/policies/";

const restReply = (account: FakeAccount, method: string, path: string, body: unknown): FakeReply => {
    const override = account.restOverrides?.[`${method} ${path}`];

    if (override !== undefined) {
        return override;
    }

    if (path === "/alerting/v3/policies") {
        if (method === "GET") {
            return ok(account.policies);
        }

        const id = `new-${String(account.policies.length + 1)}`;

        account.policies.push(store(account, body, id));

        return ok({ id });
    }

    if (path.startsWith(POLICY_PATH)) {
        const id = path.slice(POLICY_PATH.length);
        const index = account.policies.findIndex((policy) => policy.id === id);

        if (method === "PUT") {
            account.policies.splice(index, 1, store(account, body, id));

            return ok({ id });
        }

        return ok(account.policies[index]);
    }

    if (path === "/alerting/v3/available_alerts") {
        return ok(account.availableAlerts);
    }

    if (path === "/alerting/v3/destinations/webhooks") {
        return ok(account.webhooks);
    }

    if (path.startsWith("/alerting/v3/destinations/webhooks/")) {
        const hook = account.webhooks.find((entry) => entry.id === path.slice("/alerting/v3/destinations/webhooks/".length));

        return hook === undefined ? { body: { errors: [{ code: 1003, message: "Not found" }], success: false }, status: 404 } : ok(hook);
    }

    if (path.startsWith("/alerting/v3/history")) {
        const page = Number(new URL(`https://x${path}`).searchParams.get("page") ?? "1");

        return ok(account.historyPages[page - 1] ?? [], { result_info: { page, total_pages: account.historyPages.length } });
    }

    return { body: { errors: [{ message: `unrouted ${method} ${path}` }], success: false }, status: 404 };
};

const replyFor = (account: FakeAccount, method: string, url: string, body: unknown): FakeReply => {
    if (url !== GRAPHQL_URL) {
        return restReply(account, method, url.slice(REST_PREFIX.length), body);
    }

    if (account.graphqlStatus !== undefined) {
        return { body: { errors: [{ message: account.graphqlMessage ?? "not authorized" }] }, status: account.graphqlStatus };
    }

    return graphqlReply(account, (body as { query: string }).query);
};

const fakeCloudflare =
    (account: FakeAccount, calls: Call[]): typeof globalThis.fetch =>
    async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = input instanceof Request ? input.url : input.toString();
        const method = init?.method ?? "GET";
        const body = typeof init?.body === "string" ? (JSON.parse(init.body) as unknown) : undefined;

        calls.push({ body, method, url });

        const reply = replyFor(account, method, url, body);

        return Response.json(reply.body, { status: reply.status });
    };

/** An eligible account offering no product list (the documented ids apply), with history for both request metrics. */
const baseAccount = (overrides: Partial<FakeAccount> = {}): FakeAccount => {
    return {
        availableAlerts: availableAlerts(),
        historyPages: [],
        policies: [],
        sumFields: {
            d1AnalyticsAdaptiveGroups: ["rowsRead", "rowsWritten", "readQueries"],
            durableObjectsInvocationsAdaptiveGroups: ["requests"],
            durableObjectsPeriodicGroups: ["cpuTime"],
            workersInvocationsAdaptive: ["requests", "errors"],
        },
        usage: {
            // eslint-disable-next-line no-secrets/no-secrets -- a GraphQL dataset.field key, not a credential
            "durableObjectsInvocationsAdaptiveGroups.requests": 2_500_000,
            "workersInvocationsAdaptive.requests": 12_345_678,
        },
        webhooks: [],
        ...overrides,
    };
};

const captureLogger = (): { lines: string[]; logger: Logger } => {
    const lines: string[] = [];
    const push =
        (level: string) =>
        (message: string): void => {
            lines.push(`${level}: ${message}`);
        };

    return { lines, logger: { error: push("error"), info: push("info"), success: push("success"), warn: push("warn") } };
};

const writes = (calls: Call[]): Call[] => calls.filter((call) => call.method !== "GET" && call.url !== GRAPHQL_URL);

const route = (call: Call): string => `${call.method} ${call.url.slice(REST_PREFIX.length)}`;

const billingPolicy = (overrides: Partial<Policy> & Pick<Policy, "id" | "name">): Policy => {
    return { alert_type: "billing_usage_alert", enabled: true, filters: { limit: ["1"], product: ["worker_requests"] }, ...overrides };
};

export type { Call, FakeAccount };
export { ACCOUNT, availableAlerts, baseAccount, billingPolicy, captureLogger, fakeCloudflare, GRAPHQL_URL, OPENAPI_AVAILABLE_ALERTS_EXAMPLE, route, writes };
