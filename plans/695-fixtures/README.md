# Plan 695 fixtures: c15t 3.3.0 docs client requests

Recorded for WS 0 of [plan 695](../695-c15t-compatible-consent-server.md). `docs-client-3.3.0.json` holds every
`/c15t` request the 3.3.0 React client sent in eleven browser flows, with the bodies the upstream backend returned.
WS B and the contract tests use it as the request contract. The harness that produces it is in
[`tests/consent-c15t-capture/`](../../tests/consent-c15t-capture/README.md).

## Setup

- **Client:** `@c15t/react@3.3.0` with React 18.3.1. The plain page gets `hosted({ backendURL: "/c15t" })` and
  `consentCategories` set to `necessary`, `experience`, `functionality`, `marketing`, `measurement`. It renders
  `ConsentBanner`, `ConsentDialog` and `ConsentDialogLink`. The variant page (`/variant.html?flow=…`) adds the
  app-side call or option a flow needs: `useIdentify()` for identity, `experiment` for the experiment, and
  `IABProvider` with `IABConsentBanner` and `IABConsentDialog` from `@c15t/react/iab` for IAB TCF.
- **Server:** two instances of `@c15t/backend@3.3.0` on `@effect/sql-sqlite-node`, `basePath: "/c15t"`, self-hosted,
  same origin as the page.
    - `default`: `policyRules: [policyRulePresets.europeOptIn()]`. The edge country is GB.
    - `iab`: `policyRules: [policyRulePresets.europeIab()]`, `manifest.iab: { enabled: true, cmpId: 1234 }`,
      `gvl: { vendorIds: [1, 2, 755] }`. The edge country is DE. The backend fetches the Global Vendor List from its
      default endpoint, `https://gvl.inth.app`, so the run needs outbound network.
- **Edge headers:** the browser sends no country, so the stub adds `cf-ipcountry` on the server side, as the
  Cloudflare edge does. The recorded request headers are the client's own, and the edge header is not in them.
- **Browser:** Chromium driven by `playwright-core@1.57.0`. The locale is `en-US` unless a scenario sets
  `de-DE` or `fr-FR`. Playwright's locale also sets the `Accept-Language` header.
- **Identity token:** the stub stands in for the customer's server. It signs an HS256 JWT with jose, using a random
  key per run, with `iss` `c15t`, `aud` `c15t-identity`, `sub` set to the external id and a 10-minute expiry. The
  fixture keeps the token's length and drops its value.
- **IAB CMP id:** `1234` is a test value. It is not registered with IAB Europe, and a deployment uses its own.

The stub serves the backend rather than a mock, so the responses are upstream's. They define the target that
WS B must match. They do not test a Lunora implementation.

## Scenarios

The first four scenarios are the original capture and are unchanged: the decisive fields match the earlier fixture
exchange for exchange.

| Scenario                        | Backend   | Exchanges                                                                                                                                     |
| ------------------------------- | --------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `first-visit-accept-all`        | `default` | `GET /init` (`stored=0`), `POST /subjects` (`consentAction: all`); reload, then `GET /init` (`stored=1`)                                      |
| `first-visit-reject-all`        | `default` | `GET /init`, `POST /subjects` (`consentAction: necessary`)                                                                                    |
| `first-visit-customize-save`    | `default` | `GET /init`, `POST /subjects` (`consentAction: custom`, `uiSource: dialog`, Marketing on)                                                     |
| `returning-withdraw-reject-all` | `default` | accept, then reject from the privacy dialog: two `POST /subjects` rows, the second `consentAction: necessary`                                 |
| `gpc-accept-all`                | `default` | `GET /init`, `POST /subjects` with `gpc: true`. An init script sets `navigator.globalPrivacyControl` to true                                  |
| `locale-de-DE-accept-all`       | `default` | `GET /init` and `POST /subjects` with `de-DE` locale. Init `translations.language` is `de`, body `language` is `de`                           |
| `locale-fr-FR-accept-all`       | `default` | Same with `fr-FR`. Init and body language are `fr`                                                                                            |
| `identity-link-after-accept`    | `default` | `GET /init`, `POST /subjects`, then `PATCH /subjects/:id` with `externalId`, `identityProvider` and `identityToken`, then `GET /subjects/:id` |
| `experiment-wall-accept-all`    | `default` | `GET /init?experiment=banner-shape=wall`, `POST /subjects` with `metadata.experiment`                                                         |
| `storage-accept-reload`         | `default` | `GET /init` (`stored=0`), `POST /subjects`, `GET /init` (`stored=1`). The storage dump is in `browserStorage`                                 |
| `iab-accept-all`                | `iab`     | `GET /init` with `cmpId`, `gvl` and `adTechProviders`; `POST /subjects` with `model: iab` and `tcString`                                      |

`browserStorage` holds the storage dump and the removal probe described below. It is not an exchange, so it sits
beside `exchanges`.

## Routes observed

| Route                                                                       | Count | Response                                                                                                 |
| --------------------------------------------------------------------------- | ----- | -------------------------------------------------------------------------------------------------------- |
| `GET /c15t/init?v=3.3.0&contract=1&journey=…&journeyScope=page&stored=0\|1` | 13    | 200 with the policy resolution and translations. IAB adds `cmpId`, `gvl`, `adTechProviders`              |
| `POST /c15t/subjects?journey=…&journeyScope=page`                           | 12    | 200 with `ok`, `consentId`, `subjectId`, `domainId`, `givenAt`, `appliedPreferences`, `type`, `uiSource` |
| `PATCH /c15t/subjects/:id`                                                  | 1     | 200 with `subject: { id, externalId, identityProvider }`                                                 |
| `GET /c15t/subjects/:id`                                                    | 1     | 200 with `subject`, `consents`, `isValid`, `subjectChoice`, `subjectVendorChoice`                        |

Not requested in any scenario: `GET /subjects?externalId=`, `GET /consents/check`, `GET /status`, `POST /sessions`.
The client sends `PATCH` and the following `GET` only after an app-side `identify()`.

The init response sets no cookie. The client keeps the choice itself, in the browser storage described below.

## POST /subjects body

Every default-backend POST has the same 16 keys: `choice`, `consentAction`, `country`, `domain`, `fingerprint`,
`givenAt`, `gpc`, `language`, `metadata`, `model`, `policyId`, `preferences`, `region`, `subjectId`, `type`,
`uiSource`.

- `subjectId` is generated by the client, as `sub_` plus base58, until the server returns one.
- `consentAction` is one of `all`, `necessary`, `custom`. `uiSource` is `banner` or `dialog`, or `none` for IAB.
- `model` is `opt-in`, `policyId` is `europe_opt_in`, `type` is `cookie_banner`.
- `preferences` maps each category to a boolean and always includes `necessary: true`.
- `choice` is `{ version: 3, categories: { <category>: { value, confirmedAt, basis: { kind: "choice-v1", fingerprint } } } }`.
- `metadata` carries `timeToDecisionMs`, and `metadata.experiment` in the experiment flow.
- `gpc` is the browser's `navigator.globalPrivacyControl`, as a boolean.
- `language` is the two-letter code from the locale: `en`, `de`, `fr`.

No `jurisdiction` or `jurisdictionModel` key was sent in these flows, so the server must not require them.

The IAB POST has 16 keys too, but a different set: `tcString` (90 characters here) replaces `metadata`. Its
`model` is `iab`, `policyId` is `europe_iab`, `uiSource` is `none`, and `consentAction` is `custom`.
`choice.categories` has four entries and no `necessary`, while `preferences` still sets `necessary: true`.

## Flow findings

Each entry says whether the default hosted config sends the flow, and what the app must add when it does not.

**(a) Identity linking: not sent by default; sent after an app-side `identify()`.** The `useIdentify()` hook
calls the kernel's `identify`. The client then sends `PATCH /subjects/:id` with the body
`{ externalId, identityProvider, identityToken }`, and the response carries the link. The client then reads
`GET /subjects/:id`. The token is the signed proof the backend's identity-token contract describes (HS256,
`iss`, `aud`, `sub`). The capture covers `useIdentify()` after an accepted choice. Not covered: the `user` option of
`ConsentProvider`, and `identify()` before any choice. The client source returns early when there is no subject
id, so no `PATCH` is expected there. That is from the source, not a capture.

**(b) IAB TCF: not sent by default; needs `IABProvider` and an `iab` policy.** The default policy here is
`europe_opt_in`, which has no IAB model. The flow needs `@c15t/react/iab`, `@c15t/iab` as a peer, `IABProvider
cmpId`, the backend's `europeIab()` policy, `manifest.iab.enabled`, and a `gvl` block. The init then adds `cmpId`,
`gvl` (filtered to three vendors) and `adTechProviders` (an empty array). The POST shape is listed above. The
`Accept All` button under IAB sent `consentAction: custom` with `experience: false`. This capture does not explain
that choice.

**(c) Experiments: not sent by default; needs the `experiment` option.** `experiment` is set on `ConsentProvider`
options, here through `defineExperiment` with a fixed `arm: "wall"`. The init query gains
`experiment=banner-shape=wall` (encoded as `banner-shape%3Dwall`). The init response does not echo it. The POST
`metadata.experiment` is `{ id: "banner-shape", arm: "wall", assignedBy: "host", acknowledgedDiagnostics: false }`,
and the response echoes it. With no `experiment` option, the param and metadata are absent, as in every other flow.
Not covered: random or weighted assignment and the diagnostics acknowledgement.

**(d) GPC: sent by default as a field; the value follows the browser.** The client always sends `gpc`. It is
`false` in the default flows and `true` when `navigator.globalPrivacyControl` is true. Under `europe_opt_in`,
`privacySignals.gpc.denyCategories` is `[]`, so Accept All still records all five categories. The init response
does not change. A policy that denies categories under GPC was not captured.

**(e) Locales: sent by default.** The browser locale sets `Accept-Language` (`de-DE`, `fr-FR`) and
`navigator.language`. The init response carries the translations bundle with `language` `de` or `fr`, and the POST
body's `language` is `de` or `fr`. The button labels are `Alle akzeptieren` and `Accepter tout`. The policy still
resolves by country (`GB` here), so the locale does not change the policy. Other locales were not captured.

**(f) Browser storage: the key is the consent record, `c15t`.** Measured with the removal probe in `browserStorage`:

- `localStorage` key `c15t`: JSON with `version` (number), `subject` (object with `subjectId`) and `categories`
  (one object per category). Values are not in the fixture.
- Cookie `c15t`: 190 characters, path `/`, `SameSite=Lax`, not `HttpOnly`, not `Secure` on `http://127.0.0.1`. The
  value is the compact envelope from the client's record codec: `v=3`, then `sid`, `b`, and the category codes
  `ex`, `fn`, `me` and `mk`, each a dot-separated tuple. The names were observed; the tuple layout comes from the
  client source.
- `stored=1` is `hasStoredAnswer` evaluated on the kernel snapshot when the journey opens, which reads the stored
  record. Removing either the localStorage item or the cookie alone still gives `stored=1`. Removing both gives `stored=0`. So either store
  is enough, and a reload needs at least one.
- `sessionStorage` was empty after a choice. Neither the journey key `c15t-journey-v1` nor the experiment key
  `c15t-experiment-v1` appeared in local or session storage, including in the experiment flow.

## Findings that change the plan

1. **Categories need the app's list.** Without `consentCategories` the banner shows only "Strictly Necessary",
   and Accept All stores `necessary` alone. The client projects the policy `scope` through the app's category
   list. WS I must pass the list in the docs provider.
2. **The body is larger than §3 listed.** The backend must accept `choice` with `basis`, `metadata`, `country`,
   `region`, `gpc`, `language`, `policyId` and `fingerprint`. The contract test must cover all 16 keys, and the IAB
   variant replaces `metadata` with `tcString`.
3. **Withdrawal is a second POST**, with the same `subjectId` and a new `givenAt`. That matches the append-only
   rule in plan §3.
4. **Identity is a second write path.** `PATCH /subjects/:id` takes `identityToken` and returns the linked subject.
   Reads by external id skip a link whose token does not verify, and `requireVerifiedLinks` refuses it at `PATCH`.
   The contract test needs a signed token to cover the linked case.
5. **IAB is a separate contract.** It has its own policy, init fields and POST shape. WS B needs an IAB fixture
   set, not a flag on the default one.
6. **`stored` is computed by the browser.** The client sends `stored` as a query parameter, from the storage it can
   read. The server cannot read browser storage, so it does not read `stored`, and needs no record at init.

## Not captured

- `identify()` before any choice, and the `user` option of `ConsentProvider`.
- Identity tokens that do not verify, and `requireVerifiedLinks`.
- GPC under a policy that denies categories.
- Experiments with random or weighted assignment, and the diagnostics acknowledgement.
- IAB with other vendors, publisher restrictions, the GPP API or a second CMP.
- Locales other than `en-US`, `de-DE` and `fr-FR`.
- Other browsers. The storage findings come from Chromium only.

## Reproducing

The harness is in [`tests/consent-c15t-capture/`](../../tests/consent-c15t-capture/README.md). It has an esbuild
bundle of the pages, a Node server that runs both backends on SQLite and logs every `/c15t` exchange, and a
Playwright script that runs the scenarios above. `extract.mjs` writes this file's JSON. Its `captured` block gives
the versions used.

The identity scenario now waits for the client's subject read before it closes the page, so a fresh run records
that read. This fixture was captured before that change. Regenerate it before relying on the identity read.
