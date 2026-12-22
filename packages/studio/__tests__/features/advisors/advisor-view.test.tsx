import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { AdvisorView } from "../../../src/features/advisors/advisor-view";

describe("advisorView", () => {
    it("says there are no errors once the findings have loaded", () => {
        expect.assertions(2);

        render(<AdvisorView rows={[]} testId="av" />);

        expect(screen.getByTestId("av-empty").textContent).toContain("No errors detected");
        expect(screen.getByTestId("av-tab-error").textContent).toContain("0 errors");
    });

    it("does not report a clean result while the findings are loading", () => {
        expect.assertions(2);

        render(<AdvisorView rows={null} testId="av" />);

        expect(screen.getByTestId("av-empty").textContent).toBe("Loading…");
        expect(screen.getByTestId("av-tab-error").textContent).not.toContain("0 errors");
    });

    it.each([[null], [[]]])("does not report a clean result beside a failed read (rows: %j)", (rows) => {
        expect.assertions(2);

        render(<AdvisorView error="ADMIN_FORBIDDEN" rows={rows} testId="av" />);

        expect(screen.getByTestId("av-empty").textContent).toBe("The findings could not be read.");
        expect(screen.getByTestId("av-tab-error").textContent).not.toContain("0 errors");
    });
});
