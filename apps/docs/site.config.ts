/**
 * Site configuration — every project-specific value the chrome and the
 * marketing pages read.
 *
 * This file plus `src/theme/tokens.css` are the two things a downstream project
 * replaces. Components under `src/kit/` never reference Lunora by name; they
 * take their strings, links, and structure from here.
 *
 * Keep *content* here and *behaviour* in the components. If you find yourself
 * wanting a boolean that toggles a layout, the layout belongs in the page.
 */

type FooterEntry = { consentDialog: true; title: string } | { href: string; title: string } | { title: string; to: string };

export const siteConfig = {
    /** Brand identity. */
    brand: {
        description: "A type-safe, real-time backend on Cloudflare Workers and Durable Objects with a Vite-first developer experience.",
        name: "Lunora",
        url: "https://lunora.sh",
    },

    /**
     * The footer's "Built by" band. Always rendered; the wordmark itself is a
     * static svgr import in `footer.tsx` (Vite resolves svgr imports at build
     * time, so no string here can name it): a downstream project changes it
     * there and changes the link and label here.
     */
    builtBy: {
        href: "https://anolilab.com?ref=lunora",
        name: "anolilab",
    },

    /** Primary CTA, used by the hero and the navbar. */
    cta: {
        install: "npx lunorash@alpha init my-app",
        primary: { label: "Start building", to: "/docs/getting-started" },
        secondary: { href: "https://github.com/anolilab/lunora", label: "View on GitHub" },
    },

    footer: {
        columns: [
            {
                links: [
                    { title: "Server", to: "/packages/server" },
                    { title: "Client", to: "/packages/client" },
                    { title: "React", to: "/packages/react" },
                    { title: "All packages", to: "/packages" },
                ] as FooterEntry[],
                title: "Packages",
            },
            {
                links: [
                    { title: "Getting started", to: "/docs/getting-started" },
                    { title: "Documentation", to: "/docs" },
                    { title: "Examples", to: "/examples" },
                    { title: "Patterns", to: "/patterns" },
                    { title: "Lunora Cloud", to: "/cloud" },
                    { title: "Compare", to: "/compare" },
                    { title: "Blog", to: "/blog" },
                    { title: "Changelog", to: "/changelog" },
                    { title: "Roadmap", to: "/roadmap" },
                    { title: "Sponsors", to: "/sponsors" },
                ] as FooterEntry[],
                title: "Developers",
            },
            {
                links: [
                    { title: "Privacy", to: "/privacy" },
                    { consentDialog: true, title: "Cookie settings" },
                    { title: "Code of Conduct", to: "/code-of-conduct" },
                    { title: "Imprint", to: "/imprint" },
                    { title: "Press & Brand", to: "/press" },
                ] as FooterEntry[],
                title: "Legal",
            },
        ],
        legal: "Code: Apache-2.0. Visual Design & Branding: All Rights Reserved (CC BY-NC-ND 4.0).",
        copyright: "© 2026–present Lunora & Lunora Contributors",
    },

    social: [
        { href: "https://github.com/anolilab/lunora", icon: "GitHub", label: "GitHub" },
        { href: "https://discord.gg/eajEZvk2PG", icon: "Discord", label: "Discord" },
        { href: "https://github.com/anolilab/lunora/discussions", icon: "Discussions", label: "Discussions" },
    ],
};

export type { FooterEntry };
