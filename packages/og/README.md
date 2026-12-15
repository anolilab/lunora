<!-- START_PACKAGE_OG_IMAGE_PLACEHOLDER -->

<a href="https://www.anolilab.com/open-source" align="center">

  <img src="__assets__/package-og.svg" alt="og" />

</a>

<h3 align="center">Open Graph images for Lunora apps: render an element tree to a PNG inside a Cloudflare Worker.</h3>

<!-- END_PACKAGE_OG_IMAGE_PLACEHOLDER -->

# @lunora/og

Open Graph images for Lunora apps: render an element tree to a PNG inside a Cloudflare Worker, for
example from an `httpAction` route that serves `/og/:slug`.

> **Experimental.** The package is published as an alpha (`1.0.0-alpha.*`), and its API may still change.

[satori](https://github.com/vercel/satori) lays the tree out to SVG and
[resvg-wasm](https://github.com/yisibl/resvg-js) rasterises it. On Workers both engines load from `.wasm`
module imports, which wrangler and `@cloudflare/vite-plugin` precompile at bundle time; workerd refuses to
compile wasm from bytes at runtime. Under Node the `node` export condition reads the same files from disk.

## Install

```bash
pnpm add @lunora/og@alpha
```

## Use

```ts
// lunora/http.ts
import { ogImageResponse } from "@lunora/og";
import { httpAction, httpRouter } from "@lunora/server";

// A `.bin` import is bundled as an ArrayBuffer by wrangler and @cloudflare/vite-plugin.
import geistBold from "./fonts/geist-latin-700-normal.woff.bin";

// The published pages and their titles. Replace this with your own lookup.
const pages = new Map([["hello-world", "Hello, world"]]);

const app = httpRouter();

app.get(
    "/og/:slug",
    httpAction(async (_ctx, request) => {
        const segment = new URL(request.url).pathname.split("/").pop() ?? "";
        let slug: string;

        try {
            slug = decodeURIComponent(segment);
        } catch {
            return new Response("Bad Request", { status: 400 });
        }

        const title = pages.get(slug);

        // An unknown slug answers before any rendering work.
        if (title === undefined) {
            return new Response("Not Found", { status: 404 });
        }

        return ogImageResponse(
            {
                props: {
                    children: title,
                    style: {
                        backgroundColor: "#0e0e11",
                        color: "#f2f3f8",
                        display: "flex",
                        fontFamily: "Geist",
                        fontSize: 64,
                        height: "100%",
                        padding: 80,
                        width: "100%",
                    },
                },
                type: "div",
            },
            {
                fonts: [{ data: geistBold, name: "Geist", weight: 700 }],
                // The card is the same for every visitor, so shared caches may keep it.
                headers: { "cache-control": "public, max-age=86400, stale-while-revalidate=604800" },
            },
        );
    }),
);

export default app;
```

Mount the router in the Worker entry that `main` in `wrangler.jsonc` names (`src/server.ts` in the
standalone scaffold): add `.httpRouter(ogRouter)` to its `defineApp()` chain just before `.build()`, and keep
the rest of the chain, the default export and every Durable Object export. If the entry already mounts a
router, add the route to that router instead.

```ts
// src/server.ts
import { defineApp } from "../lunora/_generated/app";
import ogRouter from "../lunora/http";

const app = defineApp<Env>()
    .shard((env) => env.SHARD)
    // ...the rest of the existing chain
    .httpRouter(ogRouter)
    .build();
```

- `renderOgImage(element, { fonts, width?, height? })` resolves the PNG bytes (`Uint8Array`), 1200x630 by
  default. A size over 4,000,000 pixels, or one that is not positive whole pixels, throws a `RangeError`.
- `ogImageResponse(element, { fonts, width?, height?, headers? })` wraps them in a `Response` with
  `content-type: image/png` and `cache-control: no-store`. Pass a public `cache-control` in `headers` only
  for a card that is the same for every visitor, as the example does. The new default only affects new
  responses: purge cached cards that showed one caller's data under the old public default, or move them to
  new URLs.

The element is a React element (JSX) or a plain `{ type, props }` object, so a Worker needs no JSX runtime.
Components must be function components: satori rejects a class component.

## Fonts

No font is bundled. Pass the bytes (TTF, OTF or WOFF; satori cannot decode WOFF2) of every family and weight the tree uses: bundle a
Latin subset as a `.bin` module as above, or load it from R2 once per isolate and reuse it. Glyphs missing
from the font render as empty boxes.

## Size

A minimal Worker that renders one card uploads about 4.6 MB (1.7 MB gzipped), almost all of it the two wasm
engines and satori. That counts towards the Workers script size limit.

Part of the [Lunora](https://github.com/anolilab/lunora) framework. Docs: https://lunora.sh/docs/packages/og
