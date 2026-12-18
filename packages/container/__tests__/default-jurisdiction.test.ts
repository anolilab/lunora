import { afterEach, describe, expect, it } from "vitest";

import { declareAppJurisdiction, resetAppJurisdiction } from "../../../shared/app-jurisdiction";
import type { ContainerNamespaceLike } from "../src/index";
import { createContainerContext } from "../src/index";

/** Declare the app's jurisdiction, or leave the app declaring none. */
const declareWhenGiven = (declared: "eu" | "fedramp" | "us" | undefined): void => {
    if (declared !== undefined) {
        declareAppJurisdiction(declared);
    }
};

const specs = [{ binding: "CONTAINER_TRANSCODER", exportName: "transcoder" }];

/** A container namespace whose ids carry the jurisdiction view they came from. */
const createNamespace = (): { names: string[]; namespace: ContainerNamespaceLike; pinnedTo: string[] } => {
    const names: string[] = [];
    const pinnedTo: string[] = [];
    const view = (label: string): ContainerNamespaceLike => {
        return {
            get: () => {
                return { fetch: async () => new Response("ok") };
            },
            idFromName: (name: string) => {
                names.push(`${label}:${name}`);

                return name;
            },
        };
    };

    return {
        names,
        namespace: {
            ...view("global"),
            jurisdiction: (jurisdiction) => {
                pinnedTo.push(jurisdiction);

                return view(jurisdiction);
            },
        },
        pinnedTo,
    };
};

describe("ctx.containers and the app's declared jurisdiction", () => {
    afterEach(() => {
        resetAppJurisdiction();
    });

    it.each([
        ["follows the declaration when the argument is omitted", "eu", undefined, "eu:video-1"],
        ["lets an explicit jurisdiction win", "eu", "us", "us:video-1"],
        ["keeps the un-pinned namespace with `false`", "eu", false, "global:video-1"],
        ["changes nothing when the app declared none", undefined, undefined, "global:video-1"],
    ] as const)("%s", async (_name, declared, argument, expected) => {
        expect.assertions(1);

        declareWhenGiven(declared);

        const { namespace, names } = createNamespace();
        const containers = createContainerContext({ CONTAINER_TRANSCODER: namespace }, specs, argument);

        await containers.transcoder!.get("video-1").fetch("/x", { method: "POST" });

        expect(names).toStrictEqual([expected]);
    });
});
