import type { Validator } from "@lunora/values";

import { v } from "./_generated/server";

/*
 * Length-bounded string arguments for the control plane's public procedures. One
 * number feeds the predicate, the message and the JSON Schema, so they cannot
 * disagree. A `boundedString(…)` call never enters the `unbounded_string_arg`
 * advisory, and `.check()` widens the type to `Validator<string>`.
 */

/** A string argument capped at `max` characters, enforced and described consistently. */
export const boundedString = (max: number): Validator<string> =>
    v.string().check((value) => value.length <= max, { message: `must be at most ${String(max)} characters`, schema: { maxLength: max } });

/**
 * The semantic size classes the arguments actually fall into. Named rather than
 * inlined so a reader sees *why* a bound is what it is, and so widening a class
 * (say, longer deploy keys) is one edit rather than twenty-three.
 */
export const LIMITS = {
    /** Envelope-encrypted admin token (ciphertext is larger than its plaintext). */
    cipher: 4096,
    /** RFC 5321 maximum email path. */
    email: 320,
    /** A git ref. */
    gitRef: 255,
    /** DNS hostname — RFC 1035 maximum FQDN. */
    hostname: 253,
    /** An opaque id or hex digest: W3C trace id, SHA-256, an IV, a semver, a slug. */
    id: 64,
    /** A human-facing name, a Cloudflare script id, an external user/session/price id, or one cron expression. */
    name: 128,
    /** A sealed admin bearer for the tenant admin proxy. */
    sealedToken: 1024,
    /** Envelope-encrypted secret value. */
    secret: 8192,
    /** A provider webhook signature header. */
    signature: 512,
    /** Short enum-shaped value, e.g. a Durable Object jurisdiction. */
    tag: 32,
    /** A bearer token, `owner/repo` path, function path, or free-text search term. */
    token: 256,
    /** A URL (redirect, webhook destination, deployment URL). */
    url: 2048,
    /** A raw provider webhook payload, read before signature verification. */
    webhookBody: 262_144,
} as const;
