/**
 * The shipped `registry/payment` item's `checkout`, EXECUTED with a recording
 * `ctx.payments`. The client picks the `priceId` and the provider accepts any
 * price active in the merchant's account, so the item's own catalog is the only
 * thing between a caller and a price the app does not sell.
 *
 * `packages/cli/vitest.config.ts` aliases the specifiers the item imports.
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { env } from "../fixtures/registry-runtime/cloudflare-workers";
import type { Handler } from "../helpers/registry-runtime";
import { load } from "../helpers/registry-runtime";

type Checkout = Handler<{ priceId: string }, { url: string }>;

const here = dirname(fileURLToPath(import.meta.url));
const itemPath = resolve(here, "..", "..", "..", "..", "registry", "payment", "payment.ts");
const scratch = join(here, "..", "..", "node_modules", ".registry-payment-item-test");
const EMPTY_CATALOG = "new Set<string>([])";

/** The item as an app that sells `price_pro` would have edited it. */
const loadWithCatalog = async (): Promise<{ checkout: Checkout }> => {
    const source = readFileSync(itemPath, "utf8");

    if (!source.includes(EMPTY_CATALOG)) {
        throw new Error(`registry/payment/payment.ts no longer declares PURCHASABLE_PRICE_IDS as ${EMPTY_CATALOG}`);
    }

    mkdirSync(scratch, { recursive: true });

    const file = join(scratch, "payment.ts");

    writeFileSync(file, source.replace(EMPTY_CATALOG, 'new Set<string>(["price_pro"])'));

    return (await import(pathToFileURL(file).href)) as { checkout: Checkout };
};

describe("payment registry item checkout", () => {
    const createCheckout = vi.fn<(input: { priceId: string }) => Promise<{ url: string }>>(async () => {
        return { url: "https://pay.example.test/session" };
    });
    const ctx = {
        auth: {
            getIdentity: async () => {
                return {};
            },
            userId: "user-1",
        },
        payments: { createCheckout },
    };

    beforeEach(() => {
        createCheckout.mockClear();
        env["APP_BASE_URL"] = "https://app.example.test";
    });

    afterAll(() => {
        rmSync(scratch, { force: true, recursive: true });
    });

    it("refuses every price as shipped, before the provider sees it, and says where to list them", async () => {
        expect.assertions(2);

        const { checkout } = await load<{ checkout: Checkout }>("registry", "payment", "payment.ts");

        await expect(checkout({ args: { priceId: "price_grandfathered_1usd" }, ctx })).rejects.toMatchObject({
            code: "UNPROCESSABLE",
            message: expect.stringContaining("PURCHASABLE_PRICE_IDS"),
        });
        expect(createCheckout).not.toHaveBeenCalled();
    });

    it("refuses a price outside the catalog an app filled in", async () => {
        expect.assertions(2);

        const { checkout } = await loadWithCatalog();

        await expect(checkout({ args: { priceId: "price_grandfathered_1usd" }, ctx })).rejects.toMatchObject({ code: "UNPROCESSABLE" });
        expect(createCheckout).not.toHaveBeenCalled();
    });

    it("starts a checkout for a listed price", async () => {
        expect.assertions(2);

        const { checkout } = await loadWithCatalog();

        await expect(checkout({ args: { priceId: "price_pro" }, ctx })).resolves.toStrictEqual({ url: "https://pay.example.test/session" });
        expect(createCheckout).toHaveBeenCalledWith(expect.objectContaining({ priceId: "price_pro", referenceId: "user-1" }));
    });
});
