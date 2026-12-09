import { describe, expect, it, vi } from "vitest";

import type { source } from "@/lib/docs-source";
import { Route } from "@/routes/llms[.]mdx.docs.$";

// The real source reads a fumadocs-mdx virtual module that only the Vite plugin
// can serve; the handler's not-found path needs nothing but a lookup that misses.
vi.mock(import("@/lib/docs-source"), () => {
    // The handler reaches only `getPage`; the rest of the loader is never read.
    return { source: { getPage: () => undefined } as unknown as typeof source };
});

type GetHandler = (context: { params: { _splat?: string } }) => Promise<Response>;

const get = (Route.options.server?.handlers as { GET: GetHandler }).GET;

describe("/llms.mdx/docs/$", () => {
    it("answers an unknown page with a 404, not a thrown error", async () => {
        expect.assertions(2);

        const response = await get({ params: { _splat: "does/not/exist" } });

        expect(response.status).toBe(404);
        expect(response.headers.get("content-type")).toContain("text/markdown");
    });
});
