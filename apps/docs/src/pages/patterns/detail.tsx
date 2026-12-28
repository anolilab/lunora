import { Link } from "@tanstack/react-router";
import type { TOCItemType } from "fumadocs-core/toc";
import { DocsBody } from "fumadocs-ui/layouts/docs/page";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import type { FC, ReactNode } from "react";
import { useEffect, useMemo, useState } from "react";

import { PatternDiagramView } from "@/components/patterns/diagram";
import JsonLd from "@/components/seo/json-ld";
import type { Pattern } from "@/data/patterns";
import { USE_LABEL } from "@/data/patterns";
import { Kicker, Shell } from "@/kit/layout";
import { ArticleHeader } from "@/kit/page-header";
import { SITE_URL } from "@/lib/seo";

/**
 * `/patterns/$slug` — one architecture pattern.
 *
 * The order is the reading order a new adopter needs: the diagram first (what
 * talks to what), then the mapping table (which Cloudflare block becomes which
 * Lunora API), then the prose and code from the MDX body, then the docs pages
 * that go deeper.
 */

const InlineCode: FC<{ children: string }> = ({ children }) => {
    const nodes: ReactNode[] = [];
    const regex = /`([^`]+)`/g;
    let last = 0;

    for (const match of children.matchAll(regex)) {
        const start = match.index;

        if (start > last) {
            nodes.push(children.slice(last, start));
        }

        nodes.push(
            <code className="rounded-sm border border-hairline bg-wash px-1 py-0.5 font-mono text-[0.85em] text-ink" key={start}>
                {match[1]}
            </code>,
        );
        last = start + match[0].length;
    }

    if (last < children.length) {
        nodes.push(children.slice(last));
    }

    return <>{nodes}</>;
};

const TableOfContents: FC<{ items: TOCItemType[] }> = ({ items }) => {
    const [activeId, setActiveId] = useState("");
    const ids = useMemo(() => items.map((item) => item.url.slice(1)), [items]);

    useEffect(() => {
        const elements = ids.map((id) => document.querySelector<HTMLElement>(`[id="${id}"]`)).filter((element): element is HTMLElement => element !== null);

        if (elements.length === 0) {
            return undefined;
        }

        const observer = new IntersectionObserver(
            (entries) => {
                const visible = entries.filter((entry) => entry.isIntersecting).toSorted((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);

                if (visible[0]) {
                    setActiveId(visible[0].target.id);
                }
            },
            { rootMargin: "-80px 0px -70% 0px" },
        );

        elements.forEach((element) => {
            observer.observe(element);
        });

        return () => {
            observer.disconnect();
        };
    }, [ids]);

    return (
        <nav aria-label="Table of contents" className="flex flex-col gap-2 text-sm">
            <Kicker className="mb-1" size="micro">
                On this page
            </Kicker>
            <a className={`transition-colors hover:text-ink ${activeId === "architecture" ? "text-ink" : "text-ink-faint"}`} href="#architecture">
                Architecture
            </a>
            <a className={`transition-colors hover:text-ink ${activeId === "lunora-mapping" ? "text-ink" : "text-ink-faint"}`} href="#lunora-mapping">
                Lunora mapping
            </a>
            {items.map((item) => {
                const active = item.url.slice(1) === activeId;

                return (
                    <a
                        className={`transition-colors hover:text-ink ${active ? "text-ink" : "text-ink-faint"} ${item.depth === 3 ? "pl-3" : ""}`}
                        href={item.url}
                        key={item.url}
                    >
                        {item.title}
                    </a>
                );
            })}
        </nav>
    );
};

const PatternLink: FC<{ direction: "next" | "previous"; pattern: Pattern }> = ({ direction, pattern }) => (
    <Link
        className={`group flex flex-col gap-1.5 border-t border-hairline py-5 transition-colors hover:border-hairline-strong ${direction === "next" ? "sm:items-end sm:text-right" : ""}`}
        params={{ slug: pattern.slug }}
        to="/patterns/$slug"
    >
        <Kicker size="micro">{direction === "next" ? "Next →" : "← Previous"}</Kicker>
        <span className="font-medium text-ink transition-colors group-hover:text-ink-muted">{pattern.title}</span>
    </Link>
);

const EMPTY_TOC: TOCItemType[] = [];

const PatternDetail: FC<{
    children: ReactNode;
    next?: Pattern;
    pattern: Pattern;
    previous?: Pattern;
    toc?: TOCItemType[];
}> = ({ children, next, pattern, previous, toc = EMPTY_TOC }) => {
    const url = `${SITE_URL}/patterns/${pattern.slug}`;

    const articleLd = {
        "@type": "TechArticle",
        author: { "@type": "Organization", name: "Lunora", url: SITE_URL },
        description: pattern.description,
        headline: pattern.title,
        publisher: { "@type": "Organization", logo: { "@type": "ImageObject", url: `${SITE_URL}/favicon.svg` }, name: "Lunora" },
        url,
    };

    const breadcrumbLd = {
        "@type": "BreadcrumbList",
        itemListElement: [
            { "@type": "ListItem", item: SITE_URL, name: "Home", position: 1 },
            { "@type": "ListItem", item: `${SITE_URL}/patterns`, name: "Patterns", position: 2 },
            { "@type": "ListItem", item: url, name: pattern.title, position: 3 },
        ],
    };

    return (
        <div className="relative overflow-x-clip bg-canvas" data-theme="dark">
            <JsonLd data={articleLd} />
            <JsonLd data={breadcrumbLd} />

            <ArticleHeader
                breadcrumb={[{ label: "Lunora", to: "/" }, { label: "Patterns", to: "/patterns" }, { label: "Pattern" }]}
                lead={pattern.description}
                meta={`${String(pattern.uses.length)} Lunora primitives`}
                title={pattern.title}
            />

            <section data-nav-theme="dark">
                <Shell className="grid grid-cols-1 gap-10 py-16 lg:grid-cols-[minmax(0,1fr)_200px] lg:gap-12">
                    <article className="min-w-0 max-w-3xl">
                        <div className="mb-10 flex flex-wrap gap-1.5">
                            {pattern.uses.map((use) => (
                                <span className="border border-hairline px-2 py-1 font-mono text-[10px] tracking-[0.06em] text-ink-muted uppercase" key={use}>
                                    {USE_LABEL[use]}
                                </span>
                            ))}
                        </div>

                        <section aria-labelledby="architecture" className="mb-12">
                            <Kicker className="mb-3 block" size="micro">
                                Architecture
                            </Kicker>
                            <h2 className="mb-4 text-h3 font-semibold tracking-tight text-ink" id="architecture">
                                How the pieces connect
                            </h2>
                            <PatternDiagramView diagram={pattern.diagram} />
                        </section>

                        <section aria-labelledby="lunora-mapping" className="mb-12">
                            <Kicker className="mb-3 block" size="micro">
                                Mapping
                            </Kicker>
                            <h2 className="mb-4 text-h3 font-semibold tracking-tight text-ink" id="lunora-mapping">
                                What each Cloudflare block becomes
                            </h2>
                            <div className="overflow-x-auto border border-hairline">
                                <table className="w-full border-collapse text-left text-sm">
                                    <thead>
                                        <tr className="border-b border-hairline bg-wash">
                                            <th className="px-4 py-3 font-mono text-micro font-medium tracking-[0.12em] text-ink-faint uppercase">
                                                Cloudflare block
                                            </th>
                                            <th className="px-4 py-3 font-mono text-micro font-medium tracking-[0.12em] text-ink-faint uppercase">
                                                Lunora primitive
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {pattern.mapping.map((row) => (
                                            <tr className="border-b border-hairline last:border-b-0" key={`${row.cloudflare}-${row.lunora}`}>
                                                <td className="w-2/5 px-4 py-3 align-top text-ink-muted">{row.cloudflare}</td>
                                                <td className="px-4 py-3 align-top leading-relaxed text-ink">
                                                    <InlineCode>{row.lunora}</InlineCode>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </section>

                        <DocsBody className="min-w-0 max-w-none [&_figure]:rounded-none! [&_figure_pre]:rounded-none! [&_pre]:rounded-none!">
                            {children}
                        </DocsBody>

                        {pattern.related.length > 0 ? (
                            <section aria-labelledby="related-docs" className="mt-14 border-t border-hairline pt-8">
                                <Kicker className="mb-3 block" size="micro">
                                    Go deeper
                                </Kicker>
                                <h2 className="mb-4 text-h3 font-semibold tracking-tight text-ink" id="related-docs">
                                    Related documentation
                                </h2>
                                <ul className="grid gap-px border border-hairline bg-hairline sm:grid-cols-2">
                                    {pattern.related.map((link) => (
                                        <li className="bg-canvas" key={link.to}>
                                            <Link
                                                className="group flex items-center justify-between gap-3 px-4 py-3 text-sm text-ink transition-colors hover:bg-wash"
                                                to={link.to}
                                            >
                                                {link.label}
                                                <ArrowUpRight className="size-3.5 shrink-0 text-ink-faint transition-colors group-hover:text-ink" />
                                            </Link>
                                        </li>
                                    ))}
                                </ul>
                            </section>
                        ) : null}

                        {previous || next ? (
                            <nav aria-label="More patterns" className="mt-14 grid gap-x-10 sm:grid-cols-2">
                                {previous ? <PatternLink direction="previous" pattern={previous} /> : <div className="hidden sm:block" />}
                                {next ? <PatternLink direction="next" pattern={next} /> : <div className="hidden sm:block" />}
                            </nav>
                        ) : null}
                    </article>

                    <aside className="hidden lg:block">
                        <div className="sticky top-[var(--site-nav-height)]">
                            <TableOfContents items={toc} />
                            <Link
                                className="mt-8 flex items-center gap-2 font-mono text-micro text-ink-faint uppercase transition-colors hover:text-ink"
                                to="/patterns"
                            >
                                <ArrowRight className="size-3.5 rotate-180" />
                                All patterns
                            </Link>
                        </div>
                    </aside>
                </Shell>
            </section>
        </div>
    );
};

export default PatternDetail;
