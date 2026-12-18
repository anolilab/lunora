import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { LUNORA_SKILL_NAMES } from "@lunora/config";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { listBundledSkills, MANAGED_END_MARKER, resolveBundledSkillsDirectory, runRulesCheck, runRulesInstall } from "../../src/commands/rules/handler";
import type { Logger } from "../../src/util/logger";

const captureLogger = (): { logger: Logger; messages: string[] } => {
    const messages: string[] = [];
    const record = (message: string): void => {
        messages.push(message);
    };

    return {
        logger: { error: record, info: record, success: record, warn: record },
        messages,
    };
};

// Permission bits do not stop a root test runner, so a refused read or write is injected per path.
const refused = vi.hoisted(() => {
    return { reads: new Set<string>(), writes: new Set<string>() };
});

vi.mock(import("node:fs"), async (importOriginal) => {
    const actual = await importOriginal();
    const refuse = (path: unknown): never => {
        throw Object.assign(new Error(`EACCES: permission denied, open '${String(path)}'`), { code: "EACCES" });
    };

    return {
        ...actual,
        readFileSync: ((...args: Parameters<typeof actual.readFileSync>) =>
            refused.reads.has(String(args[0])) ? refuse(args[0]) : actual.readFileSync(...args)) as typeof actual.readFileSync,
        writeFileSync: (...args: Parameters<typeof actual.writeFileSync>): void => {
            if (refused.writes.has(String(args[0]))) {
                refuse(args[0]);
            }

            actual.writeFileSync(...args);
        },
    };
});

let workdir: string;

describe("lunora rules", () => {
    beforeEach(() => {
        workdir = mkdtempSync(join(tmpdir(), "lunora-cli-rules-"));
    });

    afterEach(() => {
        refused.reads.clear();
        refused.writes.clear();
        rmSync(workdir, { force: true, recursive: true });
    });

    it("names every bundled skill in LUNORA_SKILL_NAMES", () => {
        expect.assertions(1);

        // `install` enumerates the directory while `check` counts this list, so
        // drift between them makes `check` print "9/9 skills" with an empty
        // "Missing" line for a project that has 14 — the one surface where the
        // list is load-bearing, and the one that lies when it falls behind.
        const skillsDirectory = resolveBundledSkillsDirectory();

        expect(listBundledSkills(skillsDirectory ?? "").toSorted((a, b) => a.localeCompare(b))).toStrictEqual(
            [...LUNORA_SKILL_NAMES].toSorted((a, b) => a.localeCompare(b)),
        );
    });

    it("leaves a directory at a skill file's path alone and says to move it", () => {
        expect.assertions(4);

        const blocked = join(workdir, ".agents", "skills", "lunora-migrate", "SKILL.md");

        mkdirSync(join(blocked, "notes"), { recursive: true });

        const install = captureLogger();

        runRulesInstall({ cwd: workdir, logger: install.logger, overwrite: true });

        expect(existsSync(join(blocked, "notes"))).toBe(true);
        // The handler joins with forward slashes on every platform.
        expect(install.messages.join("\n")).toContain("lunora-migrate/SKILL.md is not a file, so it was left as it is. Move it");

        const check = captureLogger();
        const result = runRulesCheck({ cwd: workdir, logger: check.logger, strict: true });

        expect(result.code).toBe(1);
        expect(check.messages.join("\n")).toContain("lunora-migrate/SKILL.md exists but cannot be loaded as a skill file");
    });

    // Permission bits stop neither Windows nor a root runner.
    it.skipIf(process.platform === "win32" || process.getuid?.() === 0)("still reports when a skill's directory cannot be read", () => {
        expect.assertions(2);

        const locked = join(workdir, ".agents", "skills", "lunora-migrate");

        mkdirSync(locked, { recursive: true });
        chmodSync(locked, 0o000);

        try {
            const check = captureLogger();
            const result = runRulesCheck({ cwd: workdir, logger: check.logger, strict: true });

            expect(result.code).toBe(1);
            expect(check.messages.join("\n")).toContain("lunora-migrate/SKILL.md cannot be inspected");
        } finally {
            chmodSync(locked, 0o700);
        }
    });

    // Windows reports a file in the directory path as a missing entry, not ENOTDIR.
    it.skipIf(process.platform === "win32")("names a file that blocks a skill's directory", () => {
        expect.assertions(2);

        mkdirSync(join(workdir, ".agents", "skills"), { recursive: true });
        writeFileSync(join(workdir, ".agents", "skills", "lunora-migrate"), "not a directory");

        const check = captureLogger();
        const result = runRulesCheck({ cwd: workdir, logger: check.logger, strict: true });

        expect(result.code).toBe(1);
        expect(check.messages.join("\n")).toContain("lunora-migrate/SKILL.md cannot be created because a file is in the way of its directory");
    });

    // Creating a file symlink needs a privilege Windows runners usually lack.
    it.skipIf(process.platform === "win32")("leaves a looped skill file link alone, names it, and installs the other skills", () => {
        expect.assertions(4);

        const directory = join(workdir, ".agents", "skills", "lunora-migrate");
        const looped = join(directory, "SKILL.md");

        mkdirSync(directory, { recursive: true });
        symlinkSync(looped, looped);

        const install = captureLogger();

        runRulesInstall({ cwd: workdir, logger: install.logger, overwrite: true });

        expect(lstatSync(looped).isSymbolicLink()).toBe(true);
        expect(
            LUNORA_SKILL_NAMES.filter((name) => name !== "lunora-migrate" && !existsSync(join(workdir, ".agents", "skills", name, "SKILL.md"))),
        ).toStrictEqual([]);
        expect(install.messages.join("\n")).toContain("lunora-migrate/SKILL.md cannot be read, so it was left as it is. Move it");

        const check = captureLogger();

        runRulesCheck({ cwd: workdir, logger: check.logger });

        expect(check.messages.join("\n")).toContain("lunora-migrate/SKILL.md exists but cannot be loaded as a skill file");
    });

    it("install copies the bundled skills into .agents/skills/", () => {
        expect.assertions(3);

        const { logger } = captureLogger();
        const result = runRulesInstall({ cwd: workdir, logger });

        expect(result.code).toBe(0);
        expect(result.installed).toContain("lunora");
        expect(existsSync(join(workdir, ".agents", "skills", "lunora", "SKILL.md"))).toBe(true);
    });

    it("install skips existing files unless --overwrite is set", () => {
        expect.assertions(3);

        const skillFile = join(workdir, ".agents", "skills", "lunora", "SKILL.md");

        mkdirSync(join(workdir, ".agents", "skills", "lunora"), { recursive: true });
        writeFileSync(skillFile, "EDITED", "utf8");

        const { logger } = captureLogger();

        const skipped = runRulesInstall({ cwd: workdir, logger });

        expect(skipped.skipped).toContain("lunora");
        expect(readFileSync(skillFile, "utf8")).toBe("EDITED");

        const overwritten = runRulesInstall({ cwd: workdir, logger, overwrite: true });

        expect(overwritten.installed).toContain("lunora");
    });

    it("install refreshes a stale router's managed part and keeps the user's notes below the marker", () => {
        expect.assertions(3);

        const routerDirectory = join(workdir, ".agents", "skills", "lunora");
        const routerFile = join(routerDirectory, "SKILL.md");
        const bundled = readFileSync(join(resolveBundledSkillsDirectory() ?? "", "lunora", "SKILL.md"), "utf8");

        mkdirSync(routerDirectory, { recursive: true });
        writeFileSync(routerFile, `STALE ROUTER from an older release\n${MANAGED_END_MARKER} -->\n\nMy team's note: always run lunora verify.\n`, "utf8");

        const { logger } = captureLogger();
        const result = runRulesInstall({ cwd: workdir, logger });
        const merged = readFileSync(routerFile, "utf8");

        expect(result.installed).toContain("lunora");
        expect(merged).not.toContain("STALE ROUTER");
        expect(merged).toBe(`${bundled.slice(0, bundled.indexOf("\n", bundled.indexOf(MANAGED_END_MARKER)))}\n\nMy team's note: always run lunora verify.\n`);
    });

    it("install leaves an up-to-date router with CRLF line endings untouched", () => {
        expect.assertions(1);

        const routerDirectory = join(workdir, ".agents", "skills", "lunora");
        const routerFile = join(routerDirectory, "SKILL.md");
        const bundled = readFileSync(join(resolveBundledSkillsDirectory() ?? "", "lunora", "SKILL.md"), "utf8");
        const managed = bundled.slice(0, bundled.indexOf("\n", bundled.indexOf(MANAGED_END_MARKER)));
        const crlf = `${managed}\n\nMy note.\n`.replaceAll("\r\n", "\n").replaceAll("\n", "\r\n");

        mkdirSync(routerDirectory, { recursive: true });
        writeFileSync(routerFile, crlf, "utf8");

        runRulesInstall({ cwd: workdir, logger: captureLogger().logger });

        expect(readFileSync(routerFile, "utf8")).toBe(crlf);
    });

    it("install still refreshes a router whose marker line was worded differently", () => {
        expect.assertions(2);

        const routerDirectory = join(workdir, ".agents", "skills", "lunora");
        const routerFile = join(routerDirectory, "SKILL.md");

        mkdirSync(routerDirectory, { recursive: true });
        writeFileSync(routerFile, "STALE ROUTER\n<!-- END lunora-managed: an older wording of this line -->\nMy note.\n", "utf8");

        runRulesInstall({ cwd: workdir, logger: captureLogger().logger });

        const merged = readFileSync(routerFile, "utf8");

        expect(merged).not.toContain("STALE ROUTER");
        expect(merged.endsWith("\nMy note.\n")).toBe(true);
    });

    it("install leaves a router alone whose marker appears only in prose or a code fence", () => {
        expect.assertions(1);

        const routerFile = join(workdir, ".agents", "skills", "lunora", "SKILL.md");
        const legacy = `OLD ROUTER, notes mention <!-- END lunora-managed in passing\n\`\`\`md\n<!-- END lunora-managed: example -->\n\`\`\`\nMore notes.\n`;

        mkdirSync(join(workdir, ".agents", "skills", "lunora"), { recursive: true });
        writeFileSync(routerFile, legacy, "utf8");

        runRulesInstall({ cwd: workdir, logger: captureLogger().logger });

        expect(readFileSync(routerFile, "utf8")).toBe(legacy);
    });

    it("install does not take a longer comment name, or a marker line with more after it, for the marker", () => {
        expect.assertions(2);

        const routerFile = join(workdir, ".agents", "skills", "lunora", "SKILL.md");
        const longerName = "OLD ROUTER\n<!-- END lunora-managed-by-team -->\nTeam notes.\n";
        const noteAfterMarker = "OLD ROUTER\n<!-- END lunora-managed --> my note <!-- keep -->\nTeam notes.\n";

        mkdirSync(join(workdir, ".agents", "skills", "lunora"), { recursive: true });

        for (const legacy of [longerName, noteAfterMarker]) {
            writeFileSync(routerFile, legacy, "utf8");
            runRulesInstall({ cwd: workdir, logger: captureLogger().logger });

            expect(readFileSync(routerFile, "utf8")).toBe(legacy);
        }
    });

    it("install leaves a router alone whose marker appears only in an indented example or inside a longer fence", () => {
        expect.assertions(2);

        const routerFile = join(workdir, ".agents", "skills", "lunora", "SKILL.md");
        const indented = "OLD ROUTER\n\n    <!-- END lunora-managed: example -->\n\nMore notes.\n";
        const longFence = "OLD ROUTER\n````md\n```\n<!-- END lunora-managed: example -->\n```\n````\nMore notes.\n";

        mkdirSync(join(workdir, ".agents", "skills", "lunora"), { recursive: true });

        writeFileSync(routerFile, indented, "utf8");
        runRulesInstall({ cwd: workdir, logger: captureLogger().logger });

        expect(readFileSync(routerFile, "utf8")).toBe(indented);

        writeFileSync(routerFile, longFence, "utf8");
        runRulesInstall({ cwd: workdir, logger: captureLogger().logger });

        expect(readFileSync(routerFile, "utf8")).toBe(longFence);
    });

    it("install skips a directory sitting where the router file goes and installs the rest", () => {
        expect.assertions(3);

        mkdirSync(join(workdir, ".agents", "skills", "lunora", "SKILL.md"), { recursive: true });

        const { logger, messages } = captureLogger();
        const result = runRulesInstall({ cwd: workdir, logger });

        expect(result.code).toBe(0);
        expect(existsSync(join(workdir, ".agents", "skills", "lunora-deploy", "SKILL.md"))).toBe(true);
        expect(messages.some((message) => message.includes("is not a file"))).toBe(true);
    });

    it("install leaves a router without the marker alone and says how to refresh it", () => {
        expect.assertions(2);

        const routerFile = join(workdir, ".agents", "skills", "lunora", "SKILL.md");

        mkdirSync(join(workdir, ".agents", "skills", "lunora"), { recursive: true });
        writeFileSync(routerFile, "OLD ROUTER, hand-edited", "utf8");

        const { logger, messages } = captureLogger();

        runRulesInstall({ cwd: workdir, logger });

        expect(readFileSync(routerFile, "utf8")).toBe("OLD ROUTER, hand-edited");
        expect(messages.some((message) => message.includes("predates the managed block") && message.includes("delete the file"))).toBe(true);
    });

    it.each(["reads", "writes"] as const)("install warns about a stale router whose %s fail and still installs the other skills", (refusedAccess) => {
        expect.assertions(3);

        const routerFile = join(workdir, ".agents", "skills", "lunora", "SKILL.md");
        const stale = `STALE ROUTER\n${MANAGED_END_MARKER} -->\n`;

        mkdirSync(join(workdir, ".agents", "skills", "lunora"), { recursive: true });
        writeFileSync(routerFile, stale, "utf8");
        refused[refusedAccess].add(routerFile);

        const { logger, messages } = captureLogger();
        const result = runRulesInstall({ cwd: workdir, logger });

        refused[refusedAccess].clear();

        expect(readFileSync(routerFile, "utf8")).toBe(stale);
        expect(result.installed).toContain("lunora-migrate");
        expect(messages.some((message) => message.includes(routerFile) && message.includes("could not be refreshed"))).toBe(true);
    });

    it("check reports installed status", () => {
        expect.assertions(2);

        const { logger, messages } = captureLogger();

        const before = runRulesCheck({ cwd: workdir, logger });

        expect(messages.some((message) => message.includes("not installed"))).toBe(true);

        runRulesInstall({ cwd: workdir, logger });
        const after = runRulesCheck({ cwd: workdir, logger });

        expect(after.installed.length).toBeGreaterThan(before.installed.length);
    });

    it("check --strict exits non-zero only when rules are missing", () => {
        expect.assertions(2);

        const { logger } = captureLogger();

        expect(runRulesCheck({ cwd: workdir, logger, strict: true }).code).toBe(1);

        runRulesInstall({ cwd: workdir, logger });

        expect(runRulesCheck({ cwd: workdir, logger, strict: true }).code).toBe(0);
    });

    it("check --strict fails when the router is present but a skill is missing", () => {
        expect.assertions(2);

        const { logger, messages } = captureLogger();

        runRulesInstall({ cwd: workdir, logger });
        rmSync(join(workdir, ".agents", "skills", "lunora-migrate"), { force: true, recursive: true });

        expect(runRulesCheck({ cwd: workdir, logger, strict: true }).code).toBe(1);
        expect(messages.some((message) => message.includes("Missing: lunora-migrate"))).toBe(true);
    });

    it("resolveBundledSkillsDirectory walks up a dist layout to the package skills/", () => {
        expect.assertions(2);

        // Simulate `node_modules/@lunora/cli/dist/chunks/handler.mjs` next to a
        // sibling `skills/` — the resolver should walk up to the package root.
        const pkgRoot = join(workdir, "node_modules", "@lunora", "cli");
        const start = join(pkgRoot, "dist", "chunks");

        mkdirSync(start, { recursive: true });
        mkdirSync(join(pkgRoot, "skills"), { recursive: true });
        writeFileSync(join(pkgRoot, "package.json"), JSON.stringify({ name: "@lunora/cli" }), "utf8");

        expect(resolveBundledSkillsDirectory(start)).toBe(join(pkgRoot, "skills"));
        // No @lunora/cli package.json above an unrelated dir → undefined.
        expect(resolveBundledSkillsDirectory(mkdtempSync(join(tmpdir(), "lunora-no-pkg-")))).toBeUndefined();
    });

    it("installs at the workspace root, not the package subdirectory it was run from", () => {
        expect.assertions(4);

        // Skills belong to the repo, not to whichever package
        // you happened to `cd` into. Running from a subdirectory dropped them in
        // `<pkg>/.agents/skills`, where the coding agent never looks.
        writeFileSync(join(workdir, "pnpm-workspace.yaml"), "packages:\n  - packages/*\n");

        const nested = join(workdir, "packages", "app");

        mkdirSync(nested, { recursive: true });
        writeFileSync(join(nested, "package.json"), JSON.stringify({ name: "app" }));

        const { logger } = captureLogger();
        const result = runRulesInstall({ cwd: nested, logger });

        expect(result.code).toBe(0);
        expect(existsSync(join(workdir, ".agents", "skills", "lunora"))).toBe(true);
        expect(existsSync(join(nested, ".agents"))).toBe(false);

        // `check` must resolve the root the same way, or it reports "missing"
        // for skills `install` just wrote one directory up.
        expect(runRulesCheck({ cwd: nested, logger }).code).toBe(0);
    });

    it("honours an explicit --dir over workspace-root detection", () => {
        expect.assertions(2);

        writeFileSync(join(workdir, "pnpm-workspace.yaml"), "packages:\n  - packages/*\n");

        const nested = join(workdir, "packages", "app");

        mkdirSync(nested, { recursive: true });

        const { logger } = captureLogger();

        runRulesInstall({ cwd: nested, dir: ".", logger });

        expect(existsSync(join(nested, ".agents", "skills", "lunora"))).toBe(true);
        expect(existsSync(join(workdir, ".agents"))).toBe(false);
    });

    it("names a blocked skill path from the directory check ran in, not the workspace root", () => {
        expect.assertions(1);

        writeFileSync(join(workdir, "pnpm-workspace.yaml"), "packages:\n  - packages/*\n");

        const nested = join(workdir, "packages", "app");

        mkdirSync(nested, { recursive: true });
        mkdirSync(join(workdir, ".agents", "skills", "lunora-migrate", "SKILL.md"), { recursive: true });

        const check = captureLogger();

        runRulesCheck({ cwd: nested, logger: check.logger });

        // The handler joins with forward slashes on every platform.
        expect(check.messages.join("\n")).toContain("../../.agents/skills/lunora-migrate/SKILL.md exists but cannot be loaded as a skill file");
    });
});
