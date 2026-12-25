import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";

import createMailer from "../src/create-mailer";
import { isOutcomeUnknownMailError, isRetryableMailError } from "../src/send-error";

// Drive the Cloudflare transport by faking the underlying @visulima/email
// provider, exactly like resend-transport.test does for Resend.
const sendEmail = vi.fn<(...args: unknown[]) => unknown>();
const initialize = vi.fn<() => Promise<undefined>>(async () => undefined);

vi.mock(import("@visulima/email/providers/cloudflare-email"), () => {
    return {
        cloudflareEmailProvider: () =>
            ({ initialize, sendEmail }) as unknown as ReturnType<typeof import("@visulima/email/providers/cloudflare-email").cloudflareEmailProvider>,
    };
});

describe("cloudflare transport (default provider)", () => {
    let consoleError: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
        sendEmail.mockReset();
        initialize.mockClear();
        consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    });

    afterEach(() => {
        consoleError.mockRestore();
    });

    it("is selected as the default when `cloudflareSend` is supplied", async () => {
        expect.assertions(2);

        sendEmail.mockResolvedValue({ data: { messageId: "cf-1" }, success: true });
        const cloudflareSend = vi.fn<(from: string, to: string, raw: string) => Promise<void>>(async () => undefined);

        const mailer = createMailer({ cloudflareSend, from: "noreply@x.test" });
        const result = await mailer.send({ subject: "Welcome", text: "hi", to: "user@x.test" });

        expect(result).toStrictEqual({ id: "cf-1" });
        expect(sendEmail).toHaveBeenCalledTimes(1);
    });

    it("delivers to a single recipient (binding is single-recipient)", async () => {
        expect.assertions(1);

        sendEmail.mockResolvedValue({ data: { messageId: "cf-2" }, success: true });
        const mailer = createMailer({ cloudflareSend: async () => undefined, from: "noreply@x.test" });

        await mailer.send({ subject: "Hi", text: "x", to: "only@x.test" });

        const [options] = sendEmail.mock.calls[0] as [{ to: { email: string } }];

        expect(options.to).toStrictEqual({ email: "only@x.test" });
    });

    it("throws loudly (no silent truncation) when given multiple `to` recipients", async () => {
        expect.assertions(2);

        const mailer = createMailer({ cloudflareSend: async () => undefined, from: "noreply@x.test" });

        await expect(mailer.send({ subject: "Hi", text: "x", to: ["first@x.test", "second@x.test"] })).rejects.toThrow(/single-recipient/);
        expect(sendEmail).not.toHaveBeenCalled();
    });

    it("throws a clear error (not a generic 'send failed') when cc is supplied", async () => {
        expect.assertions(2);

        const mailer = createMailer({ cloudflareSend: async () => undefined, from: "noreply@x.test" });

        await expect(mailer.send({ cc: ["cc@x.test"], subject: "Hi", text: "x", to: "user@x.test" })).rejects.toThrow(/does not support cc\/bcc/);
        expect(sendEmail).not.toHaveBeenCalled();
    });

    it("throws a clear error when bcc is supplied", async () => {
        expect.assertions(2);

        const mailer = createMailer({ cloudflareSend: async () => undefined, from: "noreply@x.test" });

        await expect(mailer.send({ bcc: ["bcc@x.test"], subject: "Hi", text: "x", to: "user@x.test" })).rejects.toThrow(/does not support cc\/bcc/);
        expect(sendEmail).not.toHaveBeenCalled();
    });

    it("does not trip the cc/bcc guard on empty cc/bcc arrays", async () => {
        expect.assertions(3);

        sendEmail.mockResolvedValue({ data: { messageId: "cf-3" }, success: true });
        const mailer = createMailer({ cloudflareSend: async () => undefined, from: "noreply@x.test" });

        // An empty `cc`/`bcc` array means "no recipients" — it must NOT be treated
        // as a cc/bcc send and rejected.
        const result = await mailer.send({ bcc: [], cc: [], subject: "Hi", text: "x", to: "user@x.test" });

        expect(result).toStrictEqual({ id: "cf-3" });

        // The real provider tests cc/bcc for PRESENCE, so an empty list must reach
        // it as `undefined` — an `[]` here is a send the binding never sees. See
        // `cloudflare-binding.test.ts` for the same path against the real provider.
        const [options] = sendEmail.mock.calls[0] as [{ bcc?: unknown; cc?: unknown }];

        expect(options.cc).toBeUndefined();
        expect(options.bcc).toBeUndefined();
    });

    it("throws a generic error and logs the provider detail on failure", async () => {
        expect.assertions(2);

        sendEmail.mockResolvedValue({ error: "binding refused", success: false });
        const mailer = createMailer({ cloudflareSend: async () => undefined, from: "noreply@x.test" });

        await expect(mailer.send({ subject: "Hi", text: "x", to: "user@x.test" })).rejects.toThrow("@lunora/mail: send failed");
        expect(consoleError).toHaveBeenCalledWith(expect.stringContaining("binding refused"));
    });

    it("does not retry a timed-out send even with an idempotency key: the binding has no dedupe to drop the repeat", async () => {
        expect.assertions(4);

        vi.useFakeTimers();
        onTestFinished(() => {
            vi.useRealTimers();
        });

        sendEmail.mockReturnValue(
            new Promise(() => {
                // never settles
            }),
        );

        const hung = createMailer({ cloudflareSend: async () => undefined, from: "noreply@x.test", sendTimeoutMs: 1000 })
            .send({ idempotencyKey: "order-42", subject: "Hi", text: "x", to: "user@x.test" })
            .catch((error: unknown) => error);

        await vi.advanceTimersByTimeAsync(1000);

        const deadline = await hung;

        vi.useRealTimers();

        sendEmail.mockResolvedValue({ error: Object.assign(new Error("Request timed out"), { code: "ETIMEDOUT" }), success: false });

        const timeout = await createMailer({ cloudflareSend: async () => undefined, from: "noreply@x.test" })
            .send({ idempotencyKey: "order-42", subject: "Hi", text: "x", to: "user@x.test" })
            .catch((error: unknown) => error);

        expect(isOutcomeUnknownMailError(deadline)).toBe(true);
        expect(isRetryableMailError(deadline)).toBe(false);
        expect(isOutcomeUnknownMailError(timeout)).toBe(true);
        expect(isRetryableMailError(timeout)).toBe(false);
    });
});
