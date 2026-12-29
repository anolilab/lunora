import { LunoraError } from "@lunora/errors";

import { fnv1a64Hex } from "../../../shared/fnv1a";
import { assertHasContent, assertSafeAddresses, assertSafeHeaderValue, assertValidIdempotencyKey } from "./address";
import { isCaptureTransport } from "./capture-transport";
import { createCloudflareTransport } from "./cloudflare-transport";
import { toQueuedPayload } from "./queue";
import renderEmail from "./render";
import createResendTransport from "./resend-transport";
import { MailSendError } from "./send-error";
import type { LunoraMailOptions, Mailer, MailTransport, SendOptions, SendPayload, TemplateSendOptions } from "./types";

const DEFAULT_SEND_TIMEOUT_MS = 60_000;

const TEMPLATE_CONTENT_FIELDS = ["html", "react", "subject", "text"] as const;

/** Copy the caller's recipient lists and headers, so one refilled for the next message while this one renders or waits is not sent. */
const detach = <T extends Pick<SendOptions, "bcc" | "cc" | "headers" | "to">>(input: T): T => {
    return {
        ...input,
        bcc: input.bcc && [...input.bcc],
        cc: input.cc && [...input.cc],
        headers: input.headers && { ...input.headers },
        to: Array.isArray(input.to) ? [...input.to] : input.to,
    };
};

/** Render a template send into a plain one, so every check below sees the subject and body it produced. */
const fromTemplate = async (options: TemplateSendOptions): Promise<SendOptions> => {
    const { locale, template, ...addressing } = options;
    // The types forbid these beside a template, but a spread of an existing send's options or an untyped caller can
    // still carry them, and `react` would fill a body part the template left out.
    const carried: Readonly<Record<string, unknown>> = addressing;

    if (TEMPLATE_CONTENT_FIELDS.some((field) => carried[field] !== undefined)) {
        throw new MailSendError({
            message: "@lunora/mail: a template renders its own subject and body — pass `subject`/`html`/`text`/`react` or `template`, not both",
            retryable: false,
        });
    }

    const rendered = await template.render({ locale });

    // Whatever the transport takes, a template that renders no subject is broken, so refuse it before it is sent or queued.
    if (rendered.subject === "") {
        throw new MailSendError({ message: "@lunora/mail: a message needs a non-empty `subject`", retryable: false });
    }

    return { ...addressing, html: rendered.html, subject: rendered.subject, text: rendered.text };
};

/** `setTimeout`'s largest delay: anything above it fires at once, failing every send as outcome-unknown. */
const MAX_SEND_TIMEOUT_MS = 2_147_483_647;

/**
 * Settle with the transport's answer, or fail as outcome-unknown once the
 * deadline passes — a hung provider call must not hold a queue message until
 * the consumer's wall-clock limit, which redelivers a send that may have gone out.
 * Whether that failure may be retried is decided by `send()`, not here.
 */
const withSendDeadline = async <T>(work: Promise<T>, timeoutMs: number): Promise<T> => {
    let timer: ReturnType<typeof setTimeout> | undefined;

    const deadline = new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
            reject(
                new MailSendError({
                    message: `@lunora/mail: send timed out after ${String(timeoutMs)}ms, so it may have been delivered`,
                    outcomeUnknown: true,
                    retryable: false,
                }),
            );
        }, timeoutMs);
    });

    try {
        return await Promise.race([work, deadline]);
    } finally {
        clearTimeout(timer);
    }
};

/**
 * Pick the default transport when no explicit `transport` is supplied. The
 * preference order encodes "Cloudflare Email Workers is the default provider":
 * `cloudflareSend` selects the Cloudflare Email Workers transport (the
 * scaffolded default; `send_email` binding wired in the project); `apiKey`
 * selects the Resend transport (bring-your-own-provider escape hatch).
 *
 * With none of those, a mailer that has a `queue` is a producer-only one (it
 * enqueues, a consumer delivers): it is still built, and only `send()` rejects.
 * Without a queue either, nothing could ever go out — fail loudly at construction.
 */
const buildDefaultTransport = (options: LunoraMailOptions): MailTransport => {
    if (options.cloudflareSend) {
        return createCloudflareTransport({ from: options.from, send: options.cloudflareSend });
    }

    if (options.apiKey) {
        return createResendTransport(options.apiKey, options.from);
    }

    if (options.queue) {
        return {
            send: () =>
                Promise.reject(
                    new MailSendError({
                        message:
                            "@lunora/mail: no transport configured — this mailer can only queue(); pass `transport`, `cloudflareSend` (a SEND_EMAIL binding) or `apiKey` (Resend) to send()",
                        // A missing binding is a deploy fault, not this message's: a consumer that acked would drop
                        // every queued mail until the fix, so it retries and dead-letters instead.
                        retryable: true,
                    }),
                ),
        };
    }

    throw new LunoraError(
        "INTERNAL",
        "@lunora/mail: a transport is required — pass `transport`, `cloudflareSend` (Cloudflare Email Workers, the default), or `apiKey` (Resend), or a `queue` for a producer-only mailer",
    );
};

/**
 * Create a mailer bound to a transport.
 *
 * SECURITY — recipient policy and HTML content are the caller's responsibility.
 * The mailer fully blocks header/CRLF/comma injection in addresses
 * (`assertSafeAddresses` / `assertSafeHeaderValue`), but it does NOT decide WHO
 * you may send to or WHAT HTML you render.
 *
 * Open relay: derive `to`/`cc`/`bcc` from server-trusted state, never from raw
 * request input, and prefer a fixed/allowlisted `from` — sending to an arbitrary
 * user-supplied address turns your deployment into a spam relay.
 *
 * Template XSS / content injection: treat template HTML like any other HTML sink
 * — never interpolate untrusted data into raw markup (or a
 * `dangerouslySetInnerHTML`-style template) without escaping. The mailer sends
 * whatever HTML you hand it verbatim.
 */
const createMailer = (options: LunoraMailOptions): Mailer => {
    if (!options.from) {
        throw new LunoraError("INTERNAL", "@lunora/mail: `from` is required");
    }

    const sendTimeoutMs = options.sendTimeoutMs ?? DEFAULT_SEND_TIMEOUT_MS;

    if (!Number.isFinite(sendTimeoutMs) || sendTimeoutMs <= 0 || sendTimeoutMs > MAX_SEND_TIMEOUT_MS) {
        throw new LunoraError("INTERNAL", `@lunora/mail: \`sendTimeoutMs\` must be a positive number of milliseconds, at most ${String(MAX_SEND_TIMEOUT_MS)}`);
    }

    const transport = options.transport ?? buildDefaultTransport(options);
    // Both providers refuse an empty subject, and the dev capture stands in for one. A custom transport decides for
    // itself, and a queue-only producer leaves it to the consumer's transport.
    const refusesEmptySubject =
        isCaptureTransport(transport) || (options.transport === undefined && (Boolean(options.cloudflareSend) || Boolean(options.apiKey)));

    const buildPayload = async (options_: SendOptions): Promise<SendPayload> => {
        let { html } = options_;
        let { text } = options_;

        if (options_.react) {
            const rendered = await renderEmail(options_.react);

            html = html ?? rendered.html;
            text = text ?? rendered.text;
        }

        // The subject and any custom headers flow straight into the provider's
        // header block, so they need the same CR/LF rejection the address
        // fields get. Validated here so both send() and queue() are covered.
        assertSafeHeaderValue("subject", options_.subject);

        if (options_.subject === "" && refusesEmptySubject) {
            throw new MailSendError({ message: "@lunora/mail: a message needs a non-empty `subject`", retryable: false });
        }

        // Checked at enqueue too, so a key the provider would refuse never reaches the consumer.
        assertValidIdempotencyKey(options_.idempotencyKey);

        if (options_.headers) {
            for (const [name, value] of Object.entries(options_.headers)) {
                assertSafeHeaderValue(`header name "${name}"`, name);
                assertSafeHeaderValue(`header "${name}" value`, value);
            }
        }

        const from = options_.from ?? options.from;

        // Address normalization/validation lives here (not just in the transports)
        // so every transport — custom adapters and the dev capture transport
        // included — and the queue path get the same length + CR/LF/comma +
        // bracket checks.
        assertSafeAddresses({
            bcc: options_.bcc,
            cc: options_.cc,
            from,
            replyTo: options_.replyTo,
            to: options_.to,
        });

        // Last, after the checks that name a field, and here so `queue()` refuses the message at
        // enqueue instead of the consumer retrying it into the dead-letter queue.
        // On what will be sent: `react` is not content in itself, and `html: ""` beside it is kept over the render.
        assertHasContent({ html, text });

        return {
            // Drop an empty optional recipient list rather than carrying `[]` into
            // the payload: downstream (providers, custom transports, the capture
            // sink) tests these for presence, so an empty list must be spelled the
            // same way an absent field is.
            bcc: options_.bcc?.length ? options_.bcc : undefined,
            cc: options_.cc?.length ? options_.cc : undefined,
            from,
            headers: options_.headers,
            html,
            replyTo: options_.replyTo,
            subject: options_.subject,
            text,
            to: options_.to,
        };
    };

    const send: Mailer["send"] = async (input) => {
        // Copied before the first await, so a caller reusing one options object, or its arrays, gets each call's fields.
        const own = detach(input);
        const plain = own.template === undefined ? own : await fromTemplate(own);
        const payload = await buildPayload(plain);
        const { idempotencyKey } = plain;

        try {
            return await withSendDeadline(transport.send(payload, { idempotencyKey }), sendTimeoutMs);
        } catch (error) {
            if (!(error instanceof MailSendError)) {
                // A custom transport that throws something unclassified is treated as
                // transient. The message is generic so a provider's raw text never
                // reaches the caller; the original error stays on `cause`.
                throw new MailSendError({ cause: error, retryable: true });
            }

            // The one place a send that may have landed is classified, whatever the transport said:
            // only a provider that dedupes on the key it was given drops the repeat, so only then can
            // a redelivery not mail twice.
            const providerDropsRepeat = idempotencyKey !== undefined && transport.dedupesOnIdempotencyKey === true;

            if (error.outcomeUnknown && error.retryable !== providerDropsRepeat) {
                throw new MailSendError({ cause: error.cause, message: error.message, outcomeUnknown: true, retryable: providerDropsRepeat });
            }

            throw error;
        }
    };

    const queue: Mailer["queue"] = async (input) => {
        if (!options.queue) {
            // Dev capture mode has no Queue binding, so a real enqueue is
            // impossible. Rather than throw (which would break any auth/registry
            // flow that uses `queue()` in `lunora dev`), route the send straight
            // through the capture transport so the message still lands in the
            // studio inbox. Production paths always pass a real `queue` binding
            // and never hit this branch, so real-queue behavior is unchanged.
            if (isCaptureTransport(transport)) {
                // Through `send()`, so the capture gets the same deadline and key as a real send, and a template renders once.
                await send(input);

                return { queued: true };
            }

            throw new LunoraError("INTERNAL", "@lunora/mail: `queue` binding is required for mailer.queue()");
        }

        // React elements are NOT structured-cloneable, so the queue body
        // cannot carry the raw `react` field. We render to html/text up
        // front and serialise only the rendered output — the consumer
        // pattern intentionally works on pre-rendered payloads.
        // Rendered only once a binding exists, so a missing one is reported without running the template.
        const own = detach(input);
        const plain = own.template === undefined ? own : await fromTemplate(own);
        const payload = await buildPayload(plain);

        // Mint the idempotency key HERE, at enqueue time — never inside the
        // consumer, where Cloudflare Queues' at-least-once redelivery would mint
        // a fresh key on every retry and defeat dedup entirely. A caller-supplied
        // key wins; otherwise derive one from the rendered payload so a retried
        // request carrying the same message gets the same key.
        const idempotencyKey =
            plain.idempotencyKey ??
            `mail_${fnv1a64Hex(
                JSON.stringify({
                    bcc: payload.bcc,
                    cc: payload.cc,
                    from: payload.from,
                    headers: payload.headers,
                    html: payload.html,
                    replyTo: payload.replyTo,
                    subject: payload.subject,
                    text: payload.text,
                    to: payload.to,
                }),
            )}`;

        await options.queue.send(toQueuedPayload({ ...payload, idempotencyKey }));

        return { queued: true };
    };

    return { queue, send };
};

export default createMailer;
