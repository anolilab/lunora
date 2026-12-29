import type { FC } from "react";

import { Kicker, Section, SectionHeader, Shell } from "@/kit/layout";
import { cn } from "@/lib/utils";
import type { BenchmarkRow } from "@/pages/home/benchmark-data";
import { BENCHMARK_METHOD, BENCHMARK_ROWS } from "@/pages/home/benchmark-data";

/**
 * Raw HTTP throughput, with Lunora where it actually lands.
 *
 * One scale across all three columns, so a bar means the same number wherever it
 * sits. Accent marks the subject rows only, as in the comparison table above.
 */

const COLUMNS: { key: "json" | "params" | "post"; label: string }[] = [
    { key: "json", label: "JSON" },
    { key: "params", label: "Params + query" },
    { key: "post", label: "JSON POST" },
];

const MAX = Math.max(...BENCHMARK_ROWS.flatMap((row) => COLUMNS.map((column) => row[column.key])));

const format = (value: number): string => `${String(Math.round(value / 1000))}k`;

const Measure: FC<{ row: BenchmarkRow; value: number }> = ({ row, value }) => (
    <div className="flex items-center gap-3">
        <span className={cn("w-10 shrink-0 text-right font-mono text-blurb tabular-nums", row.subject ? "text-ink" : "text-ink-muted")}>{format(value)}</span>
        {/* Decorative: the number beside it carries the value. */}
        <span aria-hidden="true" className="h-1.5 min-w-0 flex-1 bg-hairline">
            <span className={cn("block h-full", row.subject ? "bg-accent" : "bg-ink-faint")} style={{ width: `${String((value / MAX) * 100)}%` }} />
        </span>
    </div>
);

const Benchmarks: FC = () => (
    <Section id="benchmarks">
        <Shell>
            <SectionHeader label="Benchmarks" note="Requests per second, in thousands. Higher is better." title="Raw HTTP, measured">
                <p className="text-body text-ink-muted">
                    Fixed and echoed replies, with no database behind them. A plain HTTP framework is faster at this: every Lunora request also passes through
                    its backend runtime.
                </p>
            </SectionHeader>

            {/* Focusable because it scrolls below 44rem, like the comparison table. */}
            <div
                aria-label="HTTP benchmark results"
                className="overflow-x-auto focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                role="region"
                // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- the rule cannot see that an element scrolls, and a scroll container with no keyboard path to its overflowed content fails WCAG 2.1.1
                tabIndex={0}
            >
                <table className="w-full min-w-[44rem] table-fixed border-collapse text-left">
                    <thead>
                        <tr className="border-b border-hairline">
                            <th className="w-44 py-4 pr-6" scope="col">
                                <Kicker>Server</Kicker>
                            </th>
                            {COLUMNS.map((column) => (
                                <th className="py-4 pr-6 last:pr-0" key={column.key} scope="col">
                                    <Kicker>{column.label}</Kicker>
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {BENCHMARK_ROWS.map((row) => (
                            <tr className="border-b border-hairline" key={`${row.name}-${row.runtime}`}>
                                <th className="py-4 pr-6 text-blurb font-normal whitespace-nowrap" scope="row">
                                    <span className={row.subject ? "text-accent" : "text-ink"}>{row.name}</span>{" "}
                                    <span className="text-ink-faint">{row.runtime}</span>
                                </th>
                                {COLUMNS.map((column) => (
                                    <td className="py-4 pr-6 last:pr-0" key={column.key}>
                                        <Measure row={row} value={row[column.key]} />
                                    </td>
                                ))}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>

            <p className="mt-6 max-w-3xl text-blurb text-ink-faint">{BENCHMARK_METHOD}</p>
        </Shell>
    </Section>
);

export default Benchmarks;
