import { readFileSync } from "node:fs";

import { KV, providers, RateLimit, state, Website } from "@alchemy.run/cloudflare";
import { AdoptPolicy, RemovalPolicy, Stack, Stage } from "alchemy";
import { Config, Effect } from "effect";
import { parse } from "jsonc-parser";

// Deployed by `.github/workflows/deploy-docs.yml` (stage `prod` on a push to alpha, stage
// `pr-<number>` for a labelled pull request), or by hand with `pnpm run deploy`. Credentials
// come from CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN in the environment, never from
// this file.
//
// State lives in a Durable Object in the Cloudflare account, not on the runner: a CI runner
// starts empty, so local state would orphan every resource and redeploy over them. The store
// is the Worker `lunora-docs-state`; `alchemy state bootstrap` creates it once per account,
// because under CI alchemy refuses to create a missing store itself.
const STATE_STORE = "lunora-docs-state";

// The sign-up limit is defined once, in wrangler.jsonc, so local runs and the deployed
// Worker enforce the same numbers.
interface WranglerRateLimit {
    name: string;
    namespace_id: string;
    simple: { limit: number; period: 10 | 60 };
}

const { ratelimits = [] } = parse(readFileSync(new URL("wrangler.jsonc", import.meta.url), "utf8")) as { ratelimits?: WranglerRateLimit[] };
const limiterConfig = ratelimits.find(({ name }) => name === "WAITLIST_LIMITER");

if (!limiterConfig) {
    throw new Error("wrangler.jsonc must define the WAITLIST_LIMITER rate limit");
}

export default Stack(
    "lunora-docs",
    {
        providers: providers(),
        state: state({ workerName: STATE_STORE }),
    },
    Effect.gen(function* lunoraDocs() {
        const stage = yield* Stage;
        const production = stage === "prod";

        // The waitlist form's Turnstile site key. `vite build` reads it and would otherwise fall
        // back to Cloudflare's always-passing test key, so a deploy without it fails here rather
        // than shipping a form the real secret rejects. Empty counts as missing: GitHub Actions
        // passes an unset secret as "". A destroy loads this file too, which is
        // why preview-docs-cleanup.yml sets the test key.
        yield* Config.NonEmptyString("VITE_TURNSTILE_SITE_KEY").pipe(Effect.orDie);

        // Only prod keeps its namespace: destroying the stage never deletes the stored
        // sign-ups, and a namespace with this title, if one exists, is taken over. Any other
        // stage gets a namespace of its own that goes with it; sharing the prod title would
        // let a preview read the real list and a destroy wipe it.
        const waitlist = yield* KV.Namespace("Waitlist", {
            title: production ? "lunora-docs-waitlist" : `lunora-docs-waitlist-${stage}`,
        }).pipe(RemovalPolicy.retain(production), AdoptPolicy.adopt(production));

        // Attaching the hostname is the DNS cutover from the previous host, so it is opt-in: set
        // the `docs-production` variable DOCS_CUSTOM_DOMAIN to the hostname once the zone is
        // active in this account. Until then the stage answers on workers.dev only. A preview
        // never takes the domain. `www.` 301s to the bare hostname; alchemy attaches it as a
        // custom domain too, so neither hostname may keep a DNS record of its own in the zone.
        const requestedDomain = process.env.DOCS_CUSTOM_DOMAIN?.trim();
        const customDomain = production && requestedDomain ? requestedDomain : undefined;

        // `vite build` with alchemy's Cloudflare plugin injected (vite.config.ts stands its own
        // one down). The package pages, error reference and OG images are generated before the
        // deploy by `pnpm run generate:content`, which the workflow runs. The binding names match
        // src/declarations.d.ts, which __tests__/worker-bindings.test.ts checks.
        const site = yield* Website.Vite("Website", {
            name: production ? "lunora-docs" : `lunora-docs-${stage}`,
            compatibility: { date: "2026-10-01" },
            domain: customDomain ? { name: customDomain, redirects: [`www.${customDomain}`] } : undefined,
            // Hash the generated, gitignored content too: a change under packages/*/docs only
            // reaches the site through it, and an unchanged hash skips the build.
            memo: {
                exclude: ["node_modules/**", "dist/**", ".alchemy/**", ".tanstack/**", ".wrangler/**", ".tmp-external-docs/**"],
                lockfile: true,
            },
            env: {
                TURNSTILE_SECRET_KEY: Config.Redacted("TURNSTILE_SECRET_KEY"),
                WAITLIST: waitlist,
                WAITLIST_LIMITER: RateLimit("WAITLIST_LIMITER", {
                    namespaceId: limiterConfig.namespace_id,
                    simple: limiterConfig.simple,
                }),
            },
        });

        const url = customDomain ? `https://${customDomain}` : site.url;

        return { url };
    }),
);
