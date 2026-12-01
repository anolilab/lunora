/**
 * The policy packs the consent routes serve. Matching, fingerprints and the init body come from `@c15t/schema`,
 * the code the c15t backend runs, so a pack resolves to the id and fingerprints the docs client was captured
 * with. This module fixes the hosting value and keeps the set of packs being served.
 */
import { extractConsentRequestInputs } from "@c15t/schema/geo";
import { buildConsentManifestFromConfig, recommendedPolicyRules, resolveInitFromManifest, resolvePolicyResolutionFromManifest } from "@c15t/schema/types";
import { baseTranslations } from "@c15t/translations/all";

type PolicyRules = NonNullable<Parameters<typeof buildConsentManifestFromConfig>[0]["policyRules"]>;

type ConsentManifest = Awaited<ReturnType<typeof buildConsentManifestFromConfig>>;

type InitBody = ReturnType<typeof resolveInitFromManifest>;

interface ConsentPolicies {
    /** The pack ids being served. A record made under any other id is not the latest. */
    readonly ids: ReadonlySet<string>;
    /** A rule set that does not build is reported on the manifest as `policyFailure`, so this never rejects. */
    readonly manifest: Promise<ConsentManifest>;
}

const createConsentPolicies = (rules: PolicyRules = recommendedPolicyRules()): ConsentPolicies => {
    return {
        ids: new Set(rules.map((rule) => rule.id)),
        manifest: buildConsentManifestFromConfig({ hosting: "self-hosted", policyRules: rules }),
    };
};

/** The location the request states, from the edge headers the docs client sends (plan 695 D9). */
const locationOf = (headers: Headers): { country: null | string; region: null | string } => {
    const { country, region } = extractConsentRequestInputs(headers);

    return { country: country ?? null, region: region ?? null }; // eslint-disable-line unicorn/no-null -- the schema's location input takes null for an absent value
};

/** The pack the request's location gets, or `undefined` when no pack applies. */
const policyIdFor = async (policies: ConsentPolicies, headers: Headers): Promise<string | undefined> => {
    const { country, region } = locationOf(headers);
    const resolution = resolvePolicyResolutionFromManifest(await policies.manifest, { countryCode: country, regionCode: region });

    return resolution.status === "matched" ? resolution.policy.id : undefined;
};

/** The `GET /init` body: the location, the pack that applies, and the strings in the visitor's language. */
const initBody = async (policies: ConsentPolicies, headers: Headers): Promise<InitBody> => {
    const { country, region } = locationOf(headers);
    // An empty header counts as absent, so the visitor gets English, as the backend reads it.
    const acceptLanguage = headers.get("accept-language") ?? "";

    return resolveInitFromManifest(await policies.manifest, { country, language: acceptLanguage || "en", region }, { baseTranslations });
};

export type { ConsentPolicies, PolicyRules };
export { createConsentPolicies, initBody, policyIdFor };
