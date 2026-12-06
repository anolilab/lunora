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

import type { Infer, InferInput, InferInsert, InferValidatorMap, InferValidatorMapInput, InsertShape, Validator } from "../src/index";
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

// A coercing schema declares `unknown` input and still rejects `undefined`, so the key stays required;
// a schema whose output admits `undefined` (`unknown` on both sides) leaves it optional.
declare const coerced: StandardSchemaV1<unknown, number>;
declare const anyInput: StandardSchemaV1<any, number>;
declare const opaque: StandardSchemaV1<unknown, unknown>;

const coercedColumns = { count: v.from(coerced), loose: v.from(anyInput), payload: v.from(opaque) };

type _CoercedArgs = Assert<
    Same<InferValidatorMapInput<typeof coercedColumns>, { count: NonNullable<unknown> | null; loose: NonNullable<unknown> | null; payload?: unknown }>
>;
type _CoercedInsert = Assert<
    Same<InsertShape<typeof coercedColumns>, { count: NonNullable<unknown> | null; loose: NonNullable<unknown> | null; payload?: unknown }>
>;
// @ts-expect-error -- a coerced key cannot be left out
const missingCount: InferValidatorMapInput<typeof coercedColumns> = { loose: 1 };

type _MissingCount = typeof missingCount;

// A validator without a column carrier is written as it is parsed: by its input.
type _PlainValidatorInsert = Assert<Equal<InferInsert<Validator<number, string>>, string>>;

// A native validator has one side: its input is its output.
type _NativeInput = Assert<Equal<InferInput<ReturnType<typeof v.string>>, string>>;

// `$type` overrides what a transforming column produces, not what its schema accepts.
declare const parsedNumber: StandardSchemaV1<string, number>;
type Cents = number & { readonly __cents: true };

const branded = v.from(parsedNumber).$type<Cents>();
const narrowed = v.string().$type<"admin" | "user">();

type _BrandedInput = Assert<Equal<InferInput<typeof branded>, string>>;
type _BrandedOutput = Assert<Equal<Infer<typeof branded>, Cents>>;
type _NarrowedInput = Assert<Equal<InferInput<typeof narrowed>, "admin" | "user">>;

// A record key is parsed from `Object.keys`, so its validator must take a string, and callers send its input.
declare const numericKey: StandardSchemaV1<number, string>;
declare const upperKey: StandardSchemaV1<string, Uppercase<string>>;

// @ts-expect-error -- a key validator that wants a number never sees one
const numericKeyed = v.record(v.from(numericKey), v.number());

const upperKeyed = v.record(v.from(upperKey), v.number());

type _RejectedKey = typeof numericKeyed;
type _RecordKeyInput = Assert<Equal<InferInput<typeof upperKeyed>, Record<string, number>>>;
type _RecordKeyOutput = Assert<Equal<Infer<typeof upperKeyed>, Record<Uppercase<string>, number>>>;

export type {
    _BrandedInput,
    _BrandedOutput,
    _CoercedArgs,
    _CoercedInsert,
    _DefaultedInsert,
    _FromInput,
    _FromOutput,
    _MapInput,
    _MapOutput,
    _MissingCount,
    _NarrowedInput,
    _NativeInput,
    _ObjectInput,
    _ObjectInsert,
    _ObjectOutput,
    _PartialInput,
    _PartialInsert,
    _PlainValidatorInsert,
    _RecordKeyInput,
    _RecordKeyOutput,
    _RejectedKey,
    _UnionInput,
    _UnionInsert,
    _UnionOutput,
};
