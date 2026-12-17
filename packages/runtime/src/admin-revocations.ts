/**
 * The worker's client for the admin revocation Durable Object: where a named
 * admin token's revocation is recorded so a point-in-time restore of the default
 * shard, which brings the token row back, cannot bring the token back with it.
 *
 * The time a rotation ends a token at is recorded here for the same reason.
 *
 * Both are keyed by the token's name and its `createdAt` (see
 * `AdminRevocationDO`). Calls carry the root admin token, the only credential
 * the store answers.
 */
import { ADMIN_REVOCATION_DO_NAME } from "../../../shared/admin-token";
import { LunoraError } from "./errors";
import type { ShardNamespaceLike } from "./resolve-shard";
import { resolveShard } from "./resolve-shard";

const BASE_URL = "https://admin-revocations.internal";

/** What the store holds about one issuance. */
interface AdminTokenRevocation {
    /** Epoch ms a rotation ends it at, whatever expiry its row carries. */
    expiresAt?: number;
    revoked: boolean;
}

interface AdminRevocations {
    /** Record that this issuance ends no later than `expiresAt`, and answer the time now in force. Resolves only once it is durable; throws when it is not. */
    expire: (name: string, createdAt: number, expiresAt: number) => Promise<number>;
    /** The highest createdAt revoked for `name`, or `undefined` when none is. Throws when the store cannot answer. */
    latestRevoked: (name: string) => Promise<number | undefined>;
    /** What is recorded about this exact issuance (name and createdAt): one direct lookup. Throws when the store cannot answer, so callers fail closed. */
    lookup: (name: string, createdAt: number) => Promise<AdminTokenRevocation>;
    /** Record the revocation. Resolves only once it is durable; throws when it is not. */
    revoke: (name: string, createdAt: number) => Promise<void>;
}

/** The earlier of two expiries, where an absent one never ends the token. */
const earlierExpiry = (left: number | undefined, right: number | undefined): number | undefined =>
    left === undefined || right === undefined ? (left ?? right) : Math.min(left, right);

const garbage = (): LunoraError => new LunoraError("admin revocation store answered garbage", { code: "SHARD_UNAVAILABLE", status: 503 });

const createAdminRevocations = (namespace: ShardNamespaceLike, rootToken: () => string | undefined): AdminRevocations => {
    const send = async (path: string, init: { body?: string; method: "GET" | "POST" }): Promise<Response> => {
        const root = rootToken();

        if (root === undefined) {
            throw new LunoraError("named admin tokens require a configured LUNORA_ADMIN_TOKEN, which signs them", {
                code: "ADMIN_TOKEN_NOT_CONFIGURED",
                status: 400,
            });
        }

        // A stub is resolved per call: workerd refuses I/O on a stub created during another request.
        const response = await resolveShard(namespace, ADMIN_REVOCATION_DO_NAME).fetch(
            new Request(`${BASE_URL}${path}`, {
                ...init,
                headers: { authorization: `Bearer ${root}`, "content-type": "application/json" },
            }),
        );

        if (!response.ok) {
            throw new LunoraError(`admin revocation store answered ${String(response.status)}`, { code: "SHARD_UNAVAILABLE", status: 503 });
        }

        return response;
    };

    return {
        revoke: async (name, createdAt) => {
            await send("/revoke", { body: JSON.stringify({ createdAt, name }), method: "POST" });
        },
        expire: async (name, createdAt, expiresAt) => {
            const response = await send("/expire", { body: JSON.stringify({ createdAt, expiresAt, name }), method: "POST" });
            const body: unknown = await response.json();
            const recorded = (body as null | { expiresAt?: unknown })?.expiresAt;

            if (typeof recorded !== "number") {
                throw garbage();
            }

            return recorded;
        },
        lookup: async (name, createdAt) => {
            const response = await send(`/revoked?name=${encodeURIComponent(name)}&createdAt=${String(createdAt)}`, { method: "GET" });
            const body: unknown = await response.json();
            const { expiresAt, revoked } = (body ?? {}) as { expiresAt?: unknown; revoked?: unknown };

            if (typeof revoked !== "boolean" || (expiresAt !== undefined && typeof expiresAt !== "number")) {
                throw garbage();
            }

            return { expiresAt, revoked };
        },
        latestRevoked: async (name) => {
            const response = await send(`/latest?name=${encodeURIComponent(name)}`, { method: "GET" });
            const body: unknown = await response.json();
            const latest = (body as null | { latest?: unknown })?.latest;

            if (latest === null) {
                return undefined;
            }

            if (typeof latest !== "number") {
                throw garbage();
            }

            return latest;
        },
    };
};

export { createAdminRevocations, earlierExpiry };
export type { AdminRevocations };
