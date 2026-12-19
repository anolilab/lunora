import { buildConsentManifestFromConfig, policyRulePresets, resolvePolicyResolutionFromManifest } from "@c15t/schema/types";
import { describe, expect, it } from "vitest";

import { createConsentApi } from "../src/consent";
import memoryConsentStore from "./consent-store";
import { bannerExchanges, fingerprintFor, readWire, required, without } from "./consent-wire";

// After every captured decision, so the refusal of a clock ahead of the client's does not reject them.
const NOW = 1_796_040_000_000;

const RECEIPT_BASIS = { fingerprint: "a35ac43b3d435b98441c5c39ccb3879d59d813fd9185d5fa9e3cfc08385412a9", kind: "choice-v1" };

const receipt = (value: boolean, confirmedAt = NOW - 1000) => {
    return { basis: RECEIPT_BASIS, confirmedAt, value };
};

const post = (body: unknown, headers: Record<string, string> = {}): Request =>
    new Request("https://docs.example/c15t/subjects", {
        body: JSON.stringify(body),
        headers: { "content-type": "application/json", ...headers },
        method: "POST",
    });

/** The captured first banner decision: five preferences, a receipt for each optional one, the recommended GB pack. */
const europeBody = (): Record<string, unknown> => {
    return { ...required(bannerExchanges[0]).body };
};

/** The pack the statistics preset serves in the UK: strict, and its scope is `measurement` alone. */
const STATISTICS = [policyRulePresets.ukStatistics(), policyRulePresets.worldNone()];

const statisticsBody = async (overrides: Record<string, unknown>): Promise<Record<string, unknown>> => {
    const manifest = await buildConsentManifestFromConfig({ hosting: "self-hosted", policyRules: STATISTICS });
    const resolution = resolvePolicyResolutionFromManifest(manifest, { countryCode: "GB", regionCode: null });

    if (resolution.status !== "matched") {
        throw new Error("the statistics pack did not match");
    }

    return {
        ...without(europeBody(), "choice"),
        consentAction: "custom",
        fingerprint: resolution.fingerprints.policy,
        model: "opt-out",
        policyId: resolution.policyId,
        preferences: { measurement: true, necessary: true },
        ...overrides,
    };
};

const strictApi = () => {
    const memory = memoryConsentStore();

    return { api: createConsentApi({ now: () => NOW, policyRules: STATISTICS, store: memory.store }), ...memory };
};

const defaultApi = () => {
    const memory = memoryConsentStore();

    return { api: createConsentApi({ now: () => NOW, store: memory.store }), ...memory };
};

describe("post /c15t/subjects: a strict pack's scope", () => {
    it("refuses a grant outside the scope that the client claims to have shown", async () => {
        const { api, records } = strictApi();
        const body = await statisticsBody({
            choice: { categories: { marketing: receipt(true), measurement: receipt(true) }, version: 3 },
            preferences: { marketing: true, measurement: true, necessary: true },
        });

        const response = await api(post(body, { "cf-ipcountry": "GB" }));

        expect(response.status).toBe(400);
        await expect(readWire(response)).resolves.toMatchObject({ cause: { code: "PURPOSE_NOT_ALLOWED" } });
        expect(records.size).toBe(0);
    });

    it("refuses a grant outside the scope when the client sends no receipts at all", async () => {
        const { api, records } = strictApi();
        const body = await statisticsBody({ preferences: { marketing: true, measurement: true, necessary: true } });

        const response = await api(post(body, { "cf-ipcountry": "GB" }));

        expect(response.status).toBe(400);
        await expect(readWire(response)).resolves.toMatchObject({ cause: { code: "PURPOSE_NOT_ALLOWED" } });
        expect(records.size).toBe(0);
    });

    it("drops a grant outside the scope that carries no receipt, and stores the rest", async () => {
        const { api, records } = strictApi();
        const body = await statisticsBody({
            choice: { categories: { measurement: receipt(true) }, version: 3 },
            preferences: { marketing: true, measurement: true, necessary: true },
        });

        const response = await api(post(body, { "cf-ipcountry": "GB" }));

        expect(response.status).toBe(200);
        expect([...records.values()][0]?.preferences).toStrictEqual({ measurement: true, necessary: true });
        await expect(readWire(response)).resolves.toMatchObject({ appliedPreferences: { measurement: true, necessary: true } });
    });

    it("keeps a withdrawal of a category outside the scope", async () => {
        const { api, records } = strictApi();
        const body = await statisticsBody({ preferences: { marketing: false, measurement: true, necessary: true } });

        const response = await api(post(body, { "cf-ipcountry": "GB" }));

        expect(response.status).toBe(200);
        expect([...records.values()][0]?.preferences).toStrictEqual({ marketing: false, measurement: true, necessary: true });
    });
});

describe("post /c15t/subjects: choice receipts", () => {
    it("refuses a receipt that disagrees with the preference for its category", async () => {
        const { api, records } = defaultApi();
        const body = europeBody();
        const choice = body.choice as { categories: Record<string, unknown>; version: number };

        const response = await api(post({ ...body, choice: { ...choice, categories: { ...choice.categories, marketing: receipt(false) } } }));

        expect(response.status).toBe(400);
        await expect(readWire(response)).resolves.toMatchObject({ cause: { code: "CHOICE_PREFERENCE_MISMATCH" } });
        expect(records.size).toBe(0);
    });

    it("refuses a receipt that grants a category outside the pack's scope", async () => {
        const { api, records } = strictApi();
        const body = await statisticsBody({
            choice: { categories: { marketing: receipt(true), measurement: receipt(true) }, version: 3 },
            preferences: { measurement: true, necessary: true },
        });

        const response = await api(post(body, { "cf-ipcountry": "GB" }));

        expect(response.status).toBe(400);
        await expect(readWire(response)).resolves.toMatchObject({ cause: { code: "CHOICE_OUT_OF_SCOPE" } });
        expect(records.size).toBe(0);
    });

    it("refuses a receipt dated more than ten minutes ahead of the server's clock", async () => {
        const { api, records } = defaultApi();
        const body = europeBody();
        const choice = body.choice as { categories: Record<string, unknown>; version: number };

        const response = await api(post({ ...body, choice: { ...choice, categories: { ...choice.categories, marketing: receipt(true, NOW + 601_000) } } }));

        expect(response.status).toBe(400);
        await expect(readWire(response)).resolves.toMatchObject({ cause: { code: "INPUT_VALIDATION_FAILED" } });
        expect(records.size).toBe(0);
    });

    it("accepts a receipt of a grant that the Global Privacy Control signal then refuses", async () => {
        const { api, records } = defaultApi();
        const body = {
            ...without(europeBody(), "choice"),
            choice: { categories: { marketing: receipt(true) }, version: 3 },
            fingerprint: await fingerprintFor("US", "CA"),
            gpc: true,
            model: "opt-out",
            policyId: "us_privacy_states_opt_out",
            preferences: { marketing: true, necessary: true },
        };

        const response = await api(post(body, { "cf-ipcountry": "US", "cf-region-code": "CA" }));

        expect(response.status).toBe(200);
        expect([...records.values()][0]?.preferences).toStrictEqual({ marketing: false, necessary: true });
    });
});

describe("post /c15t/subjects: the policy the client names", () => {
    it("refuses a policy text the pack no longer has, as stale, and stores nothing", async () => {
        const { api, records } = defaultApi();

        const response = await api(post({ ...europeBody(), fingerprint: "0".repeat(64) }));

        expect(response.status).toBe(422);
        await expect(readWire(response)).resolves.toMatchObject({ cause: { code: "STALE_POLICY", reason: "decision-mismatch" } });
        expect(records.size).toBe(0);
    });

    it("refuses a policy named without its fingerprint", async () => {
        const { api, records } = defaultApi();
        const response = await api(post(without(europeBody(), "fingerprint")));

        expect(response.status).toBe(422);
        await expect(readWire(response)).resolves.toMatchObject({ cause: { code: "STALE_POLICY", reason: "incomplete-inputs" } });
        expect(records.size).toBe(0);
    });

    it("refuses a fingerprint named without its policy", async () => {
        const { api, records } = defaultApi();
        const response = await api(post(without(europeBody(), "policyId")));

        expect(response.status).toBe(422);
        await expect(readWire(response)).resolves.toMatchObject({ cause: { code: "STALE_POLICY", reason: "incomplete-inputs" } });
        expect(records.size).toBe(0);
    });
});
