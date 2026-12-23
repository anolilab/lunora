/**
 * Compile-time only (included by `tsc --noEmit`): `min` / `max` may answer with a text column's string, while
 * `count`, `sum` and `avg` stay numbers, so arithmetic over them keeps type-checking.
 */
import type { AggregateOp, AggregateValueOf, GroupByEntry } from "../src/data-model";

interface Row {
    name: string;
    seats: number;
}

declare const aggregate: <O extends AggregateOp>(options: { field?: keyof Row; op: O }) => Promise<AggregateValueOf<O>>;
declare const groupBy: <O extends AggregateOp = "count">(options: {
    agg?: { field?: keyof Row; op: O };
    by: ReadonlyArray<keyof Row>;
}) => Promise<ReadonlyArray<GroupByEntry<Row, O>>>;

const check = async (): Promise<number> => {
    const seats: null | number = await aggregate({ field: "seats", op: "sum" });
    const average: null | number = await aggregate({ field: "seats", op: "avg" });
    const first: null | number | string = await aggregate({ field: "name", op: "min" });
    // @ts-expect-error -- `max` over a text column may be a string
    const last: null | number = await aggregate({ field: "name", op: "max" });
    const countGroups = await groupBy({ by: ["name"] });
    const sumGroups = await groupBy({ agg: { field: "seats", op: "sum" }, by: ["name"] });
    const counted = countGroups.reduce((total, { value }) => total + (value ?? 0), 0);
    const summed = sumGroups.reduce((total, { value }) => total + (value ?? 0), 0);
    const extremes = await groupBy({ agg: { field: "name", op: "max" }, by: ["seats"] });
    // @ts-expect-error -- a `max` group value may be a string
    const extreme: null | number = extremes[0]?.value ?? null;

    return (seats ?? 0) + (average ?? 0) + counted + summed + String(first).length + Number(last) + Number(extreme);
};

export default check;
