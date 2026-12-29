import { sha256Hex } from "../deploy/keys";
import readJson from "../read-json";

/**
 * Custom-domain DNS verification (Zeitwork's flow adapted). A
 * domain is verified when its `_lunora.&lt;hostname>` TXT record equals the
 * domain row's token AND the hostname resolves toward the platform (CNAME to
 * the app domain, or any resolution when `platformTargets` is empty). Pure
 * over an injected DNS-over-HTTPS resolver, so it unit-tests without network.
 */

export interface DnsAnswer {
    data: string;
    type: number;
}

/** The answer records, empty when the name has none — or `undefined` when no answer arrived, which says nothing about the name. */
export type DnsResolve = (name: string, type: "CNAME" | "TXT") => Promise<DnsAnswer[] | undefined>;

/** TXT record label prefix carrying the verification token. */
export const TXT_PREFIX = "_lunora";

/** The form a hostname is stored, routed and verified in. */
export const normalizeHostname = (hostname: string): string => hostname.toLowerCase().trim();

/**
 * An organization's TXT token for a hostname. Derived rather than random, so it
 * exists before the organization's claim does: the owner of a hostname another
 * organization holds publishes it first, and `POST /v1/domains` reads it to let
 * that owner displace the unverified claim.
 */
export const domainTxtToken = (organizationId: string, hostname: string): Promise<string> =>
    sha256Hex(`lunora-domain\0${organizationId}\0${normalizeHostname(hostname)}`);

/**
 * Build a resolver over Cloudflare's DNS-over-HTTPS JSON API (1.1.1.1).
 * Injectable fetch for tests. Never throws: a lookup the resolver did not
 * answer (unreachable, 429, 5xx, not JSON) is `undefined`, so an outage of the
 * resolver is not read as a missing record.
 */
export const createDohResolver =
    (fetchImpl: typeof fetch = fetch): DnsResolve =>
    async (name, type) => {
        try {
            const url = `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=${type}`;
            const response = await fetchImpl(url, { headers: { accept: "application/dns-json" } });

            if (!response.ok) {
                return undefined;
            }

            const { Answer: answers } = await readJson<{ Answer?: DnsAnswer[] }>(response);

            return answers ?? [];
        } catch {
            return undefined;
        }
    };

const TRAILING_DOT = /\.$/u;

const stripQuotesAndDot = (value: string): string => value.replaceAll('"', "").replace(TRAILING_DOT, "").toLowerCase();

export interface VerifyDomainOptions {
    /** Hostnames the domain must CNAME toward (e.g. the app apex). Empty = skip the pointing check. */
    platformTargets?: ReadonlyArray<string>;
    resolve: DnsResolve;
    /** Expected `_lunora.&lt;hostname>` TXT value. */
    txtToken: string;
}

export interface VerifyDomainResult {
    pointing: boolean;
    txtOk: boolean;
    /** `undefined` when a lookup went unanswered and no answered one already fails the domain: not judged. */
    verified: boolean | undefined;
}

/** Check the TXT token and (optionally) that the hostname CNAMEs at the platform. */
export const verifyDomain = async (hostname: string, options: VerifyDomainOptions): Promise<VerifyDomainResult> => {
    const host = hostname.toLowerCase();
    const txtAnswers = await options.resolve(`${TXT_PREFIX}.${host}`, "TXT");
    const txtOk = (txtAnswers ?? []).some((answer) => stripQuotesAndDot(answer.data) === options.txtToken.toLowerCase());

    const targets = (options.platformTargets ?? []).map((target) => target.toLowerCase());
    let pointing = targets.length === 0;
    let pointingAnswered = true;

    if (!pointing) {
        const cnameAnswers = await options.resolve(host, "CNAME");

        pointingAnswered = cnameAnswers !== undefined;
        pointing = (cnameAnswers ?? []).some((answer) => {
            const target = stripQuotesAndDot(answer.data);

            return targets.some((expected) => target === expected || target.endsWith(`.${expected}`));
        });
    }

    // One answered lookup without its record fails the domain, whatever the other did.
    const missing = (txtAnswers !== undefined && !txtOk) || (pointingAnswered && !pointing);
    const verified = txtOk && pointing;

    return { pointing, txtOk, verified: verified || missing ? verified : undefined };
};
