/**
 * Mirror the deployment config's top-level D1 / KV / R2 bindings into the SvelteKit / Nuxt dev
 * sidecar's `wrangler.dev.jsonc`. That sidecar's worker hosts the actions, and its config is
 * hand-written: a binding declared only in `wrangler.jsonc` would be missing from every action in
 * `lunora dev`, and `--remote-data` would have nothing to proxy.
 *
 * Lunora owns an entry it wrote, recorded in `package.json` `lunora.devBindings` (section →
 * binding names): an owned entry follows the deployment config and goes when the binding does.
 * Every other entry is hand-written and never touched; one that claims a mirrored binding wins.
 */
import { existsSync } from "node:fs";

import { parse as parseJsonc } from "jsonc-parser";

import { applyModify } from "../jsonc-edit";
import join from "../path";
import type { Manifest } from "./lunora-manifest";
import { canonical, recordManifestKey } from "./lunora-manifest";
import { DEV_CONFIG } from "./reconcile-services";
import { readWranglerJsonc } from "./wrangler-path";

const DEV_RESOURCES_RECORD = "devBindings";

const DEV_RESOURCE_SECTIONS = ["d1_databases", "kv_namespaces", "r2_buckets"] as const;

type DevResourceSection = (typeof DEV_RESOURCE_SECTIONS)[number];

/** Section → the binding names Lunora wrote into the dev config. */
type OwnedDevResources = Partial<Record<DevResourceSection, string[]>>;

type ResourceShape = Partial<Record<DevResourceSection, unknown>>;

interface MirrorResult {
    added: string[];
    /** `section/BINDING` of each hand-written entry that differs from the deployment entry of that binding. */
    conflicts: string[];
    owned: OwnedDevResources;
    text: string;
    updated: string[];
}

const entriesOf = (shape: ResourceShape | undefined, section: DevResourceSection): unknown[] => {
    const entries = shape?.[section];

    return Array.isArray(entries) ? entries : [];
};

const bindingOf = (entry: unknown): string =>
    typeof entry === "object" && entry !== null && typeof (entry as { binding?: unknown }).binding === "string" ? (entry as { binding: string }).binding : "";

/**
 * Bring `current`'s D1 / KV / R2 sections in line with `source`'s, keeping every entry not in
 * `owned`. Pure: `text` is `current`'s file text, returned rewritten.
 */
const mirrorResourceBindings = (text: string, current: ResourceShape, source: ResourceShape, owned: OwnedDevResources): MirrorResult => {
    const result: MirrorResult = { added: [], conflicts: [], owned: {}, text, updated: [] };

    for (const section of DEV_RESOURCE_SECTIONS) {
        const ownedNames = new Set(owned[section]);
        const entries = entriesOf(current, section);
        const handWritten = entries.filter((entry) => !ownedNames.has(bindingOf(entry)));
        const handWrittenNames = new Set(handWritten.map((entry) => bindingOf(entry)));
        const previous = new Map(entries.filter((entry) => ownedNames.has(bindingOf(entry))).map((entry) => [bindingOf(entry), entry]));
        const desired = new Map<string, unknown>();

        for (const entry of entriesOf(source, section)) {
            const name = bindingOf(entry);

            if (name !== "" && !desired.has(name)) {
                desired.set(name, entry);
            }
        }

        const ours = [...desired].filter(([name]) => !handWrittenNames.has(name));
        const added = ours.filter(([name]) => !previous.has(name)).map(([name]) => `${section}/${name}`);
        const updated = [
            ...ours.filter(([name, entry]) => previous.has(name) && canonical(previous.get(name)) !== canonical(entry)).map(([name]) => `${section}/${name}`),
            ...[...previous.keys()].filter((name) => !desired.has(name)).map((name) => `${section}/${name} (removed)`),
        ];

        result.conflicts.push(
            ...handWritten
                .filter((entry) => desired.has(bindingOf(entry)) && canonical(entry) !== canonical(desired.get(bindingOf(entry))))
                .map((entry) => `${section}/${bindingOf(entry)}`),
        );

        if (added.length > 0 || updated.length > 0) {
            const next = [...handWritten, ...ours.map(([, entry]) => entry)];

            // An emptied list goes rather than lingering as `[]`.
            result.text = applyModify(result.text, [section], next.length === 0 ? undefined : next);
        }

        result.added.push(...added);
        result.updated.push(...updated);

        if (ours.length > 0) {
            result.owned[section] = ours.map(([name]) => name).toSorted((a, b) => a.localeCompare(b));
        }
    }

    return result;
};

/** The recorded ownership, or `{}` when it is absent or malformed. */
const readOwnedDevResources = (manifest: Manifest | undefined): OwnedDevResources => {
    const recorded = manifest?.lunora?.[DEV_RESOURCES_RECORD];

    if (typeof recorded !== "object" || recorded === null || Array.isArray(recorded)) {
        return {};
    }

    const owned: OwnedDevResources = {};

    for (const section of DEV_RESOURCE_SECTIONS) {
        const names: unknown = (recorded as Record<string, unknown>)[section];

        if (Array.isArray(names) && names.every((name) => typeof name === "string")) {
            owned[section] = names;
        }
    }

    return owned;
};

const recordOwnedDevResources = (manifest: Manifest, owned: OwnedDevResources): void => {
    recordManifestKey(manifest, DEV_RESOURCES_RECORD, Object.keys(owned).length === 0 ? undefined : owned);
};

interface DevConfigResourcesPlan {
    added: string[];
    /** The dev config's text on disk; `""` when there is none to read. */
    original: string;
    owned: OwnedDevResources;
    /** What was recorded before this plan, kept when the dev config's write fails. */
    previouslyOwned: OwnedDevResources;
    text: string;
    updated: string[];
    warnings: string[];
}

/**
 * Plan the dev config's D1 / KV / R2 sections against `deploymentText` (the planned
 * `wrangler.jsonc`, so a binding this pass adds is mirrored in the same pass). `base` is what an
 * earlier step planned for the same file; it is built on when it was planned from the text on disk.
 */
const planDevConfigResources = (
    projectRoot: string,
    deploymentText: string,
    base: { original: string; text: string } | undefined,
    recorded: OwnedDevResources,
): DevConfigResourcesPlan => {
    const path = join(projectRoot, DEV_CONFIG);
    const unchanged = { added: [], original: "", owned: recorded, previouslyOwned: recorded, text: "", updated: [], warnings: [] };

    if (!existsSync(path)) {
        return unchanged;
    }

    const { parsed, text } = readWranglerJsonc<ResourceShape>(path);
    const source: unknown = parseJsonc(deploymentText, [], { allowTrailingComma: true });

    // Unreadable: nothing to reconcile, but what was owned stays owned for the next pass.
    if (parsed === undefined || typeof source !== "object" || source === null) {
        return unchanged;
    }

    const step = mirrorResourceBindings(base?.original === text ? base.text : text, parsed, source, recorded);

    return {
        added: step.added,
        original: text,
        owned: step.owned,
        previouslyOwned: recorded,
        text: step.text,
        updated: step.updated,
        warnings: step.conflicts.map(
            (label) =>
                `${DEV_CONFIG} ${label}: the hand-written entry differs from wrangler.jsonc's and is left as is — remove it to mirror the deployment binding.`,
        ),
    };
};

export type { DevConfigResourcesPlan, OwnedDevResources, ResourceShape };
export { mirrorResourceBindings, planDevConfigResources, readOwnedDevResources, recordOwnedDevResources };
