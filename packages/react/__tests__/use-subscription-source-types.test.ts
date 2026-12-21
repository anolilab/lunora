import type { FunctionReference } from "@lunora/client";
import type { LocalRowsOf } from "@lunora/client/query";
import { describe, expect, expectTypeOf, it } from "vitest";

import type { UseSubscriptionResult } from "../src/types";
import type useSubscription from "../src/use-subscription";

type Row = { done: boolean; id: string; title: string };
type Ref = FunctionReference<"query", Record<string, never>, Row[]>;

declare const read: typeof useSubscription;
declare const ref: Ref;

describe("useSubscription source types", () => {
    it("keeps the network type when the option is left out or spelled network", () => {
        // Type-level only: `expectTypeOf` is checked by `tsc`, not at runtime.
        expect.assertions(0);

        expectTypeOf<ReturnType<typeof useSubscription<Ref>>>().toEqualTypeOf<UseSubscriptionResult<Row[]>>();
        expectTypeOf<ReturnType<typeof useSubscription<Ref, "network">>>().toEqualTypeOf<UseSubscriptionResult<Row[]>>();
    });

    it("types the local rows as SQLite stores them, and the mixed mode as either value", () => {
        expect.assertions(0);

        expectTypeOf<ReturnType<typeof useSubscription<Ref, "local">>>().toEqualTypeOf<UseSubscriptionResult<LocalRowsOf<Row[]>>>();
        expectTypeOf<ReturnType<typeof useSubscription<Ref, "local-then-network">>>().toEqualTypeOf<UseSubscriptionResult<LocalRowsOf<Row[]> | Row[]>>();
    });

    it("infers the mode from the options a call site passes", () => {
        expect.assertions(0);

        // Never run: only its types are checked.
        const probe = (): void => {
            expectTypeOf(read(ref, {})).toEqualTypeOf<UseSubscriptionResult<Row[]>>();
            expectTypeOf(read(ref, {}, { source: "local" })).toEqualTypeOf<UseSubscriptionResult<LocalRowsOf<Row[]>>>();
        };

        expectTypeOf(probe).toBeFunction();
    });
});
