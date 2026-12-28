import type { Pattern } from "@/data/patterns";
import { patterns } from "@/data/patterns";
import { siteConfig } from "~/site.config";

/**
 * Pattern pages alongside the fumadocs corpus for the surfaces that read every
 * page as one stream: `llms-full.txt`, the docs MCP index, and search.
 *
 * The MDX bodies are imported raw through Vite's glob, so this module works in
 * the Worker without touching the filesystem, the same way `blog-source.ts`
 * collects blog posts.
 */

const files: [string, string][] = Object.entries(
    import.meta.glob<true, "raw">("/src/content/patterns/*.mdx", {
        eager: true,
        import: "default",
        query: "?raw",
    }),
);

const bodies = Object.fromEntries(files);

interface PatternDocument {
    body: string;
    description: string;
    pattern: Pattern;
    slug: string;
    title: string;
    url: string;
}

const bodyFor = (slug: string): string => {
    const path = `/src/content/patterns/${slug}.mdx`;
    const body = bodies[path];

    if (typeof body !== "string") {
        throw new TypeError(`pattern-docs: no MDX body found for "${slug}"`);
    }

    return body;
};

const patternDocuments: ReadonlyArray<PatternDocument> = patterns.map((pattern) => {
    return {
        body: bodyFor(pattern.slug),
        description: pattern.description,
        pattern,
        slug: pattern.slug,
        title: pattern.title,
        url: `/patterns/${pattern.slug}`,
    };
});

const byUrl = new Map(patternDocuments.map((patternDocument) => [patternDocument.url, patternDocument]));

const getPatternDocument = (url: string): PatternDocument | undefined => byUrl.get(url);

const patternLlmText = (patternDocument: PatternDocument): string =>
    `# ${patternDocument.title}\n\nSource: ${siteConfig.brand.url}${patternDocument.url}\n\n${patternDocument.body}`;

export type { PatternDocument };
export { getPatternDocument, patternDocuments, patternLlmText };
