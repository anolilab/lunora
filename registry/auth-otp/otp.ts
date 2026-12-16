/**
 * Passwordless email OTP sign-in / verification — added by
 * `lunora registry add auth-otp`.
 *
 * This file is YOURS: it's copied into your project so you own and edit it.
 * It wires better-auth's `emailOTP` plugin (re-exported by
 * `@lunora/auth/plugins`) and delivers the one-time code through `@lunora/mail`.
 * `createMailerFromEnv` picks the transport by environment: in dev every send is
 * captured into the studio's Mail tab; in production it delivers via the
 * `SEND_EMAIL` binding (run `lunora add email`) or `RESEND_API_KEY`. `MAIL_FROM`
 * is required and is already set by the base `auth` item.
 *
 * See https://www.better-auth.com/docs/plugins/email-otp for the full config
 * surface (code length, expiry, `sendVerificationOnSignUp`, …).
 *
 * # Wire it into your auth instance
 *
 * Merge this plugin into the `plugins` array in `lunora/auth/index.ts`:
 *
 * ```ts
 * // lunora/auth/index.ts — ADD to what the base `auth` item scaffolded; don't replace it.
 * import { emailOtpPlugin } from "./otp.js";
 *
 * export const buildAuth = (env: AuthEnv): LunoraAuth =>
 *     createAuth({
 *         // ... everything the base item already set (baseURL, database, emailAndPassword,
 *         // emailVerification, secret) stays exactly as it is. In particular keep
 *         // `database: lunoraD1Adapter(env.DB as never)` — passing raw `env.DB` makes
 *         // better-auth resolve its Kysely adapter through a runtime `await import(...)`
 *         // that never settles under the Cloudflare Vite worker runner, hanging every
 *         // auth request in `lunora dev`.
 *         plugins: [uiConfig(), emailOtpPlugin(env)],
 *     });
 * ```
 *
 * # Sign in from the client
 *
 * ```ts
 * await authClient.emailOtp.sendVerificationOtp({ email, type: "sign-in" });
 * await authClient.signIn.emailOtp({ email, otp });
 * ```
 */
import { isDevEnvironment } from "@lunora/auth";
import { emailOTP } from "@lunora/auth/plugins";
import { createAuthEmails, createMailerFromEnv, negotiateLocale } from "@lunora/mail";
import type { CloudflareBindings } from "#lunora/_generated/server.js";
import { env as workerEnv } from "cloudflare:workers";

/**
 * The Worker's own bindings. `SEND_EMAIL` is read here rather than off a passed `env`, so `lunora deploy` can tell that
 * mail goes through the binding and does not ask for `RESEND_API_KEY`.
 */
const bindings = workerEnv as CloudflareBindings;

/** The env bindings this plugin reads. `MAIL_FROM` is the sender; the rest selects the transport. */
export interface EmailOtpEnv {
    /** Sender address for the OTP email (set by the base `auth` item). */
    MAIL_FROM?: string;
    [key: string]: unknown;
}

/**
 * Deliver an auth email through `@lunora/mail` — the SAME transport selection as
 * the base `auth` item's `sendAuthEmail`, so OTP mail behaves identically to
 * verification/reset mail: captured into the studio Mail tab in dev, delivered
 * via the `SEND_EMAIL` binding (or `RESEND_API_KEY`) in production, and — in
 * development only — logged to the console when `MAIL_FROM` isn't set yet so the
 * dev flow works before `lunora add email`. In production a missing `MAIL_FROM`
 * fails closed: the OTP is a live login credential, so we throw rather than
 * write one-time codes (and recipient addresses) to Worker logs. The
 * `cloudflareSend` callback (it needs `cloudflare:email`) is what lets
 * `createMailerFromEnv` reach the binding in production; it's passed only when a
 * `SEND_EMAIL` binding exists, so a Resend-only deploy still falls back to
 * `RESEND_API_KEY` instead of throwing inside `cloudflareSend`.
 */
const sendPluginEmail = async (env: EmailOtpEnv, message: { html?: string; subject: string; text?: string; to: string }): Promise<void> => {
    const fullEnv = env as unknown as Record<string, unknown>;

    if (typeof fullEnv["MAIL_FROM"] !== "string") {
        if (!isDevEnvironment(fullEnv)) {
            throw new Error(
                "auth: mail is not configured (`MAIL_FROM` unset) — run `lunora add email` before deploying. Refusing to log OTP codes in production.",
            );
        }

        // Dev only — surface the OTP so the flow still works. Run `lunora add email`.
        // eslint-disable-next-line no-console -- dev fallback: surface the OTP when no mailer is set up
        console.log(`[auth] email → ${message.to}: ${message.subject}\n${message.text ?? message.html ?? ""}`);

        return;
    }

    const cloudflareSend = async (from: string, to: string, raw: string): Promise<void> => {
        const { EmailMessage } = await import("cloudflare:email");
        const binding = bindings["SEND_EMAIL"] as { send: (m: InstanceType<typeof EmailMessage>) => Promise<void> };

        await binding.send(new EmailMessage(from, to, raw));
    };

    // Only hand over `cloudflareSend` when the binding exists: `createMailerFromEnv`
    // prefers it over `RESEND_API_KEY` whenever it is supplied, so passing it
    // unconditionally would make a Resend-only deployment (no `SEND_EMAIL`
    // binding) throw inside `cloudflareSend` instead of falling back to Resend.
    await createMailerFromEnv(fullEnv, bindings["SEND_EMAIL"] === undefined ? {} : { cloudflareSend }).send(message);
};

/**
 * The one-time code email, in English and German, picked by the browser's
 * `Accept-Language`. Swap in the `auth-emails` item's `createStyledAuthEmails()`
 * for HTML mail, or pass `localizations` to reword it or add a language.
 */
const { otp: email } = createAuthEmails();

/**
 * Build the email-OTP plugin. The `sendVerificationOTP` callback emails the
 * generated code through `@lunora/mail`; in dev it surfaces in the studio Mail
 * tab.
 */
export const emailOtpPlugin = (env: EmailOtpEnv): ReturnType<typeof emailOTP> =>
    emailOTP({
        sendVerificationOTP: async ({ email: to, otp }: { email: string; otp: string }, ctx?: { headers?: Headers }): Promise<void> => {
            const { html, subject, text } = await email.render({ code: otp }, { locale: negotiateLocale(ctx?.headers?.get("accept-language"), email.locales) });

            await sendPluginEmail(env, { html, subject, text, to });
        },
    });
