import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { declareAppJurisdiction, resetAppJurisdiction } from "../../../shared/app-jurisdiction";
import { resetJurisdictionPinState } from "../../../shared/jurisdiction-pin";
import { createCaptureSink } from "../src/from-env";
import { dispatchToLunoraFunction } from "../src/inbound/handler";
import type { InboundEmail } from "../src/inbound/parse";
import type { ShardNamespaceLike } from "../src/inbound/shard";

const WORKERD_ERROR = "Jurisdiction restrictions are not implemented in workerd.";

const email: InboundEmail = {
    attachments: [],
    authentication: { dkim: [], dmarc: [], spf: [] },
    from: "alice@example.com",
    headers: {},
    messageId: "<m-1@example.com>",
    subject: "Hi",
    text: "hello",
    to: ["bob@example.test"],
};

/** A `SHARD` binding that, like the local runtime, throws when asked to pin. */
const localRuntimeShard = (): { log: string[]; namespace: ShardNamespaceLike } => {
    const log: string[] = [];

    return {
        log,
        namespace: {
            get: (id) => {
                return {
                    fetch: async () => {
                        log.push(String(id));

                        return {
                            json: async (): Promise<unknown> => {
                                return { result: { id: "row-1" } };
                            },
                            ok: true,
                            status: 200,
                        };
                    },
                };
            },
            idFromName: (name) => name,
            jurisdiction: () => {
                throw new Error(WORKERD_ERROR);
            },
        },
    };
};

describe("mail under a declared jurisdiction the local runtime cannot pin", () => {
    let warn: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
        resetJurisdictionPinState();
        declareAppJurisdiction("eu");
        warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    });

    afterEach(() => {
        warn.mockRestore();
        resetAppJurisdiction();
        resetJurisdictionPinState();
    });

    it("records captured dev mail un-pinned, warning once", async () => {
        expect.assertions(3);

        const { log, namespace } = localRuntimeShard();
        const result = await createCaptureSink({ LUNORA_ADMIN_TOKEN: "secret", SHARD: namespace, WORKER_ENV: "development" }).record({
            subject: "Hi",
            to: "a@b.test",
        });

        expect(result).toStrictEqual({ id: "row-1" });
        expect(log).toStrictEqual(["__root__"]);
        expect(warn).toHaveBeenCalledTimes(1);
    });

    it("fails the send when the capture env is not a development one", async () => {
        expect.assertions(2);

        const { log, namespace } = localRuntimeShard();

        await expect(
            createCaptureSink({ LUNORA_ADMIN_TOKEN: "secret", SHARD: namespace, WORKER_ENV: "production" }).record({ subject: "Hi", to: "a@b.test" }),
        ).rejects.toThrow(WORKERD_ERROR);
        expect(log).toStrictEqual([]);
    });

    it("dispatches inbound mail un-pinned for a development worker, and refuses for a deployed one", async () => {
        expect.assertions(3);

        const { log, namespace } = localRuntimeShard();
        const dispatch = dispatchToLunoraFunction({ functionPath: "inbound:onEmail", shard: namespace });
        const contextFor = (workerEnv: string) => {
            return {
                ctx: undefined,
                env: { LUNORA_ADMIN_TOKEN: "secret", WORKER_ENV: workerEnv },
                message: undefined as never,
            };
        };

        await dispatch(email, contextFor("development"));

        expect(log).toStrictEqual(["__root__"]);

        await expect(dispatch(email, contextFor("production"))).rejects.toThrow(WORKERD_ERROR);
        expect(log).toStrictEqual(["__root__"]);
    });
});
