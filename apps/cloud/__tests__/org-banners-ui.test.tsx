import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { OrgBanners } from "../src/client/OrgBanners";

const banner = (suspendedReason: string): string => renderToStaticMarkup(<OrgBanners org={{ suspendedAt: 1, suspendedReason }} />);

/** Each mechanism that suspends an organization has its own way back; the banner must name the right one. */
describe(OrgBanners, () => {
    it.each([
        ["spend-cap", "Raise the cap"],
        ["dunning", "Update your billing details"],
        ["overage", "prepaid credit used up. Contact Lunora support to add credit"],
        ["support", "suspended by Lunora support. Contact support"],
    ])("tells a %s suspension how to restore service", (reason, advice) => {
        expect.assertions(1);

        expect(banner(reason)).toContain(advice);
    });
});
