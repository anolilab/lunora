import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AGENT_RULES_DIR, AGENT_RULES_HINT_ENV, claimAgentRulesHint, detectAgentRules, LUNORA_SKILL_NAMES, probeAgentRulesInstalled } from "../src/agent-rules";

// Permission bits do not stop a root test runner, so a refused read is injected per path.
const unreadable = vi.hoisted(() => new Set<string>());
// A path that turns into something else between the stat and the open, injected as the path actually opened.
const swapped = vi.hoisted(() => new Map<string, string>());
// The paths given to `statSync`, so a probe that must not block can be shown to make no such call.
const syncStats = vi.hoisted(() => [] as string[]);

vi.mock(import("node:fs"), async (importOriginal) => {
    const actual = await importOriginal();

    return {
        ...actual,
        statSync: ((...args: Parameters<typeof actual.statSync>) => {
            syncStats.push(String(args[0]));

            return actual.statSync(...args);
        }) as typeof actual.statSync,
        openSync: (...args: Parameters<typeof actual.openSync>): number => {
            if (unreadable.has(String(args[0]))) {
                throw Object.assign(new Error(`EACCES: permission denied, open '${String(args[0])}'`), { code: "EACCES" });
            }

            const [path, ...rest] = args;

            return actual.openSync(swapped.get(String(path)) ?? path, ...rest);
        },
    };
});

// Refused async opens, kept apart from `unreadable` so a test can tell the two probes apart.
const unreadableAsync = vi.hoisted(() => new Set<string>());
vi.mock(import("node:fs/promises"), async (importOriginal) => {
    const actual = await importOriginal();

    return {
        ...actual,
        open: async (...args: Parameters<typeof actual.open>) => {
            if (unreadableAsync.has(String(args[0]))) {
                throw Object.assign(new Error(`EACCES: permission denied, open '${String(args[0])}'`), { code: "EACCES" });
            }

            return actual.open(...args);
        },
    };
});

let workdir: string;

/** Write `<workdir>/.agents/skills/<name>/SKILL.md`. */
const installSkill = (name: string): void => {
    const directory = join(workdir, AGENT_RULES_DIR, name);

    mkdirSync(directory, { recursive: true });
    writeFileSync(join(directory, "SKILL.md"), `# ${name}\n`, "utf8");
};

describe("detectAgentRules", () => {
    beforeEach(() => {
        workdir = mkdtempSync(join(tmpdir(), "lunora-agent-rules-"));
    });

    afterEach(() => {
        unreadable.clear();
        unreadableAsync.clear();
        swapped.clear();
        syncStats.length = 0;
        rmSync(workdir, { force: true, recursive: true });
    });

    it("reports not installed for an empty project", () => {
        expect.assertions(3);

        const status = detectAgentRules(workdir);

        expect(status.installed).toBe(false);
        expect(status.present).toHaveLength(0);
        expect(status.missing).toStrictEqual([...LUNORA_SKILL_NAMES]);
    });

    it("counts the router skill as installed even when others are missing", () => {
        expect.assertions(3);

        installSkill("lunora");

        const status = detectAgentRules(workdir);

        expect(status.installed).toBe(true);
        expect(status.present).toStrictEqual(["lunora"]);
        expect(status.missing).not.toContain("lunora");
    });

    it("lists every installed skill as present", () => {
        expect.assertions(2);

        for (const name of LUNORA_SKILL_NAMES) {
            installSkill(name);
        }

        const status = detectAgentRules(workdir);

        expect(status.installed).toBe(true);
        expect(status.present).toStrictEqual([...LUNORA_SKILL_NAMES]);
    });

    // Creating a file symlink needs a privilege Windows runners usually lack.
    it.skipIf(process.platform === "win32")("counts a skill whose path cannot be read as missing and keeps scanning", () => {
        expect.assertions(3);

        installSkill("lunora-quickstart");

        const directory = join(workdir, AGENT_RULES_DIR, "lunora");

        mkdirSync(directory, { recursive: true });
        // A symlink to itself makes the lookup fail with ELOOP rather than report no entry.
        symlinkSync(join(directory, "SKILL.md"), join(directory, "SKILL.md"));

        const status = detectAgentRules(workdir);

        expect(status.installed).toBe(false);
        expect(status.missing).toContain("lunora");
        expect(status.present).toContain("lunora-quickstart");
    });

    it("does not count a SKILL.md that is no longer a file once opened", () => {
        expect.assertions(2);

        installSkill("lunora");
        swapped.set(join(workdir, AGENT_RULES_DIR, "lunora", "SKILL.md"), join(workdir, AGENT_RULES_DIR, "lunora"));

        const status = detectAgentRules(workdir);

        expect(status.installed).toBe(false);
        expect(status.missing).toContain("lunora");
    });

    it("does not count a SKILL.md the process may not read as installed", () => {
        expect.assertions(2);

        installSkill("lunora");
        unreadable.add(join(workdir, AGENT_RULES_DIR, "lunora", "SKILL.md"));

        const status = detectAgentRules(workdir);

        expect(status.installed).toBe(false);
        expect(status.missing).toContain("lunora");
    });

    it("does not count a directory at a skill's SKILL.md path as installed", () => {
        expect.assertions(3);

        mkdirSync(join(workdir, AGENT_RULES_DIR, "lunora", "SKILL.md"), { recursive: true });

        const status = detectAgentRules(workdir);

        expect(status.installed).toBe(false);
        expect(status.present).not.toContain("lunora");
        expect(status.missing).toContain("lunora");
    });
});

describe(probeAgentRulesInstalled, () => {
    beforeEach(() => {
        workdir = mkdtempSync(join(tmpdir(), "lunora-agent-rules-"));
    });

    afterEach(() => {
        rmSync(workdir, { force: true, recursive: true });
    });

    it("reports the router skill installed only when its SKILL.md is a file", async () => {
        expect.assertions(3);

        await expect(probeAgentRulesInstalled(workdir)).resolves.toBe(false);

        mkdirSync(join(workdir, AGENT_RULES_DIR, "lunora", "SKILL.md"), { recursive: true });

        await expect(probeAgentRulesInstalled(workdir)).resolves.toBe(false);

        rmSync(join(workdir, AGENT_RULES_DIR, "lunora"), { recursive: true });
        installSkill("lunora");

        await expect(probeAgentRulesInstalled(workdir)).resolves.toBe(true);
    });

    it("counts a router skill it may not open as not installed", async () => {
        expect.assertions(1);

        installSkill("lunora");
        unreadableAsync.add(join(workdir, AGENT_RULES_DIR, "lunora", "SKILL.md"));

        await expect(probeAgentRulesInstalled(workdir)).resolves.toBe(false);
    });

    it("leaves the synchronous filesystem calls alone", async () => {
        expect.assertions(2);

        installSkill("lunora");
        syncStats.length = 0;
        // A path the sync probe may not open: only an async probe still finds the file.
        unreadable.add(join(workdir, AGENT_RULES_DIR, "lunora", "SKILL.md"));

        await expect(probeAgentRulesInstalled(workdir)).resolves.toBe(true);
        expect(syncStats).toStrictEqual([]);
    });
});

describe("claimAgentRulesHint", () => {
    const previous = process.env[AGENT_RULES_HINT_ENV];

    afterEach(() => {
        if (previous === undefined) {
            Reflect.deleteProperty(process.env, AGENT_RULES_HINT_ENV);
        } else {
            process.env[AGENT_RULES_HINT_ENV] = previous;
        }
    });

    it("returns true once, then false for the rest of the process", () => {
        expect.assertions(3);

        Reflect.deleteProperty(process.env, AGENT_RULES_HINT_ENV);

        expect(claimAgentRulesHint()).toBe(true);
        expect(claimAgentRulesHint()).toBe(false);
        expect(process.env[AGENT_RULES_HINT_ENV]).toBe("1");
    });
});
