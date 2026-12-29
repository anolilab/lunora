import type { R2BucketLike } from "@lunora/platform";

import { compareCodeUnits } from "../../../../shared/compare-code-units";

/**
 * In-memory `R2BucketLike` for the changelog-archive tests.
 *
 * `list` honours `prefix` and `startAfter` the way R2 does — keys in ascending
 * code-unit order, `startAfter` EXCLUSIVE — because that ordering is the whole
 * indexing scheme the archive's segment keys are built on. A double that
 * returned insertion order instead would pass every test while the real bucket
 * skipped segments.
 */
const createFakeR2Bucket = (): R2BucketLike & { keys: () => string[] } => {
    const objects = new Map<string, string>();

    return {
        delete: async (keys: string | string[]) => {
            for (const key of typeof keys === "string" ? [keys] : keys) {
                objects.delete(key);
            }
        },
        get: async (key: string) => {
            const body = objects.get(key);

            return body === undefined ? null : ({ text: async () => body } as never);
        },
        keys: () => [...objects.keys()].toSorted(compareCodeUnits),
        list: async (options?: { limit?: number; prefix?: string; startAfter?: string }) => {
            const matched = [...objects.keys()]
                .toSorted(compareCodeUnits)
                .filter((key) => key.startsWith(options?.prefix ?? ""))
                .filter((key) => options?.startAfter === undefined || key > options.startAfter);

            return { objects: matched.slice(0, options?.limit ?? 1000).map((key) => ({ key }) as never) };
        },
        put: async (key: string, body: unknown) => {
            objects.set(key, String(body));

            return {} as never;
        },
    };
};

// eslint-disable-next-line import/prefer-default-export -- named export by repo convention (no default exports)
export { createFakeR2Bucket };
