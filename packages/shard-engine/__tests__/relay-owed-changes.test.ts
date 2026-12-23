import { afterEach, beforeEach, describe, expect, it } from "vitest";

import RelayOwedChanges from "../src/relay-owed-changes";
import createSqliteExec from "./_helpers/node-sqlite";

describe("changed tables a relay did not confirm", () => {
    let database: ReturnType<typeof createSqliteExec>;

    beforeEach(() => {
        database = createSqliteExec();
    });

    afterEach(() => {
        database.close();
    });

    /** What an owner instance owes, as read back from storage by the instance that replaces it. */
    const tracker = (): RelayOwedChanges => new RelayOwedChanges(() => database.sql);

    it("keeps a table that failed again while an earlier notice for it was on its way", () => {
        expect.assertions(3);

        const owed = tracker();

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

        const owed = tracker();

        owed.fail(0, ["items"], ["bookmark-1"]);
        owed.fail(1, ["items"], []);
        owed.forget(0);

        expect(owed.relays()).toStrictEqual([1]);

        owed.fail(1, [], []);

        expect(owed.of(1).size).toBe(1);
    });

    it("is read back by the next instance, and stays cleared once confirmed", () => {
        expect.assertions(3);

        tracker().fail(0, ["items"], ["bookmark-1"]);
        tracker().fail(1, ["users"], []);

        const next = tracker();

        expect([...next.of(0)]).toStrictEqual([["items", { bookmarks: ["bookmark-1"] }]]);

        next.confirm(0, next.of(0));

        expect(tracker().relays()).toStrictEqual([1]);

        next.forget(1);

        expect(tracker().pending).toBe(false);
    });

    it("keeps the newer bookmark when an older notice for the same table is the last to fail", () => {
        expect.assertions(2);

        const owed = tracker();

        owed.fail(0, ["items"], ["bookmark-1", "bookmark-2"]);
        owed.fail(0, ["items"], ["bookmark-1"]);

        expect(owed.of(0).get("items")).toStrictEqual({ bookmarks: ["bookmark-1", "bookmark-2"] });

        // Two already mean "read at the primary", so a relay that stays away does not grow the list.
        owed.fail(0, ["items"], ["bookmark-3"]);

        expect(owed.of(0).get("items")?.bookmarks).toHaveLength(2);
    });
});
