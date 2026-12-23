import { describe, expect, it } from "vitest";

import type { PresenceMemberLike } from "../../src/core/presence";
import { presenceRoster, presenceSummary } from "../../src/core/presence";

const NOW = Date.UTC(2026, 8, 12, 12, 0, 0);

const member = (overrides: Partial<PresenceMemberLike> & { id: string }): PresenceMemberLike => {
    return {
        lastSeen: NOW,
        ...overrides,
    };
};

describe("presenceRoster", () => {
    it("collapses a person's tabs into one entry, keeping the freshest heartbeat", () => {
        const roster = presenceRoster(
            [
                member({ data: { name: "Ada" }, id: "tab-1", lastSeen: NOW - 5000, userId: "u1" }),
                member({ data: { name: "Ada" }, id: "tab-2", lastSeen: NOW, userId: "u1" }),
            ],
            undefined,
        );

        expect(roster.total).toBe(1);
        expect(roster.entries[0]).toMatchObject({ lastSeen: NOW, name: "Ada" });
    });

    it("keys anonymous viewers by tab — merging two strangers is worse than showing two", () => {
        expect(presenceRoster([member({ id: "a" }), member({ id: "b" })], undefined).total).toBe(2);
    });

    it("keeps an anonymous row apart from a signed-in user whose id reads the same", () => {
        const roster = presenceRoster(
            [
                member({ data: { name: "Ada" }, id: "tab-1", lastSeen: NOW - 5000, userId: "u1" }),
                member({ data: { name: "Not Ada" }, id: "u1", lastSeen: NOW }),
            ],
            "u1",
        );

        expect(roster.total).toBe(2);
        expect(roster.entries.find((entry) => entry.isSelf)?.name).toBe("Ada");
        expect(new Set(roster.entries.map((entry) => entry.key)).size).toBe(2);
    });

    it("puts the viewer first, then the most recently active", () => {
        const roster = presenceRoster(
            [
                member({ data: { name: "Grace" }, id: "t1", lastSeen: NOW, userId: "u2" }),
                member({ data: { name: "Ada" }, id: "t2", lastSeen: NOW - 60_000, userId: "u1" }),
                member({ data: { name: "Alan" }, id: "t3", lastSeen: NOW - 1000, userId: "u3" }),
            ],
            "u1",
        );

        expect(roster.entries.map((entry) => entry.name)).toStrictEqual(["Ada", "Grace", "Alan"]);
        expect(roster.entries[0]!.isSelf).toBe(true);
    });

    it("caps the avatar row and reports the overflow", () => {
        const many = Array.from({ length: 11 }, (_, index) => member({ id: `t${index.toString()}`, userId: `u${index.toString()}` }));
        const roster = presenceRoster(many, undefined, 8);

        expect(roster.entries).toHaveLength(8);
        expect(roster.overflow).toBe(3);
        expect(roster.total).toBe(11);
    });

    it("takes the name from whichever tab has one, whatever order the rows arrive in", () => {
        const nameless = member({ id: "tab-1", lastSeen: NOW, userId: "u1" });
        const named = member({ data: { name: "Ada" }, id: "tab-2", lastSeen: NOW - 5000, userId: "u1" });

        expect(presenceRoster([nameless, named], undefined).entries[0]!.name).toBe("Ada");
        expect(presenceRoster([named, nameless], undefined).entries[0]!.name).toBe("Ada");
    });

    it("prefers the freshest tab's name when two tabs disagree", () => {
        const stale = member({ data: { name: "Ada (old)" }, id: "tab-1", lastSeen: NOW - 5000, userId: "u1" });
        const fresh = member({ data: { name: "Ada" }, id: "tab-2", lastSeen: NOW, userId: "u1" });

        expect(presenceRoster([fresh, stale], undefined).entries[0]!.name).toBe("Ada");
        expect(presenceRoster([stale, fresh], undefined).entries[0]!.name).toBe("Ada");
    });

    it("falls back to the key when the awareness blob carries no usable name", () => {
        expect(presenceRoster([member({ data: { name: "   " }, id: "t1", userId: "u1" })], undefined).entries[0]!.name).toBe("u1");
        expect(presenceRoster([member({ id: "t1" })], undefined).entries[0]!.name).toBe("t1");
    });
});

describe("presenceSummary", () => {
    it("counts other people, not connections", () => {
        const roster = presenceRoster([member({ id: "t1", userId: "u1" }), member({ id: "t2", userId: "u1" }), member({ id: "t3", userId: "u2" })], "u1");

        expect(presenceSummary(roster)).toBe("1 other person is here");
    });

    it("does not count a viewer the avatar cap hid as someone else", () => {
        const members = [member({ id: "t1", userId: "u1" })];

        expect(presenceSummary(presenceRoster(members, "u1", 0))).toBe("Only you are here");
        expect(presenceSummary(presenceRoster([...members, member({ id: "t2", userId: "u2" })], "u1", 0))).toBe("1 other person is here");
    });

    it("says something useful when you are alone, and when nobody is", () => {
        expect(presenceSummary(presenceRoster([member({ id: "t1", userId: "u1" })], "u1"))).toBe("Only you are here");
        expect(presenceSummary(presenceRoster([], "u1"))).toBe("No one else is here");
    });
});
