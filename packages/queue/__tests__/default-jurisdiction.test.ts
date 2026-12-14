import { afterEach, describe, expect, it, vi } from "vitest";

import { declareAppJurisdiction, resetAppJurisdiction } from "../../../shared/app-jurisdiction";
import { createQueueCaptureSink } from "../src/capture";
import type { CapturedQueueMessage } from "../src/dispatch";

/** Declare the app's jurisdiction, or leave the app declaring none. */
const declareWhenGiven = (declared: "eu" | "fedramp" | "us" | undefined): void => {
    if (declared !== undefined) {
        declareAppJurisdiction(declared);
    }
};

const record = (): CapturedQueueMessage => {
    return {
        attempts: 1,
        body: { ok: true },
        deadLettered: false,
        exportName: "myQueue",
        messageId: "m-1",
        outcome: "ack",
        queue: "my-queue",
        timestamp: 0,
    };
};

/** A SHARD namespace whose ids carry the jurisdiction view they came from. */
const createShard = () => {
    const ids: string[] = [];
    const view = (label: string) => {
        return {
            get: (id: unknown) => {
                return {
                    fetch: vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async () => {
                        ids.push(String(id));

                        return new Response(null, { status: 200 });
                    }),
                };
            },
            idFromName: (name: string) => `${label}:${name}`,
        };
    };

    return { ids, shard: { ...view("global"), jurisdiction: (jurisdiction: string) => view(jurisdiction) } };
};

describe("queue capture and the app's declared jurisdiction", () => {
    afterEach(() => {
        resetAppJurisdiction();
    });

    it.each([
        ["follows the declaration when the option is omitted", "eu", undefined, "eu:__root__"],
        ["lets an explicit jurisdiction win", "eu", "us", "us:__root__"],
        ["keeps the un-pinned namespace with `false`", "eu", false, "global:__root__"],
        ["changes nothing when the app declared none", undefined, undefined, "global:__root__"],
    ] as const)("%s", async (_name, declared, option, expected) => {
        expect.assertions(1);

        declareWhenGiven(declared);

        const { ids, shard } = createShard();

        await createQueueCaptureSink({ LUNORA_ADMIN_TOKEN: "tok", SHARD: shard }, { jurisdiction: option })([record()]);

        expect(ids).toStrictEqual([expected]);
    });
});
