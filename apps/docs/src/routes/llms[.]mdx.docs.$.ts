import { createFileRoute } from "@tanstack/react-router";

import { source } from "@/lib/docs-source";
import { getLLMText } from "@/lib/get-llm-text";

const MARKDOWN_HEADERS = { "Content-Type": "text/markdown; charset=utf-8" };

export const Route = createFileRoute("/llms.mdx/docs/$")({
    server: {
        handlers: {
            async GET({ params }) {
                const slugs = params._splat?.split("/") ?? [];
                const page = source.getPage(slugs);

                // A server handler is not rendered by the router, so a thrown
                // `notFound()` is not turned into a 404 here: Start converts only a
                // thrown `Response` and answers anything else with a 500.
                if (!page) {
                    return new Response("# Not found\n\nNo documentation page exists at this path.\n", { headers: MARKDOWN_HEADERS, status: 404 });
                }

                return new Response(await getLLMText(page), { headers: MARKDOWN_HEADERS });
            },
        },
    },
});
