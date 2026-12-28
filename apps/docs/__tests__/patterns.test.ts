import { readdirSync, readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { patterns } from "@/data/patterns";

const contentDir = new URL("../src/content/patterns/", import.meta.url);

describe("patterns metadata", () => {
    it("has one metadata entry and one MDX body for every pattern", () => {
        expect.hasAssertions();

        const bodySlugs = readdirSync(contentDir)
            .filter((name) => name.endsWith(".mdx"))
            .map((name) => name.slice(0, -".mdx".length))
            .toSorted((a, b) => a.localeCompare(b));
        const metadataSlugs = patterns.map((pattern) => pattern.slug).toSorted((a, b) => a.localeCompare(b));

        expect(bodySlugs).toStrictEqual(metadataSlugs);
        expect(new Set(metadataSlugs).size).toBe(metadataSlugs.length);
    });

    it.each(patterns.map((pattern) => [pattern.slug, pattern] as const))("%s has valid diagram edges and content", (_slug, pattern) => {
        expect.hasAssertions();

        const nodeIds = new Set(pattern.diagram.nodes.map((node) => node.id));

        expect(nodeIds.size).toBe(pattern.diagram.nodes.length);
        expect(pattern.diagram.edges.length).toBeGreaterThan(0);
        expect(pattern.mapping.length).toBeGreaterThan(0);

        for (const edge of pattern.diagram.edges) {
            expect(nodeIds.has(edge.from)).toBe(true);
            expect(nodeIds.has(edge.to)).toBe(true);
        }

        const body = readFileSync(new URL(`${pattern.slug}.mdx`, contentDir), "utf8");

        expect(body).toContain("## When to use it");
        expect(body).toContain("## How it works");
        expect(body).toContain("## Common pitfalls");
        expect(body).toContain("```");
    });
});
