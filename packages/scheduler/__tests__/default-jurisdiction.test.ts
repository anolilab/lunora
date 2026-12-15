import { afterEach, describe, expect, it } from "vitest";

import { declareAppJurisdiction, resetAppJurisdiction } from "../../../shared/app-jurisdiction";
import createScheduler from "../src/create-scheduler";
import { createSchedulerHost } from "../src/scheduler-host";
import type { DurableObjectNamespaceLike, FunctionReference, LunoraSchedulerOptions } from "../src/types";

/** Declare the app's jurisdiction, or leave the app declaring none. */
const declareWhenGiven = (declared: "eu" | "fedramp" | "us" | undefined): void => {
    if (declared !== undefined) {
        declareAppJurisdiction(declared);
    }
};

const fnRef: FunctionReference<"mutation"> = { __lunoraRef: "tasks:run" };

/** A SchedulerDO namespace whose ids carry the jurisdiction view they came from. */
const createNamespace = (): { namespace: DurableObjectNamespaceLike; pinnedTo: string[]; stubIds: string[] } => {
    const pinnedTo: string[] = [];
    const stubIds: string[] = [];
    const view = (label: string): DurableObjectNamespaceLike => {
        return {
            get: (id) => {
                return {
                    fetch: async () => {
                        stubIds.push(String(id));

                        return Response.json({ id: "id-1", scheduledFor: 1 });
                    },
                };
            },
            idFromName: (name) => `${label}:${name}`,
        };
    };

    return {
        namespace: {
            ...view("global"),
            jurisdiction: (jurisdiction) => {
                pinnedTo.push(jurisdiction);

                return view(jurisdiction);
            },
        },
        pinnedTo,
        stubIds,
    };
};

describe("createScheduler and the app's declared jurisdiction", () => {
    afterEach(() => {
        resetAppJurisdiction();
    });

    it.each([
        ["follows the declaration when the option is omitted", "eu", undefined, "eu:default"],
        ["lets an explicit jurisdiction win", "eu", "us", "us:default"],
        ["keeps the un-pinned namespace with `false`", "eu", false, "global:default"],
        ["changes nothing when the app declared none", undefined, undefined, "global:default"],
    ] as const)("%s", async (_name, declared, option, expectedId) => {
        expect.assertions(1);

        declareWhenGiven(declared);

        const { namespace, stubIds } = createNamespace();

        await createScheduler({ jurisdiction: option, namespace }).runAfter(1000, fnRef, {});

        expect(stubIds).toStrictEqual([expectedId]);
    });
});

/** A SchedulerDO namespace that records every request as `<view>:<instance> <path>`. */
const createRequestLog = (): { namespace: DurableObjectNamespaceLike; requests: string[] } => {
    const requests: string[] = [];
    const view = (label: string): DurableObjectNamespaceLike => {
        return {
            get: (id) => {
                return {
                    fetch: async (url: RequestInfo | URL) => {
                        const { pathname } = new URL(url instanceof Request ? url.url : url);

                        requests.push(`${String(id)} ${pathname}`);

                        return Response.json(pathname === "/instances/register" ? { paused: false } : { id: "id-1", scheduledFor: 1 });
                    },
                };
            },
            idFromName: (name) => `${label}:${name}`,
        };
    };

    return { namespace: { ...view("global"), jurisdiction: (jurisdiction) => view(jurisdiction) }, requests };
};

describe("named scheduler registration across jurisdictions of one binding", () => {
    afterEach(() => {
        resetAppJurisdiction();
    });

    it.each([
        ["the default client first", [undefined, false]],
        ["the opted-out client first", [false, undefined]],
    ] as const)("registers each with its own primary, %s", async (_name, order) => {
        expect.assertions(1);

        declareAppJurisdiction("eu");

        const { namespace, requests } = createRequestLog();

        const [first, second] = order;

        await createScheduler({ instanceName: "tenant-a", jurisdiction: first, namespace }).runAfter(1000, fnRef, {});
        await createScheduler({ instanceName: "tenant-a", jurisdiction: second, namespace }).runAfter(1000, fnRef, {});

        // The eu and the un-pinned "tenant-a" are different objects, so a deployment pause has to reach both.
        expect(requests.filter((request) => request.endsWith("/instances/register")).toSorted((a, b) => a.localeCompare(b))).toStrictEqual([
            "eu:default /instances/register",
            "global:default /instances/register",
        ]);
    });

    it("registers and dispatches in one namespace when the app declares a jurisdiction mid-call", async () => {
        expect.assertions(1);

        const requests: string[] = [];
        const view = (label: string): DurableObjectNamespaceLike => {
            return {
                get: (id) => {
                    return {
                        fetch: async (url: RequestInfo | URL) => {
                            const { pathname } = new URL(url instanceof Request ? url.url : url);

                            requests.push(`${String(id)} ${pathname}`);

                            if (pathname === "/instances/register") {
                                // The generated app finishes loading while the registration is in flight.
                                declareAppJurisdiction("eu");

                                return Response.json({ paused: false });
                            }

                            return Response.json({ id: "id-1", scheduledFor: 1 });
                        },
                    };
                },
                idFromName: (name) => `${label}:${name}`,
            };
        };

        await createScheduler({ instanceName: "tenant-b", namespace: { ...view("global"), jurisdiction: (jurisdiction) => view(jurisdiction) } }).runAfter(
            1000,
            fnRef,
            {},
        );

        expect(requests.map((request) => request.split(":")[0])).toStrictEqual(["global", "global"]);
    });

    it("reads options a caller exposes through getters", async () => {
        expect.assertions(1);

        declareAppJurisdiction("eu");

        const { namespace, requests } = createRequestLog();
        const options = Object.create({
            get instanceName() {
                return "tenant-c";
            },
            get namespace() {
                return namespace;
            },
        }) as LunoraSchedulerOptions;

        await createScheduler(options).runAfter(1000, fnRef, {});

        expect(requests).toStrictEqual(["eu:default /instances/register", expect.stringMatching(/^eu:tenant-c \//)]);
    });

    it("registers once per jurisdiction, however many calls follow", async () => {
        expect.assertions(1);

        declareAppJurisdiction("eu");

        const { namespace, requests } = createRequestLog();
        const scheduler = createScheduler({ instanceName: "tenant-a", namespace });

        await scheduler.runAfter(1000, fnRef, {});
        await scheduler.runAfter(1000, fnRef, {});

        expect(requests.filter((request) => request.endsWith("/instances/register"))).toStrictEqual(["eu:default /instances/register"]);
    });
});

describe("createSchedulerHost and the app's declared jurisdiction", () => {
    afterEach(() => {
        resetAppJurisdiction();
    });

    it("reaches the un-pinned jobs with `jurisdiction: false`, even when the app declared one", async () => {
        expect.assertions(1);

        declareAppJurisdiction("eu");

        const { namespace, stubIds } = createNamespace();

        await createSchedulerHost({ jurisdiction: false, namespace }).schedule("tasks:run", {});

        expect(stubIds).toStrictEqual(["global:default"]);
    });
});
