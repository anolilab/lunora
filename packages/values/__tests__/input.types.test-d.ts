/**
 * Compile-time only: exercised by `tsc --noEmit` via the package tsconfig's
 * `__tests__/**` include. Pins that a `v.from()` schema's INPUT survives every
 * composite, so a caller can send what the schema accepts while the handler
 * still receives what it produces.
 *
 * The fixture defaults `draft`: its input admits an absent `draft`, its output
 * does not. A same-type fixture could not tell the two sides apart.
 */
import type { StandardSchemaV1 } from "@standard-schema/spec";

import type { Infer, InferInput, InferInsert, InferValidatorMap, InferValidatorMapInput, InsertShape } from "../src/index";
import { v } from "../src/index";
import type { Assert, Equal, Extends } from "./__helpers__/type-assert";

/**
 * Object shapes infer as an intersection of their optional and required halves,
 * which exact {@link Equal} never matches against a literal; mutual
 * assignability still separates an optional `draft` from a required one.
 */
type Same<A, B> = Extends<A, B> extends true ? Extends<B, A> : false;

interface PostInput {
    draft?: boolean;
    title: string;
}

interface PostOutput {
    draft: boolean;
    title: string;
}

declare const postSchema: StandardSchemaV1<PostInput, PostOutput>;

const post = v.from(postSchema);
const nested = v.object({ post, tags: v.array(post) });
const wrapped = v.union(v.optional(post), v.record(v.string(), post));
const partial = v.partial({ post });

type _FromInput = Assert<Equal<InferInput<typeof post>, PostInput>>;
type _FromOutput = Assert<Equal<Infer<typeof post>, PostOutput>>;

type _ObjectInput = Assert<Same<InferInput<typeof nested>, { post: PostInput; tags: PostInput[] }>>;
type _ObjectOutput = Assert<Same<Infer<typeof nested>, { post: PostOutput; tags: PostOutput[] }>>;

type _UnionInput = Assert<Equal<InferInput<typeof wrapped>, PostInput | Record<string, PostInput> | undefined>>;
type _UnionOutput = Assert<Equal<Infer<typeof wrapped>, PostOutput | Record<string, PostOutput> | undefined>>;

type _PartialInput = Assert<Equal<InferInput<(typeof partial)["post"]>, PostInput | undefined>>;

// The args map a caller passes vs the one a handler receives.
const args = { nested, note: v.optional(v.string()) };

type _MapInput = Assert<Same<InferValidatorMapInput<typeof args>, { nested: { post: PostInput; tags: PostInput[] }; note?: string }>>;
type _MapOutput = Assert<Same<InferValidatorMap<typeof args>, { nested: { post: PostOutput; tags: PostOutput[] }; note?: string }>>;

// A write supplies the input too: the store parses a `v.from` column wherever it sits.
type _ObjectInsert = Assert<Same<InferInsert<typeof nested>, { post: PostInput; tags: PostInput[] }>>;
type _UnionInsert = Assert<Equal<InferInsert<typeof wrapped>, PostInput | Record<string, PostInput> | undefined>>;
type _PartialInsert = Assert<Equal<InferInsert<(typeof partial)["post"]>, PostInput | undefined>>;

// A schema that fills `undefined` itself leaves the column optional on insert, and the store fills it.
declare const defaultedSchema: StandardSchemaV1<string | undefined, string>;

const columns = { label: v.string(), status: v.from(defaultedSchema) };

type _DefaultedInsert = Assert<Same<InsertShape<typeof columns>, { label: string; status?: string }>>;

// A native validator has one side: its input is its output.
type _NativeInput = Assert<Equal<InferInput<ReturnType<typeof v.string>>, string>>;

export type {
    _DefaultedInsert,
    _FromInput,
    _FromOutput,
    _MapInput,
    _MapOutput,
    _NativeInput,
    _ObjectInput,
    _ObjectInsert,
    _ObjectOutput,
    _PartialInput,
    _PartialInsert,
    _UnionInput,
    _UnionInsert,
    _UnionOutput,
};
