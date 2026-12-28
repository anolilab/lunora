import type { FC } from "react";
import { useId } from "react";

import type { PatternDiagram, PatternKind } from "@/data/patterns";

/**
 * The architecture diagram for a pattern page.
 *
 * Nodes sit on an explicit (col, row) grid so the drawing is deterministic and
 * server-renderable: no layout pass, no client-side measurement, and the same
 * SVG on the prerendered page and after hydration. Edges forward, vertical or
 * back (a response path) are drawn as cubic curves; the container scrolls on a
 * narrow screen rather than shrinking labels past readability.
 */

const NODE_W = 160;
const NODE_H = 54;
const COL_GAP = 132;
const ROW_GAP = 40;
const MARGIN = 16;
const EDGE_LABEL_WRAP = 20;

const KIND_COLOR: Record<PatternKind, string> = {
    ai: "#E879F9",
    analytics: "#34D399",
    client: "#31DAED",
    container: "#FB923C",
    cron: "#38BDF8",
    database: "#60A5FA",
    external: "#94A3B8",
    function: "#9273E8",
    kv: "#2DD4BF",
    mcp: "#C084FC",
    pipeline: "#FBBF24",
    queue: "#F59E0B",
    service: "#A78BFA",
    shard: "#818CF8",
    storage: "#4ADE80",
    vector: "#F472B6",
    workflow: "#ED5AA3",
};

const LABEL_WRAP = 24;

const wrap = (label: string): string[] => {
    if (label.length <= LABEL_WRAP) {
        return [label];
    }

    // Prefer breaking on a space near the middle; fall back to a hard cut.
    const words = label.split(" ");
    const lines: string[] = [];
    let current = "";

    for (const word of words) {
        const next = current === "" ? word : `${current} ${word}`;

        if (next.length > LABEL_WRAP && current !== "") {
            lines.push(current);
            current = word;
        } else {
            current = next;
        }
    }

    if (current !== "") {
        lines.push(current);
    }

    return lines.slice(0, 2).map((line) => (line.length > LABEL_WRAP ? `${line.slice(0, LABEL_WRAP - 1)}…` : line));
};

const point = (x: number, y: number): string => `${String(x)} ${String(y)}`;
const curve = (from: [number, number], c1: [number, number], c2: [number, number], to: [number, number]): string =>
    `M ${point(...from)} C ${point(...c1)}, ${point(...c2)}, ${point(...to)}`;

const lineOffset = (lineCount: number, lineIndex: number): number => {
    if (lineCount === 1) {
        return 4;
    }

    return lineIndex === 0 ? -2 : 12;
};

/** Break a label into at most two lines of EDGE_LABEL_WRAP characters. */
const wrapEdgeLabel = (label: string): string[] => {
    if (label.length <= EDGE_LABEL_WRAP) {
        return [label];
    }

    const words = label.split(" ");
    let first = "";

    for (const word of words) {
        const next = first === "" ? word : `${first} ${word}`;

        if (next.length > EDGE_LABEL_WRAP && first !== "") {
            break;
        }

        first = next;
    }

    const rest = label.slice(first.length).trim();
    const second = rest.length > EDGE_LABEL_WRAP ? `${rest.slice(0, EDGE_LABEL_WRAP - 1)}…` : rest;

    if (first === "") {
        return [second];
    }

    return second === "" ? [first] : [first, second];
};

const edgeGeometry = (
    from: { x: number; y: number },
    to: { x: number; y: number },
    fromCol: number,
    toCol: number,
): { d: string; labelX: number; labelY: number } => {
    const sx = from.x + NODE_W;
    const sy = from.y + NODE_H / 2;
    const tx = to.x;
    const ty = to.y + NODE_H / 2;

    if (toCol === fromCol) {
        const startX = from.x + NODE_W / 2;
        const endX = to.x + NODE_W / 2;
        const startY = from.y + NODE_H;
        const endY = to.y;

        return {
            d: curve([startX, startY], [startX, startY + 20], [endX, endY - 20], [endX, endY]),
            labelX: (startX + endX) / 2,
            labelY: (startY + endY) / 2 + 3,
        };
    }

    if (toCol > fromCol) {
        const midX = (sx + tx) / 2;

        return {
            d: curve([sx, sy], [midX, sy], [midX, ty], [tx, ty]),
            labelX: midX,
            labelY: (sy + ty) / 2 - 6,
        };
    }

    // A backward edge (e.g. broadcast back to clients) routes under the nodes.
    const startX = from.x + NODE_W / 2;
    const endX = to.x + NODE_W / 2;
    const startY = from.y + NODE_H;
    const endY = to.y + NODE_H;
    const dip = Math.max(startY, endY) + 34;

    return {
        d: curve([startX, startY], [startX, dip], [endX, dip], [endX, endY]),
        labelX: (startX + endX) / 2,
        labelY: dip - 3,
    };
};

const PatternDiagramView: FC<{ diagram: PatternDiagram }> = ({ diagram }) => {
    const markerId = `pattern-arrow-${useId().replaceAll(":", "")}`;
    const nodesById = new Map(diagram.nodes.map((node) => [node.id, node]));
    const positionOf = (node: PatternDiagram["nodes"][number]) => {
        return {
            x: MARGIN + node.col * (NODE_W + COL_GAP),
            y: MARGIN + node.row * (NODE_H + ROW_GAP),
        };
    };

    const maxCol = Math.max(...diagram.nodes.map((node) => node.col));
    const maxRow = Math.max(...diagram.nodes.map((node) => node.row));
    const width = MARGIN * 2 + (maxCol + 1) * NODE_W + maxCol * COL_GAP;
    const height = MARGIN * 2 + (maxRow + 1) * NODE_H + maxRow * ROW_GAP + 24;

    const description = `Architecture diagram: ${diagram.nodes.map((node) => node.label).join(", ")}. ${diagram.edges
        .map((edge) => `${nodesById.get(edge.from)?.label ?? edge.from} to ${nodesById.get(edge.to)?.label ?? edge.to}: ${edge.label}`)
        .join("; ")}.`;

    return (
        <figure className="border border-hairline bg-wash">
            <div className="overflow-x-auto">
                <svg aria-label={description} className="block h-auto w-full min-w-[720px]" role="img" viewBox={`0 0 ${String(width)} ${String(height)}`}>
                    <defs>
                        <marker id={markerId} markerHeight="7" markerWidth="7" orient="auto" refX="6" refY="3.5" viewBox="0 0 7 7">
                            <path d="M0 0 L7 3.5 L0 7 Z" fill="#6B7280" />
                        </marker>
                    </defs>

                    {diagram.edges.map((edge) => {
                        const from = nodesById.get(edge.from);
                        const to = nodesById.get(edge.to);

                        if (!from || !to) {
                            return null;
                        }

                        const fromPos = positionOf(from);
                        const toPos = positionOf(to);
                        const geometry = edgeGeometry(fromPos, toPos, from.col, to.col);
                        const dashed = edge.async === true;
                        const labelLines = wrapEdgeLabel(edge.label);
                        const labelWidth = Math.max(...labelLines.map((line) => line.length)) * 5.7 + 14;
                        const labelHeight = labelLines.length * 11 + 4;
                        const textTop = geometry.labelY - (labelLines.length - 1) * 5.5;

                        return (
                            <g key={`${edge.from}-${edge.to}-${edge.label}`}>
                                <path
                                    d={geometry.d}
                                    fill="none"
                                    markerEnd={`url(#${markerId})`}
                                    stroke="#6B7280"
                                    strokeDasharray={dashed ? "4 4" : undefined}
                                    strokeWidth="1.25"
                                />
                                <rect
                                    fill="#111114"
                                    height={labelHeight}
                                    rx="2"
                                    width={labelWidth}
                                    x={geometry.labelX - labelWidth / 2}
                                    y={geometry.labelY - labelHeight / 2 - 2}
                                />
                                <text
                                    fill="#A0A0A8"
                                    fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                                    fontSize="9.5"
                                    textAnchor="middle"
                                    x={geometry.labelX}
                                    y={textTop}
                                >
                                    {labelLines.map((line, lineIndex) => (
                                        <tspan dx="0" dy={lineIndex === 0 ? 0 : "11"} key={line} x={geometry.labelX}>
                                            {line}
                                        </tspan>
                                    ))}
                                </text>
                            </g>
                        );
                    })}

                    {diagram.nodes.map((node) => {
                        const { x, y } = positionOf(node);
                        const lines = wrap(node.label);
                        const color = KIND_COLOR[node.kind];

                        return (
                            <g key={node.id}>
                                <title>{node.label}</title>
                                <rect fill="#0E0E11" height={NODE_H} rx="4" stroke={color} strokeOpacity="0.55" strokeWidth="1.1" width={NODE_W} x={x} y={y} />
                                <rect fill={color} height={NODE_H - 14} rx="1" width="2.5" x={x + 5} y={y + 7} />
                                {lines.map((line, index) => (
                                    <text
                                        fill="#F2F3F8"
                                        fontFamily="Geist, ui-sans-serif, system-ui, sans-serif"
                                        fontSize="11.5"
                                        fontWeight="500"
                                        key={`${node.id}-${line}`}
                                        textAnchor="middle"
                                        x={x + NODE_W / 2 + 3}
                                        y={y + NODE_H / 2 + lineOffset(lines.length, index)}
                                    >
                                        {line}
                                    </text>
                                ))}
                            </g>
                        );
                    })}
                </svg>
            </div>
            <figcaption className="sr-only">{description}</figcaption>
        </figure>
    );
};

export { PatternDiagramView };
