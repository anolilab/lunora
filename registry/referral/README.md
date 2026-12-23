# referral

A referral programme for users or organisations: one random code per referrer, one-time attribution at sign-up, the steps after which a referral counts, a reward that runs once, an optional commission ledger, and erasure. It ships tables and functions, no screens. The ledger counts what a referrer has earned; paying it out is up to you.

## Install

```bash
lunora registry add referral
lunora codegen
```

This also installs the `ratelimit` item it requires, and adds:

| File                        | What it is                                                                                               |
| --------------------------- | -------------------------------------------------------------------------------------------------------- |
| `lunora/referral/config.ts` | Your programme: who refers, the steps, the reward. The file to edit                                      |
| `lunora/referral/schema.ts` | The tables, merged into your schema as `referral_codes`, `referral_attributions`, `referral_commissions` |
| `lunora/referral/index.ts`  | The functions                                                                                            |

Every file is yours. Re-adding the item never overwrites one you have edited.

## Configure

Everything is in `lunora/referral/config.ts`. As shipped, a user refers users and the sign-up alone completes a referral.

| Option              | Default     | What it does                                                                       |
| ------------------- | ----------- | ---------------------------------------------------------------------------------- |
| `referrer`          | the user id | The subject the signed-in caller refers as, or `undefined` when they may not refer |
| `steps`             | `[]`        | The steps after which a referral counts. The sign-up itself is not listed          |
| `onCompleted`       | unset       | Runs once per completed referral                                                   |
| `commission`        | unset       | What a referrer earns from a payment; see [Commission](#commission)                |
| `describeReferred`  | unset       | Opt-in label for the referred subject; see [Data protection](#data-protection)     |
| `limits.checkCode`  | 20 a minute | Code lookups per IP address                                                        |
| `limits.createCode` | 10 a minute | Requests for the own code per user                                                 |

```ts
import { internal } from "#lunora/_generated/internal.js";

export const referralConfig: ReferralConfig = {
    limits: { checkCode: 20, createCode: 10 },
    onCompleted: async (ctx, { attributionId, referrerId }) => {
        await ctx.runMutation(internal.credits.grant, { key: attributionId, owner: referrerId });
    },
    referrer: ({ userId }) => userId,
    steps: ["email_verified", "first_purchase"],
};
```

To let organisations refer, return the verified claim the `saas` item declares, and check the role if only some members may:

```ts
referrer: ({ identity }) => (typeof identity?.["activeOrganizationId"] === "string" ? identity["activeOrganizationId"] : undefined),
```

### The reward

`onCompleted` runs inside the transaction that completes the referral, so both happen or neither does. A step that is delivered twice does not run it again.

- Write to your tables through `ctx.runMutation(internal.…)`. On a `.rls("required")` schema `ctx.db` here is limited to this item's tables, and your own mutation carries your own policies.
- Send e-mail or call a provider through `ctx.scheduler.runAfter(0, internal.…)`. The job is sent after the commit and dropped on a rollback. A scheduled job can itself be retried, so give it `attributionId` as its idempotency key. If the scheduler refuses the job for good after the commit, the referral is completed and nothing here sends the job again. For a reward that must arrive, write what is owed to a table of yours in the same hook, and pay from that.
- If it throws, the referral stays pending and the sign-up and steps stay recorded. `markStep` passes the error on, so a webhook that is redelivered tries again. `attribute` logs `referral.complete_failed`, because no sign-up is sent twice. The log line carries the `referredId`, and the call returns `{ attributed: true, completed: false }`: retry with `internal.referral.complete({ referredId })`. With no steps configured nothing else retries it.

## Wire it up

### 1. Keep the code until the sign-up

Put the code in a first-party cookie on the page the link opens. A cookie survives the round trip to an OAuth provider, which a query parameter does not.

```ts
// https://example.com/?ref=<code>
const code = new URLSearchParams(location.search).get("ref");

if (code) {
    document.cookie = `referral_code=${encodeURIComponent(code)}; path=/; max-age=2592000; samesite=lax; secure`;
}
```

`api.referral.checkCode` says whether a code is usable, if the page wants to greet the visitor. It needs a root shard that anonymous callers may enter; if your `authorizeShard` turns them away, skip it. Attribution checks the code again either way.

### 2. Record the sign-up

better-auth runs `databaseHooks.user.create.after` for e-mail and OAuth sign-up alike, with the cookies of the request that created the user. In `lunora/auth/index.ts`:

```ts
import { createShardClient } from "lunorash/runtime";

import { internal } from "../_generated/internal";

// AuthEnv also needs `SHARD: ShardNamespaceLike` (from "lunorash/runtime").
databaseHooks: {
    user: {
        create: {
            after: async (user, context) => {
                const code = context?.getCookie("referral_code");

                if (!code) {
                    return;
                }

                try {
                    await createShardClient(env.SHARD, { shardKey: "__root__" }).call(internal.referral.attribute, {
                        code,
                        referredId: user.id,
                        // An OAuth provider may have verified the address already.
                        // Leave `steps` out if your config does not list "email_verified".
                        steps: user.emailVerified ? ["email_verified"] : [],
                    });
                } catch (error) {
                    console.error("[referral] could not record the referral", error);
                }
            },
        },
    },
},
```

Keep the `try/catch`. An unknown, blocked or own code never throws, but the call itself can fail, and a throw in this hook would fail the sign-up.

**Organisations.** `afterCreateOrganization` gets no request, so pass the code through the organisation's metadata (`authClient.organization.create({ name, slug, metadata: { referralCode } })`):

```ts
afterCreateOrganization: async ({ organization, user }) => {
    const code = (organization.metadata as { referralCode?: unknown } | undefined)?.referralCode;

    if (typeof code === "string") {
        // Same try/catch as above. `selfIds`: nobody refers a new organisation of their own.
        await createShardClient(env.SHARD, { shardKey: "__root__" }).call(internal.referral.attribute, {
            code,
            referredId: organization.id,
            selfIds: [user.id],
        });
    }
},
```

When organisations refer, add the ids of the organisations the creator already belongs to.

### 3. Mark the steps

From trusted code only, whenever you like and as often as it is delivered. A subject nobody referred is ignored, so you need not check first.

```ts
emailVerification: {
    afterEmailVerification: async (user) => {
        // Same try/catch as above.
        await createShardClient(env.SHARD, { shardKey: "__root__" }).call(internal.referral.markStep, { referredId: user.id, step: "email_verified" });
    },
},
```

`attribute` and `markStep` are actions. From a mutation of your own on the root shard, call the two halves instead; they join its transaction: `internal.referral.recordStep` (or `recordAttribution`), then `internal.referral.complete`. One transaction means that an `onCompleted` that throws rolls your mutation back too.

A step has to arrive after the attribution. A step name that `steps` does not list is logged as `referral.unknown_step` and ignored.

## Commission

Optional. Set `commission` in `config.ts`, and each payment of a completed referral is booked for its referrer. Unset, nothing is booked. The rate and how long it is earned are yours; this pays 10 % of what is paid in the 90 days after the first payment:

```ts
commission: ({ amountMinor, firstEarnedAt, paidAt }) => (paidAt < firstEarnedAt + 90 * 24 * 60 * 60 * 1000 ? Math.floor(amountMinor / 10) : 0),
```

Amounts are whole minor units (cents), and the rule must return a whole number from 0 to the payment. Decide whether you pay on net or gross, and pass that amount in both calls below.

Call both functions from your payment webhook, once its signature is verified. A redelivered event books nothing twice.

```ts
const referral = createShardClient(env.SHARD, { shardKey: "__root__" });

// Paid. Mark the step first: a referral that is not completed yet earns nothing.
await referral.call(internal.referral.markStep, { referredId, step: "first_purchase" });
await referral.call(internal.referral.recordPayment, { amountMinor: 1999, currency: "EUR", eventKey: payment.id, referredId });

// Refunded or charged back, in full or in part.
await referral.call(internal.referral.recordRefund, { amountMinor: 500, eventKey: refund.id, paymentKey: payment.id });
```

Each call answers with an `outcome`:

| Outcome            | Meaning                                                                                                          |
| ------------------ | ---------------------------------------------------------------------------------------------------------------- |
| `recorded`         | A row was booked                                                                                                 |
| `duplicate`        | This `eventKey` was booked before                                                                                |
| `not_referred`     | Nobody referred the subject, or the referrer was erased                                                          |
| `not_completed`    | The referral is pending or set aside. The payment is not booked later by itself; call again once it is completed |
| `nothing_earned`   | `commission` is unset or returned 0                                                                              |
| `unknown_payment`  | The refunded payment earned nothing, or its own event has not arrived yet                                        |
| `nothing_reversed` | The payment's commission is already taken back, or the share is less than one unit                               |

If your provider can send a refund before its payment, let the webhook fail on `unknown_payment` for a payment you have not seen, so that it is sent again.

Partial refunds add up: once a payment is refunded in full, all of its commission is taken back, and never more.

`api.referral.earnings({ currency })` is the caller's balance and `api.referral.listCommissions` the rows behind it, one currency at a time. Setting a referral aside stops new commission and leaves what was booked; to take that back, record a refund of the payment.

The ledger has no payouts, thresholds, bank details or tax. Keep payouts in a table of your own: what is still open is the balance less what you have paid.

## Functions

| Function                                  | Kind         | What it does                                                      |
| ----------------------------------------- | ------------ | ----------------------------------------------------------------- |
| `api.referral.createCode`                 | mutation     | The caller's code, made on the first call                         |
| `api.referral.checkCode`                  | mutation     | `{ valid }` for a code, never whose it is                         |
| `api.referral.mine`                       | query (live) | The caller's code and counts, or `null`                           |
| `api.referral.listMine`                   | query (live) | The caller's referrals with progress, for `usePaginatedQuery`     |
| `internal.referral.attribute`             | action       | Record who referred a new subject, once                           |
| `internal.referral.markStep`              | action       | Mark a step as done                                               |
| `internal.referral.complete`              | mutation     | Complete a referral whose steps are done; retries a failed reward |
| `internal.referral.recordAttribution`     | mutation     | `attribute` without completing, for your own mutation             |
| `internal.referral.recordStep`            | mutation     | `markStep` without completing, for your own mutation              |
| `internal.referral.setCodeBlocked`        | mutation     | Block a code or unblock it. Referrals it already has go on        |
| `internal.referral.setAside`, `bringBack` | mutation     | Exclude a referral from counting, and restore it                  |
| `api.referral.earnings`                   | query (live) | The caller's commission balance in one currency                   |
| `api.referral.listCommissions`            | query (live) | The caller's commission rows in one currency                      |
| `internal.referral.recordPayment`         | mutation     | Book the commission of a payment, once                            |
| `internal.referral.recordRefund`          | mutation     | Take back the share a refund took                                 |
| `internal.referral.erase`                 | mutation     | Forget a deleted user or organisation                             |

A referral is `pending`, `completed` or `set_aside`. Setting a completed one aside does not undo your reward, and bringing it back does not repeat it. Bringing one back whose steps were finished meanwhile completes it in the same transaction, so if `onCompleted` throws, it stays set aside.

If you shorten `steps`, a pending referral that now qualifies completes on its next step or on `internal.referral.complete`. Completed ones stay completed.

## Everything runs on the root shard

A code has to be found before the new tenant exists, so the tables cannot live on a tenant's shard. A `.global()` table would lose the single transaction that keeps the reward to once. Clients pass no `shardKey`, Worker code passes `"__root__"`, and a call on any other shard is refused.

The item works on a `.rls("required")` schema: a referrer reads their own rows only, and the internal functions carry a separate grant.

## Erasure

Call `erase` from your own deletion path, for users and for organisations, until it is done:

```ts
const shard = createShardClient(env.SHARD, { shardKey: "__root__" });

while (!(await shard.call(internal.referral.erase, { subjectId: user.id })).done) {
    // 200 referrals per call
}
```

With better-auth that is `user.deleteUser.afterDelete` and `organizationHooks.afterDeleteOrganization`; an admin deleting a user takes another route, so cover it too.

A call that fails here is not repeated by anybody, because the account is already gone. `erase` can be called again at any time with the same id, so keep the id until it answers `done: true`: a row in a table of pending deletions, or a queue message, that a scheduled job works off. Do not erase before the account is deleted; if that deletion then fails, the account has lost its referrals.

The item keeps no list of erased ids, since that would be keeping the ids. A sign-up hook still running while its account is deleted can therefore write a row after `erase` was done. If that matters to you, let the same job also erase the subjects in `referral_attributions` and `referral_codes` that no longer have an account.

- **The subject was referred.** A referral that never completed is deleted. A completed one stays for the referrer's count and loses the subject's id.
- **The subject referred others.** The code stops working at once. Every referral made with it is deleted, then the code itself.

The commission ledger stays. It is bookkeeping, and a refund may still arrive after the account is gone. Its rows keep the referrer's id and the ids of payments and refunds, and never the referred subject's id. Those payments were the referred person's, so the rows can still be traced to them through your payment provider. Bookkeeping duties differ by country, so decide how long you keep the rows and delete them from `referral_commissions` after that. Delete the rows of one `attributionId` together, and only once its earning period is over: `firstEarnedAt` is read from them. The item does not do it for you.

Your reward rows are yours to erase.

## Data protection

This describes what the item does. It is not legal advice.

- **What is stored:** the ids of the referrer and the referred subject, the code, and the times of the sign-up and each step. No name, e-mail address, picture or IP address in the referral tables. The rate limiter keeps the IP address of a code lookup, and the user id of a code request, in its bucket key for as long as the bucket lives. Ids linked to an account are still personal data, so list the programme in your privacy notice and your access export.
- **What the referrer sees:** dates and progress. That can already tell them something about a friend they invited alone, for example that the friend has bought. With `commission` set, the amounts also tell how much that friend spent. `listCommissions` returns the referral each amount belongs to, so together with `describeReferred` it shows spending per person.
- **`describeReferred` shows more.** The referred person did not choose that when they followed a link. Decide on a legal basis, tell them at sign-up, and show as little as possible: a first name or initials, not an e-mail address. The label is read when the list is, and never stored, so erasure covers it.
- **The cookie** is set because somebody followed a referral link. Whether it needs consent depends on where your users are, so check that before you set it.
- **`setAside`'s `reason`** is free text for your own review. Keep personal details out of it.

## Limits of the abuse checks

The item stops a subject from referring itself, a second attribution, and a flood of lookups. It does not notice one person with two accounts, or an account that is deleted and made again. Pick a step that costs something, such as a first purchase, before you give away anything of value, and use `setAside` for the rest.
