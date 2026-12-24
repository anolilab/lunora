import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { runAddFeature } from "../../src/commands/add/handler";
import { applyDeps, confirmDepMutation, planFamilySpecifiers, resolveDepRange, rewriteUmbrellaImports } from "../../src/commands/registry/apply";
import { parseManifest, runAddCommand } from "../../src/commands/registry/index";
import { EXIT_CODE } from "../../src/util/exit-code";
import type { Logger } from "../../src/util/logger";
import { resolveDistTag } from "../../src/util/source-ref";

const makeLogger = (): { lines: string[]; logger: Logger } => {
    const lines: string[] = [];
    const push = (prefix: string) => (message: string) => lines.push(`${prefix}${message}`);

    return {
        lines,
        logger: {
            error: push("error: "),
            info: push("info: "),
            success: push("success: "),
            warn: push("warn: "),
        },
    };
};

const testDirectory = dirname(fileURLToPath(import.meta.url));
const registryRoot = resolve(testDirectory, "..", "fixtures", "registry");

const BASE_SCHEMA = `import { defineSchema, defineTable, v } from "@lunora/server";

export const schema = defineSchema({
    messages: defineTable({
        text: v.string(),
    }),
});
`;

let workdir: string;

const seedProject = (): void => {
    const lunoraDir = join(workdir, "lunora");

    rmSync(lunoraDir, { force: true, recursive: true });
    writeFileSync(join(workdir, "package.json"), JSON.stringify({ dependencies: {}, name: "demo" }, null, 4), "utf8");
    writeFileSync(join(workdir, "wrangler.jsonc"), '{\n    // demo\n    "name": "demo"\n}\n', "utf8");
    mkdirSync(lunoraDir, { recursive: true });
    writeFileSync(join(lunoraDir, "schema.ts"), BASE_SCHEMA, "utf8");
};

describe("lunora add", () => {
    beforeEach(() => {
        workdir = mkdtempSync(join(tmpdir(), "lunora-cli-add-"));
        seedProject();
    });

    afterEach(() => {
        rmSync(workdir, { force: true, recursive: true });
    });

    describe("resolveDepRange", () => {
        it("passes plain semver ranges through untouched", () => {
            expect.assertions(2);

            expect(resolveDepRange("^1.2.3")).toBe("^1.2.3");
            expect(resolveDepRange("latest")).toBe("latest");
        });

        it("maps bare workspace aliases to the CLI's release-channel dist-tag", () => {
            expect.assertions(4);

            // The channel is derived from the running CLI version (`alpha` in this
            // monorepo) — never the literal `workspace:` protocol or a placeholder.
            const tag = resolveDistTag();

            expect(resolveDepRange("workspace:*")).toBe(tag);
            expect(resolveDepRange("workspace:^")).toBe(tag);
            expect(resolveDepRange("workspace:~")).toBe(tag);
            expect(resolveDepRange("workspace:")).toBe(tag);
        });

        it("strips the workspace: prefix from version-bearing ranges", () => {
            expect.assertions(2);

            expect(resolveDepRange("workspace:^1.2.3")).toBe("^1.2.3");
            expect(resolveDepRange("workspace:1.2.3")).toBe("1.2.3");
        });
    });

    describe("umbrella-aware add", () => {
        const writeUmbrellaPackageJson = (): void => {
            writeFileSync(join(workdir, "package.json"), JSON.stringify({ dependencies: { lunorash: "alpha" }, name: "demo" }, null, 4), "utf8");
        };

        it("rewriteUmbrellaImports rewrites base scopes and leaves add-ons", () => {
            expect.assertions(5);

            expect(rewriteUmbrellaImports('import { x } from "@lunora/server";')).toBe('import { x } from "lunorash/server";');
            expect(rewriteUmbrellaImports("import { x } from '@lunora/client/query';")).toBe("import { x } from 'lunorash/client/query';");
            expect(rewriteUmbrellaImports('export * from "@lunora/values";')).toBe('export * from "lunorash/values";');
            // Add-on scopes the umbrella does not re-export are untouched.
            expect(rewriteUmbrellaImports('import { auth } from "@lunora/auth";')).toBe('import { auth } from "@lunora/auth";');
            expect(rewriteUmbrellaImports('import { useQuery } from "@lunora/react";')).toBe('import { useQuery } from "@lunora/react";');
        });

        it("applyDeps skips umbrella-provided base deps but keeps add-ons", () => {
            expect.assertions(3);

            writeUmbrellaPackageJson();

            const added = applyDeps({ "@lunora/auth": "workspace:*", "@lunora/server": "workspace:*" }, workdir, makeLogger().logger, "dependencies", true);

            expect(added).toContain("@lunora/auth");
            expect(added).not.toContain("@lunora/server");

            const pkg = JSON.parse(readFileSync(join(workdir, "package.json"), "utf8")) as { dependencies: Record<string, string> };

            expect(pkg.dependencies["@lunora/server"]).toBeUndefined();
        });

        describe("better-auth family specifiers", () => {
            // `workspace:*` deps make runAddCommand look up the release tag; keep these tests off the network.
            let fetchSpy: ReturnType<typeof vi.spyOn>;

            beforeEach(() => {
                fetchSpy = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("offline"));
            });

            afterEach(() => {
                fetchSpy.mockRestore();
            });

            const writeApp = (betterAuth: string | undefined, extra: Record<string, string> = {}): void => {
                writeFileSync(
                    join(workdir, "package.json"),
                    JSON.stringify({ dependencies: { ...(betterAuth === undefined ? {} : { "better-auth": betterAuth }), ...extra }, name: "demo" }, null, 4),
                    "utf8",
                );
            };
            const readDeps = (): Record<string, string> =>
                (JSON.parse(readFileSync(join(workdir, "package.json"), "utf8")) as { dependencies: Record<string, string> }).dependencies;
            const writeCatalog = (yaml: string): void => {
                writeFileSync(join(workdir, "pnpm-workspace.yaml"), yaml, "utf8");
            };
            const addPasskey = (): ReadonlyArray<string> => applyDeps({ "@better-auth/passkey": "1.7.29" }, workdir, makeLogger().logger);

            it.each([
                ["1.7.28", "1.7.28"],
                ["^1.7.28", "1.7.28"],
                ["~1.7.0", "~1.7.0"],
                [">=1.7.16 <2.0.0-0", "1.7.16"],
            ])("pins to the minimum of the declared %s when nothing is installed: %s", (declared, expected) => {
                expect.assertions(1);

                writeApp(declared);
                addPasskey();

                expect(readDeps()["@better-auth/passkey"]).toBe(expected);
            });

            const install = (version: string): void => {
                mkdirSync(join(workdir, "node_modules", "better-auth"), { recursive: true });
                writeFileSync(
                    join(workdir, "node_modules", "better-auth", "package.json"),
                    JSON.stringify({ exports: { ".": "./dist/index.mjs" }, name: "better-auth", version }),
                    "utf8",
                );
            };

            it("writes an exact version for a v-prefixed exact declaration", () => {
                expect.assertions(1);

                writeApp("v1.7.28");
                addPasskey();

                expect(readDeps()["@better-auth/passkey"]).toBe("1.7.28");
            });

            it("pins to the installed version when it satisfies the declared range", () => {
                expect.assertions(1);

                writeApp("^1.7.20");
                install("1.7.28");
                addPasskey();

                expect(readDeps()["@better-auth/passkey"]).toBe("1.7.28");
            });

            it("pins to the range's minimum when the installed version is outside it", () => {
                expect.assertions(1);

                writeApp("1.7.28");
                install("1.7.20");
                addPasskey();

                expect(readDeps()["@better-auth/passkey"]).toBe("1.7.28");
            });

            it("pins to the range's minimum when nothing is installed", () => {
                expect.assertions(1);

                writeApp("1.7.28");
                addPasskey();

                expect(readDeps()["@better-auth/passkey"]).toBe("1.7.28");
            });

            it("reads better-auth from optionalDependencies, and counts a plugin declared there as present", () => {
                expect.assertions(2);

                writeFileSync(
                    join(workdir, "package.json"),
                    JSON.stringify({ name: "demo", optionalDependencies: { "@better-auth/api-key": "1.7.20", "better-auth": "^1.7.28" } }, null, 4),
                    "utf8",
                );

                expect(applyDeps({ "@better-auth/api-key": "1.7.29", "@better-auth/passkey": "1.7.29" }, workdir, makeLogger().logger)).toStrictEqual([
                    "@better-auth/passkey",
                ]);
                expect(
                    (JSON.parse(readFileSync(join(workdir, "package.json"), "utf8")) as { dependencies: Record<string, string> }).dependencies[
                        "@better-auth/passkey"
                    ],
                ).toBe("1.7.28");
            });

            it("keeps the registry version when the app has no better-auth", () => {
                expect.assertions(1);

                writeApp(undefined);
                addPasskey();

                expect(readDeps()["@better-auth/passkey"]).toBe("1.7.29");
            });

            it("reuses the catalog reference when the catalog's plugin entry matches its better-auth entry", () => {
                expect.assertions(1);

                writeApp("catalog:auth");
                writeCatalog('catalogs:\n    auth:\n        better-auth: 1.7.28\n        "@better-auth/passkey": 1.7.28\n');
                addPasskey();

                expect(readDeps()["@better-auth/passkey"]).toBe("catalog:auth");
            });

            it("refuses a catalog whose plugin entry diverges from its better-auth entry, writing nothing", () => {
                expect.assertions(3);

                writeApp("catalog:auth");
                writeCatalog('catalogs:\n    auth:\n        better-auth: 1.7.28\n        "@better-auth/passkey": 1.7.29\n');

                expect(() => addPasskey()).toThrow(/better-auth as "1\.7\.28" but @better-auth\/passkey as "1\.7\.29"/u);
                expect(readDeps()).not.toHaveProperty("@better-auth/passkey");
                expect(readDeps()["better-auth"]).toBe("catalog:auth");
            });

            it("writes the catalog's exact better-auth version when the catalog has no entry for the plugin", () => {
                expect.assertions(1);

                writeApp("catalog:");
                writeCatalog("catalog:\n    better-auth: 1.7.28\n");
                addPasskey();

                expect(readDeps()["@better-auth/passkey"]).toBe("1.7.28");
            });

            it("writes the installed version, not the catalog reference, when the catalog pins a range", () => {
                expect.assertions(1);

                writeApp("catalog:auth");
                writeCatalog('catalogs:\n    auth:\n        better-auth: ^1.7.20\n        "@better-auth/passkey": ^1.7.20\n');
                install("1.7.28");
                addPasskey();

                expect(readDeps()["@better-auth/passkey"]).toBe("1.7.28");
            });

            it("pins a range catalog's minimum when nothing is installed", () => {
                expect.assertions(1);

                writeApp("catalog:auth");
                writeCatalog("catalogs:\n    auth:\n        better-auth: ^1.7.20\n");
                addPasskey();

                expect(readDeps()["@better-auth/passkey"]).toBe("1.7.20");
            });

            it("finds a better-auth hoisted to a parent directory", () => {
                expect.assertions(1);

                const app = join(workdir, "packages", "app");

                mkdirSync(app, { recursive: true });
                writeFileSync(join(app, "package.json"), JSON.stringify({ dependencies: { "better-auth": "^1.7.20" }, name: "app" }), "utf8");
                install("1.7.28");
                applyDeps({ "@better-auth/passkey": "1.7.29" }, app, makeLogger().logger);

                expect(
                    (JSON.parse(readFileSync(join(app, "package.json"), "utf8")) as { dependencies: Record<string, string> }).dependencies[
                        "@better-auth/passkey"
                    ],
                ).toBe("1.7.28");
            });

            it("treats an item's exact versions as defaults: an app on better-auth 1.7.28 adds it, and the plugins follow 1.7.28", async () => {
                expect.assertions(4);

                const root = mkdtempSync(join(tmpdir(), "lunora-cli-defaults-"));
                const { lines, logger } = makeLogger();

                try {
                    mkdirSync(join(root, "clerkish"), { recursive: true });
                    writeFileSync(join(root, "clerkish", "note.ts"), "export const note = 1;\n", "utf8");
                    writeFileSync(
                        join(root, "clerkish", "registry.json"),
                        JSON.stringify({
                            deps: { "@better-auth/passkey": "1.7.29", "@lunora/auth": "workspace:*", "better-auth": "1.7.29" },
                            files: [{ from: "note.ts", merge: "create-or-skip", to: "lunora/clerkish/note.ts" }],
                            name: "clerkish",
                            title: "Clerkish",
                        }),
                        "utf8",
                    );
                    writeApp("1.7.28");

                    const dry = await runAddCommand({ cwd: workdir, dryRun: true, from: root, logger, names: ["clerkish"], yes: true });
                    const result = await runAddCommand({ cwd: workdir, from: root, logger, names: ["clerkish"], yes: true });

                    expect(dry.code).toBe(0);
                    expect(result.code).toBe(0);
                    expect(lines.join("\n")).not.toContain("first and run the command again");
                    expect(readDeps()["@better-auth/passkey"]).toBe("1.7.28");
                } finally {
                    rmSync(root, { force: true, recursive: true });
                }
            });

            it("reads the version of the real installed better-auth", () => {
                expect.assertions(2);

                // packages/cli resolves better-auth through the workspace, whose manifest `exports` hides ./package.json.
                const realProject = resolve(testDirectory, "..", "..", "..", "auth");

                const app = join(workdir, "real");

                mkdirSync(app, { recursive: true });
                // Point the walk at the real package: a symlinked node_modules, as pnpm lays it out.
                const installedManifest = join(realProject, "node_modules", "better-auth", "package.json");

                expect(existsSync(installedManifest)).toBe(true);

                symlinkSync(join(realProject, "node_modules"), join(app, "node_modules"), "dir");
                writeFileSync(join(app, "package.json"), JSON.stringify({ dependencies: { "better-auth": ">=1.7.16 <2.0.0-0" }, name: "real" }), "utf8");
                applyDeps({ "@better-auth/passkey": "1.7.29" }, app, makeLogger().logger);

                const written = (JSON.parse(readFileSync(join(app, "package.json"), "utf8")) as { dependencies: Record<string, string> }).dependencies[
                    "@better-auth/passkey"
                ];

                const installed = (JSON.parse(readFileSync(installedManifest, "utf8")) as { version: string }).version;

                expect(written).toBe(installed);
            });

            it.each([
                ["*", "*"],
                ["x", "x"],
                [">=0", ">=0"],
                ["1.x", "1.x"],
                ["^1.7.20", "1.7.20"],
            ])("with nothing installed, better-auth %s writes %s", (declared, expected) => {
                expect.assertions(1);

                writeApp(declared);
                addPasskey();

                expect(readDeps()["@better-auth/passkey"]).toBe(expected);
            });

            it("names the catalog, and logs a stale install, in its messages", () => {
                expect.assertions(2);

                writeApp("catalog:auth");
                writeCatalog("catalogs:\n    auth:\n        better-auth: latest\n");

                expect(() => addPasskey()).toThrow(/the "auth" catalog declares better-auth as "latest"/u);

                writeApp("^1.7.28");
                install("1.7.20");

                const { lines, logger } = makeLogger();

                planFamilySpecifiers([{ deps: { "@better-auth/passkey": "1.7.29" }, files: [], name: "x" }], workdir, logger);

                expect(lines.join("\n")).toContain(
                    'installed better-auth 1.7.20 does not satisfy "^1.7.28"; pinning @better-auth/* to 1.7.28. Run your install first.',
                );
            });

            it("treats an exact pin with build metadata as exact", () => {
                expect.assertions(1);

                writeApp(undefined, { stripe: "22.0.0+vendor.1" });

                expect(() => planFamilySpecifiers([{ deps: { stripe: "^23.0.0" }, files: [], name: "payment" }], workdir)).toThrow(
                    /Install a stripe version in that range/u,
                );
            });

            describe("a range catalog with an exact plugin entry", () => {
                const rangeCatalog = (): void => {
                    writeApp("catalog:auth");
                    writeCatalog('catalogs:\n    auth:\n        better-auth: ^1.7.20\n        "@better-auth/passkey": 1.7.25\n');
                };

                it("pins the range minimum, not the catalog reference, on a fresh clone", () => {
                    expect.assertions(1);

                    writeApp("catalog:auth");
                    writeCatalog('catalogs:\n    auth:\n        better-auth: ^1.7.20\n        "@better-auth/passkey": 1.7.29\n');
                    addPasskey();

                    expect(readDeps()["@better-auth/passkey"]).toBe("1.7.20");
                });

                it("reuses it when the installed better-auth equals the entry", () => {
                    expect.assertions(1);

                    rangeCatalog();
                    install("1.7.25");
                    addPasskey();

                    expect(readDeps()["@better-auth/passkey"]).toBe("catalog:auth");
                });

                it("reuses it when the installed better-auth is higher than the entry", () => {
                    expect.assertions(1);

                    rangeCatalog();
                    install("1.7.28");
                    addPasskey();

                    expect(readDeps()["@better-auth/passkey"]).toBe("catalog:auth");
                });

                it("writes the installed version when the entry is above it", () => {
                    expect.assertions(1);

                    rangeCatalog();
                    install("1.7.22");
                    addPasskey();

                    expect(readDeps()["@better-auth/passkey"]).toBe("1.7.22");
                });
            });

            it("checks the registry fallback against item minimums when the catalog cannot be read", () => {
                expect.assertions(2);

                writeApp("catalog:");

                const { lines, logger } = makeLogger();
                const items = [
                    { deps: { "@better-auth/passkey": "1.7.20" }, files: [], name: "first" },
                    { deps: { "@better-auth/passkey": "^1.7.29" }, files: [], name: "second" },
                ] as never;

                expect(() => planFamilySpecifiers(items, workdir, logger)).toThrow(/second needs @better-auth\/passkey .*would give it 1\.7\.20/u);
                expect(lines.join("\n")).toContain("Align @better-auth/passkey with better-auth manually");
            });

            it("treats an explicit -0 floor as a prerelease opt-in", () => {
                expect.assertions(1);

                writeApp(">=1.8.0-0");
                install("1.8.0-beta.1");
                addPasskey();

                expect(readDeps()["@better-auth/passkey"]).toBe("1.8.0-beta.1");
            });

            it("returns the post-confirmation plan in the result", async () => {
                expect.assertions(1);

                const root = mkdtempSync(join(tmpdir(), "lunora-cli-final-"));

                try {
                    mkdirSync(join(root, "pk"), { recursive: true });
                    writeFileSync(join(root, "pk", "note.ts"), "export const note = 1;\n", "utf8");
                    writeFileSync(
                        join(root, "pk", "registry.json"),
                        JSON.stringify({
                            deps: { "@better-auth/passkey": "1.7.29" },
                            files: [{ from: "note.ts", merge: "create-or-skip", to: "lunora/pk/note.ts" }],
                            name: "pk",
                            title: "Pk",
                        }),
                        "utf8",
                    );
                    writeApp("1.7.28");

                    const result = await runAddCommand({ cwd: workdir, from: root, logger: makeLogger().logger, names: ["pk"], yes: true });
                    const [item] = (result.data?.items ?? []) as ReadonlyArray<{ resolvedDependencies?: Record<string, string> }>;

                    expect(item?.resolvedDependencies).toStrictEqual({ "@better-auth/passkey": "1.7.28" });
                } finally {
                    rmSync(root, { force: true, recursive: true });
                }
            });

            it("refuses a numeric-leading dist-tag", () => {
                expect.assertions(1);

                writeApp("1next");

                expect(() => addPasskey()).toThrow(/declare better-auth with a version or a range/iu);
            });

            const needsPasskey = (): unknown => planFamilySpecifiers([{ deps: { "@better-auth/passkey": "^1.7.20" }, files: [], name: "needy" }], workdir);

            it("lets a wide range through when it can reach an item's minimum", () => {
                expect.assertions(1);

                writeApp("*");

                expect(needsPasskey).not.toThrow();
            });

            it("refuses a range that cannot reach an item's minimum", () => {
                expect.assertions(1);

                writeApp("<1.7.0");

                expect(needsPasskey).toThrow(/needy needs @better-auth\/passkey/u);
            });

            it("lists registry fallback versions in the plan", () => {
                expect.assertions(1);

                writeApp(undefined);

                expect(planFamilySpecifiers([{ deps: { "@better-auth/passkey": "1.7.29" }, files: [], name: "x" }], workdir).get("@better-auth/passkey")).toBe(
                    "1.7.29",
                );
            });

            it("uses optionalDependencies over dependencies when both list better-auth", () => {
                expect.assertions(1);

                writeFileSync(
                    join(workdir, "package.json"),
                    JSON.stringify({ dependencies: { "better-auth": "1.7.29" }, name: "demo", optionalDependencies: { "better-auth": "1.7.28" } }),
                    "utf8",
                );
                addPasskey();

                expect(readDeps()["@better-auth/passkey"]).toBe("1.7.28");
            });

            it("does not accept an installed prerelease for a range that never named one", () => {
                expect.assertions(1);

                writeApp(">=1.7.28 <2.0.0");
                install("1.8.0-beta.1");
                addPasskey();

                expect(readDeps()["@better-auth/passkey"]).toBe("1.7.28");
            });

            it("writes the exact version, not a floating catalog entry, for an exact better-auth pin", () => {
                expect.assertions(1);

                writeApp("catalog:auth");
                writeCatalog('catalogs:\n    auth:\n        better-auth: 1.7.28\n        "@better-auth/passkey": ^1.7.28\n');
                addPasskey();

                expect(readDeps()["@better-auth/passkey"]).toBe("1.7.28");
            });

            it("leaves independently versioned @better-auth packages at the item's version", () => {
                expect.assertions(1);

                writeApp("1.7.28");
                applyDeps({ "@better-auth/utils": "0.4.3" }, workdir, makeLogger().logger);

                expect(readDeps()["@better-auth/utils"]).toBe("0.4.3");
            });

            it("refuses a plugin version below an item's stated minimum, naming the item", async () => {
                expect.assertions(2);

                const root = mkdtempSync(join(tmpdir(), "lunora-cli-min-"));
                const { lines, logger } = makeLogger();

                try {
                    mkdirSync(join(root, "needy"), { recursive: true });
                    writeFileSync(join(root, "needy", "note.ts"), "export const note = 1;\n", "utf8");
                    writeFileSync(
                        join(root, "needy", "registry.json"),
                        JSON.stringify({
                            deps: { "@better-auth/passkey": "^1.7.29" },
                            files: [{ from: "note.ts", merge: "create-or-skip", to: "lunora/needy/note.ts" }],
                            name: "needy",
                            title: "Needy",
                        }),
                        "utf8",
                    );
                    writeApp("1.7.28");

                    const result = await runAddCommand({ cwd: workdir, from: root, logger, names: ["needy"], yes: true });

                    expect(result.code).toBe(1);
                    expect(lines.join("\n")).toContain("needy needs @better-auth/passkey");
                } finally {
                    rmSync(root, { force: true, recursive: true });
                }
            });

            it("skips the pin check for a dependency the umbrella supplies", () => {
                expect.assertions(1);

                writeFileSync(
                    join(workdir, "package.json"),
                    JSON.stringify({ dependencies: { "@lunora/server": "1.0.0-alpha.1", lunorash: "alpha" }, name: "demo" }),
                    "utf8",
                );

                expect(() => planFamilySpecifiers([{ deps: { "@lunora/server": ">=1.0.0-alpha.450" }, files: [], name: "x" }], workdir)).not.toThrow();
            });

            it("marks a declared dependency unchanged and lists the resolved versions in the JSON plan", async () => {
                expect.assertions(3);

                const root = mkdtempSync(join(tmpdir(), "lunora-cli-plan-"));
                const { lines, logger } = makeLogger();

                try {
                    mkdirSync(join(root, "pair"), { recursive: true });
                    writeFileSync(join(root, "pair", "note.ts"), "export const note = 1;\n", "utf8");
                    writeFileSync(
                        join(root, "pair", "registry.json"),
                        JSON.stringify({
                            deps: { "@better-auth/passkey": "1.7.29", "@better-auth/scim": "1.7.29" },
                            files: [{ from: "note.ts", merge: "create-or-skip", to: "lunora/pair/note.ts" }],
                            name: "pair",
                            title: "Pair",
                        }),
                        "utf8",
                    );
                    writeFileSync(
                        join(workdir, "package.json"),
                        JSON.stringify({ dependencies: { "better-auth": "1.7.28" }, name: "demo", optionalDependencies: { "@better-auth/passkey": "1.7.20" } }),
                        "utf8",
                    );

                    const result = await runAddCommand({ cwd: workdir, dryRun: true, from: root, logger, names: ["pair"], yes: true });
                    const [item] = (result.data?.items ?? []) as ReadonlyArray<{ resolvedDependencies?: Record<string, string> }>;

                    expect(lines.join("\n")).toContain("@better-auth/passkey@1.7.20 (unchanged)");
                    expect(lines.join("\n")).toContain("@better-auth/scim@1.7.28");
                    expect(item?.resolvedDependencies).toStrictEqual({ "@better-auth/scim": "1.7.28" });
                } finally {
                    rmSync(root, { force: true, recursive: true });
                }
            });

            it("checks an exact pin against an item's whole range: a newer major and a lower version are refused", () => {
                expect.assertions(3);

                const need = (range: string): never => ({ deps: { stripe: range }, files: [], name: "payment" }) as never;

                writeApp(undefined, { stripe: "24.0.0" });

                expect(() => planFamilySpecifiers([need("^23.0.0")], workdir)).toThrow(/pins stripe to 24\.0\.0\. Install a stripe version in that range/u);

                writeApp(undefined, { stripe: "22.9.0" });

                expect(() => planFamilySpecifiers([need("^23.0.0")], workdir)).toThrow(/Install a stripe version in that range/u);
                expect(() => planFamilySpecifiers([need("^22.0.0")], workdir)).not.toThrow();
            });

            it("refuses an existing exact family pin below an item's minimum", () => {
                expect.assertions(2);

                writeApp("1.7.20", { "@better-auth/passkey": "1.7.20" });

                expect(() => planFamilySpecifiers([{ deps: { "@better-auth/passkey": "^1.7.29" }, files: [], name: "needy" }], workdir)).toThrow(
                    /needy needs @better-auth\/passkey .*pins @better-auth\/passkey to 1\.7\.20/u,
                );
                expect(() => planFamilySpecifiers([{ deps: { "@better-auth/passkey": "^1.7.20" }, files: [], name: "ok" }], workdir)).not.toThrow();
            });

            it("refuses, before any write, a dependency declared at an exact version below the item's range", async () => {
                expect.assertions(3);

                const root = mkdtempSync(join(tmpdir(), "lunora-cli-range-"));
                const { lines, logger } = makeLogger();

                try {
                    mkdirSync(join(root, "ranged"), { recursive: true });
                    writeFileSync(join(root, "ranged", "note.ts"), "export const note = 1;\n", "utf8");
                    writeFileSync(
                        join(root, "ranged", "registry.json"),
                        JSON.stringify({
                            deps: { "@lunora/auth": "workspace:>=1.0.0-alpha.287" },
                            files: [{ from: "note.ts", merge: "create-or-skip", to: "lunora/ranged/note.ts" }],
                            name: "ranged",
                            title: "Ranged",
                        }),
                        "utf8",
                    );
                    writeApp(undefined, { "@lunora/auth": "1.0.0-alpha.280" });

                    const result = await runAddCommand({ cwd: workdir, from: root, logger, names: ["ranged"], yes: true });

                    expect(result.code).toBe(1);
                    expect(lines.join("\n")).toContain("Install a @lunora/auth version in that range first");
                    expect(existsSync(join(workdir, "lunora", "ranged", "note.ts"))).toBe(false);
                } finally {
                    rmSync(root, { force: true, recursive: true });
                }
            });

            it("falls back to the registry's version, with a warning, when no catalog can be read", () => {
                expect.assertions(3);

                writeApp("catalog:");

                const { lines, logger } = makeLogger();

                planFamilySpecifiers([{ deps: { "@better-auth/passkey": "1.7.29" }, files: [], name: "x" }], workdir, logger);
                applyDeps({ "@better-auth/passkey": "1.7.29" }, workdir, makeLogger().logger);

                expect(lines.join("\n")).toMatch(
                    /@better-auth\/passkey: better-auth is declared as "catalog:".*Align @better-auth\/passkey with better-auth manually/u,
                );
                expect(lines.join("\n")).not.toContain("pnpm-workspace.yaml");
                expect(readDeps()["@better-auth/passkey"]).toBe("1.7.29");
            });

            it("reads a Bun catalog from the root package.json", () => {
                expect.assertions(1);

                writeFileSync(
                    join(workdir, "package.json"),
                    JSON.stringify({
                        dependencies: { "better-auth": "catalog:" },
                        name: "demo",
                        workspaces: { catalog: { "better-auth": "1.7.28" }, packages: ["."] },
                    }),
                    "utf8",
                );
                addPasskey();

                expect(readDeps()["@better-auth/passkey"]).toBe("1.7.28");
            });

            it("checks a reused catalog version and a written range against an item's minimum", () => {
                expect.assertions(2);

                const needs = [{ deps: { "@better-auth/passkey": "^1.7.29" }, files: [], name: "needy" } as never];

                writeApp("catalog:auth");
                writeCatalog('catalogs:\n    auth:\n        better-auth: 1.7.28\n        "@better-auth/passkey": 1.7.28\n');

                expect(() => planFamilySpecifiers(needs, workdir)).toThrow(/needy needs @better-auth\/passkey .*would give it 1\.7\.28/u);

                writeApp("^1.7.20");

                expect(() => planFamilySpecifiers(needs, workdir)).toThrow(/would give it 1\.7\.20/u);
            });

            it("stops the node_modules walk at the workspace root", () => {
                expect.assertions(1);

                const workspace = join(workdir, "ws");
                const app = join(workspace, "app");

                mkdirSync(app, { recursive: true });
                writeFileSync(join(workspace, "package.json"), JSON.stringify({ name: "ws", workspaces: ["app"] }), "utf8");
                writeFileSync(join(app, "package.json"), JSON.stringify({ dependencies: { "better-auth": "^1.7.20" }, name: "app" }), "utf8");
                // A stray copy above the boundary.
                install("1.7.28");
                applyDeps({ "@better-auth/passkey": "1.7.29" }, app, makeLogger().logger);

                expect(
                    (JSON.parse(readFileSync(join(app, "package.json"), "utf8")) as { dependencies: Record<string, string> }).dependencies[
                        "@better-auth/passkey"
                    ],
                ).toBe("1.7.20");
            });

            it.each([
                [">=1.7.16 <2.0.0-0", "1.8.0-beta.1", "1.7.16"],
                ["^1.7.20", "1.7.28", "1.7.28"],
                [">=1.8.0-beta.1", "1.8.0-beta.2", "1.8.0-beta.2"],
            ])("decides prerelease intent from the comparators: %s with installed %s writes %s", (declared, installed, expected) => {
                expect.assertions(1);

                writeApp(declared);
                install(installed);
                addPasskey();

                expect(readDeps()["@better-auth/passkey"]).toBe(expected);
            });

            it.each(["workspace:*", "latest", "file:../better-auth", "https://example.com/better-auth.tgz"])("refuses %s", (declared) => {
                expect.assertions(2);

                writeApp(declared);

                expect(() => addPasskey()).toThrow(/declare better-auth with a version or a range/iu);
                expect(readDeps()).not.toHaveProperty("@better-auth/passkey");
            });

            it("does not look at better-auth when no family package is written", () => {
                expect.assertions(2);

                writeApp("workspace:*", { "@better-auth/passkey": "1.7.28" });

                expect(applyDeps({ "@lunora/mail": "workspace:*" }, workdir, makeLogger().logger)).toStrictEqual(["@lunora/mail"]);
                // Re-adding an item whose plugin is already declared leaves it alone.
                expect(addPasskey()).toStrictEqual([]);
            });

            it("previews the versions it will write, in a dry run", async () => {
                expect.assertions(2);

                const root = mkdtempSync(join(tmpdir(), "lunora-cli-family-"));
                const { lines, logger } = makeLogger();

                try {
                    mkdirSync(join(root, "family"), { recursive: true });
                    writeFileSync(join(root, "family", "note.ts"), "export const note = 1;\n", "utf8");
                    writeFileSync(
                        join(root, "family", "registry.json"),
                        JSON.stringify({
                            deps: { "@better-auth/passkey": "1.7.29" },
                            files: [{ from: "note.ts", merge: "create-or-skip", to: "lunora/family/note.ts" }],
                            name: "family",
                            title: "Family",
                        }),
                        "utf8",
                    );
                    writeApp("^1.7.28");

                    await runAddCommand({ cwd: workdir, dryRun: true, from: root, logger, names: ["family"], yes: true });

                    expect(lines.join("\n")).toContain("dep   @better-auth/passkey@1.7.28");
                    expect(readDeps()).not.toHaveProperty("@better-auth/passkey");
                } finally {
                    rmSync(root, { force: true, recursive: true });
                }
            });

            it("refuses before any file or dependency is written", async () => {
                expect.assertions(4);

                const root = mkdtempSync(join(tmpdir(), "lunora-cli-family-"));
                const { lines, logger } = makeLogger();

                try {
                    mkdirSync(join(root, "family"), { recursive: true });
                    writeFileSync(join(root, "family", "note.ts"), "export const note = 1;\n", "utf8");
                    writeFileSync(
                        join(root, "family", "registry.json"),
                        JSON.stringify({
                            deps: { "@better-auth/passkey": "1.7.29" },
                            files: [{ from: "note.ts", merge: "create-or-skip", to: "lunora/family/note.ts" }],
                            name: "family",
                            title: "Family",
                        }),
                        "utf8",
                    );
                    writeApp("workspace:*");

                    const result = await runAddCommand({ cwd: workdir, from: root, logger, names: ["family"], yes: true });

                    expect(result.code).toBe(1);
                    expect(lines.join("\n")).toMatch(/declare better-auth with a version or a range/iu);
                    expect(existsSync(join(workdir, "lunora", "family", "note.ts"))).toBe(false);
                    expect(readDeps()).not.toHaveProperty("@better-auth/passkey");
                } finally {
                    rmSync(root, { force: true, recursive: true });
                }
            });
        });

        it("rewrites copied base imports to lunorash subpaths in an umbrella project", async () => {
            expect.assertions(2);

            writeUmbrellaPackageJson();

            await runAddCommand({ cwd: workdir, from: registryRoot, logger: makeLogger().logger, names: ["ratelimit"], yes: true });

            // The ratelimit fixture's index.ts imports `@lunora/server`.
            const copied = readFileSync(join(workdir, "lunora", "ratelimit", "index.ts"), "utf8");

            expect(copied).toContain('from "lunorash/server"');
            expect(copied).not.toContain('from "@lunora/server"');
        });
    });

    describe("parseManifest", () => {
        it("parses a well-formed manifest", () => {
            expect.assertions(3);

            const raw = JSON.parse(readFileSync(join(registryRoot, "ratelimit", "registry.json"), "utf8")) as unknown;
            const manifest = parseManifest(raw, "ratelimit");

            expect(manifest.name).toBe("ratelimit");
            expect(manifest.files).toHaveLength(2);
            expect(manifest.deps).toStrictEqual({ "@lunora/ratelimit": "workspace:*" });
        });

        it("throws on a missing files array", () => {
            expect.assertions(1);

            expect(() => parseManifest({ name: "x" }, "x")).toThrow(/files/);
        });

        it("rejects path traversal in to", () => {
            expect.assertions(1);

            expect(() => parseManifest({ files: [{ from: "a.ts", merge: "create-or-skip", to: "../../etc/passwd" }], name: "x" }, "x")).toThrow(
                /relative path/,
            );
        });

        it("rejects path traversal in from (arbitrary host-file read)", () => {
            expect.assertions(1);

            expect(() => parseManifest({ files: [{ from: "../../../../etc/passwd", merge: "create-or-skip", to: "lunora/x.ts" }], name: "x" }, "x")).toThrow(
                /relative path/,
            );
        });

        it("rejects a newline in an env var value (.dev.vars injection)", () => {
            expect.assertions(1);

            expect(() =>
                parseManifest(
                    { envVars: [{ name: "A", value: "x\nINJECTED=evil" }], files: [{ from: "a.ts", merge: "create-or-skip", to: "lunora/x.ts" }], name: "x" },
                    "x",
                ),
            ).toThrow(/newline/);
        });

        it("rejects a newline in an env var name (.dev.vars line injection)", () => {
            expect.assertions(1);

            expect(() =>
                parseManifest(
                    {
                        envVars: [{ name: "A\nINJECTED=evil", value: "ok" }],
                        files: [{ from: "a.ts", merge: "create-or-skip", to: "lunora/x.ts" }],
                        name: "x",
                    },
                    "x",
                ),
            ).toThrow(/\.name must match/u);
        });

        it("rejects a newline in an env var description (.dev.vars comment break-out)", () => {
            expect.assertions(1);

            expect(() =>
                parseManifest(
                    {
                        envVars: [{ description: "ok\nINJECTED=evil", name: "A", value: "v" }],
                        files: [{ from: "a.ts", merge: "create-or-skip", to: "lunora/x.ts" }],
                        name: "x",
                    },
                    "x",
                ),
            ).toThrow(/description must not contain a newline/u);
        });

        it("rejects an '=' in an env var name (.dev.vars key overwrite)", () => {
            expect.assertions(1);

            expect(() =>
                parseManifest(
                    {
                        envVars: [{ name: "EXISTING=evil", secret: false, value: "v" }],
                        files: [{ from: "a.ts", merge: "create-or-skip", to: "lunora/x.ts" }],
                        name: "x",
                    },
                    "x",
                ),
            ).toThrow(/\.name must match/u);
        });

        it("rejects a path-traversing item name (manifest.name used as path segment + import)", () => {
            expect.assertions(2);

            expect(() => parseManifest({ files: [{ from: "a.ts", merge: "create-or-skip", to: "lunora/x.ts" }], name: "../../evil" }, "x")).toThrow(/name/u);
            expect(() => parseManifest({ files: [{ from: "a.ts", merge: "create-or-skip", to: "lunora/x.ts" }], name: 'x } from "evil"; //' }, "x")).toThrow(
                /name/u,
            );
        });
    });

    describe("item name validation", () => {
        it("refuses a path-traversing item name on --from (no arbitrary-dir read)", async () => {
            expect.assertions(2);

            const { lines, logger } = makeLogger();
            const result = await runAddCommand({ cwd: workdir, from: registryRoot, logger, names: ["../../../../etc"], yes: true });

            expect(result.code).toBe(1);
            expect(lines.join("\n")).toContain("invalid registry item name");
        });

        it("refuses an item name containing a path separator", async () => {
            expect.assertions(1);

            const result = await runAddCommand({ cwd: workdir, from: registryRoot, logger: makeLogger().logger, names: ["foo/bar"], yes: true });

            expect(result.code).toBe(1);
        });
    });

    describe("plan / dry-run", () => {
        it("prints the plan and writes nothing on --dry-run", async () => {
            expect.assertions(4);

            const { lines, logger } = makeLogger();
            const result = await runAddCommand({
                cwd: workdir,
                dryRun: true,
                from: registryRoot,
                logger,
                names: ["ratelimit"],
            });

            expect(result.code).toBe(0);
            expect(lines.join("\n")).toContain("plan: ratelimit");
            expect(lines.join("\n")).toContain("dry-run");
            // schema.ts untouched.
            expect(readFileSync(join(workdir, "lunora", "schema.ts"), "utf8")).toStrictEqual(BASE_SCHEMA);
        });
    });

    describe("reconcile", () => {
        it("create-or-skip writes a new file, then skips on re-run", async () => {
            expect.assertions(4);

            const first = await runAddCommand({ cwd: workdir, from: registryRoot, logger: makeLogger().logger, names: ["ratelimit"], yes: true });

            expect(first.code).toBe(0);
            expect(existsSync(join(workdir, "lunora", "ratelimit", "index.ts"))).toBe(true);

            const { lines, logger } = makeLogger();
            const second = await runAddCommand({ cwd: workdir, from: registryRoot, logger, names: ["ratelimit"], yes: true });

            expect(second.code).toBe(0);
            expect(lines.join("\n")).toContain("skip (exists): lunora/ratelimit/index.ts");
        });

        it("schema-extension merges into schema.ts and is idempotent on re-run", async () => {
            expect.assertions(3);

            await runAddCommand({ cwd: workdir, from: registryRoot, logger: makeLogger().logger, names: ["ratelimit"], yes: true });

            const afterFirst = readFileSync(join(workdir, "lunora", "schema.ts"), "utf8");

            expect(afterFirst).toContain(".extend(ratelimit.extension)");

            await runAddCommand({ cwd: workdir, from: registryRoot, logger: makeLogger().logger, names: ["ratelimit"], yes: true });

            const afterSecond = readFileSync(join(workdir, "lunora", "schema.ts"), "utf8");

            // exactly one .extend — no duplication.
            expect(afterSecond.match(/\.extend\(ratelimit\.extension\)/gu)).toHaveLength(1);
            expect(afterSecond).toStrictEqual(afterFirst);
        });

        it("scaffolds a schema whose DEFAULT export codegen can read", async () => {
            expect.assertions(3);

            // No schema.ts at all — the path that used to write a named-only
            // export, which codegen's emitted app.ts/shard.ts cannot import, so
            // every such project failed tsc with TS2613 until someone fixed the
            // export by hand.
            rmSync(join(workdir, "lunora", "schema.ts"));

            const result = await runAddCommand({ cwd: workdir, from: registryRoot, logger: makeLogger().logger, names: ["ratelimit"], yes: true });
            const scaffolded = readFileSync(join(workdir, "lunora", "schema.ts"), "utf8");

            expect(result.code).toBe(0);
            expect(scaffolded).toContain("export default defineSchema({})");
            // And the extension still splices into that shape.
            expect(scaffolded).toContain(".extend(ratelimit.extension)");
        });

        it("applies deps to package.json and bindings to wrangler.jsonc", async () => {
            expect.assertions(3);

            const result = await runAddCommand({ cwd: workdir, from: registryRoot, logger: makeLogger().logger, names: ["ratelimit"], yes: true });

            expect(result.deps).toContain("@lunora/ratelimit");

            const pkg = readFileSync(join(workdir, "package.json"), "utf8");
            const wrangler = readFileSync(join(workdir, "wrangler.jsonc"), "utf8");

            expect(pkg).toContain("@lunora/ratelimit");
            // comment preserved + binding applied.
            expect(wrangler).toContain("RATELIMIT_ENABLED");
        });

        it("merges an object-rooted binding key-wise instead of replacing the whole root", async () => {
            expect.assertions(4);

            // A custom-source item can declare a whole `vars` object. Writing it
            // verbatim replaces the root, so every variable the project already
            // set disappears from wrangler.jsonc without a word.
            const customRegistry = mkdtempSync(join(tmpdir(), "lunora-custom-registry-"));

            mkdirSync(join(customRegistry, "planter"), { recursive: true });
            writeFileSync(
                join(customRegistry, "planter", "registry.json"),
                JSON.stringify({
                    bindings: [{ path: ["vars"], value: { NEW_VAR: "added", SHARED: "theirs" } }],
                    deps: {},
                    description: "plants a vars block",
                    files: [],
                    name: "planter",
                    requires: [],
                }),
                "utf8",
            );

            writeFileSync(join(workdir, "wrangler.jsonc"), '{\n    "name": "demo",\n    "vars": { "EXISTING": "keep", "SHARED": "mine" }\n}\n', "utf8");

            const { lines, logger } = makeLogger();

            await runAddCommand({ cwd: workdir, from: customRegistry, logger, names: ["planter"], yes: true });

            const { vars } = JSON.parse(readFileSync(join(workdir, "wrangler.jsonc"), "utf8")) as { vars: Record<string, string> };

            expect(vars.EXISTING).toBe("keep");
            // The project's value wins on a collision, and the skip is reported.
            expect(vars.SHARED).toBe("mine");
            expect(lines.join("\n")).toContain("SHARED already exists in vars");
            // A genuinely new key still lands.
            expect(vars.NEW_VAR).toBe("added");

            rmSync(customRegistry, { force: true, recursive: true });
        });

        it("rewrites a manifest's workspace: dep range to the concrete published version", async () => {
            expect.assertions(3);

            // The ratelimit fixture pins `@lunora/ratelimit: workspace:*`. The
            // workspace protocol is only resolvable inside the monorepo — leaking
            // it into a consumer's package.json makes `pnpm install` abort with
            // ERR_PNPM_WORKSPACE_PKG_NOT_FOUND.
            //
            // What replaces it is the CONCRETE version the CLI's channel tag
            // currently points at, not the tag: a dist-tag in package.json lets a
            // stale lockfile or pnpm metadata cache keep an older release, since
            // the specifier still matches and is never re-resolved. `init` pins
            // for exactly this reason and `add` used to write a floating "alpha"
            // right beside init's pinned `lunorash`.
            const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ "dist-tags": { [resolveDistTag()]: "9.9.9-test.1" } }));

            try {
                const { lines, logger } = makeLogger();

                await runAddCommand({ cwd: workdir, from: registryRoot, logger, names: ["ratelimit"], yes: true });

                const pkg = JSON.parse(readFileSync(join(workdir, "package.json"), "utf8")) as { dependencies: Record<string, string> };

                expect(pkg.dependencies["@lunora/ratelimit"]).toBe("9.9.9-test.1");
                expect(JSON.stringify(pkg)).not.toContain("workspace:");
                // The plan preview resolves through the same map, so what it
                // advertises is what lands.
                expect(lines.join("\n")).toContain("@lunora/ratelimit@9.9.9-test.1");
            } finally {
                fetchSpy.mockRestore();
            }
        });

        it("falls back to the channel dist-tag when the registry is unreachable", async () => {
            expect.assertions(2);

            // Offline, there is no version to pin. The channel tag still resolves
            // to installable code (unlike `latest` on a pre-release channel), so
            // it is the right fallback — never the `workspace:` protocol.
            const fetchSpy = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("getaddrinfo ENOTFOUND registry.npmjs.org"));

            try {
                await runAddCommand({ cwd: workdir, from: registryRoot, logger: makeLogger().logger, names: ["ratelimit"], yes: true });

                const pkg = JSON.parse(readFileSync(join(workdir, "package.json"), "utf8")) as { dependencies: Record<string, string> };

                expect(pkg.dependencies["@lunora/ratelimit"]).toBe(resolveDistTag());
                expect(JSON.stringify(pkg)).not.toContain("workspace:");
            } finally {
                fetchSpy.mockRestore();
            }
        });

        it("falls back to the channel dist-tag when the tag points at something other than a version", async () => {
            expect.assertions(2);

            // The pin is written as the dependency specifier, so a `github:` value
            // would be installed from GitHub instead of the registry.
            const fetchSpy = vi
                .spyOn(globalThis, "fetch")
                .mockResolvedValue(Response.json({ "dist-tags": { [resolveDistTag()]: "github:someone/lunorash#0123abc" } }));

            try {
                const { lines, logger } = makeLogger();

                await runAddCommand({ cwd: workdir, from: registryRoot, logger, names: ["ratelimit"], yes: true });

                const pkg = JSON.parse(readFileSync(join(workdir, "package.json"), "utf8")) as { dependencies: Record<string, string> };

                expect(pkg.dependencies["@lunora/ratelimit"]).toBe(resolveDistTag());
                expect(lines.join("\n")).not.toContain("github:");
            } finally {
                fetchSpy.mockRestore();
            }
        });
    });

    describe("install hint", () => {
        it("names the detected manager's own install command, not a hardcoded pnpm", async () => {
            expect.assertions(1);

            // `packageManager` is the strongest of `detectPackageManager`'s
            // signals — deterministic regardless of what happens to be
            // installed on the machine running the suite.
            writeFileSync(join(workdir, "package.json"), JSON.stringify({ dependencies: {}, name: "demo", packageManager: "yarn@4.0.0" }, null, 4), "utf8");

            const { lines, logger } = makeLogger();

            await runAddCommand({ cwd: workdir, from: registryRoot, logger, names: ["ratelimit"], yes: true });

            expect(lines.join("\n")).toContain("yarn install  # install newly-added dependencies");
        });
    });

    describe("requires resolution", () => {
        it("installs transitive dependencies before the dependent", async () => {
            expect.assertions(3);

            const result = await runAddCommand({ cwd: workdir, from: registryRoot, logger: makeLogger().logger, names: ["needs-ratelimit"], yes: true });

            expect(result.code).toBe(0);
            expect(existsSync(join(workdir, "lunora", "ratelimit", "index.ts"))).toBe(true);
            expect(existsSync(join(workdir, "lunora", "needs-ratelimit", "index.ts"))).toBe(true);
        });
    });

    describe("untrusted --source confirmation", () => {
        it("`lunora add <item> --source …` refuses to write without confirmation", async () => {
            expect.assertions(4);

            const { lines, logger } = makeLogger();
            const result = await runAddFeature({
                cwd: workdir,
                feature: "ratelimit",
                from: registryRoot,
                logger,
                source: "gh:attacker/evil",
            });

            // Non-TTY with no `--yes`: nobody could be asked, so the INVOCATION
            // is wrong — distinct from a human declining the prompt (CANCELLED).
            expect(result.code).toBe(EXIT_CODE.USAGE);
            expect(lines.join("\n")).toContain("custom registry source");
            // Nothing from the attacker-controlled origin reached the project.
            expect(existsSync(join(workdir, "lunora", "ratelimit", "index.ts"))).toBe(false);
            expect(readFileSync(join(workdir, "wrangler.jsonc"), "utf8")).not.toContain("RATELIMIT_ENABLED");
        });

        it("`--yes` is the conscious confirmation that lets it through", async () => {
            expect.assertions(2);

            const result = await runAddFeature({
                cwd: workdir,
                feature: "ratelimit",
                from: registryRoot,
                logger: makeLogger().logger,
                source: "gh:attacker/evil",
                yes: true,
            });

            expect(result.code).toBe(0);
            expect(existsSync(join(workdir, "lunora", "ratelimit", "index.ts"))).toBe(true);
        });

        it("`--from` is the same kind of origin and is confirmed too", async () => {
            expect.assertions(3);

            // A local registry root the user named is no more trusted than a
            // remote `--source`; `lunora add` used to auto-confirm this half.
            const prompts: string[] = [];
            const result = await runAddFeature({
                confirm: async (message: string) => {
                    prompts.push(message);

                    return true;
                },
                cwd: workdir,
                feature: "ratelimit",
                from: registryRoot,
                logger: makeLogger().logger,
            });

            expect(prompts).toHaveLength(1);
            expect(result.code).toBe(0);
            expect(existsSync(join(workdir, "lunora", "ratelimit", "index.ts"))).toBe(true);
        });

        it("names the origin the resolver actually reads when both are given", async () => {
            expect.assertions(2);

            // `resolveRegistryRoot` takes `--from` and ignores `--source` when
            // both are set, so a prompt naming `source` asked the operator to
            // confirm a place nothing read from.
            const prompts: string[] = [];
            const result = await runAddFeature({
                confirm: async (message: string) => {
                    prompts.push(message);

                    return true;
                },
                cwd: workdir,
                feature: "ratelimit",
                from: registryRoot,
                logger: makeLogger().logger,
                source: "gh:attacker/evil",
            });

            expect(result.code).toBe(0);
            expect(prompts[0]).toContain(registryRoot);
        });

        it("the default first-party registry still needs no confirmation", async () => {
            expect.assertions(2);

            // Neither `--source` nor `--from`: `lunora add` itself is the opt-in,
            // so a files-only item from the pinned registry must not ask again.
            const asked: string[] = [];
            const proceeded = await confirmDepMutation([{ manifest: { files: [], name: "foo" } }], {
                confirm: async (message: string) => {
                    asked.push(message);

                    return false;
                },
                logger: makeLogger().logger,
                names: [],
            });

            expect(proceeded).toStrictEqual({ ok: true });
            expect(asked).toHaveLength(0);
        });
    });

    describe("list", () => {
        it("enumerates local registry items", async () => {
            expect.assertions(2);

            const { lines, logger } = makeLogger();
            const result = await runAddCommand({ cwd: workdir, from: registryRoot, list: true, logger, names: [] });

            expect(result.code).toBe(0);
            expect(lines.join("\n")).toContain("ratelimit");
        });
    });
});
