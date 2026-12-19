/**
 * The policy packs the consent routes serve. Matching, fingerprints and the init body come from `@c15t/schema`,
 * the code the c15t backend runs, so a pack resolves to the id and fingerprints the docs client was captured
 * with. This module fixes the hosting value and keeps the set of packs being served.
 */
import { buildConsentManifestFromConfig, recommendedPolicyRules, resolveInitFromManifest, resolvePolicyResolutionFromManifest } from "@c15t/schema/types";
import { baseTranslations } from "@c15t/translations/all";

type PolicyRules = NonNullable<Parameters<typeof buildConsentManifestFromConfig>[0]["policyRules"]>;

type ConsentManifest = Awaited<ReturnType<typeof buildConsentManifestFromConfig>>;

type InitBody = ReturnType<typeof resolveInitFromManifest>;

/** Which request fields a pack's records keep. Off unless the pack's proof config turns them on. */
interface ProofConfig {
    readonly storeIp: boolean;
    readonly storeLanguage: boolean;
    readonly storeUserAgent: boolean;
}

interface ConsentPolicies {
    /** The categories each pack refuses under the Global Privacy Control signal, keyed by pack id. */
    readonly gpcDenied: ReadonlyMap<string, ReadonlyArray<string>>;
    /** The pack ids being served. A record made under any other id is not the latest. */
    readonly ids: ReadonlySet<string>;
    /** A rule set that does not build is reported on the manifest as `policyFailure`, so this never rejects. */
    readonly manifest: Promise<ConsentManifest>;
    /** The proof config of each pack, keyed by pack id. */
    readonly proof: ReadonlyMap<string, ProofConfig>;
}

const createConsentPolicies = (rules: PolicyRules = recommendedPolicyRules()): ConsentPolicies => {
    return {
        gpcDenied: new Map(rules.map((rule) => [rule.id, rule.privacySignals?.gpc?.denyCategories ?? []])),
        ids: new Set(rules.map((rule) => rule.id)),
        manifest: buildConsentManifestFromConfig({ hosting: "self-hosted", policyRules: rules }),
        proof: new Map(
            rules.map((rule) => [
                rule.id,
                {
                    storeIp: rule.proof?.storeIp === true,
                    storeLanguage: rule.proof?.storeLanguage === true,
                    storeUserAgent: rule.proof?.storeUserAgent === true,
                },
            ]),
        ),
    };
};

/**
 * The location, from the headers Cloudflare sets on the edge request. Cloudflare overwrites a client's own value of
 * these, so a visitor cannot choose a jurisdiction. The `@c15t/schema` helper reads client-settable headers first,
 * so it is not used here.
 */
const locationOf = (headers: Headers): { country: null | string; region: null | string } => {
    return { country: headers.get("cf-ipcountry"), region: headers.get("cf-region-code") };
};

/** The pack a request's location gets: what a decision made under it is checked against. */
interface ResolvedPolicy {
    /** The pack's own fingerprint. A client that saw an older text of the pack carries another one. */
    readonly fingerprint: string;
    readonly policyId: string;
    /** The optional categories the pack offers. `necessary` is always allowed and not listed. */
    readonly scope: ReadonlyArray<string>;
    /** `strict` refuses a grant outside `scope`; `permissive` only drops it. */
    readonly scopeMode: "permissive" | "strict";
}

/** The pack the request's location gets, or `undefined` when no pack applies. */
const resolvePolicy = async (policies: ConsentPolicies, headers: Headers): Promise<ResolvedPolicy | undefined> => {
    const { country, region } = locationOf(headers);
    const resolution = resolvePolicyResolutionFromManifest(await policies.manifest, { countryCode: country, regionCode: region });

    if (resolution.status !== "matched") {
        return undefined;
    }

    return {
        fingerprint: resolution.fingerprints.policy,
        policyId: resolution.policy.id,
        scope: resolution.policy.scope,
        scopeMode: resolution.policy.scopeMode === "strict" ? "strict" : "permissive",
    };
};

/** The `GET /init` body: the location, the pack that applies, and the strings in the visitor's language. */
const initBody = async (policies: ConsentPolicies, headers: Headers): Promise<InitBody> => {
    const { country, region } = locationOf(headers);
    // An empty header counts as absent, so the visitor gets English, as the backend reads it.
    const acceptLanguage = headers.get("accept-language") ?? "";

    return resolveInitFromManifest(await policies.manifest, { country, language: acceptLanguage || "en", region }, { baseTranslations });
};

export type { ConsentPolicies, PolicyRules, ResolvedPolicy };
export { createConsentPolicies, initBody, resolvePolicy };
