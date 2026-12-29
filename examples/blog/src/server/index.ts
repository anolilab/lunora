import type { LunoraAuth } from "@lunora/auth";
import { createAuth, handleAuthRequest, lunoraD1Adapter } from "@lunora/auth";
import { createMigrationAuth, ensureMigrated } from "@lunora/auth/migrate";
import type { VectorizeIndexLike } from "@lunora/bindings/vectors";
import { createVectorAdminIntrospector } from "@lunora/bindings/vectors";
import type { DurableObjectNamespaceLike } from "@lunora/scheduler";
import { createScheduler } from "@lunora/scheduler";
import type { R2BucketLike } from "@lunora/storage";
import { createStorage, verifySignedUrl } from "@lunora/storage";
import type { ExecutionContextLike, ShardNamespaceLike } from "lunorash/runtime";
import { createWorker } from "lunorash/runtime";

import { LUNORA_CRONS } from "../../lunora/_generated/crons";
import { createShardDO } from "../../lunora/_generated/shard";
import { LUNORA_VECTOR_INDEXES } from "../../lunora/_generated/vectors";

// A loader, not the document: only Studio's API route reads it, so no ordinary request evaluates it.
const openApiSpec = (): Promise<unknown> => import("../../lunora/_generated/openapi").then((module) => module.openApiSpec);

// Records revoked named admin tokens where a restore of the shard cannot rewind them.
export { AdminRevocationDO } from "../../lunora/_generated/adminRevocations";

interface Env {
    ADMIN_REVOCATIONS: ShardNamespaceLike;
    AUTH_SECRET?: string;
    AUTH_URL?: string;
    DB: unknown;
    FILES: R2BucketLike;
    SCHEDULER: ShardNamespaceLike;
    SHARD: ShardNamespaceLike;
    STORAGE_SECRET?: string;
}

interface ShardEnv {
    FILES?: R2BucketLike;
    // Bound by the `[[vectorize]]` entry in wrangler.jsonc; required because the
    // schema declares the `posts_search` index.
    POSTS_SEARCH: VectorizeIndexLike;
    SCHEDULER?: DurableObjectNamespaceLike;
    STORAGE_SECRET?: string;
}

export { SchedulerDO } from "./scheduler-do";

export const ShardDO = createShardDO({
    scheduler: (env) => {
        const shardEnv = env as unknown as ShardEnv;

        return shardEnv.SCHEDULER ? createScheduler({ namespace: shardEnv.SCHEDULER }) : undefined;
    },
    // `origin` is the origin the current request reached the worker on. Signed
    // URLs bind their host into the HMAC, so signing against it makes the upload
    // URL land back on this worker (see `handleImageUpload`) on any port or host,
    // with no per-environment base URL to configure.
    storage: (env, origin) => {
        const shardEnv = env as unknown as ShardEnv;

        return shardEnv.FILES
            ? createStorage({
                  bucket: shardEnv.FILES,
                  bucketName: "default",
                  publicBaseUrl: origin,
                  signingSecret: shardEnv.STORAGE_SECRET,
              })
            : undefined;
    },
    // Maps the schema's logical index name (`posts_search`) to the Vectorize
    // binding. This is what makes `ctx.vectors` live and auto-syncs writes.
    vectors: (env) => {
        return { posts_search: (env as unknown as ShardEnv).POSTS_SEARCH };
    },
});

/** Ceiling on a featured image. R2 would take more; the demo should not. */
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

/**
 * Accept the direct-to-R2 upload that `posts:requestImageUpload` signs.
 *
 * R2 is not exposed to the internet here, so something has to check the
 * signature: verify host + key + method + expiry, then store the bytes. The
 * body never passes through the RPC layer. The 403 is deliberately opaque, so
 * this is not an oracle for telling an expired URL from a forged one.
 */
const handleImageUpload = async (request: Request, env: Env): Promise<Response | null> => {
    const url = new URL(request.url);

    if (request.method !== "PUT" || !url.pathname.startsWith("/posts/")) {
        return null;
    }

    if (!env.STORAGE_SECRET) {
        return new Response("storage signing is not configured", { status: 500 });
    }

    const verdict = await verifySignedUrl(request.url, env.STORAGE_SECRET);

    if (!verdict.valid || verdict.key === undefined || verdict.method !== "PUT" || verdict.bucketName !== "default") {
        return new Response("forbidden", { status: 403 });
    }

    // Store the content type the SIGNATURE pins (checked against the allowlist
    // when the URL was minted), never the request header — a caller could
    // otherwise upload `text/html` to a URL minted for `image/png`.
    if (verdict.contentType === undefined) {
        return new Response("upload URL carries no content type", { status: 400 });
    }

    const length = Number(request.headers.get("content-length") ?? Number.NaN);

    if (!Number.isFinite(length) || length > MAX_IMAGE_BYTES) {
        return new Response("image too large", { status: 413 });
    }

    await env.FILES.put(verdict.key, request.body, { httpMetadata: { contentType: verdict.contentType } });

    return new Response(null, { status: 200 });
};

let worker: ReturnType<typeof createWorker> | undefined;
let auth: LunoraAuth | undefined;
let authReady: Promise<LunoraAuth> | undefined;

/**
 * Compose the full v0.1 add-on stack: better-auth for email/password sign-in
 * (`@lunora/auth`), sharded function dispatch from `@lunora/runtime`, and
 * D1-backed user storage.
 */
const authOptions = (env: Env): Parameters<typeof createAuth>[0] => {
    if (!env.AUTH_SECRET) {
        throw new Error("AUTH_SECRET is required");
    }

    return {
        baseURL: env.AUTH_URL,
        emailAndPassword: { enabled: true },
        secret: env.AUTH_SECRET,
    };
};

// Runtime auth via the SQL adapter — passing raw D1 makes better-auth resolve
// its Kysely adapter through a runtime `await import(...)` in `auth.$context`
// that hangs under `@cloudflare/vite-plugin`'s worker module runner (`pnpm dev`).
// An explicit adapter skips that import; dev matches a deployed worker.
const buildAuth = (env: Env): LunoraAuth => createAuth({ ...authOptions(env), database: lunoraD1Adapter(env.DB as never) });

// Raw-D1 instance used only to drive `ensureMigrated` (Kysely migrator → tables).
const buildMigrationAuth = (env: Env): LunoraAuth => createMigrationAuth({ ...authOptions(env), database: env.DB as never });

const buildWorker = (env: Env): ReturnType<typeof createWorker> =>
    createWorker({
        // `openApiSpec` (regenerated on every `lunora/` change) backs the
        // studio's always-current API-reference tab.
        openApiSpec,
        // The studio shows a Vectors tab whenever the schema declares an index,
        // and its endpoints answer `VECTORS_NOT_CONFIGURED` without this — the
        // registry is what tells them which indexes exist, since Vectorize
        // cannot enumerate them at runtime. `defineApp()` wires this for you;
        // a hand-built `createWorker` has to pass it, exactly as it passes
        // `vectors` to `createShardDO` above.
        vectorIntrospector: createVectorAdminIntrospector({
            indexes: { posts_search: (env as unknown as ShardEnv).POSTS_SEARCH },
            registry: LUNORA_VECTOR_INDEXES,
        }),
        // The dispatcher map codegen emits from `lunora/crons.ts`. The worker's
        // `scheduled()` entry (re-exported below) looks up the firing trigger
        // here and dispatches each job's internal function into the shard —
        // server-side, so a client can never reach it.
        cronJobs: LUNORA_CRONS,
        resolveIdentity: async (request) => {
            if (!auth) {
                return null;
            }

            const session = await auth.api.getSession({ headers: request.headers });

            return session?.user.id ? { userId: session.user.id } : null;
        },
        adminRevocations: env.ADMIN_REVOCATIONS,
        shardDO: env.SHARD,
    });

export default {
    async fetch(request: Request, env: Env, ctx: ExecutionContextLike): Promise<Response> {
        const upload = await handleImageUpload(request, env);

        if (upload) {
            return upload;
        }

        // Memoize init+migration as a single promise so concurrent cold-start
        // requests await the same initialization instead of racing — without this,
        // a second request could see `auth` truthy while the first request's
        // migration is still in flight.
        authReady ??= (async () => {
            auth = buildAuth(env);
            await ensureMigrated(buildMigrationAuth(env));

            return auth;
        })().catch((error: unknown) => {
            // A memoised rejection would fail every later request in this isolate. Reset on the
            // promise: a synchronous throw above would run before `authReady` is assigned.
            auth = undefined;
            authReady = undefined;

            throw error;
        });
        const readyAuth = await authReady;

        const authResponse = await handleAuthRequest(readyAuth, request);

        if (authResponse) {
            return authResponse;
        }

        worker ??= buildWorker(env);

        return worker.fetch(request, env, ctx);
    },

    /**
     * Cron entry. Cloudflare fires this for each expression in
     * `wrangler.jsonc`'s `triggers.crons` (kept in sync with
     * `LUNORA_CRON_TRIGGERS` by codegen); the worker dispatches the matching
     * jobs. Without this export the triggers fire into nothing.
     */
    async scheduled(controller: Parameters<ReturnType<typeof createWorker>["scheduled"]>[0], env: Env, ctx: ExecutionContextLike): Promise<void> {
        worker ??= buildWorker(env);

        await worker.scheduled(controller, env, ctx);
    },
};
