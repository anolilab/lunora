import type { FunctionReference } from "@lunora/client";
import type { Readable } from "svelte/store";
import { describe, expect, expectTypeOf, it } from "vitest";

import type { LocalRowsOf } from "../../../shared/local-source";
import type { QueryStoreOptions } from "../src/query";
import { query } from "../src/query";
import type { SubscriptionStoreOptions } from "../src/subscription";
import { subscription } from "../src/subscription";

type Row = { done: boolean; id: string };
type Ref = FunctionReference<"query", Record<string, never>, Row[]>;

declare const ref: Ref;

/**
 * `QueryStoreOptions` and `SubscriptionStoreOptions` existed before the `source` option, so an app that annotates its options
 * with them must keep getting the network result type: a default that is the whole `QuerySource` union would widen it to
 * the local rows' shape (a boolean as a number).
 */
describe("svelte source option types", () => {
    it("keeps the network result type for options annotated with the existing option types", () => {
        // Type-level only: `expectTypeOf` is checked by `tsc`, not at runtime.
        expect.assertions(0);

        // Never run: only its types are checked.
        const probe = (): void => {
            const options: QueryStoreOptions = {};
            const subscriptionOptions: SubscriptionStoreOptions = {};

            expectTypeOf(query(ref, {}, options)).toEqualTypeOf<Readable<Row[] | undefined>>();
            expectTypeOf(subscription(ref, {}, subscriptionOptions).data).toEqualTypeOf<Readable<Row[] | undefined>>();
        };

        expectTypeOf(probe).toBeFunction();
    });

    it("types the local rows when the option type names its source", () => {
        expect.assertions(0);

        const probe = (): void => {
            const options: QueryStoreOptions<"local"> = { source: "local" };

            expectTypeOf(query(ref, {}, options)).toEqualTypeOf<Readable<LocalRowsOf<Row[]> | undefined>>();
        };

        expectTypeOf(probe).toBeFunction();
    });

    it("keeps the call-site inference of the mode", () => {
        expect.assertions(0);

        const probe = (): void => {
            expectTypeOf(query(ref, {})).toEqualTypeOf<Readable<Row[] | undefined>>();
            expectTypeOf(query(ref, {}, { source: "local" })).toEqualTypeOf<Readable<LocalRowsOf<Row[]> | undefined>>();
        };

        expectTypeOf(probe).toBeFunction();
    });

    it("is a runtime no-op", () => {
        expect.assertions(1);

        expect(query).toBeTypeOf("function");
    });
});
