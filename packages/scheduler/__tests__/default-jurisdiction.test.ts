import { afterEach, describe, expect, it } from "vitest";

import { declareAppJurisdiction, resetAppJurisdiction } from "../../../shared/app-jurisdiction";
import createScheduler from "../src/create-scheduler";
import type { DurableObjectNamespaceLike, FunctionReference } from "../src/types";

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
