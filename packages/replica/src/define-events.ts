/**
 * `defineEvents` — declare typed event types for event sourcing.
 *
 * Each namespace maps to a set of event types, where every event carries a
 * namespace-qualified `type` (e.g. `"chat.messageSent"`) and a typed
 * `payload`. The returned object provides factory functions that produce
 * EventLogEntry-compatible objects, plus a `_types` symbol that
 * tools like `defineMaterializer` can use for type-level inference.
 * @example
 * ```ts
 * const events = defineEvents({
 *   chat: {
 *     messageSent: v.object({ channelId: v.string(), text: v.string() }),
 *     messageDeleted: v.object({ messageId: v.string() }),
 *   },
 *   system: {
 *     userLoggedIn: v.object({ userId: v.string() }),
 *   },
 * });
 *
 * // Factory
 * const entry = events.chat.messageSent({ channelId: "c1", text: "hello" });
 * //    ^ { type: "chat.messageSent", payload: { channelId, text }, timestamp: number }
 * // The payload stored is the schema's parsed output, so keys it does not declare are dropped.
 *
 * // Type-only introspection
 * type AllEvents = typeof events._types;
 * //    ^ { "chat.messageSent": { channelId: string; text: string }; ... }
 * ```
 */

import { isPlainObject } from "@lunora/wire";
import type { StandardSchemaV1 } from "@standard-schema/spec";

import type { InputEvent } from "./seq";

// ── Helpers ──────────────────────────────────────────────────────────────

/** Map a namespace-and-name pair to a qualified event type string. */
type QualifiedType<Ns extends string, Name extends string> = `${Ns}.${Name}`;

/**
 * Extract the payload type from an event schema.
 *
 * A `@lunora/values` validator (e.g. `v.object(...)`) carries its output type on
 * the phantom `__type` field (the same hook `Infer` reads), so match that FIRST
 * — otherwise a validator, being object-shaped, would fall through to the
 * `Record` branch and resolve to the validator instance itself rather than its
 * validated `{ … }` output. A bare factory function or plain descriptor object
 * is still supported as a fallback. A Standard Schema without `__type` (zod, valibot, …) declares its
 * output on `~standard.types`.
 */
type PayloadOf<T> = T extends { readonly __type: infer P }
    ? P
    : T extends StandardSchemaV1<unknown, infer P>
      ? P
      : T extends (payload: infer P) => unknown
        ? P
        : T extends Record<string, unknown>
          ? T
          : never;

/**
 * The type a factory accepts. A Standard Schema declares it on `~standard.types.input`, which can
 * differ from the output (a `.default()` makes a field optional, a `.transform()` changes its type).
 * Anything without that declaration (a bare function, a descriptor, a validator that omits `types`)
 * takes the same type it stores.
 */
type InputOf<T> = T extends StandardSchemaV1
    ? [NonNullable<T["~standard"]["types"]>] extends [never]
        ? PayloadOf<T>
        : StandardSchemaV1.InferInput<T>
    : PayloadOf<T>;

type UnionToIntersection<U> = (U extends unknown ? (k: U) => void : never) extends (k: infer I) => void ? I : never;

/**
 * Produce `{ "ns.name": Payload }` for every event, merged.
 */
type EventTypeMap<TDefinition extends Record<string, Record<string, unknown>>> = UnionToIntersection<
    {
        [Ns in keyof TDefinition & string]: {
            [Name in keyof TDefinition[Ns] & string]: { [K in QualifiedType<Ns, Name>]: PayloadOf<TDefinition[Ns][Name]> };
        }[keyof TDefinition[Ns] & string];
    }[keyof TDefinition & string]
>;

/**
 * Whether `value` comes back from a JSON round trip as itself. The log stores `JSON.stringify(payload)`
 * (and the remote client sends it that way), so a `Set`, `Map`, `Date` or class instance would be
 * stored as `{}` or a string and a `bigint` would make every append throw. An `undefined` object
 * property is fine: JSON drops the key and a reader sees the same absent value.
 */
const survivesJson = (value: unknown, ancestors: ReadonlySet<unknown> = new Set()): boolean => {
    if (value === null || typeof value === "boolean" || typeof value === "string") {
        return true;
    }

    if (typeof value === "number") {
        return Number.isFinite(value);
    }

    if (ancestors.has(value) || !(Array.isArray(value) || isPlainObject(value))) {
        return false;
    }

    // Descriptors, not values: reading a getter would run it, and the log would store whatever it returned that time.
    const descriptors: Record<string, PropertyDescriptor> = Object.getOwnPropertyDescriptors(value);
    const toJson = descriptors["toJSON"];

    // `JSON.stringify` calls a `toJSON` it finds, enumerable or not, and stores its result instead.
    if (toJson !== undefined && (!("value" in toJson) || typeof toJson.value === "function")) {
        return false;
    }

    const path = new Set(ancestors).add(value);

    if (Array.isArray(value)) {
        // JSON writes a hole as `null` and drops a named property, so the array must hold exactly its indices.
        return (
            Object.keys(value).length === value.length &&
            Array.from({ length: value.length }, (_, index) => descriptors[index]).every(
                (descriptor) => descriptor !== undefined && "value" in descriptor && survivesJson(descriptor.value, path),
            )
        );
    }

    return Object.values(descriptors).every(
        (descriptor) => !descriptor.enumerable || ("value" in descriptor && (descriptor.value === undefined || survivesJson(descriptor.value, path))),
    );
};

/** A synchronous result is `{ value }` or `{ issues }`; only a callable `then` makes it a promise. */
const isThenable = <T extends object>(result: T | PromiseLike<T>): result is PromiseLike<T> => typeof (result as { then?: unknown }).then === "function";

/**
 * Return the schema's output for `payload`, or throw when it does not satisfy the schema. The output,
 * not the input, is what the log stores: a defaulting or transforming schema would otherwise append
 * a value that differs from the type the reducers read it as. A factory is synchronous, so an asynchronous
 * validator cannot be awaited here; it is refused rather than skipped, because skipping would let
 * an invalid payload into the log.
 */
const validatePayload = (type: string, validate: StandardSchemaV1.Props["validate"], payload: unknown): unknown => {
    const result = validate(payload);

    if (isThenable(result)) {
        // Nothing awaits it, so a rejection would surface as an unhandled one.
        Promise.resolve(result).catch(() => undefined);

        throw new TypeError(`Event "${type}" has an asynchronous payload schema; async schemas are not supported for event payloads`);
    }

    // Standard Schema: only a missing `issues` is success, so an empty array is still a failure.
    const { issues } = result;

    if (!issues) {
        if (!survivesJson(result.value)) {
            throw new TypeError(
                `Event "${type}" has a payload schema whose output is not JSON-safe; the log stores payloads as JSON, so it would not replay as the declared type`,
            );
        }

        return result.value;
    }

    const detail =
        issues.length === 0
            ? "validation failed"
            : issues
                  .map((issue) =>
                      issue.path !== undefined && issue.path.length > 0
                          ? `${issue.path.map((segment) => String(typeof segment === "object" ? segment.key : segment)).join(".")}: ${issue.message}`
                          : issue.message,
                  )
                  .join("; ");

    throw new Error(`Invalid payload for event "${type}": ${detail}`);
};

/**
 * The payload parser for one event: the schema's own check when it is a Standard Schema, else the
 * identity, because a plain descriptor or bare function only types the payload.
 */
const payloadParserOf = (type: string, schema: unknown): ((payload: unknown) => unknown) => {
    const standard = (schema as Partial<StandardSchemaV1> | null | undefined)?.["~standard"];
    const validate = standard?.validate;

    if (typeof validate !== "function") {
        return (payload) => payload;
    }

    // Read once: the validator that was checked is the one every payload runs through.
    const bound = validate.bind(standard);

    return (payload) => validatePayload(type, bound, payload);
};

// ── Factory result type ──────────────────────────────────────────────────

/**
 * A factory function that creates an {@link InputEvent} for a specific event type.
 *
 * The returned event has no `seq` — it is an optimistic / command payload
 * that the event log will assign a sequence number to on append.
 * @experimental
 */
export interface EventFactory<Type extends string, Payload, Input = Payload> {
    (payload: Input): InputEvent<Type, Payload>;
    /** The fully qualified event type string (e.g. `"chat.messageSent"`). */
    readonly type: Type;
}

/**
 * The namespace object returned for each group of events.
 * @experimental
 */
export type EventNamespace<Ns extends string, TDefinition extends Record<string, unknown>> = {
    [Name in keyof TDefinition & string]: EventFactory<QualifiedType<Ns, Name>, PayloadOf<TDefinition[Name]>, InputOf<TDefinition[Name]>>;
};

/**
 * The full result of {@link defineEvents}.
 * @experimental
 */
export type EventsDefinition<TDefinition extends Record<string, Record<string, unknown>>> = {
    [Ns in keyof TDefinition & string]: EventNamespace<Ns, TDefinition[Ns]>;
} & {
    /** Type-level map of event type → payload shape. Useful for generic code. */
    readonly _types: EventTypeMap<TDefinition>;
};

// ─── Implementation ──────────────────────────────────────────────────────

/** Options accepted by {@link defineEvents}. */
export interface DefineEventsOptions {
    /**
     * Optional version prefix for all event types.
     *
     * When set, every qualified event type is prefixed with `"v<N>."`, enabling
     * versioned event naming like `"v1.chat.messageSent"` or `"v2.chat.messageSent"`.
     * This allows materializers to evolve their handling logic based on the event
     * version without breaking backward compatibility.
     * @example "v1" → event type becomes "v1.chat.messageSent"
     */
    readonly version?: string;
}

/**
 * Declare typed event types for event sourcing.
 *
 * Each key under a namespace becomes a factory function that produces
 * an {@link InputEvent} — an optimistic / command event that the event
 * log will assign a sequence number to on append.
 *
 * `defineEvents` is part of the experimental `@lunora/replica` API and may change without a major version bump.
 * @param definition A nested object where the outer keys are namespaces
 * and the inner keys are event names mapped to their
 * payload schemas (or simple type-descriptor objects).
 * @param options Optional {@link DefineEventsOptions} — currently a `version` prefix.
 * @returns An object with the same nesting structure, where each leaf is
 * a factory function plus a `.type` property.
 * @experimental
 */
export const defineEvents = <TDefinition extends Record<string, Record<string, unknown>>>(
    definition: TDefinition,
    options?: DefineEventsOptions,
): EventsDefinition<TDefinition> => {
    const result: Record<string, unknown> = {};
    const typeMap: Record<string, unknown> = {};
    const prefix = options?.version ? `${options.version}.` : "";

    for (const [namespace, events] of Object.entries(definition)) {
        const nsObject: Record<string, unknown> = {};

        for (const name of Object.keys(events)) {
            const qualifiedType = `${prefix}${namespace}.${name}`;

            // Store the type mapping for _types
            typeMap[qualifiedType] = undefined;

            // The only place the declared schema is in scope: the log (and the DO behind it) stores
            // whatever type string and payload it is handed. Parsing here keeps a payload that breaks
            // its declaration out of the log, where every later reducer would read it typed as the
            // declared shape, and stores the schema's output rather than the caller's input.
            const parse = payloadParserOf(qualifiedType, events[name]);

            const factory = Object.assign(
                (payload: unknown): InputEvent => {
                    return { type: qualifiedType, payload: parse(payload), timestamp: Date.now() };
                },
                { type: qualifiedType },
            );

            nsObject[name] = factory;
        }

        result[namespace] = nsObject;
    }

    result._types = typeMap;

    return result as EventsDefinition<TDefinition>;
};
