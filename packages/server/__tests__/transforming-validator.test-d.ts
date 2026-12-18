/**
 * Compile-time only (included by `tsc --noEmit`): a slot that parses a caller's
 * value once accepts a transforming `v.from(...)` schema and infers the type it
 * produces, not the one it accepts. A workflow event's payload is parsed again on
 * receive, so its schema must accept its own output and a transforming one is
 * rejected; a live topic's key travels as a string, so its validator must take one.
 */
import type { InferInput } from "@lunora/values";

import type { WorkflowEventDefinition } from "../src/index";
import { defineListArgs, defineLiveStream, v } from "../src/index";

type Assert<T extends true> = T;
// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- canonical type-equality idiom; each fresh `T` in the two function signatures is structurally load-bearing (relaxing it breaks the invariance check).
type Equal<X, Y> = (<T>() => T extends X ? 1 : 2) extends <T>() => T extends Y ? 1 : 2 ? true : false;

/** Accepts a numeric string, produces the number. */
declare const numericString: {
    readonly "~standard": {
        readonly types?: { readonly input: string; readonly output: number };
        readonly validate: (value: unknown) => { value: number };
        readonly vendor: string;
        readonly version: 1;
    };
};

/** Accepts a string or a number, produces the string. */
declare const looseString: {
    readonly "~standard": {
        readonly types?: { readonly input: number | string; readonly output: string };
        readonly validate: (value: unknown) => { value: string };
        readonly vendor: string;
        readonly version: 1;
    };
};

const check = (): unknown[] => {
    // @ts-expect-error -- a key travels as a string, so its validator must accept one and nothing else
    const stream = defineLiveStream({ id: "rooms", topics: { room: { key: { roomId: v.from(looseString) }, payload: v.string() } } });

    // @ts-expect-error -- the payload is parsed again on receive, so the schema must accept its own output
    const event: WorkflowEventDefinition<number> = { isLunoraWorkflowEvent: true, payload: v.from(numericString), type: "approved" };

    interface Post {
        score: number;
    }

    const list = defineListArgs<Post>()({ filter: { score: v.from(numericString) }, orderBy: ["score"] });

    type ScoreWhere = NonNullable<NonNullable<Parameters<typeof list.toQueryArgs>[0]["where"]>["score"]>;
    const whereTakesTheOutput: Assert<Equal<Extract<ScoreWhere, number | string>, number>> = true;

    // A caller sends what the filter validator accepts: the numeric string it parses, not the number it produces.
    type ScoreWhereInput = NonNullable<NonNullable<InferInput<typeof list.args.where>>["score"]>;
    const callerSendsTheInput: Assert<Equal<Extract<ScoreWhereInput, number | string>, string>> = true;

    return [stream, event, list, whereTakesTheOutput, callerSendsTheInput];
};

export default check;
