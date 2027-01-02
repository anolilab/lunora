import { getHeapStatistics, setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";

import { describe, expect, it, vi } from "vitest";

import { defineReaders } from "../src/index";

describe("defineReaders", () => {
    it("reads through on every access, and not before", () => {
        expect.assertions(3);

        const now = vi.fn<() => number>().mockReturnValueOnce(1).mockReturnValueOnce(2);
        const context = defineReaders({ db: "db" }, { now });

        expect(now).not.toHaveBeenCalled();
        expect([context.now, context.now]).toStrictEqual([1, 2]);
        expect(Object.keys(context)).toStrictEqual(["db", "now"]);
    });

    it("hands the reader the object the member was read on", () => {
        expect.assertions(2);

        const context = defineReaders({ db: "own" }, { store: (self) => (self as { db: string }).db });
        const copy = Object.defineProperties({}, { ...Object.getOwnPropertyDescriptors(context), db: { enumerable: true, value: "copy" } });

        expect(context.store).toBe("own");
        expect((copy as { store: string }).store).toBe("copy");
    });

    it("keeps reading through in a copy of the own enumerable descriptors, as a middleware's ctx is", () => {
        expect.assertions(2);

        let address = "first";
        const context = defineReaders({}, { ip: () => address });
        const copy: { ip?: string } = {};

        for (const key of Reflect.ownKeys(context)) {
            const descriptor = Object.getOwnPropertyDescriptor(context, key);

            if (descriptor?.enumerable) {
                Object.defineProperty(copy, key, descriptor);
            }
        }

        address = "second";

        expect(copy.ip).toBe("second");
        expect({ ...context }.ip).toBe("second");
    });

    it("keeps its readers when another object's members are spread over it", () => {
        expect.assertions(2);

        const auth = defineReaders({}, { userId: () => "u1" });
        const context = defineReaders({ auth }, { ip: () => "address" });
        const merged = Object.defineProperties({}, { ...Object.getOwnPropertyDescriptors(context), ...Object.getOwnPropertyDescriptors({ ...auth }) });

        expect((merged as { ip: string }).ip).toBe("address");
        expect((merged as { userId: string }).userId).toBe("u1");
    });

    it("lets a young collection free what the readers close over", async () => {
        expect.assertions(2);

        setFlagsFromString("--expose-gc");

        const gc = runInNewContext("gc") as (options?: { type: "minor" }) => void;
        const OBJECTS = 1000;
        const ROUNDS = 8;

        /**
         * KB each object still holds after two young collections, in the worst of the rounds: what a young collection leaves
         * depends on where in a round one falls. Every object closes over about 2 KB.
         */
        const keptBy = async (build: (payload: number[]) => object): Promise<number> => {
            const churn = async (): Promise<void> => {
                for (let index = 0; index < OBJECTS; index += 1) {
                    build(Array.from({ length: 256 }, (_, offset) => offset + 0.5));

                    if (index % 50 === 0) {
                        // eslint-disable-next-line no-await-in-loop -- a turn of the event loop, as between requests
                        await new Promise((resolve) => {
                            setImmediate(resolve);
                        });
                    }
                }
            };

            await churn();

            let worst = 0;

            for (let round = 0; round < ROUNDS; round += 1) {
                gc();

                const before = getHeapStatistics().used_heap_size;

                // eslint-disable-next-line no-await-in-loop -- rounds share one heap
                await churn();
                gc({ type: "minor" });
                gc({ type: "minor" });
                worst = Math.max(worst, (getHeapStatistics().used_heap_size - before) / 1024 / OBJECTS);
            }

            return worst;
        };

        const shared = await keptBy((payload) => defineReaders({}, { now: () => payload.length }));
        const literal = await keptBy((payload) => {
            return {
                get now() {
                    return payload.length;
                },
            };
        });

        expect(shared).toBeLessThan(0.5);
        // What this is for: once the engine frees these too, a plain getter will do.
        expect(literal).toBeGreaterThan(1);
    });
});
