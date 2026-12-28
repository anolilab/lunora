import { createFileRoute } from "@tanstack/react-router";

import { source } from "@/lib/docs-source";
import { getLLMText } from "@/lib/get-llm-text";
import { patternDocuments, patternLlmText } from "@/lib/pattern-docs";

export const Route = createFileRoute("/llms-full.txt")({
    server: {
        handlers: {
            async GET() {
                const scan = source.getPages().map((page) => getLLMText(page));
                const scanned = await Promise.all(scan);
                const patterns = patternDocuments.map((patternDocument) => patternLlmText(patternDocument));

                return new Response([...scanned, ...patterns].join("\n\n"));
            },
        },
    },
});
