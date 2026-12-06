/**
 * Compile-time only (included by `tsc --noEmit`): every public slot that takes a
 * validator for a value of a known type accepts a transforming `v.from(...)`
 * schema, and infers that type from what the schema produces, not from what it
 * accepts. The fixtures accept a different type than they produce, so a slot
 * that still pins the input to the output rejects them.
 */
import type { WorkflowEventDefinition, WorkflowHandle } from "../src/index";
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

declare const workflow: WorkflowHandle;

const check = (): unknown[] => {
    const stream = defineLiveStream({ id: "rooms", topics: { room: { key: { roomId: v.from(looseString) }, payload: v.string() } } });

    const event: WorkflowEventDefinition<number> = { isLunoraWorkflowEvent: true, payload: v.from(numericString), type: "approved" };
    const sent = workflow.sendEvent("instance-1", event, 1);

    // @ts-expect-error -- the payload is what the event's schema produces
    const sentInput = workflow.sendEvent("instance-1", event, "1");

    interface Post {
        score: number;
    }

    const list = defineListArgs<Post>()({ filter: { score: v.from(numericString) }, orderBy: ["score"] });

    type ScoreWhere = NonNullable<NonNullable<Parameters<typeof list.toQueryArgs>[0]["where"]>["score"]>;
    const whereTakesTheOutput: Assert<Equal<Extract<ScoreWhere, number | string>, number>> = true;

    return [stream, sent, sentInput, list, whereTakesTheOutput];
};

export default check;
