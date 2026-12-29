import { describe, expect, it } from "vitest";

import { sameStart } from "../src/do/start-override";

describe(sameStart, () => {
    it("treats a custom instance type with another key order as the same start", () => {
        expect.assertions(2);

        const running = { instanceType: { diskMb: 4000, memoryMib: 4096, vcpu: 1 } };

        expect(sameStart(running, { instanceType: { vcpu: 1, diskMb: 4000, memoryMib: 4096 } })).toBe(true);
        expect(sameStart(running, { instanceType: { vcpu: 2, diskMb: 4000, memoryMib: 4096 } })).toBe(false);
    });

    it("compares named and absent instance types", () => {
        expect.assertions(3);

        expect(sameStart({ instanceType: "standard-1" }, { instanceType: "standard-1" })).toBe(true);
        expect(sameStart({ instanceType: "standard-1" }, {})).toBe(false);
        expect(sameStart({}, {})).toBe(true);
    });
});
