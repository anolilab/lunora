/**
 * Secret-requirements registry for `.dev.vars` scaffolding, keyed by SECRET SOURCE.
 *
 * Each entry maps a secret source → the secrets it requires at runtime,
 * expressed as `{ key, description, docsUrl }` records. A source is usually a
 * `@lunora/*` import specifier — a package name (`@lunora/mail`) or, when the
 * subpath decides which secrets apply, a subpath (`@lunora/payment/stripe`). A
 * secret need that no import can tell apart is keyed `<package>:<detail>`
 * (`@lunora/notify:webPush`, the channel `defineNotify` configures); `:` keeps
 * it from reading as an import specifier or a Node `#imports` alias.
 * `secretSourcesFromBindings` (in `infer-bindings.ts`) reports the sources a
 * project uses, and the scaffolder in {@link ./scaffold-dev-variables} reads this
 * registry to emit the matching `.dev.vars.example` entries (placeholders +
 * inline doc-pointer comments).
 *
 * ## Adding a new add-on
 *
 * When a new `@lunora/*` package requires runtime secrets, add one entry to
 * {@link PACKAGE_SECRETS_REGISTRY} keyed by the source that reports it (see
 * above). Each `SecretEntry` in the array needs:
 *
 * - `key`         — the env-var name the package reads from `env` (e.g. `RESEND_API_KEY`).
 * - `description` — one line describing the secret and how to obtain it.
 * - `docsUrl`     — a stable URL to the package/provider docs.
 *
 * The registry lives in `@lunora/config` so that add-ons themselves never need
 * to depend on it (no circular coupling). Add-ons document their secrets in
 * their own READMEs; the registry duplicates that knowledge in a machine-readable
 * form that the scaffolder can consume.
 *
 * **Never write a real secret value** in this file — `placeholderValue` entries
 * are the only allowed values (they must pass `isPlaceholderValue` from
 * scaffold-dev-variables).
 */

import { isSecretKeyName } from "../../../shared/secret-key";

/** A single secret variable required by a package. */
interface SecretEntry {
    /** One sentence describing what this secret is and how to obtain it. */
    description: string;

    /**
     * The entry is scaffolded into `.dev.vars`, but a deployed worker never needs it (a development-only provider's
     * signing secret), so a deploy neither requires it on the target nor pushes it there.
     */
    developmentOnly?: true;
    /** URL to the package or provider docs for this secret. */
    docsUrl: string;
    /** The env-var key as it appears in `.dev.vars`, e.g. `AUTH_SECRET`. */
    key: string;

    /**
     * The placeholder value written into `.dev.vars.example`.
     * Must pass `isPlaceholderValue` from scaffold-dev-variables so the
     * scaffolder regenerates it when generating `.dev.vars`. Use angle-bracket
     * conventions or a recognised marker like `replace-with-openssl-rand-hex-32`.
     * Non-secret env-vars (e.g. `AUTH_URL`) may carry a real default value.
     */
    placeholderValue: string;
}

/**
 * Secrets every Lunora project needs regardless of which capability packages are
 * installed — scaffolded into `.dev.vars` always. `LUNORA_ADMIN_TOKEN` is the
 * bearer the local Studio uses to call the worker's admin endpoints (the data
 * browser, schema edits) in dev; the worker reads the SAME `.dev.vars` value via
 * its admin gate, so both agree and the Studio authenticates without a prompt.
 * Without it, every `/_lunora/admin/*` call is `ADMIN_FORBIDDEN` (403).
 */
const CORE_SECRETS: ReadonlyArray<SecretEntry> = [
    {
        description:
            "Bearer token the local Lunora Studio uses to call the worker's admin endpoints (data browser, schema edits) in dev. Generate with: openssl rand -hex 32",
        docsUrl: "https://lunora.sh/docs/packages/studio",
        key: "LUNORA_ADMIN_TOKEN",
        placeholderValue: "replace-with-openssl-rand-hex-32",
    },
];

/** The relay secret's key, and the registry sources that declare it: the host mints it, a client takes the host's value. */
const SHARD_RELAY_SECRET_KEY = "LUNORA_RELAY_SECRET";
/** The value a host's `.dev.vars` carries for the relay key until it is generated. A client's line carries its angle-bracket template instead, so it is never generated. */
const SHARD_RELAY_HOST_PLACEHOLDER = "replace-with-openssl-rand-hex-32";
/** The sources of the sources that host a relay-secured DO: the host mints the relay key, a client takes its value. */
const RELAY_HOST_SOURCES: ReadonlySet<string> = new Set(["@lunora/do:liveStreams", "@lunora/do:shardRegistry", "@lunora/replica:eventLog"]);
const RELAY_CLIENT_SOURCE = "@lunora/replica:eventLogClient";

/**
 * Secret keys Lunora mints locally that no PACKAGE declares, so
 * {@link MINTABLE_SECRET_KEYS} cannot derive them from the map below: they
 * arrive with a copy-in registry item (`lunora registry add storage`) or under a
 * dependency's own env-var name. Keep this list next to the map — a key Lunora
 * scaffolds but never lists here is one nothing will ever fill in.
 */
const EXTRA_MINTABLE_SECRET_KEYS: ReadonlyArray<string> = [
    // better-auth reads its signing secret under its own name in projects that
    // configure it directly rather than through `AUTH_SECRET`.
    "BETTER_AUTH_SECRET",
    // `registry/storage` — the HMAC secret for signed R2 URLs.
    "STORAGE_SIGNING_SECRET",
];

/**
 * The canonical registry of per-package secret requirements.
 *
 * Keys are exact npm package names (e.g. `"@lunora/auth"`). Values are
 * non-empty arrays of {@link SecretEntry} — one entry per required secret key.
 *
 * The scaffolder in `scaffold-dev-variables.ts` calls
 * {@link secretsForPackages} to resolve the applicable entries from this map
 * given the set of detected capability package names.
 */
const PACKAGE_SECRETS_REGISTRY: Readonly<Record<string, ReadonlyArray<SecretEntry>>> = {
    "@lunora/auth": [
        {
            description: "32-byte random secret used to sign sessions and tokens. Generate with: openssl rand -hex 32",
            docsUrl: "https://lunora.sh/docs/packages/auth#secrets",
            key: "AUTH_SECRET",
            placeholderValue: "replace-with-openssl-rand-hex-32",
        },
        {
            description:
                "Public base URL of your worker (used by better-auth for redirects and cookie domain). For local dev this is typically http://localhost:8787",
            docsUrl: "https://lunora.sh/docs/packages/auth#secrets",
            key: "AUTH_URL",
            placeholderValue: "http://localhost:8787",
        },
    ],
    // The calling side of a signed service call. Not mintable: the private key is PKCS#8, not a random hex string,
    // and the callee needs the matching public key, so `lunora services keygen` makes the pair and prints both halves.
    "@lunora/server:serviceIdentity": [
        {
            description:
                "Ed25519 private key (PKCS#8, base64url) this app signs service calls with. Generate a pair with: lunora services keygen. Keep it a secret; give the callee only the public half.",
            docsUrl: "https://lunora.sh/docs/concepts/services#calls-with-an-identity",
            key: "LUNORA_SERVICE_SIGNING_KEY",
            placeholderValue: "<your-service-signing-key>",
        },
        {
            description: "Names the public key a callee should check this app's calls with. Not secret; it appears in the callee's LUNORA_SERVICE_CALLER_KEYS.",
            docsUrl: "https://lunora.sh/docs/concepts/services#calls-with-an-identity",
            key: "LUNORA_SERVICE_KEY_ID",
            placeholderValue: "<your-service-key-id>",
        },
    ],
    // The called side: the public keys of every app listed in `incomingCalls`, as JSON. Public keys, so not a secret.
    "@lunora/runtime:incomingCalls": [
        {
            description:
                'JSON of the public keys of the apps this one accepts calls from: { "<app>": [{ "kid": "…", "key": "<base64url public key>" }] }. `lunora services keygen` prints the line. With none, every service call is refused.',
            docsUrl: "https://lunora.sh/docs/concepts/services#calls-with-an-identity",
            key: "LUNORA_SERVICE_CALLER_KEYS",
            placeholderValue: "<your-service-caller-keys>",
        },
    ],
    // `requestSecretTool` seals the value a human supplies under this key. It is
    // base64 of 32 random bytes, not hex: a hex value is 64 characters that also
    // decode as base64, but to 48 bytes, which the host refuses. The angle-bracket
    // placeholder keeps the key out of MINTABLE_SECRET_KEYS, so nothing generates
    // it and the operator runs the openssl command below.
    "@lunora/agent:requestSecretTool": [
        {
            description:
                "AES-256 key that seals secret values held for one agent step, base64 of 32 bytes. Generate with: openssl rand -base64 32. Rotate by moving the old value to LUNORA_SECRET_VALUE_KEY_PREVIOUS first.",
            docsUrl: "https://lunora.sh/docs/packages/agent#secret-values",
            key: "LUNORA_SECRET_VALUE_KEY",
            placeholderValue: "<your-base64-32-byte-key>",
        },
    ],
    // Keyed `<package>:<detail>` because nothing imports it: `ShardRegistryDO` is bound by
    // wrangler and called from generated code, so `secretSourcesFromBindings` reports it
    // off the registry binding (`hostsShardRegistry`).
    "@lunora/do:shardRegistry": [
        {
            description:
                "Signs every request to ShardRegistryDO, which refuses unsigned ones, and the shard-to-shard control channel. Set the same value on the worker and every Durable Object. Generate with: openssl rand -hex 32",
            docsUrl: "https://lunora.sh/docs/concepts/sharding#the-shard-registry",
            key: SHARD_RELAY_SECRET_KEY,
            placeholderValue: SHARD_RELAY_HOST_PLACEHOLDER,
        },
    ],
    // Keyed `<package>:<detail>` because nothing imports it: a stream is declared with `defineLiveStream`, which
    // `declaresLiveStreams` reads, and `ShardDO` refuses any subscribe the worker did not sign with a key derived from this.
    "@lunora/do:liveStreams": [
        {
            description:
                "Signs every live subscribe the worker forwards to a shard, which refuses unsigned ones. Set the same value on the worker and every Durable Object. Generate with: openssl rand -hex 32",
            docsUrl: "https://lunora.sh/docs/concepts/live-streams",
            key: SHARD_RELAY_SECRET_KEY,
            placeholderValue: SHARD_RELAY_HOST_PLACEHOLDER,
        },
    ],
    // Keyed by the SUBPATH, because that is what `FLAG_PACKAGES` reports for
    // `ctx.r2sql` (the surface is codegen-wired onto ActionCtx; nothing imports
    // the package). Without these three the emitted ctx-builder fell through to
    // `r2sqlStub` and every `ctx.r2sql` call threw on the deployed worker, with
    // nothing in `.dev.vars.example` or the pre-flight to say why.
    "@lunora/bindings/r2sql": [
        {
            description:
                "Cloudflare API token with R2 SQL read access, for `ctx.r2sql`. Create at https://dash.cloudflare.com/profile/api-tokens with the R2 SQL permission.",
            docsUrl: "https://lunora.sh/docs/packages/bindings#r2-sql",
            key: "R2_SQL_TOKEN",
            placeholderValue: "<your-r2-sql-api-token>",
        },
        {
            description: "Cloudflare account id the R2 SQL queries run against. Falls back to CLOUDFLARE_ACCOUNT_ID when unset.",
            docsUrl: "https://lunora.sh/docs/packages/bindings#r2-sql",
            key: "R2_SQL_ACCOUNT_ID",
            placeholderValue: "<your-cloudflare-account-id>",
        },
        {
            description: "Name of the R2 bucket holding the Iceberg tables `ctx.r2sql` queries.",
            docsUrl: "https://lunora.sh/docs/packages/bindings#r2-sql",
            key: "R2_SQL_BUCKET",
            placeholderValue: "<your-r2-sql-bucket>",
        },
    ],
    "@lunora/mail": [
        {
            description: "Resend API key for sending transactional email via @lunora/mail. Obtain at https://resend.com/api-keys",
            docsUrl: "https://lunora.sh/docs/packages/mail#secrets",
            key: "RESEND_API_KEY",
            placeholderValue: "<your-resend-api-key>",
        },
    ],
    // Keyed by the event-log DO an app exports rather than a package import: `EventLogDO` refuses
    // every request without this secret, and `EventLogDOClient` throws at construction without it.
    "@lunora/replica:eventLog": [
        {
            description:
                "Signs every request to EventLogDO, which refuses unsigned ones, and the calls from the worker that reads or appends the log. Set the same value on the worker and every Durable Object. Generate with: openssl rand -hex 32",
            docsUrl: "https://lunora.sh/docs/packages/replica#eventlogdo",
            key: SHARD_RELAY_SECRET_KEY,
            placeholderValue: SHARD_RELAY_HOST_PLACEHOLDER,
        },
    ],
    // A worker that only constructs `EventLogDOClient` takes the value its host minted. Not a relay host source, so it never mints one.
    "@lunora/replica:eventLogClient": [
        {
            description:
                "The LUNORA_RELAY_SECRET of the worker that hosts EventLogDO. EventLogDOClient throws at construction without it, and the log refuses every request signed with another value.",
            docsUrl: "https://lunora.sh/docs/packages/replica#eventlogdo",
            key: SHARD_RELAY_SECRET_KEY,
            placeholderValue: "<your-eventlogdo-host-relay-secret>",
        },
    ],
    // `@lunora/notify` itself needs no secret: each push channel's are keyed by the
    // channel `defineNotify` configures, so a webPush-only app is not told to set
    // FCM_* (#1039) — the same reason the payment adapters are keyed by subpath.
    "@lunora/notify:fcm": [
        {
            description:
                "Google service-account key file for FCM HTTP v1, base64-encoded on one line for .dev.vars (.dev.vars cannot hold its JSON quotes); in production use: wrangler secret put FCM_SERVICE_ACCOUNT < key.json. fcmFromEnv mints access tokens from it and reads the project id from it. Download it from the Firebase console (Project settings → Service accounts).",
            docsUrl: "https://lunora.sh/docs/packages/notify#fcm",
            key: "FCM_SERVICE_ACCOUNT",
            placeholderValue: "<base64-of-your-service-account-key-json>",
        },
    ],
    // An `fcm` channel that passes its own `getAccessToken` needs no key file for its token, but still
    // takes its project from env unless it sets a literal `projectId` too (then no source at all).
    // fcmFromEnv would also read the project from FCM_SERVICE_ACCOUNT; the registry cannot express
    // "either key", so it asks for the dedicated one.
    "@lunora/notify:fcmTokenSource": [
        {
            description:
                "Firebase project id for FCM HTTP v1. Your fcm channel supplies its own getAccessToken, so only the project id comes from env. Find it in the Firebase console (Project settings).",
            docsUrl: "https://lunora.sh/docs/packages/notify#fcm",
            key: "FCM_PROJECT_ID",
            placeholderValue: "<your-firebase-project-id>",
        },
    ],
    "@lunora/notify:webPush": [
        {
            description:
                "Public VAPID key (base64url) for Web Push. Generate a keypair once with: npx web-push generate-vapid-keys — the public key is also shipped to the browser to subscribe.",
            docsUrl: "https://lunora.sh/docs/packages/notify#web-push",
            key: "VAPID_PUBLIC_KEY",
            placeholderValue: "<your-vapid-public-key>",
        },
        {
            description: "Private VAPID key (base64url) for Web Push — the application-server signing key. Generate with: npx web-push generate-vapid-keys",
            docsUrl: "https://lunora.sh/docs/packages/notify#web-push",
            key: "VAPID_PRIVATE_KEY",
            placeholderValue: "<your-vapid-private-key>",
        },
        {
            description: "VAPID `sub` contact — a mailto: or https: URL identifying the application server (e.g. mailto:you@example.com).",
            docsUrl: "https://lunora.sh/docs/packages/notify#web-push",
            key: "VAPID_SUBJECT",
            placeholderValue: "mailto:you@example.com",
        },
    ],
    // `@lunora/payment` itself needs no secret: each provider's pair is keyed by
    // the adapter SUBPATH an app imports, so `.dev.vars.example` lists only the
    // provider in use (#1022), not all five.
    "@lunora/payment/autumn": [
        {
            description: "Autumn secret key (am_sk_…) for the Autumn payment adapter. Obtain at https://app.useautumn.com/dev",
            docsUrl: "https://lunora.sh/docs/packages/payment#autumn",
            key: "AUTUMN_SECRET_KEY",
            placeholderValue: "<your-autumn-secret-key>",
        },
        {
            description: "Autumn webhook signing secret for verifying Standard Webhooks event payloads. Obtain from your Autumn dashboard webhook settings.",
            docsUrl: "https://lunora.sh/docs/packages/payment#autumn",
            key: "AUTUMN_WEBHOOK_SECRET",
            placeholderValue: "<your-autumn-webhook-secret>",
        },
    ],
    "@lunora/payment/creem": [
        {
            description: "Creem API key for the Creem payment adapter. Obtain at https://www.creem.io/dashboard/developers",
            docsUrl: "https://lunora.sh/docs/packages/payment#creem",
            key: "CREEM_API_KEY",
            placeholderValue: "<your-creem-api-key>",
        },
        {
            description: "Creem webhook signing secret for verifying the creem-signature header. Obtain from your Creem dashboard webhook settings.",
            docsUrl: "https://lunora.sh/docs/packages/payment#creem",
            key: "CREEM_WEBHOOK_SECRET",
            placeholderValue: "<your-creem-webhook-secret>",
        },
    ],
    // Development only: the dev provider refuses to build outside `development`, so this secret is
    // never a production one. It signs the simulated webhooks the dev pages deliver.
    "@lunora/payment/dev": [
        {
            description: "Signing secret for the dev payment provider's simulated webhooks, only used in development. Generate with: openssl rand -hex 32",
            developmentOnly: true,
            docsUrl: "https://lunora.sh/docs/packages/payment/dev",
            key: "LUNORA_DEV_PAYMENT_SECRET",
            placeholderValue: "replace-with-openssl-rand-hex-32",
        },
    ],
    "@lunora/payment/dodopayments": [
        {
            description: "Dodo Payments API key (bearer token) for the Dodo Payments adapter. Obtain at https://app.dodopayments.com/developer/api-keys",
            docsUrl: "https://lunora.sh/docs/packages/payment#dodo-payments",
            key: "DODO_PAYMENTS_API_KEY",
            placeholderValue: "<your-dodo-payments-api-key>",
        },
        {
            description:
                "Dodo Payments webhook signing secret (whsec_…) for verifying event payloads. Obtain at https://app.dodopayments.com/developer/webhooks",
            docsUrl: "https://lunora.sh/docs/packages/payment#dodo-payments",
            key: "DODO_PAYMENTS_WEBHOOK_SECRET",
            placeholderValue: "<your-dodo-payments-webhook-secret>",
        },
    ],
    "@lunora/payment/polar": [
        {
            description: "Polar access token for the Polar payment adapter. Obtain at https://polar.sh/settings/tokens",
            docsUrl: "https://lunora.sh/docs/packages/payment/polar",
            key: "POLAR_ACCESS_TOKEN",
            placeholderValue: "<your-polar-access-token>",
        },
        {
            description: "Polar webhook secret for verifying event payloads from Polar. Obtain at https://polar.sh/settings/webhooks",
            docsUrl: "https://lunora.sh/docs/packages/payment/polar",
            key: "POLAR_WEBHOOK_SECRET",
            placeholderValue: "<your-polar-webhook-secret>",
        },
    ],
    "@lunora/payment/stripe": [
        {
            description: "Stripe secret key (sk_test_…). Required when using the Stripe adapter. Obtain at https://dashboard.stripe.com/apikeys",
            docsUrl: "https://lunora.sh/docs/packages/payment/stripe",
            key: "STRIPE_SECRET_KEY",
            placeholderValue: "<your-stripe-secret-key>",
        },
        {
            description: "Stripe webhook signing secret (whsec_…) for verifying event payloads. Obtain at https://dashboard.stripe.com/webhooks",
            docsUrl: "https://lunora.sh/docs/packages/payment/stripe",
            key: "STRIPE_WEBHOOK_SECRET",
            placeholderValue: "<your-stripe-webhook-secret>",
        },
    ],
};

/** Each production `@lunora/payment/<adapter>` and the secret keys it reads. */
const PAYMENT_PROVIDER_SECRETS: ReadonlyArray<{ adapter: string; keys: ReadonlyArray<string> }> = Object.entries(PACKAGE_SECRETS_REGISTRY)
    .filter(([source, entries]) => source.startsWith("@lunora/payment/") && entries.every((entry) => entry.developmentOnly !== true))
    .map(([adapter, entries]) => {
        return { adapter, keys: entries.map((entry) => entry.key) };
    });

/** The providers as a hint names them: `STRIPE_SECRET_KEY + STRIPE_WEBHOOK_SECRET (@lunora/payment/stripe) or …`. */
const describePaymentProviders = (): string => PAYMENT_PROVIDER_SECRETS.map(({ adapter, keys }) => `${keys.join(" + ")} (${adapter})`).join(" or ");

/**
 * Collect all secret entries required by the given set of package names. The
 * order follows the order of `packageNames` (stable, predictable output), and
 * within each package the entries are returned in registry declaration order.
 *
 * Only packages present in {@link PACKAGE_SECRETS_REGISTRY} contribute entries;
 * unknown package names are silently ignored — this makes the call site resilient
 * to future capability flags whose packages have no secrets.
 */

/**
 * Every secret key Lunora can mint a value for locally (a random 32-byte hex,
 * like `openssl rand -hex 32`) — the registry entries whose placeholder is that
 * marker rather than an angle-bracket `<your-…>` one (which means the value comes
 * from a provider's dashboard), plus {@link EXTRA_MINTABLE_SECRET_KEYS}. The relay
 * key is left out: {@link mintableSecretKeysFor} adds it back for every project
 * that does not only construct the client.
 *
 * This set, not a key's NAME, is what makes a value safe to generate. A
 * secret-LOOKING key nothing here declares (`OPENAI_API_KEY`, a project's own
 * `*_CLIENT_SECRET`) is provider-issued as far as Lunora knows: minting for it
 * writes a value the provider rejects at runtime and hides the gap from
 * `lunora doctor`, whose job is to report it as unfilled.
 */
const MINTABLE_SECRET_KEYS: ReadonlySet<string> = new Set([
    ...EXTRA_MINTABLE_SECRET_KEYS,
    ...[...CORE_SECRETS, ...Object.values(PACKAGE_SECRETS_REGISTRY).flat()]
        .filter((entry) => isSecretKeyName(entry.key) && !entry.placeholderValue.startsWith("<") && entry.key !== SHARD_RELAY_SECRET_KEY)
        .map((entry) => entry.key),
]);

/**
 * The keys only a development-only entry declares. A deploy skips them: they stay in `.dev.vars` for local work and are
 * never required on, nor pushed to, a deployed worker. A key that any other entry also declares is not here.
 */
const DEVELOPMENT_ONLY_SECRET_KEYS: ReadonlySet<string> = (() => {
    const entries = [...CORE_SECRETS, ...Object.values(PACKAGE_SECRETS_REGISTRY).flat()];
    const deployed = new Set(entries.filter((entry) => entry.developmentOnly !== true).map((entry) => entry.key));

    return new Set(entries.filter((entry) => entry.developmentOnly === true && !deployed.has(entry.key)).map((entry) => entry.key));
})();

/**
 * A source that renames a registry key: the app reads `package`'s secret `from` under the env name `to` (it passes
 * `secret: env.BETTER_AUTH_SECRET`, not the registry's `AUTH_SECRET`). The package's source stays; this one swaps the name in
 * what {@link secretsForPackages} lists and {@link mintableSecretKeysFor} may mint, so every command that resolves a project's
 * secrets from its sources follows the app's own name with no further change.
 */
const renameSource = (source: string, from: string, to: string): string => `${source}#${from}=${to}`;

const RENAME_SOURCE = /^[^#]+#(?<from>[A-Z0-9_]+)=(?<to>\w+)$/u;

/** The `from` → `to` renames the sources carry. */
const renamesOf = (packageNames: ReadonlyArray<string>): ReadonlyMap<string, string> =>
    new Map(
        packageNames.flatMap((name) => {
            const { from, to } = RENAME_SOURCE.exec(name)?.groups ?? {};

            return from === undefined || to === undefined ? [] : [[from, to] as const];
        }),
    );

/**
 * The keys a project may mint, given its secret sources. The relay key is withheld only from a project that just constructs
 * `EventLogDOClient`: that worker must take its host's value, so a fresh one would only be refused. Every other project mints it,
 * including one with no relay source at all, where a generated value is never read and so does no harm.
 */
const mintableSecretKeysFor = (packageNames: ReadonlyArray<string>): ReadonlySet<string> => {
    const clientOnly = packageNames.includes(RELAY_CLIENT_SOURCE) && !packageNames.some((name) => RELAY_HOST_SOURCES.has(name));
    const keys = new Set(clientOnly ? MINTABLE_SECRET_KEYS : [...MINTABLE_SECRET_KEYS, SHARD_RELAY_SECRET_KEY]);
    // A name an active package declares as provider-issued stays unminted when another key is renamed to it: minting would write
    // random bytes into a value its provider issues.
    const providerIssued = new Set(
        [...CORE_SECRETS, ...packageNames.flatMap((name) => PACKAGE_SECRETS_REGISTRY[name] ?? [])]
            .map((entry) => entry.key)
            .filter((key) => !MINTABLE_SECRET_KEYS.has(key)),
    );

    // A renamed key is minted under its new name, and the old one is no longer the app's to mint.
    for (const [from, to] of renamesOf(packageNames)) {
        if (keys.delete(from) && !providerIssued.has(to)) {
            keys.add(to);
        }
    }

    return keys;
};

const secretsForPackages = (packageNames: ReadonlyArray<string>): SecretEntry[] => {
    const renames = renamesOf(packageNames);
    const result: SecretEntry[] = [];

    for (const name of packageNames) {
        for (const declared of PACKAGE_SECRETS_REGISTRY[name] ?? []) {
            const key = renames.get(declared.key) ?? declared.key;

            // Two sources can declare one key (a host with both the registry and the log): list it once.
            if (!result.some((existing) => existing.key === key)) {
                result.push(key === declared.key ? declared : { ...declared, key });
            }
        }
    }

    return result;
};

export type { SecretEntry };
export {
    CORE_SECRETS,
    describePaymentProviders,
    DEVELOPMENT_ONLY_SECRET_KEYS,
    MINTABLE_SECRET_KEYS,
    mintableSecretKeysFor,
    PACKAGE_SECRETS_REGISTRY,
    PAYMENT_PROVIDER_SECRETS,
    renameSource,
    secretsForPackages,
    SHARD_RELAY_HOST_PLACEHOLDER,
    SHARD_RELAY_SECRET_KEY,
};
