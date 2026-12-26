import { createRouter as createTanStackRouter } from "@tanstack/react-router";

import DefaultCatchBoundary from "@/components/default-catch-boundary";
import { rewriteMarkdownUrl } from "@/lib/markdown-rewrite";
import { NotFound } from "@/pages/not-found";

import { routeTree } from "./routeTree.gen";

// eslint-disable-next-line @typescript-eslint/explicit-module-boundary-types -- the router type is inferred from the generated route tree
export const getRouter = () =>
    createTanStackRouter({
        defaultErrorComponent: DefaultCatchBoundary,
        defaultNotFoundComponent: NotFound,
        defaultPreload: "intent",
        defaultStaleTime: 0,
        defaultViewTransition: true,
        rewrite: { input: ({ url }) => rewriteMarkdownUrl(url) },
        routeTree,
        scrollRestoration: true,
    });
