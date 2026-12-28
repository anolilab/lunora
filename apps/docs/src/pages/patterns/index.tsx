import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import type { FC } from "react";
import { useState } from "react";

import HatchSpacer from "@/components/sections/hatch-spacer";
import { ClosingCta } from "@/components/sections/langbase";
import type { Pattern, PatternUse } from "@/data/patterns";
import { ALL_USES, patterns, USE_LABEL } from "@/data/patterns";
import { Action } from "@/kit/action";
import { Kicker, Shell } from "@/kit/layout";
import { ArticleHeader } from "@/kit/page-header";
import { ogImagePath } from "@/lib/seo";
import { cn } from "@/lib/utils";

/**
 * `/patterns` — the Cloudflare architectures rebuilt with Lunora.
 *
 * Filters are derived from every pattern's own `uses` list, so a facet can
 * never promise a pattern that does not use the capability. Counts follow the
 * search box too, for the same reason the examples page does it.
 */

type Filter = { kind: "all" } | { kind: "use"; value: PatternUse };

const matches = (pattern: Pattern, filter: Filter): boolean => filter.kind === "all" || pattern.uses.includes(filter.value);

const sameFilter = (a: Filter, b: Filter): boolean => a.kind === b.kind && (a.kind === "all" || (b.kind === "use" && a.value === b.value));

const uses = ALL_USES.map((use) => {
    return { use, count: patterns.filter((pattern) => pattern.uses.includes(use)).length };
})
    .filter((entry) => entry.count > 0)
    .toSorted((a, b) => b.count - a.count || USE_LABEL[a.use].localeCompare(USE_LABEL[b.use]));

const Fillers: FC<{ count: number }> = ({ count }) => <div aria-hidden="true" className={cn("hidden bg-canvas", count % 2 === 1 && "sm:block")} />;

const Preview: FC<{ pattern: Pattern }> = ({ pattern }) => (
    <div className="aspect-1200/630 w-full overflow-hidden border-b border-hairline bg-wash">
        <img alt="" className="size-full object-cover" decoding="async" loading="lazy" src={ogImagePath(`patterns/${pattern.slug}`)} />
    </div>
);

const PatternCell: FC<{ index: number; pattern: Pattern }> = ({ index, pattern }) => (
    <Link
        className="group flex h-full flex-col bg-canvas transition-colors hover:bg-wash"
        data-pattern={pattern.slug}
        params={{ slug: pattern.slug }}
        to="/patterns/$slug"
    >
        <Preview pattern={pattern} />
        <div className="flex flex-1 flex-col gap-4 p-6">
            <div className="flex items-baseline justify-between gap-3">
                <Kicker size="micro">{`Pattern ${String(index + 1).padStart(2, "0")}`}</Kicker>
                <ArrowRight className="size-4 shrink-0 text-ink-faint transition-transform group-hover:translate-x-1 group-hover:text-ink" />
            </div>

            <h2 className="text-lg leading-snug font-semibold tracking-tight text-balance text-ink">{pattern.title}</h2>
            <p className="text-sm leading-relaxed text-ink-muted">{pattern.description}</p>

            <ul className="mt-auto flex flex-wrap gap-1.5 border-t border-hairline pt-4">
                {pattern.uses.map((use) => (
                    <li className="border border-hairline px-2 py-1 font-mono text-[10px] tracking-[0.06em] text-ink-faint uppercase" key={use}>
                        {USE_LABEL[use]}
                    </li>
                ))}
            </ul>
        </div>
    </Link>
);

const Patterns: FC = () => {
    const [filter, setFilter] = useState<Filter>({ kind: "all" });
    const [query, setQuery] = useState("");

    const needle = query.trim().toLowerCase();
    const found = (pattern: Pattern): boolean =>
        needle === "" ||
        pattern.title.toLowerCase().includes(needle) ||
        pattern.description.toLowerCase().includes(needle) ||
        pattern.slug.includes(needle) ||
        pattern.uses.some((use) => USE_LABEL[use].toLowerCase().includes(needle));

    const shown = patterns.filter((pattern) => matches(pattern, filter) && found(pattern));

    return (
        <div className="relative overflow-x-clip bg-canvas" data-theme="dark">
            <ArticleHeader
                actions={
                    <>
                        <Action to="/docs/getting-started" variant="primary">
                            Start building
                            <ArrowRight className="size-4" />
                        </Action>
                        <Action to="/examples">Browse examples</Action>
                    </>
                }
                breadcrumb={[{ label: "Lunora", to: "/" }, { label: "Patterns" }]}
                lead="Twenty-one production architectures, rebuilt the Lunora way. Each page maps a Cloudflare building block to the Lunora primitive that replaces it, with the code to run it and the pitfalls that bite in production."
                meta={`${String(patterns.length)} patterns`}
                title="Patterns, not boilerplate."
            />

            <section data-nav-theme="dark">
                <Shell className="py-20">
                    <div className="grid gap-10 lg:grid-cols-[minmax(0,12rem)_minmax(0,1fr)] lg:gap-12">
                        <aside className="lg:sticky lg:top-32 lg:self-start">
                            <div className="flex flex-col gap-7">
                                <div className="flex items-center gap-2 border-b border-hairline pb-2">
                                    <span aria-hidden="true" className="font-mono text-[10px] tracking-[0.08em] whitespace-nowrap text-accent uppercase">
                                        filter://
                                    </span>
                                    <input
                                        aria-label="Filter patterns by title, description or capability"
                                        autoComplete="off"
                                        className="w-full bg-transparent font-mono text-xs text-ink outline-none placeholder:text-ink-faint"
                                        data-1p-ignore=""
                                        data-form-type="other"
                                        data-lpignore="true"
                                        onChange={(event) => {
                                            setQuery(event.target.value);
                                        }}
                                        placeholder="queue, cache, domains…"
                                        type="text"
                                        value={query}
                                    />
                                </div>

                                <div className="flex flex-col gap-2">
                                    <div className="border-b border-hairline pb-2">
                                        <Kicker className="font-bold" size="micro">
                                            Show
                                        </Kicker>
                                    </div>
                                    <ul className="flex flex-wrap gap-x-4 gap-y-1 lg:flex-col lg:gap-0">
                                        <li>
                                            <button
                                                className={cn(
                                                    "flex w-full items-center justify-between gap-3 px-2 py-[7px] text-left text-xs transition-colors",
                                                    filter.kind === "all"
                                                        ? "bg-accent font-medium text-[hsl(240_14%_10%)]"
                                                        : "text-ink-faint hover:bg-wash hover:text-ink",
                                                )}
                                                onClick={() => {
                                                    setFilter({ kind: "all" });
                                                }}
                                                type="button"
                                            >
                                                <span>All patterns</span>
                                                <span className="font-mono text-[11px]">{patterns.filter((pattern) => found(pattern)).length}</span>
                                            </button>
                                        </li>
                                    </ul>
                                </div>

                                <div className="flex flex-col gap-2">
                                    <div className="border-b border-hairline pb-2">
                                        <Kicker className="font-bold" size="micro">
                                            Uses
                                        </Kicker>
                                    </div>
                                    <ul className="flex flex-wrap gap-x-4 gap-y-1 lg:flex-col lg:gap-0">
                                        {uses.map(({ use }) => {
                                            const facet: Filter = { kind: "use", value: use };
                                            const count = patterns.filter((pattern) => matches(pattern, facet) && found(pattern)).length;
                                            const active = sameFilter(filter, facet);

                                            return (
                                                <li key={use}>
                                                    <button
                                                        className={cn(
                                                            "flex w-full items-center justify-between gap-3 px-2 py-[7px] text-left text-xs transition-colors",
                                                            active
                                                                ? "bg-accent font-medium text-[hsl(240_14%_10%)]"
                                                                : "text-ink-faint hover:bg-wash hover:text-ink",
                                                            count === 0 && !active && "opacity-40",
                                                        )}
                                                        onClick={() => {
                                                            setFilter(facet);
                                                        }}
                                                        type="button"
                                                    >
                                                        <span>{USE_LABEL[use]}</span>
                                                        <span className={cn("font-mono text-[11px]", active ? "text-[hsl(240_14%_10%)]/70" : "text-ink-faint")}>
                                                            {count}
                                                        </span>
                                                    </button>
                                                </li>
                                            );
                                        })}
                                    </ul>
                                </div>
                            </div>
                        </aside>

                        <div>
                            <p className="mb-4 font-mono text-micro text-ink-faint uppercase">
                                {shown.length === patterns.length
                                    ? `${String(shown.length)} patterns`
                                    : `${String(shown.length)} of ${String(patterns.length)} patterns`}
                            </p>
                            {shown.length === 0 ? (
                                <div className="border border-hairline px-6 py-16 text-center">
                                    <p className="text-base font-medium text-ink">No pattern matches.</p>
                                    <p className="mt-2 text-sm text-ink-muted">Try another capability or clear the search box.</p>
                                </div>
                            ) : (
                                <div className="grid grid-cols-1 gap-px border border-hairline bg-hairline sm:grid-cols-2">
                                    {shown.map((pattern) => (
                                        <PatternCell index={patterns.indexOf(pattern)} key={pattern.slug} pattern={pattern} />
                                    ))}
                                    <Fillers count={shown.length} />
                                </div>
                            )}
                        </div>
                    </div>

                    <p className="mt-8 max-w-3xl text-sm leading-relaxed text-ink-faint">
                        Every pattern is a Lunora app: typed queries and mutations on Durable Objects, HTTP routes with{" "}
                        <code className="font-mono text-ink-muted">httpRouter</code>, and Cloudflare bindings behind typed{" "}
                        <code className="font-mono text-ink-muted">ctx.*</code> helpers. The pages link to the exact API each step uses.
                    </p>
                </Shell>
            </section>

            <HatchSpacer />
            <ClosingCta />
        </div>
    );
};

export default Patterns;
