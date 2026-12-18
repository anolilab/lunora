import type { FC } from "react";

import HatchSpacer from "@/components/sections/hatch-spacer";
import type { RoadmapStatus } from "@/data/roadmap";
import { ROADMAP } from "@/data/roadmap";
import { Kicker, Section, SectionHeader, Shell } from "@/kit/layout";
import { ArticleHeader } from "@/kit/page-header";

/** Public roadmap. Static on purpose: the plans in the repo are the source, this page is the summary. */

const STATUS_LABEL: Record<RoadmapStatus, string> = {
    done: "Done",
    "in-progress": "In progress",
    planned: "Planned",
};

const STATUS_TONE: Record<RoadmapStatus, "accent" | "faint" | "muted"> = {
    done: "muted",
    "in-progress": "accent",
    planned: "faint",
};

const Roadmap: FC = () => (
    <div className="relative overflow-x-clip bg-canvas" data-theme="dark">
        <ArticleHeader
            breadcrumb={[{ label: "Lunora", to: "/" }, { label: "Roadmap" }]}
            lead="Where Lunora is heading: the road from alpha to a stable 1.0, the work in progress, and what comes next."
            meta="Roadmap"
            title="Roadmap"
        />

        <HatchSpacer />

        {ROADMAP.map((group) => (
            <Section id={group.title.toLowerCase().replaceAll(/\W+/g, "-")} key={group.title} tone="canvas">
                <Shell>
                    <SectionHeader title={group.title}>
                        <p className="text-body text-ink-muted">{group.description}</p>
                    </SectionHeader>
                    <ol className="grid grid-cols-1 gap-px bg-hairline md:grid-cols-2 lg:grid-cols-3">
                        {group.items.map((item) => (
                            <li className="flex flex-col bg-canvas p-6 sm:p-8" key={item.title}>
                                <Kicker size="micro" tone={STATUS_TONE[item.status]}>
                                    {STATUS_LABEL[item.status]}
                                </Kicker>
                                <h3 className="mt-2 text-h3 font-bold text-ink">{item.title}</h3>
                                <p className="mt-1.5 text-blurb text-ink-muted">{item.description}</p>
                            </li>
                        ))}
                    </ol>
                </Shell>
            </Section>
        ))}
    </div>
);

export default Roadmap;
