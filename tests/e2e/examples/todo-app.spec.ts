import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

/**
 * The local replica in a real browser: the WebAssembly build of SQLite over the origin-private file system, which the
 * Node suites can only cover with a fake directory handle.
 *
 * Each test owns a fresh browser context, so a fresh origin-private file system: nothing here depends on another test or
 * on what an earlier run left behind. The page puts what the replica held at start-up, before anything was fetched, on
 * `window.__todoReplica.persisted`, which is how a row restored from storage is told from one the network sent.
 */

const ANONYMOUS_FILE = "lunora-replica-anon.sqlite";
const RETIRED_MARKER = `${ANONYMOUS_FILE}.retired`;
const SIGNED_IN_FILE = "lunora-replica-u-subj%3Ae2e-user.sqlite";

const uniqueText = (prefix: string): string => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

/** Open the app with the replica on, once it has read what the file held. */
const open = async (page: Page): Promise<string[]> => {
    await page.goto("/?replica=1");
    await page.waitForFunction(() => "__todoReplica" in globalThis);

    return page.evaluate(() => (globalThis as unknown as { __todoReplica: { persisted: string[] } }).__todoReplica.persisted);
};

/** The origin-private file system, as the byte store sees it: a file's size, or `undefined` when there is none. */
const sizeOf = async (page: Page, name: string): Promise<number | undefined> =>
    page.evaluate(async (file) => {
        const root = await navigator.storage.getDirectory();

        try {
            const handle = await root.getFileHandle(file);

            return (await handle.getFile()).size;
        } catch {
            return undefined;
        }
    }, name);

/** Whether the file's bytes contain `text`: SQLite keeps a text value as plain UTF-8, so a row is in the file when its text is. */
const fileHolds = async (page: Page, name: string, text: string): Promise<boolean> =>
    page.evaluate(
        async ([file, needle]) => {
            const root = await navigator.storage.getDirectory();

            try {
                const handle = await root.getFileHandle(file as string);
                const bytes = new Uint8Array(await (await handle.getFile()).arrayBuffer());

                return new TextDecoder("latin1").decode(bytes).includes(needle as string);
            } catch {
                return false;
            }
        },
        [name, text],
    );

const add = async (page: Page, text: string): Promise<void> => {
    await page.getByPlaceholder("What needs doing?").fill(text);
    await page.getByRole("button", { name: "Add" }).click();
    await expect(page.getByTestId("local-todos").getByText(text)).toBeVisible();
};

test.beforeEach(async ({ page }) => {
    await page.goto("/");

    // The byte store writes through `createWritable` on the main thread and guards an erase with a Web Lock. A browser
    // without either cannot run it, and says so here instead of failing on the first write.
    const supported = await page.evaluate(
        () =>
            typeof navigator.storage?.getDirectory === "function" &&
            typeof (globalThis as { FileSystemFileHandle?: { prototype: { createWritable?: unknown } } }).FileSystemFileHandle?.prototype.createWritable ===
                "function" &&
            typeof navigator.locks?.request === "function",
    );

    test.skip(
        !supported,
        "this browser has no origin-private file system with `createWritable` on the main thread, or no Web Locks, which `opfsByteStore` needs",
    );
});

test("opens a replica in the origin-private file system and persists what the server confirms", async ({ page }) => {
    expect(await open(page)).toStrictEqual([]);

    const text = uniqueText("open");

    await add(page, text);

    // Written back whole by the cross-tab leader once the confirmed rows are in: the file is there, and holds the row.
    await expect.poll(async () => fileHolds(page, ANONYMOUS_FILE, text)).toBe(true);
});

test("restores the rows after a reload, before the network has said anything", async ({ page }) => {
    await open(page);

    const text = uniqueText("reload");

    await add(page, text);
    await expect.poll(async () => fileHolds(page, ANONYMOUS_FILE, text)).toBe(true);

    // Read before the page subscribes to anything, so no frame can have supplied it: it came out of the file.
    expect(await open(page)).toContain(text);
});

test("erases the replica on sign-out", async ({ page }) => {
    await open(page);

    const text = uniqueText("signout");

    await add(page, text);
    await expect.poll(async () => fileHolds(page, ANONYMOUS_FILE, text)).toBe(true);

    // Signing in as someone leaves the signed-out partition behind: its file is erased, and the next one opens.
    await page.evaluate(() => {
        (
            globalThis as unknown as { __todoReplica: { client: { setAuthToken: (token: string | null, subject?: string) => void } } }
        ).__todoReplica.client.setAuthToken("e2e-token", "e2e-user");
    });
    await expect.poll(async () => sizeOf(page, ANONYMOUS_FILE)).toBeUndefined();
    await expect.poll(async () => sizeOf(page, SIGNED_IN_FILE)).toBeGreaterThan(0);

    // Signing out erases that user's partition too.
    await page.evaluate(() => {
        (
            globalThis as unknown as { __todoReplica: { client: { setAuthToken: (token: string | null, subject: string | null) => void } } }
        ).__todoReplica.client.setAuthToken(null, null);
    });
    await expect.poll(async () => sizeOf(page, SIGNED_IN_FILE)).toBeUndefined();
});

test("keeps a retired partition unreadable across a reload", async ({ page }) => {
    await open(page);

    const text = uniqueText("retired");

    await add(page, text);
    await expect.poll(async () => fileHolds(page, ANONYMOUS_FILE, text)).toBe(true);

    // What an erase that did not finish leaves: the marker next to a partition that still holds rows. Stopped on a blank
    // page first, so no write of this one can land after it.
    await page.goto("about:blank");
    await page.goto("/");
    await page.evaluate(async (marker) => {
        const root = await navigator.storage.getDirectory();
        const handle = await root.getFileHandle(marker, { create: true });
        const writable = await handle.createWritable();

        await writable.write(new Uint8Array([1]));
        await writable.close();
    }, RETIRED_MARKER);

    // Opened again, the partition is erased before a byte of it is read, whatever the file still held. The server still has
    // the row, so a later frame refills the new file: what proves the old one was unreadable is that none was read at start-up.
    expect(await open(page)).toStrictEqual([]);
    await expect.poll(async () => sizeOf(page, RETIRED_MARKER)).toBeUndefined();
});
