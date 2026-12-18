# auth-emails

Styled transactional email templates for the Lunora auth flows — the messages
better-auth actually sends. Copy-in and yours to edit, like every registry item.

They are rendered by the **Worker**, not by any view layer, so the same mail goes
out whether your frontend is React, Vue, Svelte, Solid or Angular. TSX is only
the authoring format: `@react-email/render` turns each one into the HTML + text
pair `@lunora/mail` sends.

```bash
lunora registry add auth-emails
```

This:

1. Adds `@lunora/mail`, `@react-email/render` and `react` to your
   `package.json` (run `pnpm install` afterwards).
2. Copies `lunora/auth/emails.tsx` into your project — this is **yours** to
   edit.

It `requires` the base `auth` item, so `lunora registry add auth-emails` pulls
that in too if you have not added it yet. Without this item the base `auth`
item's plain-text bodies keep working; this is the opt-in that trades a `react`
dependency for styled mail.

## What ships

`createStyledAuthEmails({ product?, localizations? })` returns the auth mails as
localized templates — the same names and variables as `@lunora/mail`'s
plain-text `createAuthEmails()`, which the base `auth` item uses:

| Template                 | Variables                                  | Sent when                                       |
| ------------------------ | ------------------------------------------ | ----------------------------------------------- |
| `verifyEmail`            | `{ url }`                                  | a new sign-up needs its address verified        |
| `resetPassword`          | `{ url }`                                  | someone asked to reset their password           |
| `magicLink`              | `{ url }`                                  | the `auth-magic-link` item sends a sign-in link |
| `otp`                    | `{ code }`                                 | the `auth-otp` item sends a one-time code       |
| `organizationInvitation` | `{ url, organizationName, inviterEmail? }` | a member is invited to an organization          |

The components behind them (`VerifyEmail`, `ResetPasswordEmail`, `MagicLinkEmail`,
`OtpEmail`, `OrganizationInvitationEmail`) and `SecurityNoticeEmail` (`{ heading,
message, url? }`, for after a password / email / 2FA change) are exported too.
Each takes `product` for the masthead (default `"Lunora"`), plus `locale` and a
resolved `localization` table (default English).

## Languages

English and German are built in, the same set `@lunora/auth-ui` ships for its
screens. `render(vars, { locale })` falls back per string `de-AT` → `de` →
English, and sets `<html lang>` to the language it used. `localizations` layers
your tables over the built-in ones — add `fr`, or reword one German string — and
a key a table leaves out falls back the same way.

## Use one

In `lunora/auth/index.ts`, swap the base item's `createAuthEmails()` for this:

```ts
import { createStyledAuthEmails } from "./emails";

const authEmails = createStyledAuthEmails({ product: "Acme" });

sendResetPassword: async ({ url, user }, request) => {
    const { html, subject, text } = await authEmails.resetPassword.render({ url }, { locale: emailLocale(request?.headers, authEmails.resetPassword) });

    await sendAuthEmail(env, { html, subject, text, to: user.email });
},
```

That styles the verification and reset mail. The `auth-magic-link` and `auth-otp`
items build their own template, so make the same swap in `lunora/auth/magic-link.ts`
(`const { magicLink: email } = createStyledAuthEmails({ product: "Acme" })`) and
`lunora/auth/otp.ts` (`const { otp: email } = …`) to style those too.

The swap assumes files scaffolded with localized mail: a `createAuthEmails()`
call, an `emailLocale` helper, and callbacks that forward the rendered
`subject`, `html` and `text`. An older `lunora/auth/index.ts`,
`magic-link.ts` or `otp.ts` sends a fixed subject and a text body instead, and
swapping a factory changes nothing there. Run `lunora registry add` for the
`auth` item (and `auth-magic-link` / `auth-otp` if you use them) first: an
unedited file is upgraded, an edited one gets the new version beside it as `.new`
to merge by hand. A file with no entry in `lunora/.lunora-registry.json` (one you
wrote, or one an older lunora wrote before it recorded files) is skipped without
a `.new`: move it aside, re-add the item, and merge your changes back into the
newly written file. Leave out `--overwrite`: it applies to every file the item
and its required items write, so it would also replace an edited
`lunora/auth/index.ts` without a `.new`.

`render` returns both halves, and `sendAuthEmail` passes both through to
`@lunora/mail` — so the message degrades to the plain-text body in a client that
refuses HTML. The template carries the JSX, so the module that calls it can stay
`.ts`; your `tsconfig.json` still needs `"jsx": "react-jsx"` for `emails.tsx`.

## Styling

Inline styles only, and a table-free single-column layout — no `<style>` block,
no flexbox, no grid, no `@media`. That is the subset that renders the same in
Gmail, Outlook and Apple Mail; every serious client strips or ignores the rest.
Restyle freely, but keep the styles inline.

The palette lives in one `COLORS` object at the top of the file, so the six
templates stay a set when you change it.

## What you own

Everything in `lunora/auth/emails.tsx` is copied into your repo — change the
copy, the palette, the masthead, or add a seventh template alongside the six.
`@lunora/mail` provides the renderer and the transport; this item is just the
templates.
