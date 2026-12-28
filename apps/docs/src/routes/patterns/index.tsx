import { createFileRoute } from "@tanstack/react-router";

import { patterns } from "@/data/patterns";
import { createSeoHead, ogImagePath, SITE_URL } from "@/lib/seo";
import Patterns from "@/pages/patterns";

export const Route = createFileRoute("/patterns/")({
    component: () => <Patterns />,
    head: () => {
        return {
            ...createSeoHead({
                description: `${String(patterns.length)} production Cloudflare architectures rebuilt with Lunora — API gateways, queues, workflows, RAG, rate limiting, containers and more, each with code and pitfalls.`,
                ogImage: `${SITE_URL}${ogImagePath("patterns")}`,
                path: "/patterns",
                title: "Patterns",
            }),
        };
    },
});
