<!-- START_PACKAGE_OG_IMAGE_PLACEHOLDER -->

<a href="https://www.anolilab.com/open-source" align="center">

  <img src="__assets__/package-og.svg" alt="ai" />

</a>

<h3 align="center">Workers AI helper for Lunora: provider-agnostic AI SDK access from functions, Workers AI by default</h3>

<!-- END_PACKAGE_OG_IMAGE_PLACEHOLDER -->

> **Experimental** — this package is outside the Lunora 1.0 stability promise: its API may change in any release, without a major version bump.

<br />

<div align="center">

[![typescript-image][typescript-badge]][typescript-url]
[![Apache-2.0 licence][license-badge]][license]
[![npm version][npm-version-badge]][npm-version]
[![npm downloads][npm-downloads-badge]][npm-downloads]
[![PRs Welcome][prs-welcome-badge]][prs-welcome]

</div>

---

<div align="center">
    <p>
        <sup>
            Daniel Bannert's open source work is supported by the community on <a href="https://github.com/sponsors/prisis">GitHub Sponsors</a>
        </sup>
    </p>
</div>

---

A small AI helper for Lunora, built on the [Vercel AI SDK](https://ai-sdk.dev) v7 core and the Workers AI provider from Cloudflare's [Agents SDK](https://developers.cloudflare.com/agents/models/ai-sdk/) (`agents/models/ai-sdk`). Call `generateText`/`streamText`/`generateObject`/`embed`/`tool` from any function handler. **Cloudflare Workers AI is the zero-config default**, but the helper is provider-agnostic: every call takes either a Workers AI model id (a string) or any AI SDK model object — `@ai-sdk/openai`, `@ai-sdk/anthropic`, OpenRouter, … — so apps are never locked to Workers AI. Pair `embed` with [`@lunora/bindings/vectors`](https://www.npmjs.com/package/@lunora/bindings) for RAG.

Part of the [Lunora](https://github.com/anolilab/lunora) framework — a type-safe, real-time backend on Cloudflare Workers + Durable Objects with a Vite-first DX.

## Install

```sh
npm install @lunora/ai agents ai @ai-sdk/provider-utils
```

```sh
yarn add @lunora/ai agents ai @ai-sdk/provider-utils
```

```sh
pnpm add @lunora/ai agents ai @ai-sdk/provider-utils
```

`ai` and `@ai-sdk/provider-utils` (the Vercel AI SDK v7) are peers, so your app and Lunora share one copy and your own models, tools and schemas fit Lunora's types. Any `ai` from 7.0.82 on works; if you pin an older release than the newest, pin `@ai-sdk/provider-utils` to the version that `ai` release depends on.

`agents` (Cloudflare's Agents SDK) is an optional peer that carries the Workers AI provider. Any app that uses `ctx.ai` or declares an agent needs it, even for `ctx.ai.run` alone, because the generated `ctx.ai` puts that provider in the Worker bundle; `lunora codegen` stops with an error naming the package when it is missing. Under pnpm 11, deny its `core-js-pure` install script (a donation banner) with `allowBuilds: { core-js-pure: false }` in `pnpm-workspace.yaml`.

Other providers need no extra install: `ctx.ai.model("anthropic/claude-sonnet-5")` routes through Cloudflare AI Gateway (see below).

## Usage

When a function uses AI, codegen wires a typed **`ctx.ai`** onto the action context (inference is an external call, so — like `ctx.fetch` — it lives on actions). Workers AI is the zero-config default; a `"<provider>/<model>"` id reaches any other provider through Cloudflare AI Gateway, and any AI SDK model object passes straight through.

```ts
// lunora/summarize.ts — ctx.ai (codegen-wired), Workers AI by default
import { action, v } from "@/lunora/_generated/server";
import { generateText } from "@lunora/ai";

export const summarize = action.input({ text: v.string().max(20_000) }).action(async ({ args: { text }, ctx }) => {
    const { text: summary } = await generateText({
        // Both ends of the token bill are bounded: the input by `.max()` above,
        // the completion here. An `action` is public RPC and inference is
        // metered, so an unbounded completion is a denial-of-wallet vector — a
        // short prompt can ask for an arbitrarily long answer, and output
        // tokens are the expensive half.
        maxOutputTokens: 300,
        model: ctx.ai.model("@cf/meta/llama-3.3-70b-instruct-fp8-fast"),
        prompt: `Summarize:\n\n${text}`,
    });

    return summary;
});
```

```ts
// Any provider: change the string, nothing else. Routed through Cloudflare AI
// Gateway over the same `AI` binding — Unified Billing or keys stored on the
// gateway, so the app holds no provider API key.
const result = streamText({ model: ctx.ai.model("anthropic/claude-sonnet-5"), messages });
```

Every `ctx.ai.model(...)` call is traced and its tokens and cost are counted per function (`gen_ai.usage.*`), which Studio's **AI usage** page charts. `lunora cloudflare ai-gateway` creates a gateway for the app and sets `LUNORA_AI_GATEWAY_ID`; without it, calls use the account's `default` gateway.

```ts
// RAG: embed via ctx.ai, store/search with @lunora/bindings/vectors (ctx.vectors)
import { embed } from "@lunora/ai";

const { embedding } = await embed({ model: ctx.ai.embeddingModel("@cf/baai/bge-base-en-v1.5"), value: text });
await ctx.vectors.upsert("docs-body", { id, input: text, embed: async () => embedding });
```

Outside an action — in the worker entry, a Durable Object, or a queue/scheduled handler — build the helper directly with `createAi({ binding: env.AI })`. The raw binding escape hatch (`ctx.ai.run(model, inputs)`) covers Workers-AI-only model families (image, ASR, translation) not surfaced through the AI SDK provider.

> This README covers the basics. For the full API, options, and guides, see the **[documentation](https://lunora.sh/docs)**.

### Local dev without a Cloudflare login

Workers AI only runs remotely, so the `AI` binding needs a Cloudflare login even in dev. When `lunora dev` or `vite dev` finds none (no `wrangler login`, no `CLOUDFLARE_API_TOKEN`), it leaves the binding out and prints a warning instead of failing to boot. AI SDK model objects and `"<provider>/<model>"` slugs through `LUNORA_AI_PROXY_URL` keep working; `@cf/…` models throw until you log in.

## Related

- [`@lunora/server`](https://www.npmjs.com/package/@lunora/server) — function primitives whose `ctx.ai` this package backs.
- [`@lunora/bindings/vectors`](https://www.npmjs.com/package/@lunora/bindings) — pair `embed` with Vectorize for RAG.
- [`@lunora/vite`](https://www.npmjs.com/package/@lunora/vite) — infers and reconciles the `AI` binding into `wrangler.jsonc`.

## Supported Node.js Versions

Libraries in this ecosystem make the best effort to track [Node.js' release schedule](https://github.com/nodejs/release#release-schedule).
Here's [a post on why we think this is important](https://medium.com/the-node-js-collection/maintainers-should-consider-following-node-js-release-schedule-ab08ed4de71a).

## Contributing

If you would like to help take a look at the [list of issues](https://github.com/anolilab/lunora/issues) and check our [Contributing](https://github.com/anolilab/lunora/blob/alpha/.github/CONTRIBUTING.md) guidelines.

> **Note:** please note that this project is released with a Contributor Code of Conduct. By participating in this project you agree to abide by its terms.

## Credits

- [Daniel Bannert](https://github.com/prisis)
- [All Contributors](https://github.com/anolilab/lunora/graphs/contributors)

## Made with ❤️ at Anolilab

This is an open source project and will always remain free to use. If you think it's cool, please star it 🌟. [Anolilab](https://www.anolilab.com/open-source) is a Development and AI Studio. Contact us at [hello@anolilab.com](mailto:hello@anolilab.com) if you need any help with these technologies or just want to say hi!

## License

The Lunora ai package is open-sourced software licensed under the [Apache-2.0][license].

<!-- badges -->

[license-badge]: https://img.shields.io/badge/license-Apache--2.0-blue.svg?style=for-the-badge
[license]: https://github.com/anolilab/lunora/blob/alpha/LICENSE.md
[npm-version-badge]: https://img.shields.io/npm/v/@lunora/ai?style=for-the-badge
[npm-version]: https://www.npmjs.com/package/@lunora/ai
[npm-downloads-badge]: https://img.shields.io/npm/dm/@lunora/ai?style=for-the-badge
[npm-downloads]: https://www.npmjs.com/package/@lunora/ai
[prs-welcome-badge]: https://img.shields.io/badge/PRs-welcome-brightgreen.svg?style=for-the-badge
[prs-welcome]: https://github.com/anolilab/lunora/blob/alpha/.github/CONTRIBUTING.md
[typescript-badge]: https://img.shields.io/badge/Typescript-294E80.svg?style=for-the-badge&logo=typescript
[typescript-url]: https://www.typescriptlang.org/
