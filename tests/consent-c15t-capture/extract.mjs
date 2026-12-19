// Builds the fixtures JSON from out/server-requests.jsonl (every /c15t exchange) and out/storage-probe.json.
// Usage: node extract.mjs <output file>
import { readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const KEEP = new Set(["content-type", "origin", "accept", "accept-language", "referer", "sec-fetch-site", "sec-fetch-mode", "sec-fetch-dest", "cookie"]);
const lines = (await readFile(join(here, "out", "server-requests.jsonl"), "utf8"))
    .trim()
    .split("\n")
    .map((l) => JSON.parse(l));
const storage = JSON.parse(await readFile(join(here, "out", "storage-probe.json"), "utf8"));
const parse = (s) => {
    if (!s) return null;
    try {
        return JSON.parse(s);
    } catch {
        return s;
    }
};
// The identity token is a signed proof of sign-in. The fixture keeps its length and drops the value.
const redact = (body) => {
    if (body && typeof body === "object" && typeof body.identityToken === "string") {
        return { ...body, identityToken: `<redacted: HS256 identity token, ${body.identityToken.length} chars>` };
    }
    return body;
};
const exchanges = lines.map((e, i) => ({
    index: i,
    scenario: e.scenario,
    request: {
        method: e.request.method,
        path: e.request.path,
        query: Object.fromEntries(new URLSearchParams(e.request.query)),
        headers: Object.fromEntries(Object.entries(e.request.headers).filter(([k]) => KEEP.has(k))),
        body: redact(parse(e.request.body)),
    },
    response: {
        status: e.response.status,
        contentType: e.response.headers["content-type"] ?? null,
        setCookie: e.response.setCookie,
        body: parse(e.response.body),
    },
}));
const out = {
    captured: {
        client: "@c15t/react@3.3.0 (hosted mode, backendURL '/c15t'); IAB scenarios add @c15t/react/iab and IABProvider",
        server: "@c15t/backend@3.3.0 on @effect/sql-sqlite-node, basePath '/c15t', self-hosted, same origin. Backend 'default': policyRules europeOptIn, cf-ipcountry GB. Backend 'iab': policyRules europeIab, manifest iab { enabled: true, cmpId: 1234 }, gvl { vendorIds: [1, 2, 755] }, cf-ipcountry DE",
        browser:
            "Chromium via playwright-core@1.57.0. Locale en-US, except locale-de-DE and locale-fr-FR scenarios. Edge country comes from the stub (cf-ipcountry), not from the browser",
        capturedOn: "2026-11-30",
    },
    exchanges,
    browserStorage: storage,
};
await writeFile(process.argv[2], `${JSON.stringify(out, null, 2)}\n`);
console.log("wrote", exchanges.length, "exchanges to", process.argv[2]);
console.log("scenarios:", [...new Set(exchanges.map((x) => x.scenario))].join(", "));
