/**
 * Tests for the storage-rules DSL + middleware — the object-storage analogue of
 * `rls.test.ts`. A handwritten fake `ctx.storage` captures every call; the
 * middleware wraps it and enforces the rules before delegating.
 */
import { describe, expect, it } from "vitest";

import type { Middleware, StorageRule } from "../src/index";
import { asBucketStorage, defineStorageRule, defineStorageRules, initLunora, LunoraError, storageRules } from "../src/index";

const lunora = initLunora.dataModel<Record<string, never>>().create();

interface FakeStorage {
    calls: { key: string; method: string }[];
    storage: {
        bucketName: string;
        delete: (key: string) => Promise<void>;
        deleteAfterCommit: (key: string) => void;
        download: (key: string) => Promise<undefined>;
        getSignedUrl: (key: string, options?: { method?: string }) => Promise<string>;
        getUrl: (key: string) => string;
        head: (key: string) => Promise<undefined>;
        store: (key: string, body: unknown) => Promise<{ etag: string; key: string }>;
    };
}

const createFakeStorage = (): FakeStorage => {
    const calls: { key: string; method: string }[] = [];

    return {
        calls,
        storage: {
            bucketName: "avatars",
            delete: async (key: string): Promise<void> => {
                calls.push({ key, method: "delete" });
            },
            deleteAfterCommit: (key: string): void => {
                calls.push({ key, method: "deleteAfterCommit" });
            },
            download: async (key: string): Promise<undefined> => {
                calls.push({ key, method: "download" });

                return undefined;
            },
            getSignedUrl: async (key: string, options?: { method?: string }): Promise<string> => {
                calls.push({ key, method: `getSignedUrl:${options?.method ?? "GET"}` });

                return `https://signed.example/${key}`;
            },
            getUrl: (key: string): string => {
                calls.push({ key, method: "getUrl" });

                return `https://cdn.example/${key}`;
            },
            head: async (key: string): Promise<undefined> => {
                calls.push({ key, method: "head" });

                return undefined;
            },
            store: async (key: string): Promise<{ etag: string; key: string }> => {
                calls.push({ key, method: "store" });

                return { etag: "e", key };
            },
        },
    };
};

interface TestContext {
    auth: { getIdentity?: () => Promise<Record<string, unknown> | null>; userId: null | string };
    storage: FakeStorage["storage"];
}

// Roles reach a rule only as the `roles` claim on the resolved identity.
const makeContext = (fake: FakeStorage, userId: null | string, roles: string[] = []): TestContext => {
    return {
        auth: {
            getIdentity: async () => {
                return { roles, userId };
            },
            userId,
        },
        storage: fake.storage,
    };
};

const rulesForTest = <Context>(rules: ReadonlyArray<StorageRule<Context>>): Middleware<any, any> =>
    (storageRules as unknown as (r: ReadonlyArray<StorageRule<Context>>) => Middleware<any, any>)(rules);

describe("defineStorageRules — duplicate detection", () => {
    it("throws on the same (bucket, on, prefix) with the same decision function", () => {
        expect.assertions(1);

        const when = (): boolean => true;
        const rule = defineStorageRule<TestContext>({ bucket: "avatars", on: "read", prefix: "user/", when });

        expect(() => defineStorageRules([rule, rule])).toThrow(/duplicate rule/);
    });

    it("allows distinct rules for the same (bucket, on)", () => {
        expect.assertions(1);

        const a = defineStorageRule<TestContext>({ bucket: "avatars", on: "read", prefix: "user/", when: () => true });
        const b = defineStorageRule<TestContext>({ bucket: "avatars", on: "read", prefix: "public/", when: () => true });

        expect(defineStorageRules([a, b])).toHaveLength(2);
    });
});

describe("storageRules — read path", () => {
    it("allows a read whose key matches an allowing rule's prefix", async () => {
        expect.assertions(1);

        const rule = defineStorageRule<TestContext>({
            bucket: "avatars",
            on: "read",
            when: ({ auth, key }) => key.startsWith(`user/${auth.userId ?? ""}/`),
        });

        const fake = createFakeStorage();
        const handler = lunora.action.use(rulesForTest<TestContext>([rule])).action(async ({ ctx }) => ctx.storage.download("user/u1/a.png"));

        await handler.handler(makeContext(fake, "u1"), {});

        expect(fake.calls).toEqual([{ key: "user/u1/a.png", method: "download" }]);
    });

    it("denies a read for a key another user owns", async () => {
        expect.assertions(2);

        const rule = defineStorageRule<TestContext>({
            bucket: "avatars",
            on: "read",
            when: ({ auth, key }) => key.startsWith(`user/${auth.userId ?? ""}/`),
        });

        const fake = createFakeStorage();
        const handler = lunora.action.use(rulesForTest<TestContext>([rule])).action(async ({ ctx }) => ctx.storage.download("user/u2/secret.png"));

        await expect(handler.handler(makeContext(fake, "u1"), {})).rejects.toThrow(LunoraError);
        expect(fake.calls).toEqual([]);
    });

    it("returns getUrl's value synchronously — the one non-Promise guarded method", async () => {
        expect.assertions(2);

        const rule = defineStorageRule<TestContext>({ bucket: "avatars", on: "read", when: ({ key }) => key.startsWith("public/") });

        const fake = createFakeStorage();
        // Pin: `getUrl` is the only sync member of the guarded surface. If the
        // wrapping loop is ever made async, the wrapped call would hand back a
        // thenable instead of the string — this test exists to fail loudly then.
        const handler = lunora.action.use(rulesForTest<TestContext>([rule])).action(async ({ ctx }) => {
            const result: unknown = ctx.storage.getUrl("public/logo.png");

            expect(typeof result).toBe("string");
            expect((result as { then?: unknown }).then).toBeUndefined();
        });

        await handler.handler(makeContext(fake, "u1"), {});
    });

    it("gates head as a read — the body-free sibling of getMetadata is not a way around read rules", async () => {
        expect.assertions(3);

        const rule = defineStorageRule<TestContext>({
            bucket: "avatars",
            on: "read",
            when: ({ auth, key }) => key.startsWith(`user/${auth.userId ?? ""}/`),
        });

        const fake = createFakeStorage();
        const allowed = lunora.action.use(rulesForTest<TestContext>([rule])).action(async ({ ctx }) => ctx.storage.head("user/u1/a.png"));

        await allowed.handler(makeContext(fake, "u1"), {});

        expect(fake.calls).toEqual([{ key: "user/u1/a.png", method: "head" }]);

        const denied = lunora.action.use(rulesForTest<TestContext>([rule])).action(async ({ ctx }) => ctx.storage.head("user/u2/secret.png"));

        await expect(denied.handler(makeContext(fake, "u1"), {})).rejects.toThrow(LunoraError);
        // Still just the allowed call — the denied one never reached the backing storage.
        expect(fake.calls).toHaveLength(1);
    });

    it("leaves an operation with no rules unrestricted (opt-in)", async () => {
        expect.assertions(1);

        // Only a `read` rule is declared; `delete` is ungoverned and passes through.
        const rule = defineStorageRule<TestContext>({ bucket: "avatars", on: "read", when: () => false });

        const fake = createFakeStorage();
        const handler = lunora.action.use(rulesForTest<TestContext>([rule])).action(async ({ ctx }) => ctx.storage.delete("anything"));

        await handler.handler(makeContext(fake, "u1"), {});

        expect(fake.calls).toEqual([{ key: "anything", method: "delete" }]);
    });
});

describe("storageRules — prefix scoping + default-deny", () => {
    it("locks down every read on the bucket once any read rule exists (key outside all prefixes is denied)", async () => {
        expect.assertions(1);

        const rule = defineStorageRule<TestContext>({ bucket: "avatars", on: "read", prefix: "user/", when: () => true });

        const fake = createFakeStorage();
        const handler = lunora.action.use(rulesForTest<TestContext>([rule])).action(async ({ ctx }) => ctx.storage.getUrl("public/logo.png"));

        await expect(handler.handler(makeContext(fake, "u1"), {})).rejects.toThrow(/denied by access rule/);
    });

    it("scopes a prefix on a path-segment boundary — users/1 never governs users/10", async () => {
        expect.assertions(1);

        // The only rule that allows anything is scoped to user 1's subtree. A raw
        // `startsWith` would let it grant user 10's objects too, because "users/10"
        // starts with "users/1".
        const rule = defineStorageRule<TestContext>({ bucket: "avatars", on: "read", prefix: "users/1", when: () => true });

        const fake = createFakeStorage();
        const handler = lunora.action.use(rulesForTest<TestContext>([rule])).action(async ({ ctx }) => ctx.storage.getUrl("users/10/avatar.png"));

        await expect(handler.handler(makeContext(fake, "u1"), {})).rejects.toThrow(/denied by access rule/);
    });

    it("still governs the prefix's own subtree, trailing slash or not", async () => {
        expect.assertions(1);

        const rule = defineStorageRule<TestContext>({ bucket: "avatars", on: "read", prefix: "users/1", when: () => true });

        const fake = createFakeStorage();
        const handler = lunora.action.use(rulesForTest<TestContext>([rule])).action(async ({ ctx }) => ctx.storage.getUrl("users/1/avatar.png"));

        await expect(handler.handler(makeContext(fake, "u1"), {})).resolves.toBe("https://cdn.example/users/1/avatar.png");
    });

    it("applies OR across multiple rules — any allowing rule grants the op", async () => {
        expect.assertions(1);

        const own = defineStorageRule<TestContext>({
            bucket: "avatars",
            on: "read",
            prefix: "user/",
            when: ({ auth, key }) => key.startsWith(`user/${auth.userId ?? ""}/`),
        });
        const shared = defineStorageRule<TestContext>({ bucket: "avatars", on: "read", prefix: "public/", when: () => true });

        const fake = createFakeStorage();
        const handler = lunora.action.use(rulesForTest<TestContext>([own, shared])).action(async ({ ctx }) => ctx.storage.getUrl("public/logo.png"));

        const url = await handler.handler(makeContext(fake, "u1"), {});

        expect(url).toBe("https://cdn.example/public/logo.png");
    });
});

describe("storageRules — write/delete path", () => {
    it("denies a write that no rule allows", async () => {
        expect.assertions(1);

        const rule = defineStorageRule<TestContext>({ bucket: "avatars", on: "write", when: ({ auth, key }) => key.startsWith(`user/${auth.userId ?? ""}/`) });

        const fake = createFakeStorage();
        const handler = lunora.action.use(rulesForTest<TestContext>([rule])).action(async ({ ctx }) => ctx.storage.store("user/u2/x.png", new ArrayBuffer(1)));

        await expect(handler.handler(makeContext(fake, "u1"), {})).rejects.toThrow(/storage write/);
    });

    it("allows a delete the rule grants", async () => {
        expect.assertions(1);

        const rule = defineStorageRule<TestContext>({ bucket: "avatars", on: "delete", when: ({ auth, key }) => key.startsWith(`user/${auth.userId ?? ""}/`) });

        const fake = createFakeStorage();
        const handler = lunora.action.use(rulesForTest<TestContext>([rule])).action(async ({ ctx }) => ctx.storage.delete("user/u1/old.png"));

        await handler.handler(makeContext(fake, "u1"), {});

        expect(fake.calls).toEqual([{ key: "user/u1/old.png", method: "delete" }]);
    });

    it("gates getSignedUrl({ method: 'PUT' }) as a write — a write rule denial blocks it", async () => {
        expect.assertions(2);

        // Only a WRITE rule is declared (the lockdown-uploads case). A PUT signed
        // URL must be checked as `write`, not `read`, or it bypasses the lockdown.
        const rule = defineStorageRule<TestContext>({ bucket: "avatars", on: "write", when: ({ auth, key }) => key.startsWith(`user/${auth.userId ?? ""}/`) });

        const fake = createFakeStorage();
        const handler = lunora.action
            .use(rulesForTest<TestContext>([rule]))
            .action(async ({ ctx }) => ctx.storage.getSignedUrl("user/u2/x.png", { method: "PUT" }));

        await expect(handler.handler(makeContext(fake, "u1"), {})).rejects.toThrow(/storage write/);
        // The underlying signer is never reached.
        expect(fake.calls).toEqual([]);
    });

    it("gates getSignedUrl({ method: 'PUT' }) as a write — broad read rules do not grant it", async () => {
        expect.assertions(2);

        // A broad read rule (reads are world-open) plus a narrow write rule. A PUT
        // signed URL for another tenant's key must be denied by the write rule,
        // not allowed by the permissive read rule.
        const readAll = defineStorageRule<TestContext>({ bucket: "avatars", on: "read", when: () => true });
        const ownWrites = defineStorageRule<TestContext>({
            bucket: "avatars",
            on: "write",
            when: ({ auth, key }) => key.startsWith(`user/${auth.userId ?? ""}/`),
        });

        const fake = createFakeStorage();
        const handler = lunora.action
            .use(rulesForTest<TestContext>([readAll, ownWrites]))
            .action(async ({ ctx }) => ctx.storage.getSignedUrl("user/u2/x.png", { method: "PUT" }));

        await expect(handler.handler(makeContext(fake, "u1"), {})).rejects.toThrow(/storage write/);
        expect(fake.calls).toEqual([]);
    });

    it("signs a GET or PUT method under rules that allow both", async () => {
        expect.assertions(1);

        const rules = [
            defineStorageRule<TestContext>({ bucket: "avatars", on: "read", when: () => true }),
            defineStorageRule<TestContext>({ bucket: "avatars", on: "write", when: () => true }),
        ];
        const fake = createFakeStorage();
        const handler = lunora.action.use(rulesForTest<TestContext>(rules)).action(async ({ ctx }) => {
            await ctx.storage.getSignedUrl("user/u1/a.png", { method: "GET" });
            await ctx.storage.getSignedUrl("user/u1/a.png", { method: "PUT" });
            await ctx.storage.getSignedUrl("user/u1/a.png", {});
        });

        await handler.handler(makeContext(fake, "u1"), {});

        expect(fake.calls.map((call) => call.method)).toStrictEqual(["getSignedUrl:GET", "getSignedUrl:PUT", "getSignedUrl:GET"]);
    });

    it.each([[["PUT"]], ["put"], ["GET\nx"], [7], [null]])("refuses getSignedUrl method %j before signing, whatever the rules allow", async (method) => {
        expect.assertions(2);

        // A non-literal method used to be classified as a read, and the signer
        // stringified it: `["PUT"]` minted an upload URL under a read rule. Every
        // rule here allows, so the refusal can only come from the method itself.
        const rules = [
            defineStorageRule<TestContext>({ bucket: "avatars", on: "read", when: () => true }),
            defineStorageRule<TestContext>({ bucket: "avatars", on: "write", when: () => true }),
        ];
        const fake = createFakeStorage();
        const handler = lunora.action
            .use(rulesForTest<TestContext>(rules))
            .action(async ({ ctx }) => ctx.storage.getSignedUrl("user/u1/a.png", { method: method as never }));

        await expect(handler.handler(makeContext(fake, "u1"), {})).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
        expect(fake.calls).toStrictEqual([]);
    });

    it("still gates getSignedUrl (GET) as a read", async () => {
        expect.assertions(1);

        // A read rule that denies; a GET signed URL is a read capability and must
        // be blocked. (A PUT would be a write — see the tests above.)
        const rule = defineStorageRule<TestContext>({ bucket: "avatars", on: "read", when: () => false });

        const fake = createFakeStorage();
        const handler = lunora.action.use(rulesForTest<TestContext>([rule])).action(async ({ ctx }) => ctx.storage.getSignedUrl("user/u1/a.png"));

        await expect(handler.handler(makeContext(fake, "u1"), {})).rejects.toThrow(/storage read/);
    });
});

/** A bucket-tagged fake storage: `default` + `avatars`, each recording calls, with `bucket(name)` switching. */
interface BucketedFakeStorage {
    calls: { bucket: string; key: string; method: string }[];
    storage: BucketedFakeAccessor;
}

interface BucketedFakeAccessor {
    bucket: (name: string) => BucketedFakeAccessor;
    bucketName: string;
    download: (key: string) => Promise<undefined>;
    store: (key: string, body: unknown) => Promise<{ etag: string; key: string }>;
}

const createBucketedFakeStorage = (): BucketedFakeStorage => {
    const calls: { bucket: string; key: string; method: string }[] = [];

    const make = (bucketName: string): BucketedFakeAccessor => {
        return {
            bucket: (name: string) => make(name),
            bucketName,
            download: async (key: string): Promise<undefined> => {
                calls.push({ bucket: bucketName, key, method: "download" });

                return undefined;
            },
            store: async (key: string): Promise<{ etag: string; key: string }> => {
                calls.push({ bucket: bucketName, key, method: "store" });

                return { etag: "e", key };
            },
        };
    };

    return { calls, storage: make("default") };
};

interface BucketedContext {
    auth: { getIdentity?: () => Promise<Record<string, unknown> | null>; userId: null | string };
    storage: BucketedFakeAccessor;
}

const makeBucketedContext = (fake: BucketedFakeStorage, userId: null | string): BucketedContext => {
    return { auth: { userId }, storage: fake.storage };
};

describe("storageRules — bucket scoping", () => {
    it("enforces a rule only on its own bucket, leaving sibling buckets open", async () => {
        expect.assertions(2);

        // A read rule on `avatars` only. The `default` bucket has no rule → open.
        const rule = defineStorageRule<BucketedContext>({
            bucket: "avatars",
            on: "read",
            when: ({ auth, key }) => key.startsWith(`user/${auth.userId ?? ""}/`),
        });

        const fake = createBucketedFakeStorage();
        const handler = lunora.action.use(rulesForTest<BucketedContext>([rule])).action(async ({ ctx }) => {
            // default bucket is ungoverned → allowed even though the key wouldn't match the avatars rule
            await ctx.storage.download("anything/x.png");
            // avatars bucket is governed → this owner-scoped key is allowed
            await ctx.storage.bucket("avatars").download("user/u1/a.png");
        });

        await handler.handler(makeBucketedContext(fake, "u1"), {});

        expect(fake.calls).toContainEqual({ bucket: "default", key: "anything/x.png", method: "download" });
        expect(fake.calls).toContainEqual({ bucket: "avatars", key: "user/u1/a.png", method: "download" });
    });

    it("denies a read on the targeted bucket when its rule rejects the key", async () => {
        expect.assertions(1);

        const rule = defineStorageRule<BucketedContext>({
            bucket: "avatars",
            on: "read",
            when: ({ auth, key }) => key.startsWith(`user/${auth.userId ?? ""}/`),
        });

        const fake = createBucketedFakeStorage();
        const handler = lunora.action
            .use(rulesForTest<BucketedContext>([rule]))
            .action(async ({ ctx }) => ctx.storage.bucket("avatars").download("user/u2/secret.png"));

        await expect(handler.handler(makeBucketedContext(fake, "u1"), {})).rejects.toThrow(/bucket "avatars"/);
    });
});

/**
 * A backing storage carrying every action-surface member, each recording the
 * call. The privileged R2 escape hatches sit alongside `store` so a test can
 * prove each one is either gated or refused — never passed through.
 */
const makePrivilegedBacking = (calls: string[]) => {
    return {
        bucketName: "avatars",
        createMultipartUpload: async (key: string) => {
            calls.push(`createMultipartUpload:${key}`);

            return { key, uploadId: "u-1" };
        },
        getPresignedUrl: async () => {
            calls.push("getPresignedUrl");

            return "https://r2.example/presigned";
        },
        list: async () => {
            calls.push("list");

            return { objects: [] };
        },
        resumeMultipartUpload: (key: string, uploadId: string) => {
            calls.push(`resumeMultipartUpload:${key}`);

            return { key, uploadId };
        },
        store: async (key: string) => {
            calls.push(`store:${key}`);

            return { etag: "e", key };
        },
        upload: async (key: string) => {
            calls.push(`upload:${key}`);

            return { etag: "e", key };
        },
    };
};

/** Run `body` as a guarded action over `backing`, returning the `ctx.storage` it saw. */
const exposeGuardedStorage = async (rules: ReadonlyArray<StorageRule<TestContext>>, backing: unknown): Promise<Record<string, any>> => {
    let exposed: Record<string, any> = {};
    const handler = lunora.action.use(rulesForTest(rules)).action(async ({ ctx }) => {
        exposed = ctx.storage;
    });

    await handler.handler({ auth: { userId: "u1" }, storage: backing }, {});

    return exposed;
};

describe("storageRules — privileged methods gated or refused", () => {
    it("gates upload and both multipart entry points as `write`", async () => {
        expect.assertions(4);

        const calls: string[] = [];
        // Writes are allowed only under `user/u1/`.
        const rule = defineStorageRule<TestContext>({ bucket: "avatars", on: "write", prefix: "user/u1", when: () => true });
        const storage = await exposeGuardedStorage([rule], makePrivilegedBacking(calls));

        // Called from an async function, as a handler does: the gate's throw surfaces as a rejection.
        await expect((async () => storage.upload("user/u2/a.png", "x"))()).rejects.toThrow(/storage write on "user\/u2\/a.png"/);
        await expect((async () => storage.createMultipartUpload("user/u2/big.bin"))()).rejects.toThrow(/storage write on "user\/u2\/big.bin"/);
        // Synchronous: the gate throws, rather than returning a rejected promise.
        expect(() => storage.resumeMultipartUpload("user/u2/big.bin", "u-1")).toThrow(/storage write on "user\/u2\/big.bin"/);
        expect(calls).toStrictEqual([]);
    });

    it("delegates upload and multipart when a write rule allows the key", async () => {
        expect.assertions(4);

        const calls: string[] = [];
        const rule = defineStorageRule<TestContext>({ bucket: "avatars", on: "write", prefix: "user/u1", when: () => true });
        const storage = await exposeGuardedStorage([rule], makePrivilegedBacking(calls));

        await expect(storage.upload("user/u1/a.png", "x")).resolves.toStrictEqual({ etag: "e", key: "user/u1/a.png" });
        await expect(storage.createMultipartUpload("user/u1/big.bin")).resolves.toStrictEqual({ key: "user/u1/big.bin", uploadId: "u-1" });
        // Stays synchronous through the wrapper: the handle, not a promise.
        expect(storage.resumeMultipartUpload("user/u1/big.bin", "u-1")).toStrictEqual({ key: "user/u1/big.bin", uploadId: "u-1" });
        expect(calls).toStrictEqual(["upload:user/u1/a.png", "createMultipartUpload:user/u1/big.bin", "resumeMultipartUpload:user/u1/big.bin"]);
    });

    it("refuses list and getPresignedUrl with FORBIDDEN instead of dropping them", async () => {
        expect.assertions(4);

        const calls: string[] = [];
        // No rule governs anything they could touch — they are refused regardless.
        const rule = defineStorageRule<TestContext>({ bucket: "avatars", on: "read", when: () => true });
        const storage = await exposeGuardedStorage([rule], makePrivilegedBacking(calls));

        const listing = storage.list("user/") as Promise<unknown>;
        const presigned = storage.getPresignedUrl("user/u1/a.png") as Promise<unknown>;

        await expect(listing).rejects.toBeInstanceOf(LunoraError);
        await expect(listing).rejects.toMatchObject({ code: "FORBIDDEN", message: expect.stringContaining('ctx.db.system.query("_storage")') });
        await expect(presigned).rejects.toMatchObject({
            code: "FORBIDDEN",
            message: expect.stringContaining("getPresignedUrl is not available under storageRules"),
        });
        expect(calls).toStrictEqual([]);
    });

    it("installs no stub for a member the backing storage lacks", async () => {
        expect.assertions(2);

        const storage = await exposeGuardedStorage([], { bucketName: "avatars", download: async () => null });

        expect(storage.list).toBeUndefined();
        expect(storage.getPresignedUrl).toBeUndefined();
    });
});

/**
 * A rule naming a bucket the request's storage cannot address governs nothing.
 * The operation it was written to lock down then falls through the per-op
 * default-deny and is fully open, while the source and the studio's
 * access-rules view both read as if it were enforced. Nothing upstream catches
 * it: `StorageRule.bucket` is `string`, and the generated `StorageBucketName`
 * union is seeded from the rules themselves, so a typo adds itself to the list
 * of "valid" names.
 */
describe("storageRules — unaddressable rule bucket", () => {
    it("throws for a single-bucket app whose rule names a bucket no accessor uses", async () => {
        expect.assertions(2);

        // A `createStorage` single-bucket app, built through the very wrapper
        // every generated `ctx.storage` passes through. `asBucketStorage` gives
        // it a `bucket()` selector that is the IDENTITY — it answers to any name
        // with the same `"default"`-tagged accessor — which is why "the selector
        // threw" and "there is no selector" both fail to detect this shape.
        const calls: { key: string; method: string }[] = [];
        const backing = asBucketStorage({
            download: async (key: string): Promise<undefined> => {
                calls.push({ key, method: "download" });

                return undefined;
            },
            store: async (key: string): Promise<{ etag: string; key: string }> => {
                calls.push({ key, method: "store" });

                return { etag: "e", key };
            },
        }) as { bucketName: string; download: (key: string) => Promise<undefined> };

        // The owner-scoped read rule the author believes gates every download.
        const rule = defineStorageRule<{ auth: { userId: null | string }; storage: typeof backing }>({
            bucket: "uploads",
            on: "read",
            when: ({ auth, key }) => key.startsWith(`${auth.userId ?? ""}/`),
        });

        const handler = lunora.action
            .use(rulesForTest([rule]))
            // u2's object, which the rule was written to deny to u1.
            .action(async ({ ctx }) => (ctx.storage as typeof backing).download("u2/secret.png"));

        await expect(handler.handler({ auth: { userId: "u1" }, storage: backing }, {})).rejects.toThrow(/rule for bucket "uploads" governs nothing/);
        // The load-bearing half: the read never reached the backing storage.
        expect(calls).toStrictEqual([]);
    });

    it("throws for a multi-bucket app whose rule mistypes a registered bucket name", async () => {
        expect.assertions(1);

        // Mirrors `createBucketStorage`: `bucket(name)` throws for a name that
        // was never registered, which is the ground truth the check probes.
        const registered = new Set(["avatars", "default"]);
        const make = (bucketName: string): Record<string, unknown> => {
            return {
                bucket: (name: string): Record<string, unknown> => {
                    if (!registered.has(name)) {
                        throw new LunoraError("INTERNAL", `no bucket registered for "${name}"`);
                    }

                    return make(name);
                },
                bucketName,
                download: async (): Promise<undefined> => undefined,
            };
        };

        const rule = defineStorageRule({ bucket: "avatar", on: "read", when: () => false });
        const storage = make("default");
        const handler = lunora.action.use(rulesForTest([rule])).action(async () => undefined);

        await expect(handler.handler({ auth: { userId: "u1" }, storage }, {})).rejects.toThrow(/rule for bucket "avatar" governs nothing/);
    });

    it("accepts a rule for a bucket reachable only via bucket(name)", async () => {
        expect.assertions(1);

        // The legitimate multi-bucket shape must keep working: `avatars` is not
        // the bare accessor's bucket, but it is addressable.
        const rule = defineStorageRule<BucketedContext>({ bucket: "avatars", on: "read", when: () => true });
        const fake = createBucketedFakeStorage();
        const handler = lunora.action
            .use(rulesForTest<BucketedContext>([rule]))
            .action(async ({ ctx }) => ctx.storage.bucket("avatars").download("user/u1/a.png"));

        await handler.handler(makeBucketedContext(fake, "u1"), {});

        expect(fake.calls).toContainEqual({ bucket: "avatars", key: "user/u1/a.png", method: "download" });
    });
});

describe("storageRules — deleteAfterCommit survives the wrapper and is gated as a delete", () => {
    it("keeps the method the generated ctx installs on every mutation/action", async () => {
        expect.assertions(2);

        // `withDeferredDeletes` installs `deleteAfterCommit` on `ctx.storage` for
        // every dispatch that can host a mutation handler, and the public ctx type
        // promises it. A wrapper that rebuilds `ctx.storage` from an allowlist
        // dropped it, so a guarded mutation threw `TypeError: ... is not a function`.
        const rule = defineStorageRule<TestContext>({ bucket: "avatars", on: "delete", when: ({ key }) => key.startsWith("user/u1/") });

        const fake = createFakeStorage();
        const handler = lunora.action.use(rulesForTest<TestContext>([rule])).action(async ({ ctx }) => {
            ctx.storage.deleteAfterCommit("user/u1/old.png");
        });

        await handler.handler(makeContext(fake, "u1"), {});

        expect(fake.calls).toEqual([{ key: "user/u1/old.png", method: "deleteAfterCommit" }]);
        expect(fake.calls).toHaveLength(1);
    });

    it("denies the ENQUEUE when a delete rule rejects the key", async () => {
        expect.assertions(2);

        // Gated at enqueue time, not at flush: the queued call replays
        // `inner.delete(key)` after the transaction commits, past every wrapper.
        const rule = defineStorageRule<TestContext>({ bucket: "avatars", on: "delete", when: ({ key }) => key.startsWith("user/u1/") });

        const fake = createFakeStorage();
        const handler = lunora.action.use(rulesForTest<TestContext>([rule])).action(async ({ ctx }) => {
            ctx.storage.deleteAfterCommit("user/u2/secret.png");
        });

        await expect(handler.handler(makeContext(fake, "u1"), {})).rejects.toThrow(LunoraError);
        expect(fake.calls).toEqual([]);
    });
});

/**
 * `ctx.db.system.query("_storage")` / `.get("_storage", key)` read the SAME R2
 * adapter `ctx.storage` does. A fake system reader over a fixed object list is
 * enough to pin that the middleware gates it in the same bucket scope.
 */
const SYSTEM_OBJECTS = [
    { key: "user/u1/avatar.png", sha256: "aaa", size: 10 },
    { key: "user/u2/secret.png", sha256: "bbb", size: 20 },
];

const createFakeSystemDatabase = (): Record<string, unknown> => {
    return {
        get: async (table: string, id: string) => SYSTEM_OBJECTS.find((object) => table === "_storage" && object.key === id) ?? null,
        query: (table: string) => {
            return { collect: async () => (table === "_storage" ? SYSTEM_OBJECTS : []) };
        },
    };
};

interface SystemTestContext extends TestContext {
    db: { system: Record<string, unknown> };
}

const makeSystemContext = (fake: FakeStorage, userId: string): SystemTestContext => {
    return { ...makeContext(fake, userId), db: { system: createFakeSystemDatabase() } };
};

describe("storageRules — ctx.db.system is gated against the same rules", () => {
    it("filters the _storage enumeration to the objects a read rule allows", async () => {
        expect.assertions(1);

        // The rule the source and the studio's access-rules view both read as
        // "this caller sees only their own objects". Ungated, `ctx.db.system`
        // handed back key/size/sha256 for every object in the bucket.
        const rule = defineStorageRule<SystemTestContext>({
            bucket: "avatars",
            on: "read",
            prefix: "user/u1/",
            when: () => true,
        });

        const { handler } = lunora.action.use(rulesForTest<SystemTestContext>([rule])).action(async ({ ctx }) => {
            const { system } = (ctx as unknown as SystemTestContext).db;

            return system as { query: (t: string) => { collect: () => Promise<unknown[]> } };
        });

        const reader = (await handler(makeSystemContext(createFakeStorage(), "u1"), {})) as {
            query: (t: string) => { collect: () => Promise<{ key: string }[]> };
        };
        const rows = await reader.query("_storage").collect();

        expect(rows.map((row) => row.key)).toEqual(["user/u1/avatar.png"]);
    });

    it("refuses a by-key _storage get outside the rule's prefix", async () => {
        expect.assertions(1);

        const rule = defineStorageRule<SystemTestContext>({
            bucket: "avatars",
            on: "read",
            prefix: "user/u1/",
            when: () => true,
        });

        const { handler } = lunora.action.use(rulesForTest<SystemTestContext>([rule])).action(async ({ ctx }) => {
            const { system } = (ctx as unknown as SystemTestContext).db;

            return (system as { get: (t: string, id: string) => Promise<unknown> }).get("_storage", "user/u2/secret.png");
        });

        await expect(handler(makeSystemContext(createFakeStorage(), "u1"), {})).rejects.toThrow(LunoraError);
    });

    it.each(["_Storage", "storage", "users"])("refuses system table %j instead of passing it to the reader ungated", async (table) => {
        expect.assertions(2);

        // The fake reader answers every name; only the gate can refuse it. A
        // reader that read an alias as `_storage` would otherwise hand back
        // every object past the prefix rule.
        const rule = defineStorageRule<SystemTestContext>({ bucket: "avatars", on: "read", prefix: "user/u1/", when: () => true });

        const { handler } = lunora.action.use(rulesForTest<SystemTestContext>([rule])).action(async ({ ctx }) => {
            const { system } = (ctx as unknown as SystemTestContext).db;

            return system as { get: (t: string, id: string) => Promise<unknown>; query: (t: string) => { collect: () => Promise<unknown[]> } };
        });

        const reader = await handler(makeSystemContext(createFakeStorage(), "u1"), {});

        expect(() => reader.query(table)).toThrow(expect.objectContaining({ code: "VALIDATION_ERROR" }));
        await expect(reader.get(table, "user/u2/secret.png")).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    });

    it("leaves _scheduled_functions and an ungoverned bucket untouched", async () => {
        expect.assertions(1);

        // No `read`/`list` rule for the bucket at all — opt-in, exactly like a
        // table with no RLS policy. The enumeration must not be narrowed.
        const rule = defineStorageRule<SystemTestContext>({ bucket: "avatars", on: "write", when: () => true });

        const { handler } = lunora.action.use(rulesForTest<SystemTestContext>([rule])).action(async ({ ctx }) => {
            const { system } = (ctx as unknown as SystemTestContext).db;

            return (system as { query: (t: string) => { collect: () => Promise<{ key: string }[]> } }).query("_storage").collect();
        });

        const rows = (await handler(makeSystemContext(createFakeStorage(), "u1"), {})) as { key: string }[];

        expect(rows.map((row) => row.key)).toEqual(["user/u1/avatar.png", "user/u2/secret.png"]);
    });
});
