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
                "Core packages target stable 1.0, and adapters such as auth, storage and queues join them once they pass the same gates. Younger packages stay experimental and outside the SemVer promise. The tiers are provisional and published on the versioning page.",
            status: "in-progress",
            title: "Decide the stable surface",
        },
        {
            description:
                "CI runs the Cloudflare runtime suites and most end-to-end suites on pull requests that touch them, reruns all of them nightly, and holds coverage thresholds on the measured packages.",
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
                "Every stable package's exported API is snapshotted, and CI fails when an export changes without a snapshot update, so the change shows up in review. The release train has been rehearsed.",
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
            description:
                "OpenID Connect (OIDC) single sign-on and SCIM user provisioning have shipped. SAML sign-in depends on it running on Workers and is not committed yet.",
            status: "in-progress",
            title: "Enterprise auth: SSO and SCIM",
        },
        {
            description: "Data-subject rights for apps that store personal data: export, erasure, retention, and legal holds.",
            status: "in-progress",
            title: "Privacy package",
        },
        {
            description: "Ask questions about your data and functions from inside Studio, with the answer streamed in as the model writes it.",
            status: "done",
            title: "Studio assistant",
        },
        {
            description:
                "The saas template (lunora init -t saas) is usable today: organizations, projects, activity, and an admin area. Composing it from registry items continues.",
            status: "in-progress",
            title: "SaaS kit",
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
            description: "Build the local replica into the client adapters, starting with React, where a standalone hook exists today.",
            status: "planned",
            title: "Local replica in every client",
        },
        {
            description: "Define your own validated scalar types with v.custom.",
            status: "planned",
            title: "Custom scalar types",
        },
        {
            description:
                "Writes across shards are not atomic today. A design spike decides between a saga-style primitive and a documented, lint-enforced boundary.",
            status: "planned",
            title: "Cross-shard write guarantees",
        },
        {
            description:
                "Today a queued offline write replays through its mutation handler, which resolves the conflict. If the handler rejects it, the write is dropped and the client reports it through onMutationSettled. A client-side recovery hook comes only if an app needs a merge the handler cannot express.",
            status: "planned",
            title: "Offline conflict recovery",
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
