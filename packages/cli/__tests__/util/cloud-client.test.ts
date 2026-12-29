import { mkdirSync, mkdtempSync, rmSync, symlinkSync, truncateSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DeployEvent } from "../../src/util/cloud-client";
import { collectAssets, deployToCloud, fetchEjectPackage, resolveDeployConfigPath, rollbackDeployment } from "../../src/util/cloud-client";
import { TERMINAL_CONTROL } from "../helpers/terminal-control";

/** The slice of `fetch` these tests actually drive — the real signature is wider. */
type FetchStub = (url: string, init: RequestInit) => Promise<Response>;

/** Clears the screen, hides and reorders what follows: stripped of its controls, `[2J8mtail` is inert text. */
const HOSTILE = "\u001B[2J\u009B8m\u202Etail\u0007";

const ndjsonResponse = (lines: object[]): Response => new Response(`${lines.map((line) => JSON.stringify(line)).join("\n")}\n`, { status: 200 });

describe(deployToCloud, () => {
    it("pOSTs the bundle + manifest with the deploy key and streams NDJSON events", async () => {
        expect.assertions(4);

        let request: { body: unknown; headers: Headers } | undefined;
        const fetchImpl = vi.fn<FetchStub>(async (_url, init) => {
            request = { body: JSON.parse(init.body as string), headers: new Headers(init.headers) };

            return ndjsonResponse([{ event: "accepted" }, { phase: "provisioning" }, { done: true, status: "live" }]);
        }) as unknown as typeof globalThis.fetch;

        const events: DeployEvent[] = [];
        const result = await deployToCloud(
            {
                apiUrl: "https://cloud/",
                assets: { files: [{ content: "aGk=", path: "/index.html" }] },
                bundle: "YnVuZGxl",
                cronSpecs: ["0 0 * * *"],
                deployKey: "dk_secret",
                fetch: fetchImpl,
                kind: "preview",
                manifest: { bindings: [{ binding: "SHARD", className: "ShardDO", type: "durable_object" }], compatibilityDate: "2026-01-01" },
                projectId: "prj_1",
                scriptName: "app",
            },
            (event) => events.push(event),
        );

        expect(result).toStrictEqual({ status: "live" });
        expect(request?.headers.get("authorization")).toBe("Bearer dk_secret");
        expect(request?.body).toStrictEqual({
            assets: { files: [{ content: "aGk=", path: "/index.html" }] },
            bundle: "YnVuZGxl",
            cronSpecs: ["0 0 * * *"],
            kind: "preview",
            manifest: { bindings: [{ binding: "SHARD", className: "ShardDO", type: "durable_object" }], compatibilityDate: "2026-01-01" },
            projectId: "prj_1",
            scriptName: "app",
        });
        expect(events.map((event) => event["event"] ?? event["phase"] ?? event["status"])).toStrictEqual(["accepted", "provisioning", "live"]);
    });

    it("throws with the server detail on a non-2xx deploy", async () => {
        expect.assertions(1);

        const fetchImpl = vi.fn<FetchStub>(async () => new Response("bad key", { status: 403 })) as unknown as typeof globalThis.fetch;

        await expect(
            deployToCloud(
                { apiUrl: "https://cloud", bundle: "b", deployKey: "x", fetch: fetchImpl, manifest: { bindings: [] }, projectId: "p", scriptName: "s" },
                () => {},
            ),
        ).rejects.toThrow(/deploy request failed \(403\): bad key/);
    });

    it("strips terminal control sequences from the server detail of a failed deploy", async () => {
        expect.assertions(2);

        const fetchImpl = vi.fn<FetchStub>(
            async () => new Response(`bad\u001B]0;owned\u0007key${HOSTILE}`, { status: 403 }),
        ) as unknown as typeof globalThis.fetch;
        const error = await deployToCloud(
            { apiUrl: "https://cloud", bundle: "b", deployKey: "x", fetch: fetchImpl, manifest: { bindings: [] }, projectId: "p", scriptName: "s" },
            () => {},
        ).catch((error_: unknown) => error_ as Error);

        expect((error as Error).message).toBe("deploy request failed (403): bad]0;ownedkey[2J8mtail");
        expect((error as Error).message).not.toMatch(TERMINAL_CONTROL);
    });

    it("strips terminal control sequences from a deploy stream line that is not JSON", async () => {
        expect.assertions(2);

        const fetchImpl = vi.fn<FetchStub>(async () => new Response(`<html>${HOSTILE}\n`, { status: 200 })) as unknown as typeof globalThis.fetch;
        const error = await deployToCloud(
            { apiUrl: "https://cloud", bundle: "b", deployKey: "x", fetch: fetchImpl, manifest: { bindings: [] }, projectId: "p", scriptName: "s" },
            () => {},
        ).catch((error_: unknown) => error_ as Error);

        expect((error as Error).message).toBe("deploy stream sent a line that is not JSON: <html>[2J8mtail");
        expect((error as Error).message).not.toMatch(TERMINAL_CONTROL);
    });
});

describe(rollbackDeployment, () => {
    it("pOSTs the deployment + org and returns the now-serving script", async () => {
        expect.assertions(2);

        let body: unknown;
        const fetchImpl = vi.fn<FetchStub>(async (_url, init) => {
            body = JSON.parse(init.body as string);

            return Response.json({ scriptName: "app-v2", version: 2 }, { status: 200 });
        }) as unknown as typeof globalThis.fetch;

        const result = await rollbackDeployment({ apiUrl: "https://cloud", deployKey: "dk", deploymentId: "dep_1", fetch: fetchImpl, organizationId: "org_1" });

        expect(body).toStrictEqual({ deploymentId: "dep_1", organizationId: "org_1" });
        expect(result).toStrictEqual({ scriptName: "app-v2", version: 2 });
    });

    it("throws on a failed rollback", async () => {
        expect.assertions(1);

        const fetchImpl = vi.fn<FetchStub>(async () => new Response("nope", { status: 409 })) as unknown as typeof globalThis.fetch;

        await expect(
            rollbackDeployment({ apiUrl: "https://cloud", deployKey: "dk", deploymentId: "d", fetch: fetchImpl, organizationId: "o" }),
        ).rejects.toThrow(/rollback failed \(409\)/);
    });

    it("strips terminal control sequences from the server detail of a failed rollback", async () => {
        expect.assertions(1);

        const fetchImpl = vi.fn<FetchStub>(async () => new Response(`nope${HOSTILE}`, { status: 409 })) as unknown as typeof globalThis.fetch;

        await expect(
            rollbackDeployment({ apiUrl: "https://cloud", deployKey: "dk", deploymentId: "d", fetch: fetchImpl, organizationId: "o" }),
        ).rejects.toThrow(/^rollback failed \(409\): nope\[2J8mtail$/u);
    });

    it.each([
        ["a body that is not JSON", () => new Response(`\u001B[2J${HOSTILE}`, { status: 200 }), "is not JSON — check what is serving now"],
        ["a scriptName that is not a string", () => Response.json({ scriptName: 7 }, { status: 200 }), "names no script — is it older than this CLI?"],
    ])("says the rollback was accepted when the answer has %s, quoting none of it", async (_label, respond, reason) => {
        expect.assertions(1);

        const fetchImpl = vi.fn<FetchStub>(async () => respond()) as unknown as typeof globalThis.fetch;

        await expect(
            rollbackDeployment({ apiUrl: "https://cloud", deployKey: "dk", deploymentId: "d", fetch: fetchImpl, organizationId: "o" }),
        ).rejects.toThrow(`rollback accepted, but the control plane's answer ${reason}`);
    });

    it("drops a version that is not a number instead of printing it", async () => {
        expect.assertions(1);

        const fetchImpl = vi.fn<FetchStub>(async () =>
            Response.json({ scriptName: "app", version: "2\u001B[2J" }, { status: 200 }),
        ) as unknown as typeof globalThis.fetch;

        await expect(
            rollbackDeployment({ apiUrl: "https://cloud", deployKey: "dk", deploymentId: "d", fetch: fetchImpl, organizationId: "o" }),
        ).resolves.toStrictEqual({ scriptName: "app" });
    });
});

describe(fetchEjectPackage, () => {
    it("strips terminal control sequences from the server detail of a failed eject", async () => {
        expect.assertions(1);

        const fetchImpl = vi.fn<FetchStub>(async () => new Response(`gone${HOSTILE}`, { status: 404 })) as unknown as typeof globalThis.fetch;

        await expect(fetchEjectPackage({ apiUrl: "https://cloud", deployKey: "dk", deploymentId: "d", fetch: fetchImpl })).rejects.toThrow(
            /^eject failed \(404\): gone\[2J8mtail$/u,
        );
    });

    it("hands back the snapshot body unread, with the identity from the headers", async () => {
        expect.assertions(2);

        const fetchMock = vi.fn<typeof fetch>(() =>
            Promise.resolve(
                new Response('{"end":true,"rows":0}\n', {
                    headers: { "x-lunora-project-slug": "acme", "x-lunora-script-name": "acme-v3", "x-lunora-url": "https://acme.lunora.app" },
                }),
            ),
        );
        const { snapshot, ...identity } = await fetchEjectPackage({ apiUrl: "https://cloud/", deployKey: "dk", deploymentId: "dep_1", fetch: fetchMock });

        expect(identity).toStrictEqual({ projectSlug: "acme", scriptName: "acme-v3", url: "https://acme.lunora.app" });
        await expect(new Response(snapshot).text()).resolves.toBe('{"end":true,"rows":0}\n');
    });

    it("refuses an answer without the deployment's identity", async () => {
        expect.assertions(1);

        const fetchMock = vi.fn<typeof fetch>(() => Promise.resolve(Response.json({ snapshot: "" })));

        await expect(fetchEjectPackage({ apiUrl: "https://cloud", deployKey: "dk", deploymentId: "dep_1", fetch: fetchMock })).rejects.toThrow(
            /no snapshot stream and deployment identity/,
        );
    });
});

describe(collectAssets, () => {
    let directory: string;

    const write = (path: string, content: string): void => {
        mkdirSync(join(directory, path, ".."), { recursive: true });
        writeFileSync(join(directory, path), content);
    };

    beforeEach(() => {
        directory = mkdtempSync(join(tmpdir(), "lunora-cloud-assets-"));
    });

    afterEach(() => {
        rmSync(directory, { force: true, recursive: true });
    });

    it("refuses a symlink that leads out of the assets directory, and uploads one that stays inside", () => {
        expect.assertions(2);

        const outside = mkdtempSync(join(tmpdir(), "lunora-cloud-outside-"));

        try {
            writeFileSync(join(outside, "secret.txt"), "do not upload");
            write("index.html", "x");
            write("real.txt", "y");
            symlinkSync(join(directory, "real.txt"), join(directory, "alias.txt"));

            expect(
                collectAssets(directory, {})
                    .files.map((file) => file.path)
                    .toSorted((a, b) => a.localeCompare(b)),
            ).toStrictEqual(["/alias.txt", "/index.html", "/real.txt"]);

            symlinkSync(join(outside, "secret.txt"), join(directory, "leak.txt"));

            expect(() => collectAssets(directory, {})).toThrow(/leads outside the assets directory/);
        } finally {
            rmSync(outside, { force: true, recursive: true });
        }
    });

    it("uploads a regular file whose name merely starts with two dots", () => {
        expect.assertions(1);

        write("..well-known", "x");

        expect(collectAssets(directory, {}).files.map((file) => file.path)).toStrictEqual(["/..well-known"]);
    });

    it.skipIf(process.platform === "win32")("uploads a POSIX file whose name holds a backslash under that name", () => {
        expect.assertions(1);

        write(String.raw`logo\dark.svg`, "<svg/>");

        expect(collectAssets(directory, {}).files).toStrictEqual([{ content: "PHN2Zy8+", path: String.raw`/logo\dark.svg` }]);
    });

    it("keys files by URL path, base64-encodes them, and carries only the serving config", () => {
        expect.assertions(1);

        write("index.html", "<h1>hi</h1>");
        write("assets/app.js", "console.log(1)");

        const upload = collectAssets(directory, {
            binding: "ASSETS",
            directory: "./public",
            html_handling: "none",
            not_found_handling: "single-page-application",
            run_worker_first: ["/api/*"],
        });

        expect({ ...upload, files: upload.files.toSorted((a, b) => a.path.localeCompare(b.path)) }).toStrictEqual({
            config: { html_handling: "none", not_found_handling: "single-page-application", run_worker_first: ["/api/*"] },
            files: [
                { content: Buffer.from("console.log(1)").toString("base64"), path: "/assets/app.js" },
                { content: Buffer.from("<h1>hi</h1>").toString("base64"), path: "/index.html" },
            ],
        });
    });

    it("carries root _headers and _redirects in the config, never as files", () => {
        expect.assertions(1);

        const headers = "/assets/*\n  Cache-Control: public, max-age=31536000, immutable\n";
        const redirects = "/old /new 301\n";

        write("index.html", "x");
        write("_headers", headers);
        write("_redirects", redirects);
        // Only the root files are config; one deeper down is an ordinary asset, as in wrangler.
        write("docs/_headers", "y");

        const upload = collectAssets(directory, { html_handling: "none" });

        expect({ ...upload, files: upload.files.toSorted((a, b) => a.path.localeCompare(b.path)) }).toStrictEqual({
            config: { _headers: headers, _redirects: redirects, html_handling: "none" },
            files: [
                { content: "eQ==", path: "/docs/_headers" },
                { content: "eA==", path: "/index.html" },
            ],
        });
    });

    it("refuses _headers over Cloudflare's 100 rules or 2,000-character lines", () => {
        expect.assertions(3);

        write("index.html", "x");

        const rules = (count: number): string => Array.from({ length: count }, (_, index) => `/p${String(index)}\n  x-a: b\n`).join("");

        write("_headers", `# comment\n${rules(100)}`);

        expect(collectAssets(directory, {}).config).toStrictEqual({ _headers: `# comment\n${rules(100)}` });

        write("_headers", rules(101));

        expect(() => collectAssets(directory, {})).toThrow("_headers has 101 rules; Cloudflare allows 100");

        write("_headers", `/*\n  x-a: ${"b".repeat(2000)}\n`);

        expect(() => collectAssets(directory, {})).toThrow("_headers line 2 is 2007 characters; Cloudflare allows 2000");
    });

    it("refuses _redirects over Cloudflare's static, dynamic, or 1,000-character line limits", () => {
        expect.assertions(4);

        write("index.html", "x");

        const lines = (count: number, from: (index: number) => string): string =>
            Array.from({ length: count }, (_, index) => `${from(index)} /to 301`).join("\n");

        write(
            "_redirects",
            lines(2001, (index) => `/s${String(index)}`),
        );

        expect(() => collectAssets(directory, {})).toThrow("_redirects has 2001 static rules; Cloudflare allows 2000");

        write(
            "_redirects",
            lines(101, (index) => `/d${String(index)}/*`),
        );

        expect(() => collectAssets(directory, {})).toThrow(/_redirects has 101 dynamic rules/);

        // Counted as Cloudflare counts: a static source after a dynamic one is dynamic.
        write("_redirects", `/blog/:slug /posts/:slug 301\n${lines(100, (index) => `/s${String(index)}`)}`);

        expect(() => collectAssets(directory, {})).toThrow(/_redirects has 101 dynamic rules/);

        write("_redirects", `/${"a".repeat(1000)} /to`);

        expect(() => collectAssets(directory, {})).toThrow("_redirects line 1 is 1005 characters; Cloudflare allows 1000");
    });

    it("omits config when wrangler sets none of the serving keys", () => {
        expect.assertions(1);

        write("index.html", "x");

        expect(collectAssets(directory, { directory: "public" })).toStrictEqual({ files: [{ content: "eA==", path: "/index.html" }] });
    });

    it("honours .assetsignore globs, directory entries, and comments", () => {
        expect.assertions(1);

        write(".assetsignore", "# build noise\n*.map\nprivate/\n/root-only.txt\n");
        write("index.html", "x");
        write("app.js.map", "x");
        write("nested/deep.js.map", "x");
        write("private/secret.txt", "x");
        write("root-only.txt", "x");
        write("nested/root-only.txt", "x");

        expect(
            collectAssets(directory, {})
                .files.map((file) => file.path)
                .toSorted((a, b) => a.localeCompare(b)),
        ).toStrictEqual(["/index.html", "/nested/root-only.txt"]);
    });

    it("refuses a missing or empty directory with a build-first hint", () => {
        expect.assertions(2);

        expect(() => collectAssets(join(directory, "missing"), {})).toThrow(/does not exist — build the app first/);
        expect(() => collectAssets(directory, {})).toThrow(/is empty — build the app first/);
    });

    it("refuses a single asset over 25 MiB", () => {
        expect.assertions(1);

        write("big.bin", "");
        truncateSync(join(directory, "big.bin"), 25 * 1024 * 1024 + 1);

        expect(() => collectAssets(directory, {})).toThrow(/"\/big\.bin".*25 MiB/);
    });

    it("refuses a total over 50 MiB", () => {
        expect.assertions(1);

        for (const name of ["a.bin", "b.bin", "c.bin"]) {
            write(name, "");
            truncateSync(join(directory, name), 20 * 1024 * 1024);
        }

        expect(() => collectAssets(directory, {})).toThrow(/exceed the 50 MiB upload cap/);
    });
});

describe(resolveDeployConfigPath, () => {
    let directory: string;

    beforeEach(() => {
        directory = mkdtempSync(join(tmpdir(), "lunora-cloud-redirect-"));
    });

    afterEach(() => {
        rmSync(directory, { force: true, recursive: true });
    });

    it("follows .wrangler/deploy/config.json to the built config", () => {
        expect.assertions(1);

        mkdirSync(join(directory, ".wrangler", "deploy"), { recursive: true });
        mkdirSync(join(directory, "dist", "server"), { recursive: true });
        writeFileSync(join(directory, "dist", "server", "wrangler.json"), "{}");
        writeFileSync(join(directory, ".wrangler", "deploy", "config.json"), JSON.stringify({ configPath: "../../dist/server/wrangler.json" }));

        expect(resolveDeployConfigPath(directory)).toBe(join(directory, "dist", "server", "wrangler.json"));
    });

    it("answers undefined without a redirect, or when it points at nothing", () => {
        expect.assertions(2);

        expect(resolveDeployConfigPath(directory)).toBeUndefined();

        mkdirSync(join(directory, ".wrangler", "deploy"), { recursive: true });
        writeFileSync(join(directory, ".wrangler", "deploy", "config.json"), JSON.stringify({ configPath: "../../dist/missing.json" }));

        expect(resolveDeployConfigPath(directory)).toBeUndefined();
    });

    it("falls back when the redirect is not valid JSON", () => {
        expect.assertions(1);

        mkdirSync(join(directory, ".wrangler", "deploy"), { recursive: true });
        writeFileSync(join(directory, ".wrangler", "deploy", "config.json"), "{ half-written");

        expect(resolveDeployConfigPath(directory)).toBeUndefined();
    });
});
