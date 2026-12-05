import { describe, expect, it } from "vitest";

import { SchedulerDO } from "../src/scheduler-do";
import { post } from "./blocking-scheduler";
import { createFakeState } from "./fake-state";

const schedule = async (env: Record<string, unknown>): Promise<{ body: { code?: string; error?: { code?: string } }; status: number }> => {
    const scheduler = new SchedulerDO(createFakeState(), env);
    const response = await scheduler.fetch(post("/schedule", { args: {}, functionPath: "jobs.run", id: "job", scheduledFor: Date.now() + 60_000 }));

    return { body: await response.json(), status: response.status };
};

describe("schedule without a dispatch credential", () => {
    it("refuses up front, naming both variables, when neither is set", async () => {
        expect.assertions(3);

        const { body, status } = await schedule({ LUNORA_ORIGIN_URL: "https://app.test" });

        expect(status).toBe(500);
        expect(JSON.stringify(body)).toContain("SCHEDULER_AUTH_NOT_CONFIGURED");
        expect(JSON.stringify(body)).toMatch(/LUNORA_SCHEDULER_SECRET.*LUNORA_ADMIN_TOKEN/u);
    });

    it("treats an empty value as unset", async () => {
        expect.assertions(1);

        const { status } = await schedule({ LUNORA_ADMIN_TOKEN: "", LUNORA_ORIGIN_URL: "https://app.test", LUNORA_SCHEDULER_SECRET: "" });

        expect(status).toBe(500);
    });

    it("treats a whitespace-only scheduler secret as unset", async () => {
        expect.assertions(1);

        const { status } = await schedule({ LUNORA_ORIGIN_URL: "https://app.test", LUNORA_SCHEDULER_SECRET: "   " });

        expect(status).toBe(500);
    });

    it("refuses an admin token with surrounding whitespace, which the receiver can never match", async () => {
        expect.assertions(1);

        const { status } = await schedule({ LUNORA_ADMIN_TOKEN: " token ", LUNORA_ORIGIN_URL: "https://app.test" });

        expect(status).toBe(500);
    });

    it("treats a whitespace-only admin token as unset, since the receiver can never match it", async () => {
        expect.assertions(1);

        const { status } = await schedule({ LUNORA_ADMIN_TOKEN: "   ", LUNORA_ORIGIN_URL: "https://app.test" });

        expect(status).toBe(500);
    });

    it.each([{ LUNORA_SCHEDULER_SECRET: "s" }, { LUNORA_ADMIN_TOKEN: "t" }])("accepts a job when %o is set", async (credential) => {
        expect.assertions(1);

        const { status } = await schedule({ LUNORA_ORIGIN_URL: "https://app.test", ...credential });

        expect(status).toBe(200);
    });
});
