/**
 * The proof a reverse-relation hop carries, shared by `@lunora/runtime` (the DO-side signer
 * and the worker-side verifier).
 *
 * A `.global()` parent loading a shard-local child posts the reserved
 * `__lunora_relation__:*` fan-out to the worker's public `/_lunora/rpc`. The child's read
 * policy travels in that body as data and the serving shard applies nothing else, so anyone
 * able to post the envelope could drop or replace the policy. The worker therefore refuses
 * the reserved path unless the request is signed with a key only the app's own shards and
 * worker hold.
 *
 * The key needs no configuration. `LUNORA_SCHEDULER_SECRET` wins when set; otherwise the
 * worker and every shard read one random key minted into a reserved instance of the shard
 * Durable Object (see {@link RELATION_HOP_KEY_ROLE}), which no client can address.
 *
 * The canonical string starts with a tag the scheduler's canonical does not, so a signature
 * minted for one purpose can never verify as the other under the shared key.
 *
 * Deliberately **not** a package: consumers import it by relative path and the bundler
 * inlines it. Keep it zero-dependency (relative imports only).
 */
import { constantTimeEqual } from "./constant-time-equal";
import { signCanonical } from "./hmac-url";

/** Carries `<epoch ms>.<base64url HMAC>`. */
const RELATION_HOP_HEADER = "x-lunora-relation-hop";

/** How far a hop's timestamp may sit from the receiver's clock. */
const RELATION_HOP_TOLERANCE_MS = 5 * 60_000;

const nonBlank = (value: unknown): string | undefined => (typeof value === "string" && value.trim().length > 0 ? value : undefined);

/**
 * The role segment of the reserved shard instance that holds the derived key
 * (`__lunora_do__:relationHop:key`). `LUNORA_ROLE_PREFIX` keeps every client-supplied shard
 * key from naming it, on every entry point.
 */
const RELATION_HOP_KEY_ROLE = "relationHop";

/**
 * The full instance name of the holder: `LUNORA_ROLE_PREFIX` (`@lunora/platform`, which this
 * zero-dependency file cannot import) + role + name. A `ShardDO` answers the key route only
 * when its own id is this.
 */
const RELATION_HOP_KEY_INSTANCE = `__lunora_do__:${RELATION_HOP_KEY_ROLE}:key`;

/** The internal route the holder answers with its key, minting it on first use. */
const RELATION_HOP_KEY_PATH = "/_lunora/relation-hop-key";

/** The key an operator set explicitly: `LUNORA_SCHEDULER_SECRET`. `undefined` means "use the derived one". */
const relationHopSecret = (env: Record<string, unknown> | undefined): string | undefined => nonBlank(env?.["LUNORA_SCHEDULER_SECRET"]);

const relationHopCanonical = (timestamp: number, body: string): string => ["relation-hop-v1", String(timestamp), body].join("\n");

/** The header value authenticating `body` as an in-app relation hop. */
const signRelationHop = async (secret: string, body: string, now: () => number = Date.now): Promise<string> => {
    const timestamp = now();

    return `${String(timestamp)}.${await signCanonical(secret, relationHopCanonical(timestamp, body))}`;
};

/** Whether `header` is a fresh signature by `secret` over exactly `body`. Never throws. */
const verifyRelationHop = async (secret: string | undefined, header: string | null, body: string, now: () => number = Date.now): Promise<boolean> => {
    if (secret === undefined || header === null) {
        return false;
    }

    const dot = header.indexOf(".");
    const stamp = header.slice(0, dot);

    if (dot < 1 || !/^\d+$/u.test(stamp)) {
        return false;
    }

    const timestamp = Number(stamp);

    if (!Number.isSafeInteger(timestamp) || Math.abs(now() - timestamp) > RELATION_HOP_TOLERANCE_MS) {
        return false;
    }

    return constantTimeEqual(await signCanonical(secret, relationHopCanonical(timestamp, body)), header.slice(dot + 1));
};

export { RELATION_HOP_HEADER, RELATION_HOP_KEY_INSTANCE, RELATION_HOP_KEY_PATH, RELATION_HOP_KEY_ROLE, relationHopSecret, signRelationHop, verifyRelationHop };
