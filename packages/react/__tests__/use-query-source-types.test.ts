import type { FunctionReference } from "@lunora/client";
import { describe, expect, expectTypeOf, it } from "vitest";

import type { LocalRowsOf } from "../../../shared/local-source";
import type useQuery from "../src/use-query";

type Row = { done: boolean; id: string; meta: { tag: string }; note: string | null; title: string };
type Ref = FunctionReference<"query", Record<string, never>, Row[]>;

declare const read: typeof useQuery;
declare const ref: Ref;

describe("useQuery source types", () => {
    it("keeps the network type when the option is left out or spelled network, and for an explicit type argument", () => {
        // Type-level only: `expectTypeOf` is checked by `tsc`, not at runtime.
        expect.assertions(0);

        expectTypeOf<ReturnType<typeof useQuery<Ref>>>().toEqualTypeOf<Row[] | undefined>();
        expectTypeOf<ReturnType<typeof useQuery<Ref, "network">>>().toEqualTypeOf<Row[] | undefined>();
    });

    it("types the local rows as SQLite stores them: a boolean as a number, a nested object as text", () => {
        expect.assertions(0);

        expectTypeOf<LocalRowsOf<Row[]>>().toEqualTypeOf<{ done: number; id: string; meta: string; note: string | null; title: string }[]>();
        expectTypeOf<ReturnType<typeof useQuery<Ref, "local">>>().toEqualTypeOf<LocalRowsOf<Row[]> | undefined>();
    });

    it('types "local-then-network" as either value, so the caller cannot read a field only one of them has', () => {
        expect.assertions(0);

        expectTypeOf<ReturnType<typeof useQuery<Ref, "local-then-network">>>().toEqualTypeOf<LocalRowsOf<Row[]> | Row[] | undefined>();
    });

    it("infers the mode from the options a call site passes", () => {
        expect.assertions(0);

        // Never run: only its types are checked.
        const probe = (): void => {
            expectTypeOf(read(ref, {})).toEqualTypeOf<Row[] | undefined>();
            expectTypeOf(read(ref, {}, { shardKey: "s" })).toEqualTypeOf<Row[] | undefined>();
            expectTypeOf(read(ref, {}, { source: "local" })).toEqualTypeOf<LocalRowsOf<Row[]> | undefined>();
            expectTypeOf(read(ref, {}, { source: "local-then-network" })).toEqualTypeOf<LocalRowsOf<Row[]> | Row[] | undefined>();
        };

        expectTypeOf(probe).toBeFunction();
    });

    it("gives a result that is not a list of rows no rows to read", () => {
        expect.assertions(0);

        expectTypeOf<LocalRowsOf<number>>().toEqualTypeOf<never[]>();
        expectTypeOf<LocalRowsOf<string[]>>().toEqualTypeOf<never[]>();
    });
});
