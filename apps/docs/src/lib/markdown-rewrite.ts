import { rewritePath } from "fumadocs-core/negotiation";

// `/docs/<slug>.md` is answered by the `/llms.mdx/docs/$` route. A rewrite rather
// than a second route: the `/docs/$` splat would otherwise claim the `.md` path
// and render HTML, and both URLs must answer from the same handler.
const markdownPath = rewritePath("/docs{/*path}.md", "/llms.mdx/docs{/*path}");

/** The internal URL a `.md` docs request resolves to, or `undefined` to leave it alone. */
export const rewriteMarkdownUrl = (url: URL): URL | undefined => {
    const pathname = markdownPath.rewrite(url.pathname);

    if (pathname === false) {
        return undefined;
    }

    return new URL(pathname + url.search, url.origin);
};
