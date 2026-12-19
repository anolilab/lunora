/** The captured client fixture, and the wire helpers the route tests share: loading, dates, and contract checks. */
import { readFileSync } from "node:fs";

import { buildConsentManifestFromConfig, recommendedPolicyRules, resolvePolicyResolutionFromManifest } from "@c15t/schema/types";
import type { GenericSchema } from "valibot";
import { safeParse } from "valibot";
import { expect } from "vitest";

interface CapturedExchange {
    readonly body: Record<string, unknown> & { readonly domain: string; readonly subjectId: string };
    readonly index: number;
    readonly response: Record<string, unknown>;
    readonly scenario: string;
    readonly status: number;
}

const captured = JSON.parse(readFileSync(new URL("fixtures/c15t-3.3.0-subjects.json", import.meta.url), "utf8")) as { exchanges: CapturedExchange[] };

/** The `GET /init` bodies the docs client received from the backend, one per language. */
const capturedInits = JSON.parse(readFileSync(new URL("fixtures/c15t-3.3.0-init.json", import.meta.url), "utf8")) as ReadonlyArray<{
    readonly acceptLanguage: string;
    readonly body: Record<string, unknown>;
    readonly countryCode: string;
    readonly scenario: string;
}>;

/** The captured client requests for the default cookie banner. The IAB request is checked on its own. */
const bannerExchanges = captured.exchanges.filter((exchange) => exchange.body.model !== "iab");

/** The fingerprint of the pack a location gets from the recommended rule set, as a client holding that `/init` body sends it. */
const fingerprintFor = async (country: string, region: null | string = null): Promise<string> => {
    const manifest = await buildConsentManifestFromConfig({ hosting: "self-hosted", policyRules: recommendedPolicyRules() });
    const resolution = resolvePolicyResolutionFromManifest(manifest, { countryCode: country, regionCode: region });

    if (resolution.status !== "matched") {
        throw new Error(`no pack matched ${country}`);
    }

    return resolution.fingerprints.policy;
};

/** A copy of a wire body without the named fields, for a request a client would send without them. */
const without = (body: Record<string, unknown>, ...keys: string[]): Record<string, unknown> =>
    Object.fromEntries(Object.entries(body).filter(([key]) => !keys.includes(key)));

/** A fixture row the file names by position. A missing row is a broken fixture, so it fails here rather than later. */
const required = <T>(value: T | undefined): T => {
    if (value === undefined) {
        throw new Error("the captured fixture is missing a row");
    }

    return value;
};

/** A wire body with its ISO timestamps revived, the way the client's own decoder sees them. */
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u;
const readWire = async (response: Response): Promise<Record<string, unknown>> =>
    JSON.parse(await response.text(), (_key, value: unknown) => (typeof value === "string" && ISO.test(value) ? new Date(value) : value)) as Record<
        string,
        unknown
    >;

/** Validates a wire body against a `@c15t/schema` output schema, and fails with the issues when it does not match. */
const expectContract = (schema: GenericSchema, body: unknown): void => {
    const result = safeParse(schema, body);

    expect(result.issues ?? [], "contract issues").toStrictEqual([]);
    expect(result.success).toBe(true);
};

export { bannerExchanges, captured, capturedInits, expectContract, fingerprintFor, readWire, required, without };
