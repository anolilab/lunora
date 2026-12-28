import type { QueryOptions } from "fumadocs-core/search/server";
import { createFromSource, createSearchAPI } from "fumadocs-core/search/server";

import { source } from "@/lib/docs-source";
import { patternDocuments } from "@/lib/pattern-docs";

/**
 * The site's search index, built once per server instance.
 *
 * Three routes read it — `/api/search` (the site's own search UI), `/mcp` (the
 * documentation MCP server), and the search box — and building the index is
 * neither free nor idempotent in memory, so they share this instance rather
 * than each calling `createFromSource` themselves.
 *
 * Docs use the structured docs source; pattern pages get a simple index built
 * from their metadata and raw MDX so queries find the architecture pages too.
 */
const docsSearch = createFromSource(source, {
    // https://docs.orama.com/docs/orama-js/supported-languages
    language: "english",
});

const patternSearch = createSearchAPI("simple", {
    indexes: patternDocuments.map((patternDocument) => {
        return {
            breadcrumbs: ["Patterns"],
            content: [
                patternDocument.description,
                ...patternDocument.pattern.mapping.map((row) => `${row.cloudflare}: ${row.lunora}`),
                patternDocument.body,
            ].join("\n\n"),
            description: patternDocument.description,
            title: patternDocument.title,
            url: patternDocument.url,
        };
    }),
    language: "english",
});

type SearchResult = Awaited<ReturnType<typeof docsSearch.search>>[number];

const LEADING_PATTERN_HITS = 2;
const LEADING_DOCS_HITS = 3;

const searchAll = async (query: string, options?: QueryOptions): Promise<SearchResult[]> => {
    const [docs, patterns] = await Promise.all([docsSearch.search(query, options), patternSearch.search(query, options)]);

    // Put a couple of pattern hits inside the first page of results. The MCP
    // search tool trims the merged list to its own default limit of 10, so
    // appending patterns after every docs hit would hide them for broad terms.
    const quarter = options?.limit !== undefined && options.limit < 5 ? 0 : LEADING_PATTERN_HITS;
    const merged = [...docs.slice(0, LEADING_DOCS_HITS), ...patterns.slice(0, quarter), ...docs.slice(LEADING_DOCS_HITS), ...patterns.slice(quarter)];

    return options?.limit === undefined ? merged : merged.slice(0, options.limit);
};

const searchServer = {
    GET: async (request: Request): Promise<Response> => {
        const url = new URL(request.url);
        const query = url.searchParams.get("query");

        if (!query) {
            return Response.json([]);
        }

        const limitParameter = url.searchParams.get("limit");
        const limit = limitParameter !== null && Number.isInteger(Number(limitParameter)) ? Number(limitParameter) : undefined;
        const tag = url.searchParams.get("tag")?.split(",");
        const locale = url.searchParams.get("locale") ?? undefined;
        const options: QueryOptions = {
            ...(limit === undefined ? {} : { limit }),
            ...(tag === undefined ? {} : { tag }),
            ...(locale === undefined ? {} : { locale }),
        };

        return Response.json(await searchAll(query, options));
    },
    search: searchAll,
};

export { searchServer };
