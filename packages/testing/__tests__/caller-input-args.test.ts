import { defineSchema, initLunora, v } from "@lunora/server";
import { afterEach, describe, expect, it } from "vitest";

import { lunoraTest } from "../src/index";
import trackHarnesses from "./harness-tracker";

const { query } = initLunora.dataModel().create();

/** Defaults `draft`: a caller may omit it, the handler always gets it. */
const draftSchema = {
    "~standard": {
        types: undefined as unknown as { input: { draft?: boolean; title: string }; output: { draft: boolean; title: string } },
        validate: (value: unknown) => {
            return { value: { draft: false, ...(value as { draft?: boolean; title: string }) } };
        },
        vendor: "test",
        version: 1 as const,
    },
};

const isDraft = query.input({ post: v.object({ body: v.from(draftSchema) }) }).query(({ args }) => args.post.body.draft);

const harnesses = trackHarnesses();

describe("harness caller args", () => {
    afterEach(() => {
        harnesses.closeAll();
    });

    it("takes the schema input and runs the handler on its output", async () => {
        expect.assertions(1);

        const t = harnesses.track(lunoraTest(defineSchema({})));

        // Compiles only because the harness takes the input: `draft` is omitted.
        await expect(t.query(isDraft, { post: { body: { title: "hi" } } })).resolves.toBe(false);
    });
});
