// Drives the 3.3.0 React client in Chromium against the stub and logs every /c15t exchange.
// Two backends run side by side: "default" (GB edge, europeOptIn) for most flows, and "iab" (DE edge,
// europeIab with a vendor list) for the IAB TCF flow. The browser executable comes from CHROME_EXECUTABLE;
// unset, playwright-core uses its own bundled Chromium.
import { chromium } from "playwright-core";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { policyRulePresets } from "@c15t/backend";
import { logFile, scenario, start, stop } from "./stub.mjs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const storageOut = join(here, "out", "storage-probe.json");

const launchOptions = { headless: true, ...(process.env.CHROME_EXECUTABLE ? { executablePath: process.env.CHROME_EXECUTABLE } : {}) };
await mkdir(join(here, "out"), { recursive: true });
await rm(logFile, { force: true });
// Started inside the try below, so the finally closes whatever came up even when a later start fails.
let browser;
let dflt;
let iab;

const isSubjectPost = (r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/c15t/subjects";
const isIdentifyPatch = (r) => r.request().method() === "PATCH" && new URL(r.url()).pathname.startsWith("/c15t/subjects/");
// The client reads the subject after the link, so the run waits for that read before it closes the page.
const isSubjectRead = (r) => r.request().method() === "GET" && new URL(r.url()).pathname.startsWith("/c15t/subjects/");

// Names and value shapes only. Values are never written out: JSON gives its key tree with types, other
// strings give their length and whether they look like an opaque token.
const typeOf = (v) => (v === null ? "null" : Array.isArray(v) ? "array" : typeof v);
const shapeOf = (value) => {
    let parsed;
    try {
        parsed = JSON.parse(value);
    } catch {
        return { type: "string", length: value.length, looksLikeToken: /^[A-Za-z0-9_\-.+/=%]{20,}$/.test(value) };
    }
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return {
            type: "json-object",
            keys: Object.fromEntries(
                Object.entries(parsed).map(([k, v]) => [
                    k,
                    v && typeof v === "object" && !Array.isArray(v)
                        ? { type: "object", keys: Object.fromEntries(Object.entries(v).map(([k2, v2]) => [k2, typeOf(v2)])) }
                        : typeOf(v),
                ]),
            ),
        };
    }
    return { type: typeOf(parsed), length: value.length };
};

const dumpStorage = async (page) => {
    const cookies = await page.context().cookies();
    const web = await page.evaluate(() => {
        const read = (store) => Array.from({ length: store.length }, (_, i) => store.key(i)).map((key) => ({ key, value: store.getItem(key) }));
        return { localStorage: read(localStorage), sessionStorage: read(sessionStorage) };
    });
    return {
        localStorage: web.localStorage.map(({ key, value }) => ({ key, ...shapeOf(value) })),
        sessionStorage: web.sessionStorage.map(({ key, value }) => ({ key, ...shapeOf(value) })),
        cookies: cookies.map((c) => ({
            name: c.name,
            valueLength: c.value.length,
            path: c.path,
            httpOnly: c.httpOnly,
            secure: c.secure,
            sameSite: c.sameSite,
            value: shapeOf(decodeURIComponent(c.value)),
        })),
    };
};

// Which storage item makes the client report stored=1 on reload: remove one item at a time from a
// fresh accepted state and read the stored flag of the next /init.
const findStoredKey = async (candidates) => {
    const results = [];
    for (const candidate of candidates) {
        const context = await browser.newContext({ locale: "en-US" });
        const page = await context.newPage();
        const initStored = [];
        page.on("request", (r) => {
            if (new URL(r.url()).pathname === "/c15t/init") initStored.push(new URL(r.url()).searchParams.get("stored"));
        });
        scenario.name = null;
        await page.goto(`${dflt.origin}/`);
        await page.getByRole("button", { name: "Accept All" }).first().waitFor({ timeout: 20000 });
        await Promise.all([page.waitForResponse(isSubjectPost), page.getByRole("button", { name: "Accept All" }).first().click()]);
        await page.getByRole("button", { name: "Accept All" }).first().waitFor({ state: "hidden", timeout: 20000 });
        if (candidate.area === "all") {
            await context.clearCookies();
            await page.evaluate(() => {
                localStorage.clear();
                sessionStorage.clear();
            });
        } else if (candidate.area === "cookie") await context.clearCookies({ name: candidate.key });
        else await page.evaluate(([area, key]) => (area === "local" ? localStorage : sessionStorage).removeItem(key), [candidate.area, candidate.key]);
        initStored.length = 0;
        await page.reload();
        await page.getByRole("button", { name: "Privacy settings" }).waitFor({ timeout: 20000 });
        await page.waitForLoadState("networkidle");
        results.push({ area: candidate.area, key: candidate.key, storedOnReload: initStored.at(-1) ?? null });
        await context.close();
    }
    return results;
};

let experimentStorage;
try {
    browser = await chromium.launch(launchOptions);
    dflt = await start(8788, { label: "default", edgeCountry: "GB" });
    iab = await start(8789, {
        label: "iab",
        edgeCountry: "DE",
        policyRules: [policyRulePresets.europeIab()],
        iab: { enabled: true, cmpId: 1234 },
        gvl: { vendorIds: [1, 2, 755] },
    });

    // 1. First visit, accept all, then reload and open the privacy dialog.
    scenario.name = "first-visit-accept-all";
    let context = await browser.newContext({ locale: "en-US" });
    let page = await context.newPage();
    await page.goto(`${dflt.origin}/`);
    await page.getByRole("button", { name: "Accept All" }).first().waitFor({ timeout: 20000 });
    await Promise.all([page.waitForResponse(isSubjectPost), page.getByRole("button", { name: "Accept All" }).first().click()]);
    await page.getByRole("button", { name: "Accept All" }).first().waitFor({ state: "hidden", timeout: 20000 });
    await page.reload();
    await page.getByRole("button", { name: "Privacy settings" }).waitFor({ timeout: 20000 });
    await page.waitForLoadState("networkidle");
    await page.getByRole("button", { name: "Privacy settings" }).click();
    await page.getByRole("button", { name: "Save Settings" }).waitFor({ timeout: 20000 });
    await page.keyboard.press("Escape");
    await context.close();

    // 2. First visit, reject all.
    scenario.name = "first-visit-reject-all";
    context = await browser.newContext({ locale: "en-US" });
    page = await context.newPage();
    await page.goto(`${dflt.origin}/`);
    await page.getByRole("button", { name: "Reject All" }).first().waitFor({ timeout: 20000 });
    await Promise.all([page.waitForResponse(isSubjectPost), page.getByRole("button", { name: "Reject All" }).first().click()]);
    await context.close();

    // 3. First visit, customize: switch Marketing on, then save.
    scenario.name = "first-visit-customize-save";
    context = await browser.newContext({ locale: "en-US" });
    page = await context.newPage();
    await page.goto(`${dflt.origin}/`);
    await page.getByRole("button", { name: "Customize" }).waitFor({ timeout: 20000 });
    await page.getByRole("button", { name: "Customize" }).click();
    await page.getByRole("button", { name: "Save Settings" }).waitFor({ timeout: 20000 });
    await page.getByRole("switch", { name: "Marketing" }).click();
    await Promise.all([page.waitForResponse(isSubjectPost), page.getByRole("button", { name: "Save Settings" }).click()]);
    await context.close();

    // 4. Returning visitor withdraws from the privacy dialog.
    scenario.name = "returning-withdraw-reject-all";
    context = await browser.newContext({ locale: "en-US" });
    page = await context.newPage();
    await page.goto(`${dflt.origin}/`);
    await page.getByRole("button", { name: "Accept All" }).first().waitFor({ timeout: 20000 });
    await Promise.all([page.waitForResponse(isSubjectPost), page.getByRole("button", { name: "Accept All" }).first().click()]);
    await page.getByRole("button", { name: "Accept All" }).first().waitFor({ state: "hidden", timeout: 20000 });
    await page.getByRole("button", { name: "Privacy settings" }).click();
    await page.getByRole("button", { name: "Reject All" }).first().waitFor({ timeout: 20000 });
    await Promise.all([page.waitForResponse(isSubjectPost), page.getByRole("button", { name: "Reject All" }).first().click()]);
    await context.close();

    // 5. GPC: the browser reports navigator.globalPrivacyControl = true before the page loads.
    scenario.name = "gpc-accept-all";
    context = await browser.newContext({ locale: "en-US" });
    await context.addInitScript(() => {
        Object.defineProperty(Navigator.prototype, "globalPrivacyControl", { get: () => true, configurable: true });
    });
    page = await context.newPage();
    await page.goto(`${dflt.origin}/`);
    await page.getByRole("button", { name: "Accept All" }).first().waitFor({ timeout: 20000 });
    await Promise.all([page.waitForResponse(isSubjectPost), page.getByRole("button", { name: "Accept All" }).first().click()]);
    await context.close();

    // 6 and 7. Locales: the browser locale also sets the Accept-Language header.
    for (const [name, locale, accept] of [
        ["locale-de-DE-accept-all", "de-DE", "Alle akzeptieren"],
        ["locale-fr-FR-accept-all", "fr-FR", "Accepter tout"],
    ]) {
        scenario.name = name;
        context = await browser.newContext({ locale });
        page = await context.newPage();
        await page.goto(`${dflt.origin}/`);
        await page.getByRole("button", { name: accept, exact: true }).first().waitFor({ timeout: 20000 });
        await Promise.all([page.waitForResponse(isSubjectPost), page.getByRole("button", { name: accept, exact: true }).first().click()]);
        await context.close();
    }

    // 8. Identity: accept all, then the app's sign-in calls identify(); the browser sends PATCH /subjects/:id.
    scenario.name = "identity-link-after-accept";
    context = await browser.newContext({ locale: "en-US" });
    page = await context.newPage();
    await page.goto(`${dflt.origin}/variant.html?flow=identity`);
    await page.getByRole("button", { name: "Accept All" }).first().waitFor({ timeout: 20000 });
    await Promise.all([page.waitForResponse(isSubjectPost), page.getByRole("button", { name: "Accept All" }).first().click()]);
    await page.getByRole("button", { name: "Accept All" }).first().waitFor({ state: "hidden", timeout: 20000 });
    await Promise.all([page.waitForResponse(isIdentifyPatch), page.waitForResponse(isSubjectRead), page.getByRole("button", { name: "Sign in" }).click()]);
    await context.close();

    // 9. Experiment: the banner runs the "wall" arm; accept all records the arm.
    scenario.name = "experiment-wall-accept-all";
    context = await browser.newContext({ locale: "en-US" });
    page = await context.newPage();
    await page.goto(`${dflt.origin}/variant.html?flow=experiment`);
    await page.getByRole("button", { name: "Accept All" }).first().waitFor({ timeout: 20000 });
    await Promise.all([page.waitForResponse(isSubjectPost), page.getByRole("button", { name: "Accept All" }).first().click()]);
    experimentStorage = await dumpStorage(page);
    await context.close();

    // 10. Storage: after a choice, record the storage the client writes, then reload.
    scenario.name = "storage-accept-reload";
    context = await browser.newContext({ locale: "en-US" });
    page = await context.newPage();
    await page.goto(`${dflt.origin}/`);
    await page.getByRole("button", { name: "Accept All" }).first().waitFor({ timeout: 20000 });
    await Promise.all([page.waitForResponse(isSubjectPost), page.getByRole("button", { name: "Accept All" }).first().click()]);
    await page.getByRole("button", { name: "Accept All" }).first().waitFor({ state: "hidden", timeout: 20000 });
    const storage = await dumpStorage(page);
    await page.reload();
    await page.getByRole("button", { name: "Privacy settings" }).waitFor({ timeout: 20000 });
    await page.waitForLoadState("networkidle");
    await context.close();

    // Probe: remove each storage item in turn; the next /init shows whether that item carried stored=1.
    // Not logged (scenario name null), so the fixtures hold only the exchanges above.
    scenario.name = null;
    const candidates = [
        ...storage.localStorage.map((x) => ({ area: "local", key: x.key })),
        ...storage.sessionStorage.map((x) => ({ area: "session", key: x.key })),
        ...storage.cookies.map((x) => ({ area: "cookie", key: x.name })),
    ];
    const storedKeyProbe = await findStoredKey([...candidates, { area: "all", key: "(every storage item)" }]);
    await writeFile(
        storageOut,
        `${JSON.stringify({ afterAccept: storage, experimentAfterAccept: experimentStorage, removeOneItemThenReload: storedKeyProbe }, null, 2)}\n`,
    );

    // 11. IAB TCF on the DE backend: accept all through the CMP.
    scenario.name = "iab-accept-all";
    context = await browser.newContext({ locale: "en-US" });
    page = await context.newPage();
    await page.goto(`${iab.origin}/variant.html?flow=iab`);
    await page.getByRole("button", { name: "Accept All" }).first().waitFor({ timeout: 30000 });
    await Promise.all([page.waitForResponse(isSubjectPost), page.getByRole("button", { name: "Accept All" }).first().click()]);
    await context.close();
} finally {
    await browser?.close();
    if (dflt) await stop(dflt);
    if (iab) await stop(iab);
}

const lines = (await readFile(logFile, "utf8"))
    .trim()
    .split("\n")
    .map((l) => JSON.parse(l));
// A refused subject exchange would otherwise become a fixture: fail the capture before extract.mjs reads the log.
const refused = lines.filter((e) => e.request.path.startsWith("/c15t/subjects") && e.response.status >= 400);
if (refused.length > 0) {
    const first = refused[0];
    throw new Error(
        `${refused.length} subject exchange(s) refused; first: ${first.scenario} ${first.request.method} ${first.request.path} -> ${first.response.status}`,
    );
}
for (const e of lines)
    console.log(e.scenario.padEnd(30), e.request.method.padEnd(6), (e.request.path + e.request.query).slice(0, 70).padEnd(72), e.response.status);
console.log("exchanges:", lines.length);
