import { createFileRoute } from "@tanstack/react-router";

import { createSeoHead } from "@/lib/seo";
import DocsHub from "@/pages/docs-hub";

/**
 * The `/docs` landing page.
 *
 * This is an index route, so it wins over the `/docs/$` splat for the exact
 * path. The overview prose lives at `/docs/overview`
 * (`src/content/docs/overview.mdx`) because an index-named MDX file is indexed
 * by Fumadocs (sidebar, `/llms.txt`) yet shadowed by this hub at `/docs`.
 */
export const Route = createFileRoute("/docs/")({
    component: () => <DocsHub />,
    head: () => {
        return {
            ...createSeoHead({
                description:
                    "Documentation for Lunora — the type-safe realtime backend for Cloudflare Workers and Durable Objects. Framework guides for React, Vue, Svelte, and Solid, plus the CLI, Studio, and add-on packages.",
                path: "/docs",
                title: "Documentation",
            }),
        };
    },
});
