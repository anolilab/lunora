import { initOutputSchema } from "@c15t/schema";
import { policyRulePresets } from "@c15t/schema/types";
import { describe, expect, it } from "vitest";

import { createConsentApi } from "../src/consent";
import memoryConsentStore from "./consent-store";
import { bannerExchanges, capturedInits, expectContract, readWire, required, without } from "./consent-wire";

// After every captured decision, so the refusal of a clock ahead of the client's does not reject them.
const NOW = 1_796_040_000_000;

const get = (path: string, headers: Record<string, string> = {}): Request => new Request(`https://docs.example${path}`, { headers });

const postJson = (body: unknown, headers: Record<string, string> = {}): Request =>
    new Request("https://docs.example/c15t/subjects", {
        body: JSON.stringify(body),
        headers: { "content-type": "application/json", ...headers },
        method: "POST",
    });

// The first banner decision with its policy and receipts removed, so the server has to choose the pack. A client that
// names no policy has not shown a banner, so it has no receipts either.
const withoutPolicy = without(required(bannerExchanges[0]).body, "choice", "fingerprint", "policyId");

describe("get /c15t/init against the captured docs-client bodies", () => {
    it.each(capturedInits.map((init) => [init.scenario, init] as const))("serves the captured body for %s", async (_name, init) => {
        const api = createConsentApi({ now: () => NOW, store: memoryConsentStore().store });

        const response = await api(get("/c15t/init", { "accept-language": init.acceptLanguage, "cf-ipcountry": init.countryCode }));
        const body = await readWire(response);

        expect(response.status).toBe(200);

        expectContract(initOutputSchema, body);

        expect(body).toStrictEqual(init.body);
    });
});

describe("get /c15t/init policy resolution", () => {
    it("ignores a country the visitor's own request header names, and uses the edge's", async () => {
        const api = createConsentApi({ now: () => NOW, store: memoryConsentStore().store });

        const body = await readWire(await api(get("/c15t/init", { "cf-ipcountry": "GB", "x-c15t-country": "US" })));

        expect(body).toMatchObject({ policyResolution: { policyId: "europe_opt_in", status: "matched" } });
    });

    it.each([
        ["GB, the captured default", { "cf-ipcountry": "GB" }, "europe_opt_in"],
        ["no location header, the strict fallback", {}, "europe_opt_in"],
        ["a US state with an opt-out pack", { "cf-ipcountry": "US", "cf-region-code": "CA" }, "us_privacy_states_opt_out"],
        ["Quebec, by region", { "cf-ipcountry": "CA", "cf-region-code": "QC" }, "quebec_opt_in"],
        ["a country no opt-in pack covers", { "cf-ipcountry": "JP" }, "world_none"],
    ])("resolves %s", async (_name, headers, policyId) => {
        const api = createConsentApi({ now: () => NOW, store: memoryConsentStore().store });

        const body = await readWire(await api(get("/c15t/init", headers)));

        expect(body).toMatchObject({ policyResolution: { policyId, status: "matched" } });
    });

    it("serves the strings in the visitor's language, and English for one it does not carry", async () => {
        const api = createConsentApi({ now: () => NOW, store: memoryConsentStore().store });

        const german = await readWire(await api(get("/c15t/init", { "accept-language": "de-DE", "cf-ipcountry": "DE" })));
        const unknown = await readWire(await api(get("/c15t/init", { "accept-language": "xx-ZZ", "cf-ipcountry": "DE" })));

        expect(german).toMatchObject({ translations: { language: "de" } });
        expect(unknown).toMatchObject({ translations: { language: "en" } });
    });

    it("reports a failed resolution when the configured packs do not build", async () => {
        // The IAB pack needs the IAB block of the config, which this API does not serve, so the rule set is refused.
        const api = createConsentApi({ now: () => NOW, policyRules: [policyRulePresets.europeIab()], store: memoryConsentStore().store });

        const body = await readWire(await api(get("/c15t/init", { "cf-ipcountry": "DE" })));

        expect(body).toMatchObject({ policyResolution: { reason: "invalid-configuration", status: "failed" } });
    });
});

describe("post /c15t/subjects under the served packs", () => {
    it("records a post that names no policy under the pack its location gets", async () => {
        const memory = memoryConsentStore();
        const api = createConsentApi({ now: () => NOW, store: memory.store });

        const response = await api(postJson(withoutPolicy, { "cf-ipcountry": "JP" }));

        expect(response.status).toBe(200);
        expect([...memory.records.values()]).toMatchObject([{ policyId: "world_none" }]);
    });

    it("refuses a post that names no policy when no served pack covers its location", async () => {
        const memory = memoryConsentStore();
        const api = createConsentApi({ now: () => NOW, policyRules: [policyRulePresets.quebecOptIn()], store: memory.store });

        const response = await api(postJson(withoutPolicy));

        expect(response.status).toBe(400);
        await expect(readWire(response)).resolves.toMatchObject({ cause: { code: "POLICY_UNRESOLVED" } });
        expect(memory.records.size).toBe(0);
    });

    it("marks a record under a pack that is no longer served as not the latest", async () => {
        const memory = memoryConsentStore();
        const api = createConsentApi({ now: () => NOW, store: memory.store });
        const exchange = required(bannerExchanges[0]);
        await api(postJson(exchange.body));
        for (const [consentId, record] of memory.records) {
            memory.records.set(consentId, { ...record, policyId: "retired_pack" });
        }

        const body = await readWire(await api(get(`/c15t/subjects/${exchange.body.subjectId}`)));

        expect(body).toMatchObject({ consents: [{ isLatestPolicy: false, policyId: "retired_pack" }] });
    });
});
