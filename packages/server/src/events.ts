/**
 * Application events: typed, validated notifications that decouple a write from
 * the side effects that follow it.
 *
 * ```ts
 * // lunora/events.ts
 * import { defineEvents, v } from "@lunora/server";
 *
 * export default defineEvents({
 *     userSignedUp: v.object({ userId: v.id("users") }),
 * });
 *
 * // lunora/welcome.ts
 * import events from "./events";
 * import { defineListener } from "./_generated/server";
 *
 * export const sendWelcome = defineListener(events.userSignedUp, {
 *     handler: async ({ ctx, payload }) => { … },
 * });
 *
 * // in a mutation or an action
 * await ctx.events.emit("userSignedUp", { userId });
 * ```
 *
 * # Delivery
 *
 * An emit is not a delivery engine of its own. Each listener of the event is one
 * `ctx.scheduler.runAfter(0, listener, { payload })` through the ctx's own
 * scheduler, so an event inherits exactly what the scheduler promises:
 *
 * - **Transactional inside a mutation.** The mutation's scheduler buffers the
 *   call and takes outbox custody inside the transaction, so a listener runs only
 *   if the mutation commits, and a commit whose hand-off to the scheduler fails is
 *   retried from the outbox, then parked and logged if the scheduler keeps
 *   refusing it. A rollback drops every emit.
 * - **Immediate inside an action.** An action has no transaction to wait for.
 *   Listeners are scheduled one after another, so a rejected emit may already have
 *   scheduled the listeners before the one that failed.
 * - **Asynchronous and isolated.** Every listener is its own scheduler job with
 *   the scheduler's retry ladder and `dead:` dead-letter, so one that keeps
 *   throwing never blocks or re-runs the others.
 *
 * The payload is validated at the emit, so a bad payload fails the emitting
 * mutation instead of a job nobody watches, and again by the listener, which
 * receives the validator's parsed output. The raw payload is what travels: a
 * transforming validator would otherwise be asked to parse its own output.
 *
 * Which listeners an event has is decided by codegen, not here: it reads every
 * `defineListener` export and hands {@link createEvents} the event → function
 * path map, because a listener in a lazily loaded module must be reachable without
 * evaluating that module.
 */

import { LunoraError } from "@lunora/errors";
import type { Infer, InferInput, Validator } from "@lunora/values";
import { containsSensitive, isStandardSchema } from "@lunora/values";
import { decodeWire, encodeWire } from "@lunora/wire";

import { classifyNode, nativeHref, nativeMapEntries, nativeSetValues, nativeTime, nativeViewBytes, WIRE_MAX_DEPTH } from "../../../shared/classify-node";
import { admitSensitiveArgs, validateArgs } from "./functions";
import type { ActionCtx as ActionContext, RegisteredInternalAction } from "./types";

/** What an event's payload may be declared with: anything a function argument may be. */
type EventPayloadValidator = Validator;

/** One declared event: its name and its payload validator. Produced by {@link defineEvents}, never written by hand. */
interface EventDefinition<Name extends string = string, Payload extends EventPayloadValidator = EventPayloadValidator> {
    readonly isLunoraEvent: true;
    readonly name: Name;
    readonly payload: Payload;
}

/**
 * The result of {@link defineEvents}: one {@link EventDefinition} per declared name. A numeric
 * key (`404: …`) is registered under its string form at run time, so it is named that way here.
 */
type EventCatalog<Shape extends Record<string, EventPayloadValidator>> = {
    readonly [Key in keyof Shape & (number | string) as `${Key}`]: EventDefinition<`${Key}`, Shape[Key]>;
};

/** The payload an emitter passes for `Event` (the validator's input). */
type EventPayloadInput<Event extends EventDefinition> = InferInput<Event["payload"]>;

/** The payload a listener receives for `Event` (the validator's parsed output). */
type EventPayload<Event extends EventDefinition> = Infer<Event["payload"]>;

/**
 * `emit`'s arguments: one `[name, payload]` pair per event. A union of pairs rather than a
 * generic name, so a name typed as a union of events cannot take a payload for only one.
 */
type EmitArguments<Catalog extends Readonly<Record<string, EventDefinition>>> = {
    [Name in keyof Catalog & string]: [name: Name, payload: EventPayloadInput<Catalog[Name]>];
}[keyof Catalog & string];

/** `ctx.events`: emit a declared event to every listener registered for it. */
interface EventEmitter<Catalog extends Readonly<Record<string, EventDefinition>> = Readonly<Record<string, EventDefinition>>> {
    /**
     * Validate `payload` against the event's declaration and schedule every listener
     * of `name`. Inside a mutation nothing is scheduled until the transaction
     * commits; see the module docblock for the delivery guarantees.
     */
    emit: (...args: EmitArguments<Catalog>) => Promise<void>;
}

/** What a listener's handler is handed. */
interface ListenerInput<Event extends EventDefinition, Context> {
    ctx: Context;
    payload: EventPayload<Event>;
}

/** The second argument of {@link defineListener}. */
interface ListenerConfig<Event extends EventDefinition, Context> {
    handler: (input: ListenerInput<Event, Context>) => Promise<void> | void;
}

/**
 * A registered listener: an internal action whose one argument is the event's
 * payload, tagged with the event it listens to.
 */
type RegisteredListener<Event extends EventDefinition = EventDefinition> = RegisteredInternalAction<{ payload: Event["payload"] }, void> & {
    readonly listener: { readonly event: Event["name"] };
};

/** {@link defineListener}'s signature with the handler's ctx fixed, which is how `_generated/server` re-exports it. */
type DefineListener<Context> = <Event extends EventDefinition>(event: Event, config: ListenerConfig<Event, Context>) => RegisteredListener<Event>;

/** The slice of `ctx.scheduler` an emit needs. */
interface EventScheduler {
    runAfter: (delayMs: number, target: string, args: Record<string, unknown>, options?: { sensitive?: boolean; shardKey?: string }) => Promise<string>;
}

/** The native error constructors, matched by prototype so a caller's subclass constructor is never run. */
const NATIVE_ERRORS = [EvalError, RangeError, ReferenceError, SyntaxError, TypeError, URIError] as const;

/** Typed-array constructors by the name their internal slot reports, which no subclass or look-alike can change. */
const TYPED_ARRAYS: Readonly<Record<string, new (buffer: ArrayBuffer) => ArrayBufferView>> = {
    BigInt64Array,
    BigUint64Array,
    Float32Array,
    Float64Array,
    Int8Array,
    Int16Array,
    Int32Array,
    Uint8Array,
    Uint8ClampedArray,
    Uint16Array,
    Uint32Array,
};

const typedArrayPrototype = Object.getPrototypeOf(Uint8Array.prototype) as object;

/** The nearest native error constructor on `error`'s chain, so the copy passes the `instanceof` checks the decoded job's does. */
const nativeErrorConstructorOf = (error: Error): ErrorConstructor => {
    for (let proto = Object.getPrototypeOf(error) as object | null; proto !== null; proto = Object.getPrototypeOf(proto) as object | null) {
        const found = NATIVE_ERRORS.find((constructor) => constructor.prototype === proto);

        if (found !== undefined) {
            return found;
        }
    }

    return Error;
};

/** A copy of a view's bytes in a view of the same kind: a validator editing it must not reach the caller's buffer. */
const copyView = (view: object, budget: CopyBudget): ArrayBufferView => {
    const bytes = nativeViewBytes(view);

    budget.binary(bytes.byteLength);

    // The constructor copies the bytes, so the copy shares no buffer with the caller's view.
    const { buffer } = new Uint8Array(bytes);
    // The tag getter reads the view's internal slot: undefined for a DataView, never a subclass's name.
    const name = Reflect.get(typedArrayPrototype, Symbol.toStringTag, view) as string | undefined;
    const TypedArray = name === undefined ? undefined : TYPED_ARRAYS[name];

    return TypedArray === undefined ? new DataView(buffer) : new TypedArray(buffer);
};

/**
 * The most values one payload copy holds, each reference counted where it occurs: a graph that
 * reaches one node by several paths expands into a tree, and below the depth limit that tree can
 * still outgrow the worker's memory before the codec sees it.
 */
const CARRIED_MAX_VALUES = 100_000;

/**
 * The most bytes the buffers and views of one payload copy hold, each occurrence of a shared buffer
 * counted. A SchedulerDO is SQLite-backed and stores a job in one 2 MB value, and the codec writes
 * bytes as base64, so a payload past this could never be stored; refused before the copy, base64
 * and JSON strings of a large buffer outgrow the worker's memory.
 */
const CARRIED_MAX_BYTES = 2_000_000;

/**
 * The most bytes a job's encoded `{ payload }` may take: the Worker refuses a scheduler dispatch
 * body past 1 MiB (`MAX_BODY_BYTES` in `@lunora/runtime`), and the dispatch envelope (function
 * path, job id, dedup key, shard key) needs room beside it. A job past this is stored, then
 * refused on every attempt until it dead-letters.
 */
const DISPATCH_MAX_PAYLOAD_BYTES = 1_048_576 - 16_384;

/** One walk's charges: a value, the binary bytes a buffer or view holds, or the characters of a string or key. */
interface CopyBudget {
    binary: (bytes: number) => void;
    text: (characters: number) => void;
    value: () => void;
}

const textLength = (value: unknown): number => (typeof value === "string" ? value.length : 0);

/** Counters shared by every level of one walk, which throw once the copy holds too many values, bytes or characters. */
const valueBudget = (): CopyBudget => {
    let values = 0;
    let binary = 0;
    let text = 0;

    return {
        binary: (bytes: number) => {
            binary += bytes;

            if (binary > CARRIED_MAX_BYTES) {
                throw new RangeError(`value holds more than ${String(CARRIED_MAX_BYTES)} bytes of binary data`);
            }
        },
        // Each UTF-16 unit of a string or key encodes to at least one byte of the job's JSON, so past
        // the dispatch limit the job is refused before JSON.stringify builds a string of every occurrence.
        text: (characters: number) => {
            text += characters;

            if (text > DISPATCH_MAX_PAYLOAD_BYTES) {
                throw new RangeError(`value holds more than ${String(DISPATCH_MAX_PAYLOAD_BYTES)} characters of text, counting each occurrence`);
            }
        },
        value: () => {
            values += 1;

            if (values > CARRIED_MAX_VALUES) {
                throw new RangeError(`value holds more than ${String(CARRIED_MAX_VALUES)} values, counting each shared reference where it occurs`);
            }
        },
    };
};

/**
 * Defines each own enumerable field of `source` on `target` as a carried copy; defined, so a
 * `__proto__` field stays a field. Read one field at a time, not through `Object.entries`, which
 * calls every getter of a wide object before the budget can refuse it.
 */
const copyFields = <Target extends object>(source: object, target: Target, depth: number, budget: CopyBudget): Target => {
    for (const key of Object.keys(source)) {
        budget.text(key.length);

        // eslint-disable-next-line @typescript-eslint/no-use-before-define -- mutual recursion: a field's value is copied by the same walk
        const item = carriedCopy((source as Record<string, unknown>)[key], depth + 1, budget);

        Object.defineProperty(target, key, { configurable: true, enumerable: true, value: item, writable: true });
    }

    return target;
};

/**
 * A copy of `value` that reads every field once, refusing a function or a symbol, which the
 * wire codec drops from a record without a word. The codec then encodes the copy, so a getter
 * cannot answer one thing to the check and another to the encoder. A Date, URL or bytes is
 * copied too, so a validator that edits its input in place cannot reach the caller's value; a
 * class instance the codec refuses is passed through for the codec to refuse.
 *
 * `depth` is the level the codec would encode `value` at, and it counts no faster than the
 * codec's own, so the copy refuses only what the codec would. Refused here, before the walk
 * expands an object graph that reaches one node by several paths.
 */
const carriedCopy = (value: unknown, depth: number, budget: CopyBudget = valueBudget()): unknown => {
    if (depth > WIRE_MAX_DEPTH) {
        throw new RangeError(`value nesting exceeds the ${String(WIRE_MAX_DEPTH)}-level limit`);
    }

    budget.value();
    budget.text(textLength(value));

    if (typeof value === "function" || typeof value === "symbol") {
        throw new TypeError("a function or symbol is dropped on the way to the job");
    }

    if (typeof value !== "object" || value === null) {
        return value;
    }

    // Classified the way the codec classifies, so the copy is of the kind it would have encoded.
    switch (classifyNode(value)) {
        case "array": {
            const array = value as unknown[];
            const copy: unknown[] = [];

            // Copied by index, not by the array's own `map`, which an override could answer with other
            // values. A hole stays a hole, and is counted since the JSON hop expands it into a null. An
            // index the prototype chain supplies is an element, as the codec's `map` reads it.
            copy.length = array.length;

            for (let index = 0; index < array.length; index += 1) {
                if (index in array) {
                    copy[index] = carriedCopy(array[index], depth + 1, budget);
                } else {
                    budget.value();
                }
            }

            return copy;
        }
        case "builtin-array-buffer": {
            const bytes = new Uint8Array(value as ArrayBuffer);

            budget.binary(bytes.byteLength);

            // The constructor copies the bytes the view reads.
            return new Uint8Array(bytes).buffer;
        }
        case "builtin-date": {
            return new Date(nativeTime(value));
        }
        case "builtin-error": {
            // The codec carries an Error's name, message, own enumerable fields and `cause`.
            const error = value as Error;
            const { message, name } = error;

            budget.text(textLength(message) + textLength(name));

            const copy = new (nativeErrorConstructorOf(error))(message);

            // Defined as read, since the constructor stringifies a message the codec coerces itself.
            // Configurable, so an error that carries them as own enumerable fields (a LunoraError's
            // `name`) can have the field copy below redefine them.
            Object.defineProperties(copy, {
                message: { configurable: true, value: message, writable: true },
                name: { configurable: true, value: name, writable: true },
            });
            copyFields(error, copy, depth, budget);

            const { cause } = error;

            if (cause !== undefined) {
                Object.defineProperty(copy, "cause", { value: carriedCopy(cause, depth + 1, budget) });
            }

            return copy;
        }
        case "builtin-map": {
            return new Map(nativeMapEntries(value).map(([key, item]) => [carriedCopy(key, depth + 1, budget), carriedCopy(item, depth + 1, budget)]));
        }
        case "builtin-set": {
            return new Set(nativeSetValues(value).map((item) => carriedCopy(item, depth + 1, budget)));
        }
        case "builtin-url": {
            return new URL(nativeHref(value));
        }
        case "builtin-view": {
            return copyView(value, budget);
        }
        case "plain": {
            return copyFields(value, {}, depth, budget);
        }
        default: {
            return value;
        }
    }
};

/** Checked whole, so an object that only carries the marker cannot register a listener that parses nothing. */
const isEventDefinition = (value: unknown): value is EventDefinition => {
    if (typeof value !== "object" || value === null) {
        return false;
    }

    const { isLunoraEvent, name, payload } = value as Partial<Record<keyof EventDefinition, unknown>>;

    return isLunoraEvent === true && typeof name === "string" && isStandardSchema(payload);
};

/**
 * Declare the application's events in `lunora/events.ts` (its default export).
 * Each key is an event name and each value validates that event's payload.
 */
const defineEvents = <const Shape extends Record<string, EventPayloadValidator>>(shape: Shape): EventCatalog<Shape> => {
    const catalog: Record<string, EventDefinition> = {};

    for (const [name, payload] of Object.entries(shape)) {
        if (!isStandardSchema(payload)) {
            throw new TypeError(`defineEvents: the payload of "${name}" must be a validator such as v.object({ … })`);
        }

        // Defined, not assigned: `catalog[name] = …` for a computed `["__proto__"]` key would set
        // the catalog's prototype and leave the event undeclared.
        Object.defineProperty(catalog, name, { enumerable: true, value: Object.freeze({ isLunoraEvent: true, name, payload }) });
    }

    return Object.freeze(catalog) as EventCatalog<Shape>;
};

/**
 * Register a listener for one event. The result is an internal action: export it
 * from any module under `lunora/` and codegen wires it to the event. It runs the
 * way every scheduled function does, with no caller identity.
 */
const defineListener = <Event extends EventDefinition>(event: Event, config: ListenerConfig<Event, ActionContext>): RegisteredListener<Event> => {
    if (!isEventDefinition(event)) {
        throw new TypeError("defineListener: the first argument must be an event from defineEvents(...), e.g. events.userSignedUp");
    }

    if (typeof config.handler !== "function") {
        throw new TypeError("defineListener: `handler` must be a function");
    }

    const args = { payload: event.payload };

    return {
        args,
        handler: async (context: unknown, raw: unknown): Promise<void> => {
            const parsed = validateArgs(args, raw as Record<string, unknown>) as { payload: EventPayload<Event> };

            admitSensitiveArgs(context, args, parsed);

            await config.handler({ ctx: context as ActionContext, payload: parsed.payload });
        },
        kind: "action",
        listener: { event: event.name },
        visibility: "internal",
    };
};

/**
 * Build `ctx.events` over a ctx's scheduler. `listeners` maps each event name to
 * the function paths of its listeners, in the order codegen found them. It is keyed by the
 * events' own names, so a misspelt key, which no emit would ever read, is a type error.
 * `shardKey` is the emitting ctx's shard: a job scheduled without one runs on the default
 * shard, where a listener would not see the tenant's `.shardBy()` rows.
 */
const createEvents = <Catalog extends Readonly<Record<string, EventDefinition>>>(
    catalog: Catalog,
    listeners: Readonly<Partial<Record<Catalog[keyof Catalog]["name"], ReadonlyArray<string>>>>,
    scheduler: EventScheduler,
    shardKey?: string,
): EventEmitter<Catalog> => {
    return {
        emit: async (name: string, payload: unknown): Promise<void> => {
            const definition = Object.hasOwn(catalog, name) ? catalog[name] : undefined;

            if (!isEventDefinition(definition)) {
                throw new LunoraError("INVALID_INPUT", `ctx.events.emit: "${name}" is not declared in lunora/events.ts`);
            }

            // A copy taken now: inside a mutation the scheduler encodes the outbox record at
            // the emit but hands the live call its args after the commit, so a payload the
            // caller changed in between would reach listeners only when no replay was needed.
            // Copied through the scheduler's own codec, so the listener gets what a job carries:
            // it refuses a class instance, keeps an Error's fields and a URL, and the walk
            // refuses the functions it would drop. The JSON hop is the one the scheduler's request
            // makes, which turns an array hole into `null`.
            // Encoded as the `{ payload }` record the scheduler encodes, a level deeper than the
            // payload, so one at the codec's nesting limit fails here and not after a commit.
            let carried: unknown;
            let wire: string;

            try {
                carried = carriedCopy(payload, 1);
                wire = JSON.stringify(encodeWire({ payload: carried }));

                const bytes = new TextEncoder().encode(wire).byteLength;

                if (bytes > DISPATCH_MAX_PAYLOAD_BYTES) {
                    throw new RangeError(`encoded it takes ${String(bytes)} bytes, past the ${String(DISPATCH_MAX_PAYLOAD_BYTES)} a dispatch carries`);
                }
            } catch (error) {
                throw new LunoraError(
                    "INVALID_INPUT",
                    `ctx.events.emit: the "${name}" payload holds a value no scheduled job can carry (${error instanceof Error ? error.message : String(error)})`,
                );
            }

            // Each validation gets a copy of its own: a validator that normalises its input in
            // place would otherwise change the caller's object or the job's payload. The payload
            // as given is checked before the codec drops a field holding `undefined`, and so is
            // the copy after the JSON hop, so a payload the listener would refuse fails the emit,
            // not every attempt after a commit.
            validateArgs({ payload: definition.payload }, { payload: carriedCopy(carried, 1) });
            validateArgs({ payload: definition.payload }, decodeWire(JSON.parse(wire) as unknown) as Record<string, unknown>);

            const { payload: snapshot } = decodeWire(JSON.parse(wire) as unknown) as { payload: unknown };

            // Codegen keys listeners by the event's own name, which a factory catalog may expose
            // under another key.
            const byName: Readonly<Partial<Record<string, ReadonlyArray<string>>>> = listeners;
            const paths = Object.hasOwn(byName, definition.name) ? byName[definition.name] : undefined;
            // The scheduler keeps the payload for the listener and masks it in every job view.
            const sensitive = containsSensitive(definition.payload);
            const options =
                sensitive || shardKey !== undefined
                    ? { ...(sensitive ? { sensitive: true } : {}), ...(shardKey === undefined ? {} : { shardKey }) }
                    : undefined;

            for (const path of paths ?? []) {
                // eslint-disable-next-line no-await-in-loop -- sequential so a failed hand-off stops the rest, which is what the action-side contract documents
                await scheduler.runAfter(0, path, { payload: snapshot }, options);
            }
        },
    };
};

export { createEvents, defineEvents, defineListener };
export type {
    DefineListener,
    EventCatalog,
    EventDefinition,
    EventEmitter,
    EventPayload,
    EventPayloadInput,
    EventPayloadValidator,
    EventScheduler,
    ListenerConfig,
    ListenerInput,
    RegisteredListener,
};
