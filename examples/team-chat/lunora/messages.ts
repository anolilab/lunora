import { LunoraError } from "@lunora/errors";
import { rateLimit } from "lunorash/ratelimit";
import type { PaginationResult } from "lunorash/server";

import type { Doc as Document_, Id } from "./_generated/dataModel";
import type { ActionCtx, MutationCtx } from "./_generated/server";
import { action, mutation, query, v } from "./_generated/server";
import { requireMember } from "./membership";
import { makeRateLimiter } from "./ratelimit/schema";

/**
 * Everyone here is signed in, so limits are keyed by user rather than by IP —
 * one person on a shared network must not be able to exhaust another's budget.
 */
const actionLimiter = (ctx: ActionCtx) => makeRateLimiter(ctx);
const mutationLimiter = (ctx: MutationCtx) => makeRateLimiter(ctx);
const byUser = { key: (ctx: { auth: { userId?: string | null }; ip?: string }): string => ctx.auth.userId ?? ctx.ip ?? "anon" };

const ATTACHMENT_TTL_SECONDS = 3600;

/** The largest page {@link list} serves. A bigger request is refused rather than cut short, because the client sizes its pages from what it asked for. */
const PAGE_LIMIT = 100;

const optionalCursor = v.optional(v.union(v.string(), v.null()));

/** Uploads are limited to formats the chat renders or offers as a download, so nobody can stage active content in the bucket. */
const ALLOWED_ATTACHMENT_TYPES = new Set(["application/pdf", "image/avif", "image/gif", "image/jpeg", "image/png", "image/webp", "text/plain"]);

/**
 * Attachment keys this channel will vouch for.
 *
 * `requestAttachmentUpload` mints exactly this shape, so requiring it in `send`
 * is what stops a caller from attaching a key they did not upload — another
 * channel's file, or somebody else's avatar — and having the server hand out a
 * download URL for it.
 */
const attachmentKeyFor = (channelId: string, userId: string): string => `files/channels/${channelId}/${userId}/`;

/**
 * One page of the channel's messages, newest first. The client reads it through
 * `usePaginatedQuery`: the first page is the live tail of the channel, and each
 * "load older" asks for the page after the last one it holds.
 *
 * The client passes `channelId` as the shard key, so this runs inside that
 * channel's Durable Object against its own SQLite — no fan-out, no cross-shard
 * read. Author display names are deliberately absent: `profiles` is `.global()`
 * and lives in D1, so the client joins them from its own subscription.
 *
 * Attachment *keys* come back, never signed URLs. A signed URL carries an expiry
 * and a fresh HMAC, so it is different on every evaluation — and a live query
 * whose result changes every time it re-runs defeats the shard's push
 * suppression, turning every unrelated write into a full re-send to every
 * subscriber. Everything a query returns must be a function of the data;
 * `attachmentUrl` below mints the URL on demand instead.
 */
export const list = query
    .input({
        channelId: v.string().max(128),
        paginationOpts: v.object({ cursor: optionalCursor, endCursor: optionalCursor, numItems: v.number().int().min(1).max(PAGE_LIMIT) }),
    })
    .query(async ({ args: { channelId, paginationOpts }, ctx }): Promise<PaginationResult<Document_<"messages">>> => {
        if (!ctx.auth.userId) {
            return { continueCursor: null, isDone: true, page: [] };
        }

        await requireMember(ctx, channelId);

        const { cursor, endCursor, numItems } = paginationOpts;

        return ctx.db.messages.findMany({
            cursor,
            endCursor,
            // A loaded page keeps growing as messages arrive until the client splits it. The cap
            // keeps one evaluation bounded meanwhile; a page it cuts short tells the client to split.
            limit: endCursor ? numItems * 4 : numItems,
            orderBy: [{ _creationTime: "desc" }],
            where: { channelId },
        });
    });

/**
 * Full-text search within one channel, through the `search_content` index.
 * Scoped to a channel because the index lives in that channel's shard —
 * searching everywhere would be a fan-out across every channel DO.
 */
export const search = query
    .input({ channelId: v.string().max(128), text: v.string().max(200) })
    .query(async ({ args: { channelId, text }, ctx }): Promise<Document_<"messages">[]> => {
        if (!ctx.auth.userId) {
            return [];
        }

        await requireMember(ctx, channelId);

        if (!text.trim()) {
            return [];
        }

        return ctx.db
            .query("messages")
            .withSearchIndex("search_content", (q) => q.search("content", text.slice(0, 200)).eq("channelId", channelId))
            .take(20);
    });

/**
 * A short-lived download URL for one attachment.
 *
 * An action, not a query: the URL is time-varying, so it must not live in a
 * subscription's result. The client calls this when it renders a message that
 * has an attachment.
 *
 * It takes the MESSAGE id, not the object key, and reads the key off the stored
 * row. The earlier shape took both `channelId` and `key` from `args` and
 * checked that the key started with `files/channels/${channelId}/` — a guard
 * built entirely out of the caller's own input, which any caller satisfies by
 * construction. It reduced to `key.startsWith("files/channels/")` and made the
 * action a signing oracle for every attachment in the bucket, in channels the
 * caller never opened and for uploads that were never sent. A key that comes
 * out of a row the server looked up cannot be chosen by the caller at all, so
 * there is nothing left to validate.
 */
export const attachmentUrl = action
    .use(rateLimit(actionLimiter, "upload", byUser))
    .input({ messageId: v.id("messages") })
    .action(async ({ args: { messageId }, ctx }): Promise<string> => {
        if (!ctx.auth.userId) {
            throw new LunoraError("UNAUTHENTICATED", "sign in to download");
        }

        // The key comes off a row, so no caller can name an object. The
        // membership check runs on the message's own channel before the key is
        // read, so a non-member cannot sign anything in a channel they have not joined.
        const message = await ctx.db.get("messages", messageId);

        if (!message) {
            throw new LunoraError("NOT_FOUND", "no attachment on that message");
        }

        await requireMember(ctx, message.channelId);

        if (!message.attachmentKey) {
            throw new LunoraError("NOT_FOUND", "no attachment on that message");
        }

        ctx.log.info("attachment url requested", { channelId: message.channelId });

        try {
            return await ctx.storage.getSignedUrl(message.attachmentKey, { expiresInSeconds: ATTACHMENT_TTL_SECONDS });
        } catch (error) {
            throw new LunoraError("INTERNAL", "could not sign a download URL: object storage did not answer", { cause: error });
        }
    });

export const send = mutation
    .use(rateLimit(mutationLimiter, "send", byUser))
    .input({
        channelId: v.string().max(128),
        content: v.string().max(4096),
        attachmentKey: v.optional(v.string().max(512)),
        attachmentName: v.optional(v.string().max(256)),
    })
    .mutation(async ({ args: { attachmentKey, attachmentName, channelId, content }, ctx }): Promise<Id<"messages">> => {
        if (!ctx.auth.userId) {
            throw new LunoraError("UNAUTHENTICATED", "sign in to post");
        }

        await requireMember(ctx, channelId);

        if (!content.trim() && !attachmentKey) {
            throw new LunoraError("BAD_REQUEST", "a message needs text or an attachment");
        }

        // The key is a client-supplied object reference, so it is checked rather
        // than trusted: it must be one this caller uploaded to this channel.
        if (attachmentKey !== undefined && !attachmentKey.startsWith(attachmentKeyFor(channelId, ctx.auth.userId))) {
            throw new LunoraError("BAD_REQUEST", "attachment key does not belong to this caller and channel");
        }

        const id = await ctx.db.insert("messages", { attachmentKey, attachmentName, authorId: ctx.auth.userId, channelId, content });

        ctx.log.info("message sent", { attachment: attachmentKey !== undefined, channelId, id });

        return id;
    });

/**
 * Mint a signed PUT URL so the browser streams the file straight into R2 — the
 * Worker never sees the bytes. Write-side storage is an action-only capability;
 * queries and mutations get the read-only surface.
 *
 * The content type is pinned into the signature here, and the `/files/*` route
 * stores *that* value rather than whatever the upload request claims — otherwise
 * this allowlist would only gate the mint, not the object.
 */
export const requestAttachmentUpload = action
    .use(rateLimit(actionLimiter, "upload", byUser))
    .input({ channelId: v.string().max(128), contentType: v.string().max(128) })
    .action(async ({ args: { channelId, contentType }, ctx }): Promise<{ key: string; url: string }> => {
        if (!ctx.auth.userId) {
            throw new LunoraError("UNAUTHENTICATED", "sign in to upload");
        }

        await requireMember(ctx, channelId);

        if (!ALLOWED_ATTACHMENT_TYPES.has(contentType)) {
            throw new LunoraError("BAD_REQUEST", `unsupported attachment type: ${contentType}`);
        }

        // Keyed under `files/` so the worker's signed-asset route matches, and
        // under the uploader's id so nobody can overwrite someone else's object.
        const key = `${attachmentKeyFor(channelId, ctx.auth.userId)}${crypto.randomUUID()}`;

        ctx.log.info("upload url requested", { channelId, contentType });

        try {
            return { key, url: await ctx.storage.generateUploadUrl(key, { contentType, expiresInSeconds: 60 }) };
        } catch (error) {
            throw new LunoraError("INTERNAL", "could not sign an upload URL: object storage did not answer", { cause: error });
        }
    });
