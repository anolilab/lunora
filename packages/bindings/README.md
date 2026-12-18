<!-- START_PACKAGE_OG_IMAGE_PLACEHOLDER -->

<a href="https://www.anolilab.com/open-source" align="center">

  <img src="__assets__/package-og.svg" alt="bindings" />

</a>

<h3 align="center">Lightweight Cloudflare binding helpers for Lunora — ctx.kv, ctx.images, ctx.analytics, ctx.pipelines, ctx.vectors, ctx.r2sql, ctx.artifacts, ctx.aiSearch, ctx.analyticsSql — one install, per-binding subpaths</h3>

<!-- END_PACKAGE_OG_IMAGE_PLACEHOLDER -->

# @lunora/bindings

The lightweight Cloudflare binding helpers for Lunora, in one install with
per-binding subpaths — each is a thin `ctx.*` facade with no third-party dependencies, over its
Cloudflare binding:

| Subpath                          | `ctx.*`            | Cloudflare binding     |
| -------------------------------- | ------------------ | ---------------------- |
| `@lunora/bindings/kv`            | `ctx.kv`           | Workers KV             |
| `@lunora/bindings/images`        | `ctx.images`       | Cloudflare Images      |
| `@lunora/bindings/analytics`     | `ctx.analytics`    | Analytics Engine       |
| `@lunora/bindings/pipelines`     | `ctx.pipelines`    | Pipelines              |
| `@lunora/bindings/vectors`       | `ctx.vectors`      | Vectorize              |
| `@lunora/bindings/r2sql`         | `ctx.r2sql`        | R2 SQL                 |
| `@lunora/bindings/artifacts`     | `ctx.artifacts`    | Artifacts (Git repos)  |
| `@lunora/bindings/ai-search`     | `ctx.aiSearch`     | AI Search (types only) |
| `@lunora/bindings/analytics-sql` | `ctx.analyticsSql` | Analytics SQL          |

```ts
import { createKv } from "@lunora/bindings/kv";
import { createImages } from "@lunora/bindings/images";
```

Subpath exports keep tree-shaking per-binding (`sideEffects: false`), so an app
that imports only `@lunora/bindings/kv` bundles nothing else. Heavier add-ons
with framework/driver peer deps (`@lunora/browser`, `@lunora/hyperdrive`,
`@lunora/ai`, …) stay separate installs.

## License

The lunora `@lunora/bindings` package is open-sourced software licensed under
the [Apache-2.0 license](./LICENSE.md).
