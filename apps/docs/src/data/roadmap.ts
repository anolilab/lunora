/**
 * Public roadmap for /roadmap. Hand-written from `plans/135-stable-1.0-roadmap.md`
 * and `plans/README.md`, which carry the internal detail; this file states only
 * what a user can expect. Update the status here when a plan ships there.
 */

type RoadmapStatus = "done" | "in-progress" | "planned";

interface RoadmapItem {
    description: string;
    status: RoadmapStatus;
    title: string;
}

interface RoadmapGroup {
    description: string;
    items: RoadmapItem[];
    title: string;
}

const STABLE_RELEASE: RoadmapGroup = {
    description: "The phases from today's alpha channel to a SemVer-committed 1.0.0 release.",
    items: [
        {
            description:
                "Core packages ship as stable 1.0; younger packages stay experimental and outside the SemVer promise. Experimental APIs are tagged, and the tiers are published on the versioning page.",
            status: "in-progress",
            title: "Decide the stable surface",
        },
        {
            description:
                "The Cloudflare runtime path runs on every merge, end-to-end tests run unconditionally, and coverage gates stop untested code from landing.",
            status: "done",
            title: "Verify the Workers runtime in CI",
        },
        {
            description:
                "Short-lived WebSocket admin tokens, rich argument types (bigint, Date, Map, Set, bytes) in live queries, typed HTTP streams, and a Next.js template.",
            status: "done",
            title: "Close runtime gaps",
        },
        {
            description:
                "Every stable package's public API is snapshotted and checked in CI, so a breaking change cannot ship as a patch, and the release train has been rehearsed.",
            status: "done",
            title: "Guard the public API",
        },
        {
            description: "A versioning policy, an upgrade guide from alpha, a production checklist, and migration guides from other backends.",
            status: "done",
            title: "Docs and onboarding",
        },
        {
            description: "Feature freeze on the stable packages, a beta bake period on real apps, then a coordinated 1.0.0 publish to npm latest.",
            status: "planned",
            title: "Beta, release candidate, 1.0.0",
        },
    ],
    title: "Road to 1.0",
};

const IN_FLIGHT: RoadmapGroup = {
    description: "Work that has started and ships in stages.",
    items: [
        {
            description: "Promote the experimental packages to stable one by one, each against the same gates as the core.",
            status: "in-progress",
            title: "Graduate experimental packages",
        },
        {
            description: "OpenID Connect (OIDC) single sign-on and SCIM user provisioning have shipped; SAML sign-in is next.",
            status: "in-progress",
            title: "Enterprise auth: SSO and SCIM",
        },
        {
            description: "Data-subject rights for apps that store personal data: export, erasure, retention, and legal holds.",
            status: "in-progress",
            title: "Privacy package",
        },
        {
            description: "Ask questions about your data and functions from inside Studio. Streaming answers are still to come.",
            status: "in-progress",
            title: "Studio assistant",
        },
        {
            description: "Handle offline writes that conflict when they replay, beyond what a mutation handler can already decide.",
            status: "in-progress",
            title: "Offline conflict resolution",
        },
        {
            description: "Managed deploys into your Cloudflare account or your own server, with spend guardrails and anomaly alerts.",
            status: "in-progress",
            title: "Lunora Cloud",
        },
    ],
    title: "In progress",
};

const NEXT: RoadmapGroup = {
    description: "Planned or being designed. Some wait on demand from real apps before they start.",
    items: [
        {
            description: "Use the local replica from every client adapter, not only React.",
            status: "planned",
            title: "Local replica in every client",
        },
        {
            description: "Define your own validated scalar types with v.custom.",
            status: "planned",
            title: "Custom scalar types",
        },
        {
            description: "A supported story for writes that span more than one shard.",
            status: "planned",
            title: "Cross-shard transactions",
        },
        {
            description: "A SaaS starter composed from registry items: auth, organizations, billing, and an admin area.",
            status: "planned",
            title: "SaaS kit",
        },
        {
            description: "Swap the queue backend behind the same typed producer and consumer API.",
            status: "planned",
            title: "Pluggable queue drivers",
        },
        {
            description: "Collaborative editing on CRDTs, video with Cloudflare Stream, and WebRTC calls.",
            status: "planned",
            title: "Collaboration and media",
        },
    ],
    title: "Next",
};

export const ROADMAP: RoadmapGroup[] = [STABLE_RELEASE, IN_FLIGHT, NEXT];

export type { RoadmapGroup, RoadmapItem, RoadmapStatus };
