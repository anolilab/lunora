import type { DocsIndex, DocsPage, DocsPageSummary, DocsSearchHit } from "@lunora/mcp/docs";
import { toDocsSearchHits } from "@lunora/mcp/docs";

import { slugsFor } from "@/lib/docs-slug";
import { source } from "@/lib/docs-source";
import { getPatternDocument, patternDocuments } from "@/lib/pattern-docs";
import { searchServer } from "@/lib/search-server";

/**
 * The site's own content as a `DocsIndex`, so the `/mcp` route can serve the
 * documentation tools straight out of this process — the same search index the
 * search box queries, the same MDX the pages render, plus the pattern pages.
 * No HTTP hop, and no second copy of the corpus to keep in sync.
 */

const mcpDocsIndex: DocsIndex = {
    getPage: async (url: string): Promise<DocsPage | undefined> => {
        const patternDocument = getPatternDocument(url);

        if (patternDocument) {
            return {
                content: patternDocument.body,
                description: patternDocument.description,
                title: patternDocument.title,
                url: patternDocument.url,
            };
        }

        const page = source.getPage(slugsFor(url));

        if (!page) {
            return undefined;
        }

        // `getText("processed")` is the same body `/llms.mdx/*` serves — MDX
        // compiled down to plain Markdown, with the components stripped.
        const content = await page.data.getText("processed");
        const { description } = page.data;

        return {
            content,
            ...(typeof description === "string" && description.length > 0 ? { description } : {}),
            title: page.data.title,
            url: page.url,
        };
    },

    // eslint-disable-next-line @typescript-eslint/require-await -- the DocsIndex contract is Promise-returning; the fumadocs source answers synchronously, unlike the remote backend this interface also serves.
    listPages: async (): Promise<ReadonlyArray<DocsPageSummary>> => {
        const docsPages = source.getPages().map((page) => {
            const { description } = page.data;

            return {
                ...(typeof description === "string" && description.length > 0 ? { description } : {}),
                title: page.data.title,
                url: page.url,
            };
        });

        return [
            ...docsPages,
            ...patternDocuments.map((patternDocument) => {
                return { description: patternDocument.description, title: patternDocument.title, url: patternDocument.url };
            }),
        ];
    },

    search: async (query: string): Promise<ReadonlyArray<DocsSearchHit>> => toDocsSearchHits(await searchServer.search(query)),
};

export { mcpDocsIndex };
