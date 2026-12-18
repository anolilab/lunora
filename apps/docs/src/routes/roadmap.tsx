import { createFileRoute } from "@tanstack/react-router";

import { createSeoHead } from "@/lib/seo";
import Roadmap from "@/pages/roadmap";

export const Route = createFileRoute("/roadmap")({
    component: () => <Roadmap />,
    head: () => {
        return {
            ...createSeoHead({
                description: "The Lunora roadmap: the phases to a stable 1.0 release, the work in progress, and what is planned next.",
                path: "/roadmap",
                title: "Roadmap",
            }),
        };
    },
});
