import { createFileRoute, notFound } from "@tanstack/react-router";
import type { TOCItemType } from "fumadocs-core/toc";
import defaultMdxComponents from "fumadocs-ui/mdx";
import type { MDXContent } from "mdx/types";
import { use } from "react";

import { getPattern, patterns } from "@/data/patterns";
import { createSeoHead, ogImagePath, SITE_URL } from "@/lib/seo";
import PatternDetail from "@/pages/patterns/detail";

import { NotFound } from "../../pages/not-found";

interface PatternBody {
    default: MDXContent;
    toc: TOCItemType[];
}

// Compiled to one component chunk per pattern at build time, the same way blog
// posts are: runtime compilation needs `new Function`, which workerd refuses.
const patternBodies = import.meta.glob<PatternBody>("/src/content/patterns/*.mdx");
const loadedBodies = new Map<string, Promise<PatternBody>>();

const loadBody = (slug: string): Promise<PatternBody> => {
    const cached = loadedBodies.get(slug);

    if (cached) {
        return cached;
    }

    const path = `/src/content/patterns/${slug}.mdx`;

    if (!Object.hasOwn(patternBodies, path)) {
        throw notFound();
    }

    const tracked = patternBodies[path]().then(
        (body) => {
            void Object.assign(tracked, { status: "fulfilled", value: body });

            return body;
        },
        (error: unknown) => {
            loadedBodies.delete(slug);

            throw error;
        },
    );

    loadedBodies.set(slug, tracked);

    return tracked;
};

const RouteComponent = () => {
    const { pattern } = Route.useLoaderData();
    const { default: MdxContent, toc } = use(loadBody(pattern.slug));
    const index = patterns.findIndex((item) => item.slug === pattern.slug);
    const previous = index > 0 ? patterns[index - 1] : undefined;
    const next = index >= 0 && index < patterns.length - 1 ? patterns[index + 1] : undefined;

    return (
        <PatternDetail next={next} pattern={pattern} previous={previous} toc={toc}>
            <MdxContent components={defaultMdxComponents} />
        </PatternDetail>
    );
};

export const Route = createFileRoute("/patterns/$slug")({
    component: RouteComponent,
    loader: async ({ params }) => {
        const pattern = getPattern(params.slug);

        if (!pattern) {
            throw notFound();
        }

        await loadBody(params.slug);

        return { pattern };
    },
    notFoundComponent: (props) => <NotFound {...props}>That pattern does not exist, or may have been renamed.</NotFound>,
    head: ({ loaderData }) => {
        if (!loaderData?.pattern) {
            return {};
        }

        const { pattern } = loaderData;

        return {
            ...createSeoHead({
                description: pattern.description,
                ogImage: `${SITE_URL}${ogImagePath(`patterns/${pattern.slug}`)}`,
                path: `/patterns/${pattern.slug}`,
                title: pattern.title,
            }),
        };
    },
});
