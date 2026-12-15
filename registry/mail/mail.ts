/**
 * Mail functions — added by `lunora registry add mail`.
 *
 * This file is YOURS: it's a normal Lunora module, copied into your project so
 * you own and edit it. Re-export these from your `lunora/` entry (or rely on
 * file-based discovery) so codegen picks them up — they surface in the generated
 * `internal` (server-only) namespace as `mail/sendEmail` and `mail/queueEmail`,
 * i.e. `internal.mail.sendEmail` (reachable from server handlers, never the client).
 *
 *   - **sendEmail** (internalAction) — render + deliver an email *now*. Awaits
 *     the transport and returns the message `id`. Use it for low-volume,
 *     latency-tolerant sends (a verification link, a receipt).
 *   - **queueEmail** (internalAction) — hand the send off to a Cloudflare Queue
 *     and return immediately, so the request isn't blocked. Requires a Queue
 *     binding passed as `createMailerFromEnv(env, { queue })` in `mailer()` below
 *     (see the README).
 *
 * **These are `internalAction`s, not public RPC, on purpose.** A general-purpose
 * mailer that lets the caller pick recipients, subject, and body is an open
 * relay if exposed to the client — anyone who can reach your RPC API could send
 * phishing/spam through your verified domain and burn your provider quota. So
 * these are *server-only*: call them from your own `mutation`/`action`
 * handlers (`ctx.runAction(internal.mail.sendEmail, …)` / `ctx.scheduler`) AFTER
 * you've authenticated the caller and decided the recipient — don't forward
 * client-chosen `to`/`from`/`html` straight through. If you genuinely need a
 * client-callable send, write a *purpose-specific* `action` that takes only safe
 * business inputs (e.g. `{ orderId }`), checks `ctx.auth`/RBAC, derives the
 * recipient server-side, and rate-limits it (`@lunora/ratelimit`).
 *
 * **Provider.** The default transport is **Cloudflare Email Workers** — it sends
 * a raw RFC 822 message through your Worker's `send_email` binding. Cloudflare's
 * binding is single-recipient and only delivers to **verified Email Routing
 * destination addresses**, so set up Email Routing (verify a destination, add
 * the `send_email` binding to `wrangler.jsonc`) before relying on it in prod. To
 * use a hosted provider instead, set `RESEND_API_KEY` (Resend) or pass a custom
 * `transport` to `createMailer` — see `@lunora/mail`.
 *
 * **Dev mail catcher.** In local dev there's nothing to deliver to, so the
 * transport selection (`createMailerFromEnv`) swaps in `@lunora/mail`'s capture
 * transport: every send is intercepted and persisted to the studio's Mail inbox
 * instead of going out — including `@lunora/auth`'s verification /
 * forgot-password mail. Capture is on in a dev environment (`lunora dev` sets
 * `WORKER_ENV=development`) or when `LUNORA_MAIL_CAPTURE` is set; production
 * always delivers (and fails loudly if `SEND_EMAIL` is missing rather than
 * silently capturing).
 *
 * **Localized templates.** Instead of `subject`/`html`/`text`, pass `template`
 * (a name from {@link templates} plus its variables) and a `locale`: the mail is
 * rendered in that language, falling back `de-AT` → `de` → the template's
 * default. The auth emails ship in English and German; add your own with
 * `defineEmailTemplate` from `@lunora/mail`.
 *
 * Config is read from `cloudflare:workers`' `env` — the one canonical source
 * every Lunora registry item uses for bindings, vars, and secrets.
 */
import { createAuthEmails, createMailerFromEnv } from "@lunora/mail";
import type { Mailer, PreparedEmail, SendOptions, TemplateSendOptions } from "@lunora/mail";
import type { Infer } from "@lunora/server";
import { LunoraError } from "@lunora/server";
import { internalAction, v } from "#lunora/_generated/server.js";
import type { CloudflareBindings } from "#lunora/_generated/server.js";
import { env as workerEnv } from "cloudflare:workers";

/**
 * The Worker's bindings, narrowed so they can be looked up by name.
 *
 * `cloudflare:workers` types `env` as `Cloudflare.Env`, which
 * `@cloudflare/workers-types` declares EMPTY until the project runs
 * `wrangler types` — so indexing it, or handing it to `createMailerFromEnv`
 * (whose `MailEnv` is a `Record<string, unknown>`), is a `tsc` error in a fresh
 * scaffold. The generated `CloudflareBindings` is the open index signature both
 * want.
 */
const env = workerEnv as CloudflareBindings;

/**
 * The Cloudflare Email Workers send callback: serialize the RFC 822 message
 * through the `SEND_EMAIL` binding. Kept here (not in `@lunora/mail`) because it
 * needs the `cloudflare:email` runtime module. Ignored in dev (capture instead).
 */
const cloudflareSend = async (from: string, to: string, raw: string): Promise<void> => {
    const { EmailMessage } = await import("cloudflare:email");
    const binding = env["SEND_EMAIL"] as { send: (message: InstanceType<typeof EmailMessage>) => Promise<void> };

    await binding.send(new EmailMessage(from, to, raw));
};

/**
 * Build a mailer from env on each invocation: capture into the studio inbox in
 * dev, deliver via the `SEND_EMAIL` binding (or `RESEND_API_KEY`) in production.
 * The capture-vs-deliver decision + the inbox wiring live in `@lunora/mail`'s
 * `createMailerFromEnv`, so the same logic backs `@lunora/auth`'s email too.
 *
 * Pass a `queue` binding in `createMailerFromEnv`'s options to enable
 * {@link queueEmail}.
 *
 * `cloudflareSend` is passed only when the `SEND_EMAIL` binding exists:
 * `createMailerFromEnv` prefers it whenever it is supplied, so a Resend-only
 * deployment would otherwise fail inside it instead of using `RESEND_API_KEY`.
 */
const mailer = (): Mailer => createMailerFromEnv(env, env["SEND_EMAIL"] === undefined ? {} : { cloudflareSend });

/**
 * The templates `sendEmail` / `queueEmail` can render by name. Add yours here
 * (built with `defineEmailTemplate`) together with a branch in {@link templateArgs},
 * which is what checks a caller's variables.
 */
const templates = createAuthEmails();

/**
 * One branch per template: its name and the variables it renders. Validated
 * like any other arg, so `ctx.runAction(internal.mail.sendEmail, …)` with a
 * misspelled name or a missing variable is a type error.
 */
const templateArgs = v.union(
    v.object({ name: v.literal("magicLink"), vars: v.object({ url: v.string() }) }),
    v.object({
        name: v.literal("organizationInvitation"),
        vars: v.object({ inviterEmail: v.optional(v.string()), organizationName: v.string(), url: v.string() }),
    }),
    v.object({ name: v.literal("otp"), vars: v.object({ code: v.string() }) }),
    v.object({ name: v.literal("resetPassword"), vars: v.object({ url: v.string() }) }),
    v.object({ name: v.literal("verifyEmail"), vars: v.object({ url: v.string() }) }),
);

/**
 * Validator for the email payload. Mirrors `@lunora/mail`'s `SendOptions` minus
 * the React `react` field (React elements aren't JSON-serializable, so they
 * can't cross the RPC boundary as args). To send a React template, render it in
 * a server-side wrapper and pass `html`/`text`, call `mailer.send({ react })`
 * directly from your own action, or add it to {@link templates}.
 *
 * Give either `subject` with `html`/`text`, or `template` (and optionally
 * `locale`) — the template supplies the subject and body, so passing both is refused.
 */
const emailArgs = {
    bcc: v.optional(v.array(v.string())),
    cc: v.optional(v.array(v.string())),
    from: v.optional(v.string()),
    headers: v.optional(v.record(v.string(), v.string())),
    html: v.optional(v.string()),
    /** BCP 47 tag the template renders in, e.g. the recipient's saved preference. Ignored without `template`. */
    locale: v.optional(v.string()),
    replyTo: v.optional(v.string()),
    subject: v.optional(v.string()),
    template: v.optional(templateArgs),
    text: v.optional(v.string()),
    to: v.union(v.string(), v.array(v.string())),
} as const;

type EmailArgs = Infer<ReturnType<typeof v.object<typeof emailArgs>>>;

/** A switch rather than an index, so each branch's variables meet the template that takes them. */
const prepareTemplate = (template: Infer<typeof templateArgs>): PreparedEmail => {
    switch (template.name) {
        case "organizationInvitation": {
            return templates.organizationInvitation.with(template.vars);
        }
        case "otp": {
            return templates.otp.with(template.vars);
        }
        default: {
            return templates[template.name].with(template.vars);
        }
    }
};

/**
 * Project the validated args onto what `@lunora/mail` sends. Optional fields are
 * passed through as-is (`undefined` is meaningful — it means "use the mailer
 * default", e.g. the configured `from`).
 */
const toSendOptions = ({ locale, template, ...args }: EmailArgs): SendOptions | TemplateSendOptions => {
    const addressing = { bcc: args.bcc, cc: args.cc, from: args.from, headers: args.headers, replyTo: args.replyTo, to: args.to };

    if (template !== undefined) {
        // The template renders its own subject and body; dropping the caller's quietly would send the wrong mail.
        if (args.subject !== undefined || args.html !== undefined || args.text !== undefined) {
            throw new LunoraError("BAD_REQUEST", "mail: pass either `subject`/`html`/`text` or a `template`, not both");
        }

        return { ...addressing, locale, template: prepareTemplate(template) };
    }

    if (args.subject === undefined) {
        throw new LunoraError("BAD_REQUEST", "mail: pass either `subject` (with `html` or `text`) or a `template`");
    }

    return { ...addressing, html: args.html, subject: args.subject, text: args.text };
};

/**
 * Render (if needed) and deliver an email synchronously. Returns the message
 * `id` on success; throws a generic `@lunora/mail: send failed` if the transport
 * rejects (the raw provider error is logged server-side only). In dev the send
 * is captured into the studio Mail inbox instead of delivered.
 */
export const sendEmail = internalAction.input(emailArgs).action(async ({ args }): Promise<{ id: string }> => mailer().send(toSendOptions(args)));

/**
 * Enqueue an email onto a Cloudflare Queue and return immediately, so the caller
 * isn't blocked on the provider round-trip. Requires a Queue binding wired into
 * `mailer()` above; until then `@lunora/mail` throws "queue binding is required".
 *
 * Your queue consumer Worker should call `consumeQueuedSend(mailer, message.body)`
 * (from `@lunora/mail`) for each message — see the README.
 */
export const queueEmail = internalAction.input(emailArgs).action(async ({ args }): Promise<{ queued: true }> => mailer().queue(toSendOptions(args)));
