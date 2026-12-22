import { defineDocs } from "fumadocs-mdx/macro";

// Kept apart from `docs-source.ts`: the browser runs the whole module `docsClient` is imported
// from, and the loader there pulls in every `lucide-static` icon.
export const docs = defineDocs({
    dir: "src/content/docs",
    docs: {
        lastModified: true,
    },
});

export const docsClient = docs.client();
