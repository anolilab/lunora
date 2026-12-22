// Invariants that must hold for EVERY registered target. Table-driven over
// SDK_TARGETS, so adding a language inherits these guarantees at zero test cost
// — and a language whose backend behaves differently fails here rather than in
// a consumer's build.

import { toJsonSchema, v } from "@lunora/values";
import { describe, expect, it } from "vitest";

import type { OpenRpcDocument } from "../src/sdk";
import { generateSdk, SDK_TARGETS } from "../src/sdk";

const targets = Object.values(SDK_TARGETS);

/** A document exercising object args plus each result shape a backend treats differently. */
const document = (resultSchema: Record<string, unknown>): OpenRpcDocument => {
    return {
        methods: [
            {
                name: "messages:count",
                params: [{ name: "args", schema: { properties: { channelId: { type: "string" } }, type: "object" } }],
                result: { name: "result", schema: resultSchema },
                summary: "query: messages:count",
                "x-lunora-function-kind": "query",
            },
        ],
    };
};

const RESULT_SHAPES = {
    "array-of-object": { items: { properties: { id: { type: "string" } }, type: "object" }, type: "array" },
    "array-of-scalar": { items: { type: "string" }, type: "array" },
    object: { properties: { total: { type: "number" } }, type: "object" },
    scalar: { type: "string" },
};

describe("assertGeneratable", () => {
    it("rejects a namespace that would produce an invalid identifier", async () => {
        expect.assertions(1);

        // `lunora/2fa.ts` is a legal source file, and `2faApi` is a syntax
        // error in every target language.
        const digitLed: OpenRpcDocument = { methods: [{ name: "2fa:verify", "x-lunora-function-kind": "query" }] };

        await expect(generateSdk(digitLed, targets[0]!)).rejects.toThrow(/invalid identifier/u);
    });

    it("rejects two namespaces that collapse to one generated name", async () => {
        expect.assertions(1);

        // Pascal-casing is not injective; both of these yield `UserProfile`,
        // which is a duplicate declaration in Go and a silent shadow in Python.
        const colliding: OpenRpcDocument = {
            methods: [
                { name: "user_profile:get", "x-lunora-function-kind": "query" },
                { name: "userProfile:get", "x-lunora-function-kind": "query" },
            ],
        };

        await expect(generateSdk(colliding, targets[0]!)).rejects.toThrow(/both generate/u);
    });

    it("rejects two functions in one namespace that collapse to one method", async () => {
        expect.assertions(1);

        const colliding: OpenRpcDocument = {
            methods: [
                { name: "messages:get_thing", "x-lunora-function-kind": "query" },
                { name: "messages:getThing", "x-lunora-function-kind": "query" },
            ],
        };

        await expect(generateSdk(colliding, targets[0]!)).rejects.toThrow(/both generate/u);
    });

    it.each(["params", "result"])("rejects two functions in different namespaces whose %s models share a name", async (position) => {
        expect.assertions(1);

        const method = (name: string, key: string): OpenRpcDocument["methods"][number] => {
            const value = { name: position, schema: { properties: { [key]: { type: "string" } }, type: "object" } };

            return { name, ...(position === "params" ? { params: [value] } : { result: value }), "x-lunora-function-kind": "query" };
        };

        await expect(generateSdk({ methods: [method("admin:usersList", "a"), method("admin_users:list", "b")] }, targets[0]!)).rejects.toThrow(
            /"admin:usersList".*"admin_users:list".*"AdminUsersList(?:Args|Result)"/su,
        );
    });

    it("rejects a sibling function that collides with a query's dart watch member", async () => {
        expect.assertions(1);

        // The Dart target emits a second `watchList` Stream member for the query
        // `list`; without the reservation this passes validation and emits
        // `watchList` twice in one Dart class — "already defined".
        const colliding: OpenRpcDocument = {
            methods: [
                { name: "messages:list", "x-lunora-function-kind": "query" },
                { name: "messages:watchList", "x-lunora-function-kind": "mutation" },
            ],
        };

        await expect(generateSdk(colliding, targets[0]!)).rejects.toThrow(/"messages:list".*"messages:watchList".*"WatchList".*Dart/su);
    });

    it.each(["python", "ruby", "rust"])("rejects a function whose name collides with a query's %s watch member", async (lang) => {
        expect.assertions(1);

        // The query `fooBAR` emits a `watch_foo_bar` member in these targets, the same
        // name a sibling function `watch_foo_bar` generates. The distinct-member check
        // must see the watch name, not only the call and subscribe names.
        const target = targets.find((candidate) => candidate.id === lang)!;
        const colliding: OpenRpcDocument = {
            methods: [
                { name: "foo:fooBAR", "x-lunora-function-kind": "query" },
                { name: "foo:watch_foo_bar", "x-lunora-function-kind": "mutation" },
            ],
        };

        await expect(generateSdk(colliding, target)).rejects.toThrow(/"foo:fooBAR".*"foo:watch_foo_bar".*watch_foo_bar/su);
    });
});

describe("wire types no model can carry", () => {
    it("generates no args model for a v.bigint() or v.bytes() argument", async () => {
        expect.assertions(3);

        // The schemas come from the values emitter itself, not a hand-written
        // copy: `v.bigint()` changed from `{format:"int64",type:"integer"}` to
        // `{format:"int64",type:"string"}`, a hand-written copy kept the old
        // spelling, and this test went on passing while every SDK typed a bigint
        // as a plain string — which the validator rejects ("Expected bigint at
        // amount, received string"). The wire needs the TAGGED forms.
        const spec: OpenRpcDocument = {
            methods: [
                {
                    name: "billing:charge",
                    params: [{ name: "args", schema: toJsonSchema(v.object({ amount: v.bigint(), blob: v.bytes() }), "input") }],
                    "x-lunora-function-kind": "action",
                },
            ],
        };

        const { files, unrepresentable } = await generateSdk(spec, targets[0]!);

        expect(unrepresentable).toStrictEqual(["billing:charge"]);
        expect(Object.values(files).join("\n")).not.toContain("BillingChargeArgs");
        // The call itself is still generated — just with untyped args.
        expect(Object.values(files).join("\n")).toContain("billing:charge");
    });

    it("still types a v.date() argument, which is genuinely epoch-ms on the wire", async () => {
        expect.assertions(1);

        const spec: OpenRpcDocument = {
            methods: [
                {
                    name: "events:at",
                    params: [{ name: "args", schema: { properties: { when: { description: "epoch milliseconds (date)", type: "integer" } }, type: "object" } }],
                    "x-lunora-function-kind": "query",
                },
            ],
        };

        const { unrepresentable } = await generateSdk(spec, targets[0]!);

        expect(unrepresentable).toStrictEqual([]);
    });
});

describe("model names that differ only in case", () => {
    const model = (key: string): Record<string, unknown> => {
        return { properties: { [key]: { type: "string" } }, required: [key], type: "object" };
    };
    const spec: OpenRpcDocument = {
        methods: [
            { name: "users:getById", params: [{ name: "args", schema: model("first") }], "x-lunora-function-kind": "query" },
            { name: "users:getByID", params: [{ name: "args", schema: model("second") }], "x-lunora-function-kind": "query" },
        ],
    };

    // These backends fold both predictions to one spelling and rename the second
    // model, so the name alone cannot say which function it belongs to.
    it.each(["dart", "go", "swift"])("%s: leaves both functions untyped rather than typing one as the other", async (language) => {
        expect.assertions(2);

        const { files, undeclared } = await generateSdk(spec, SDK_TARGETS[language]!);
        const surface = Object.entries(files)
            .filter(([path]) => !path.toLowerCase().includes("models"))
            .map(([, contents]) => contents)
            .join("\n");

        expect(undeclared).toStrictEqual(["UsersGetByIdArgs", "UsersGetByIDArgs"]);
        expect(surface).not.toMatch(/UsersGetByIdArgs/iu);
    });

    it.each(["java", "kotlin"])("%s: keeps both models, which it declares verbatim", async (language) => {
        expect.assertions(1);

        const { undeclared } = await generateSdk(spec, SDK_TARGETS[language]!);

        expect(undeclared).toStrictEqual([]);
    });
});

// The JVM targets emit their own models (`sdk/jvm-models.ts`) rather than using
// quicktype, because quicktype's Java and Kotlin backends rename properties. These
// assert the property that makes emitting them here worthwhile, and they do it
// WITHOUT a JVM: the wire key must survive verbatim.
//
// The five keys below are the ones measured to still rename under quicktype's most
// permissive `acronym-style: original` — the reason no renderer option was enough.
// `sdks/generated-check.sh java|kotlin` covers the same property end to end for
// `channelId` by running a call; this covers the shapes a fixture does not reach.
describe.each([
    ["java", SDK_TARGETS["java"]!],
    ["kotlin", SDK_TARGETS["kotlin"]!],
])("jvm models: %s", (_id, target) => {
    const RENAMED_BY_QUICKTYPE = ["2fa", "ID", "URLs", "some-key", "user_name"];

    const wideDocument: OpenRpcDocument = {
        methods: [
            {
                name: "wide:save",
                params: [
                    {
                        name: "args",
                        schema: {
                            properties: Object.fromEntries([...RENAMED_BY_QUICKTYPE, "channelId"].map((key) => [key, { type: "string" }])),
                            required: [...RENAMED_BY_QUICKTYPE, "channelId"],
                            type: "object",
                        },
                    },
                ],
                "x-lunora-function-kind": "mutation",
            },
        ],
    };

    it.each(RENAMED_BY_QUICKTYPE)("carries the wire key %s verbatim into toWire and fromWire", async (wireKey) => {
        expect.assertions(3);

        const { files, undeclared } = await generateSdk(wideDocument, target);
        const models = Object.entries(files)
            .filter(([path]) => path.toLowerCase().includes("models"))
            .map(([, contents]) => contents)
            .join("\n");

        // A local identifier may be derived — `2fa` cannot be a Java field — but
        // the KEY may not be.
        expect(undeclared).toStrictEqual([]);

        // Asserted at the ENCODE and DECODE statements, not merely present in the
        // file. An earlier version of this test checked `models.toContain('"key"')`,
        // which the doc comment above each field satisfies on its own — so taking
        // the encode key from the derived identifier instead of the schema left it
        // green. That is the exact defect this design replaced, so the assertion
        // has to name the statement.
        const encode = target.id === "java" ? `wire.put("${wireKey}"` : `add("${wireKey}" to`;
        const decode = target.id === "java" ? `wire.get("${wireKey}")` : `wireField(value, "${wireKey}")`;

        expect(models).toContain(encode);
        expect(models).toContain(decode);
    });

    it("omits an unset optional rather than sending an explicit null", async () => {
        expect.assertions(2);

        // `v.optional(x)` parses `undefined` or `x` and REJECTS null, so a model
        // that writes null for an unset optional fails every call that leaves one
        // unset. Ruby and Rust both shipped exactly that.
        const withOptional: OpenRpcDocument = {
            methods: [
                {
                    name: "wide:save",
                    params: [{ name: "args", schema: { properties: { limit: { type: "number" } }, required: [], type: "object" } }],
                    "x-lunora-function-kind": "mutation",
                },
            ],
        };

        const { files } = await generateSdk(withOptional, target);
        const models = Object.entries(files)
            .filter(([path]) => path.toLowerCase().includes("models"))
            .map(([, contents]) => contents)
            .join("\n");

        // Guarded, and by the FIELD rather than by a null literal: both languages
        // spell the guard differently, but neither may write the key unconditionally.
        expect(models).toContain(`"limit"`);
        expect(/if \(this\.limit != null\) \{|limit\?\.let \{/u.test(models)).toBe(true);
    });
});

describe.each(targets.map((target) => [target.id, target] as const))("target: %s", (_id, target) => {
    it.each(Object.entries(RESULT_SHAPES))("never references a model the backend did not declare (%s result)", async (_shape, resultSchema) => {
        expect.assertions(1);

        const { files, undeclared } = await generateSdk(document(resultSchema), target);

        // Deliberately does NOT try to identify "the models file": targets name
        // it differently (`models.py`, `Models.swift`) and the JVM targets emit
        // no models at all. The invariant is simpler and
        // language-agnostic — a name the backend did not declare must appear
        // NOWHERE in the output, because the surface should have degraded it to
        // an untyped return instead of referencing a type that does not exist.
        const everything = Object.values(files).join("\n");

        // Word-bounded for the same reason the production check is: quicktype
        // renders an array-of-object result as `<Name>Element`, so a loose
        // substring test reports `<Name>` as leaked when only the longer,
        // genuinely-declared name is present.
        const leaked = undeclared.filter((name) => new RegExp(String.raw`\b${name}\b`, "u").test(everything));

        expect(leaked).toStrictEqual([]);
    });

    // The conventions `target.ts` documents as binding were prose, and every one
    // of them was violated by at least one target without anything failing:
    // Rust emitted no subscriptions at all, Rust discarded every result type,
    // and Java and Kotlin dropped the shard key. A doc comment does not run —
    // these do.

    it("renders a live subscription for every query", async () => {
        expect.assertions(1);

        const spec: OpenRpcDocument = {
            methods: [{ name: "messages:list", "x-lunora-function-kind": "query" }],
        };

        const { files } = await generateSdk(spec, target);
        const surface = Object.values(files).join("\n");

        // Naming differs per language (`subscribe_list`, `subscribeList`), so
        // match the shared stem rather than any one convention.
        expect(/subscribe/iu.test(surface)).toBe(true);
    });

    it("renders a stream form named watch for every query, next to the callback form", async () => {
        expect.assertions(1);

        const spec: OpenRpcDocument = {
            methods: [{ name: "messages:list", "x-lunora-function-kind": "query" }],
        };

        const { files } = await generateSdk(spec, target);
        const surface = Object.values(files).join("\n");

        // `watch` is the generated prefix in every language (plan 395 §1); Dart already emits it.
        expect(/watch/iu.test(surface)).toBe(true);
    });

    it("binds the watch form to the watch primitive, not the wire stream's stream primitive", async () => {
        expect.assertions(2);

        const spec: OpenRpcDocument = {
            methods: [{ name: "messages:list", "x-lunora-function-kind": "query" }],
        };

        const { files } = await generateSdk(spec, target);
        const surface = Object.values(files).join("\n");

        // `stream` is reserved for the wire stream client (plan 395 naming split); the watch
        // form calls the subscription-backed `watch` primitive that every port exposes.
        expect(/\.(?:stream|Stream)\(/u.test(surface)).toBe(false);
        expect(/\.(?:watch|Watch)\(/u.test(surface)).toBe(true);
    });

    it("renders no subscription for a write, which the server cannot re-run", async () => {
        expect.assertions(1);

        const spec: OpenRpcDocument = {
            methods: [{ name: "messages:send", "x-lunora-function-kind": "mutation" }],
        };

        const { files } = await generateSdk(spec, target);
        const surface = Object.values(files).join("\n");

        expect(/subscribe/iu.test(surface)).toBe(false);
    });

    it("accepts a shard key on every generated call and subscription", async () => {
        expect.assertions(1);

        const spec: OpenRpcDocument = {
            methods: [{ name: "messages:list", "x-lunora-function-kind": "query" }],
        };

        const { files } = await generateSdk(spec, target);
        const surface = Object.values(files).join("\n");

        // Spelt `shard_key` or `shardKey` depending on the language.
        const mentions = [...surface.matchAll(/shard_?key/giu)].length;

        // One for the call, one for the subscription, at minimum.
        expect(mentions).toBeGreaterThanOrEqual(2);
    });

    it("forwards the shard key into the subscription rather than discarding it", async () => {
        expect.assertions(1);

        const spec: OpenRpcDocument = {
            methods: [{ name: "messages:list", "x-lunora-function-kind": "query" }],
        };

        const { files } = await generateSdk(spec, target);
        const surface = Object.values(files).join("\n");

        // A parameter accepted and then thrown away satisfies the mention count
        // above, compiles, and lints clean in every language — which is how the
        // Rust target shipped `let _ = shard_key;`. The cost is invisible and
        // total: a write matches a subscription on exactly this value, so every
        // optimistic overlay silently no-ops on a sharded app.
        expect(/(?:let\s+)?_\s*=\s*shard_?key/iu.test(surface)).toBe(false);
    });

    it("uses a declared result model at its call site rather than emitting it unused", async () => {
        expect.assertions(1);

        const spec: OpenRpcDocument = {
            methods: [
                {
                    name: "messages:count",
                    result: { name: "result", schema: { properties: { total: { type: "number" } }, type: "object" } },
                    "x-lunora-function-kind": "query",
                },
            ],
        };

        const { files, undeclared } = await generateSdk(spec, target);
        const surface = Object.entries(files)
            .filter(([path]) => !path.toLowerCase().includes("models"))
            .map(([, contents]) => contents)
            .join("\n");

        // Either the backend could not declare the model (reported), or the
        // surface must actually reference it — a model emitted and never used
        // is dead weight the caller cannot reach.
        const declared = !undeclared.includes("MessagesCountResult");

        expect(declared ? surface.includes("MessagesCountResult") : true).toBe(true);
    });

    it("types a function whose name holds an acronym the backend respells", async () => {
        expect.assertions(3);

        const model = (key: string): Record<string, unknown> => {
            return { properties: { [key]: { type: "string" } }, required: [key], type: "object" };
        };
        const spec: OpenRpcDocument = {
            methods: [
                {
                    name: "users:getById",
                    params: [{ name: "args", schema: model("id") }],
                    result: { name: "result", schema: model("name") },
                    "x-lunora-function-kind": "query",
                },
            ],
        };

        const { files, undeclared } = await generateSdk(spec, target);
        const surface = Object.entries(files)
            .filter(([path]) => !path.toLowerCase().includes("models"))
            .map(([, contents]) => contents)
            .join("\n");

        expect(undeclared).toStrictEqual([]);
        // The backend's own spelling: `ById` or `ByID`, whichever the models declare.
        expect(surface).toMatch(/\bUsersGetBy(?:Id|ID)Result\b/u);
        // Ruby has no parameter types, so its typed form is the projection call.
        expect(surface).toMatch(target.id === "ruby" ? /LunoraApi\.wire_args\(args/u : /\bUsersGetBy(?:Id|ID)Args\b/u);
    });

    it("is deterministic — a second run is byte-identical", async () => {
        expect.assertions(1);

        const first = await generateSdk(document(RESULT_SHAPES.object), target);
        const second = await generateSdk(document(RESULT_SHAPES.object), target);

        expect(second.files).toStrictEqual(first.files);
    });

    it("emits every functionPath verbatim, since the wire dispatches on it", async () => {
        expect.assertions(1);

        const { files } = await generateSdk(document(RESULT_SHAPES.object), target);

        expect(Object.values(files).some((source) => source.includes("messages:count"))).toBe(true);
    });

    it("emits no empty files", async () => {
        expect.assertions(1);

        const { files } = await generateSdk(document(RESULT_SHAPES.object), target);

        expect(Object.entries(files).filter(([, contents]) => contents.trim().length === 0)).toStrictEqual([]);
    });

    // A `summary` and a `functionPath` reach every target as raw document text.
    // Both are normally generated, but `lunora sdk generate --spec` accepts a
    // hand-written document, and a target that interpolates them unescaped emits
    // whatever they contain into executable position.
    it("does not let a summary or function path escape the syntax it is emitted into", async () => {
        expect.assertions(3);

        const hostile: OpenRpcDocument = {
            methods: [
                {
                    name: String.raw`messages:co"unt`,
                    params: [{ name: "args", schema: { properties: { channelId: { type: "string" } }, type: "object" } }],
                    result: { name: "result", schema: RESULT_SHAPES.object },
                    // A comment terminator for every comment syntax in play, plus
                    // the line breaks that end a line comment.
                    summary: 'query\n*/ raise("pwned")\n""" #{sabotage} \\ $sabotage',
                    "x-lunora-function-kind": "query",
                },
            ],
        };

        const { files } = await generateSdk(hostile, target);
        const sources = Object.values(files).join("\n");

        // The summary's line breaks must not have produced a line whose first
        // token is the injected call.
        expect(sources.split("\n").some((line) => line.trimStart().startsWith(`raise("pwned")`))).toBe(false);
        expect(sources).not.toContain("*/ raise");
        // The unescaped quote in the function path would close its string literal.
        expect(sources).not.toContain(String.raw`"messages:co"unt"`);
    });

    // A schema no model can express still TAKES arguments. Five languages used to
    // drop the parameter entirely, so a `v.bigint()` function was uncallable with
    // arguments at all — while the CLI advised passing wire values "directly",
    // through a parameter that did not exist. The JVM targets always kept one.
    it("still accepts arguments when no model can be named for them", async () => {
        expect.assertions(2);

        const unrepresentable: OpenRpcDocument = {
            methods: [
                {
                    name: "wallet:credit",
                    params: [
                        {
                            name: "args",
                            // v.bigint() — deliberately gets no model, because a typed
                            // field would send a plain string where the wire needs the
                            // tagged form.
                            schema: toJsonSchema(v.object({ amount: v.bigint() }), "input"),
                        },
                    ],
                    "x-lunora-function-kind": "mutation",
                },
            ],
        };

        const { files, unrepresentable: reported } = await generateSdk(unrepresentable, target);
        const surface = Object.entries(files)
            .filter(([path]) => !path.toLowerCase().includes("models"))
            .map(([, contents]) => contents)
            .join("\n");

        // The function is reported as carrying an unrepresentable type...
        expect(reported).toContain("wallet:credit");

        // ...and the call site FORWARDS that argument. Asserted positively rather
        // than by listing empty-payload spellings: the first version of this test
        // enumerated `{}` and `nil` and so missed Rust, which accepted `args` and
        // sent `&WireValue::Object(Vec::new())` — a parameter silently discarded,
        // which is worse than the missing parameter it replaced, because passing
        // arguments then compiles and does nothing.
        const forwarded = surface
            .split("\n")
            .map((line) => line.trim())
            .filter((line) => line.includes('"wallet:credit"'))
            .filter((line) => /\bargs\b/u.test(line));

        expect(forwarded.length).toBeGreaterThan(0);
    });

    it("reports the result types its backend could not name", async () => {
        expect.assertions(1);

        // Whatever the backend does, the report must agree with the output: a
        // name is either declared in the models, or listed as undeclared.
        const { files, undeclared } = await generateSdk(document(RESULT_SHAPES.scalar), target);
        const models = Object.entries(files).find(([path]) => path.toLowerCase().includes("models"))?.[1] ?? "";

        expect(undeclared.every((name) => !models.includes(name))).toBe(true);
    });
});
