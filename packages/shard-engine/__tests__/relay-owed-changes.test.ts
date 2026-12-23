import { describe, expect, it } from "vitest";

import { RelayOwedChanges } from "../src/relay-owed-changes";

describe("changed tables a relay did not confirm", () => {
    it("keeps a table that failed again while an earlier notice for it was on its way", () => {
        expect.assertions(3);

        const owed = new RelayOwedChanges();

        owed.fail(0, ["items", "users"], []);

        const resend = owed.of(0);

        // A second write to `items` failed before the resend of the first one was confirmed.
        owed.fail(0, ["items"], []);
        owed.confirm(0, resend);

        expect([...owed.of(0).keys()]).toStrictEqual(["items"]);

        owed.confirm(0, owed.of(0));

        expect(owed.pending).toBe(false);
        expect(owed.relays()).toStrictEqual([]);
    });

    it("tracks each relay on its own, and owes a relay without sockets nothing", () => {
        expect.assertions(2);

        const owed = new RelayOwedChanges();

        owed.fail(0, ["items"], ["bookmark-1"]);
        owed.fail(1, ["items"], []);
        owed.forget(0);

        expect(owed.relays()).toStrictEqual([1]);

        owed.fail(1, [], []);

        expect(owed.of(1).size).toBe(1);
    });
});
