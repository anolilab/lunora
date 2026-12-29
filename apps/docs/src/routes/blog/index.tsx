import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { staticFunctionMiddleware } from "@tanstack/start-static-server-functions";

import { createSeoHead, ogImagePath, SITE_URL } from "@/lib/seo";
import BlogOverview from "@/pages/blog/overview";

const listPosts = createServerFn({ method: "GET" })
    .middleware([staticFunctionMiddleware])
    .handler(async () => {
        const { listBlogPosts } = await import("@/lib/blog-source");

        return listBlogPosts();
    });

const RouteComponent = () => <BlogOverview posts={Route.useLoaderData()} />;

export const Route = createFileRoute("/blog/")({
    component: RouteComponent,
    // The list is static per deployment; don't refetch on navigation back to /blog.
    staleTime: Number.POSITIVE_INFINITY,
    loader: () => listPosts(),
    head: () => {
        const seo = createSeoHead({
            description: "News, insights, and engineering deep dives from the team building Lunora.",
            ogImage: `${SITE_URL}${ogImagePath("blog")}`,
            path: "/blog",
            title: "Blog",
        });

        return {
            ...seo,
            links: [...seo.links, { href: `${SITE_URL}/blog/rss.xml`, rel: "alternate", title: "Lunora Blog", type: "application/rss+xml" }],
        };
    },
});
