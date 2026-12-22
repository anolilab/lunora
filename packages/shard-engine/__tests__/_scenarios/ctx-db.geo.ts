import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { DatabaseWriterLike, SchemaLike } from "../../src/ctx-db";
import { createShardCtxDb as createShardContextDatabase, runShardMigrations } from "../../src/ctx-db";
import { clearCompanionSignatures } from "../../src/ctx-db-companion-state";
import type { SqlHarness } from "../_helpers/sql-harness";

/** The harness factory of the project running this scenario — see {@link runGeoScenarios}. */
let createHarness: () => SqlHarness;

/**
 * Behavioral coverage of `.withGeoIndex().near()/.within()` against a real SQLite
 * engine (`node:sqlite`). Exercises the geohash-companion range scan + Haversine
 * refine end to end: nearest-first ordering, radius filtering, bounding-box
 * membership, and companion re-sync on patch.
 */

const geoSchema: SchemaLike = {
    tables: {
        places: {
            geoIndexes: [{ field: "location", name: "by_location" }],
            indexes: [],
            shape: {
                location: { kind: "geoPoint" },
                name: { kind: "string" },
            },
        },
    },
};

// A cluster of real coordinates: Times Square, Brooklyn (~8 km), Newark (~15 km),
// and Los Angeles (~3900 km) as the far outlier.
const TIMES_SQUARE = { lat: 40.758, lng: -73.9855 };
const BROOKLYN = { lat: 40.6782, lng: -73.9442 };
const NEWARK = { lat: 40.7357, lng: -74.1724 };
const LOS_ANGELES = { lat: 34.0522, lng: -118.2437 };

let harness: SqlHarness;

const setupWriter = (schema: SchemaLike = geoSchema): DatabaseWriterLike => {
    runShardMigrations(harness.sql, schema);

    let now = 1_700_000_000_000;
    let counter = 0;

    const clock = (): number => {
        now += 1;

        return now;
    };

    const idGenerator = (): string => {
        counter += 1;

        return `p${String(counter)}`;
    };

    return createShardContextDatabase({ clock, idGenerator, schema, sql: harness.sql });
};

// A geo table that also declares `.softDelete()` — exercises the companion
// removal on soft delete and its re-add on restore.
const softGeoSchema: SchemaLike = {
    tables: {
        spots: {
            geoIndexes: [{ field: "location", name: "by_location" }],
            indexes: [],
            shape: {
                deletedAt: { kind: "number" },
                location: { kind: "geoPoint" },
                name: { kind: "string" },
            },
            softDeleteMode: { field: "deletedAt" },
        },
    },
};

/**
 * The `ctx-db.geo` suite, over whichever SQLite the caller's harness opens:
 * `node:sqlite` from `../ctx-db.geo.test.ts`, a Durable Object's `state.storage.sql`
 * from `../workerd/ctx-db.geo.workerd.test.ts`.
 */
const runGeoScenarios = (factory: () => SqlHarness): void => {
    createHarness = factory;

    describe("ctx-db geo", () => {
        beforeEach(() => {
            harness = createHarness();
        });

        afterEach(() => {
            harness.close();
        });

        it("returns points within a radius ordered nearest-first", async () => {
            expect.assertions(1);

            const writer = setupWriter();

            await writer.insert("places", { location: BROOKLYN, name: "brooklyn" });
            await writer.insert("places", { location: TIMES_SQUARE, name: "times-square" });
            await writer.insert("places", { location: NEWARK, name: "newark" });
            await writer.insert("places", { location: LOS_ANGELES, name: "la" });

            const results = await writer
                .query("places")
                .withGeoIndex("by_location", (q) => q.near(TIMES_SQUARE, 20_000))
                .collect();

            // LA is ~3900 km away (excluded); the rest come back nearest-first.
            expect(results.map((document) => document["name"])).toStrictEqual(["times-square", "brooklyn", "newark"]);
        });

        it("excludes points beyond the radius", async () => {
            expect.assertions(1);

            const writer = setupWriter();

            await writer.insert("places", { location: TIMES_SQUARE, name: "times-square" });
            await writer.insert("places", { location: LOS_ANGELES, name: "la" });

            // A 1 km radius around Times Square keeps only Times Square itself.
            const results = await writer
                .query("places")
                .withGeoIndex("by_location", (q) => q.near(TIMES_SQUARE, 1000))
                .collect();

            expect(results.map((document) => document["name"])).toStrictEqual(["times-square"]);
        });

        it("returns points inside a bounding box", async () => {
            expect.assertions(1);

            const writer = setupWriter();

            await writer.insert("places", { location: TIMES_SQUARE, name: "times-square" });
            await writer.insert("places", { location: BROOKLYN, name: "brooklyn" });
            await writer.insert("places", { location: LOS_ANGELES, name: "la" });

            // A box spanning the NYC metro area; LA falls well outside it.
            const results = await writer
                .query("places")
                .withGeoIndex("by_location", (q) => q.within({ ne: { lat: 40.9, lng: -73.7 }, sw: { lat: 40.5, lng: -74.3 } }))
                .collect();

            expect(results.map((document) => document["name"]).toSorted((a, b) => String(a).localeCompare(String(b)))).toStrictEqual([
                "brooklyn",
                "times-square",
            ]);
        });

        it("re-syncs the companion when a point is patched", async () => {
            expect.assertions(2);

            const writer = setupWriter();

            const id = await writer.insert("places", { location: LOS_ANGELES, name: "mover" });

            // Not near Times Square yet.
            const before = await writer
                .query("places")
                .withGeoIndex("by_location", (q) => q.near(TIMES_SQUARE, 5000))
                .collect();

            expect(before).toStrictEqual([]);

            // Move it into range; the geohash companion must update.
            await writer.patch("places", id, { location: TIMES_SQUARE });

            const after = await writer
                .query("places")
                .withGeoIndex("by_location", (q) => q.near(TIMES_SQUARE, 5000))
                .collect();

            expect(after.map((document) => document["name"])).toStrictEqual(["mover"]);
        });

        it("caps results with .take(n) in nearest-first order", async () => {
            expect.assertions(1);

            const writer = setupWriter();

            await writer.insert("places", { location: BROOKLYN, name: "brooklyn" });
            await writer.insert("places", { location: TIMES_SQUARE, name: "times-square" });
            await writer.insert("places", { location: NEWARK, name: "newark" });

            const results = await writer
                .query("places")
                .withGeoIndex("by_location", (q) => q.near(TIMES_SQUARE, 30_000))
                .take(2);

            expect(results.map((document) => document["name"])).toStrictEqual(["times-square", "brooklyn"]);
        });

        it("drops a point from geo results when it is hard-deleted", async () => {
            expect.assertions(2);

            const writer = setupWriter();

            const id = await writer.insert("places", { location: TIMES_SQUARE, name: "times-square" });
            await writer.insert("places", { location: BROOKLYN, name: "brooklyn" });

            const before = await writer
                .query("places")
                .withGeoIndex("by_location", (q) => q.near(TIMES_SQUARE, 20_000))
                .collect();

            expect(before.map((document) => document["name"])).toStrictEqual(["times-square", "brooklyn"]);

            // Deleting removes the geohash companion row (syncGeo(..., undefined)).
            await writer.delete("places", id);

            const after = await writer
                .query("places")
                .withGeoIndex("by_location", (q) => q.near(TIMES_SQUARE, 20_000))
                .collect();

            expect(after.map((document) => document["name"])).toStrictEqual(["brooklyn"]);
        });

        it("re-syncs the companion when a point is replaced", async () => {
            expect.assertions(2);

            const writer = setupWriter();

            const id = await writer.insert("places", { location: LOS_ANGELES, name: "mover" });

            const before = await writer
                .query("places")
                .withGeoIndex("by_location", (q) => q.near(TIMES_SQUARE, 5000))
                .collect();

            expect(before).toStrictEqual([]);

            // A full replace (not a patch) must also re-sync the companion.
            await writer.replace("places", id, { location: TIMES_SQUARE, name: "mover" });

            const after = await writer
                .query("places")
                .withGeoIndex("by_location", (q) => q.near(TIMES_SQUARE, 5000))
                .collect();

            expect(after.map((document) => document["name"])).toStrictEqual(["mover"]);
        });

        it("hides a soft-deleted point and re-adds it on restore", async () => {
            expect.assertions(3);

            const writer = setupWriter(softGeoSchema);

            const id = await writer.insert("spots", { location: TIMES_SQUARE, name: "cafe" });

            const initial = await writer
                .query("spots")
                .withGeoIndex("by_location", (q) => q.near(TIMES_SQUARE, 5000))
                .collect();

            expect(initial.map((document) => document["name"])).toStrictEqual(["cafe"]);

            // Soft delete removes the companion row so the point drops out of geo reads.
            await writer.delete("spots", id);

            const deleted = await writer
                .query("spots")
                .withGeoIndex("by_location", (q) => q.near(TIMES_SQUARE, 5000))
                .collect();

            expect(deleted).toStrictEqual([]);

            // Restore clears the marker via patch, which re-adds the companion row.
            await writer.restore?.("spots", id);

            const restored = await writer
                .query("spots")
                .withGeoIndex("by_location", (q) => q.near(TIMES_SQUARE, 5000))
                .collect();

            expect(restored.map((document) => document["name"])).toStrictEqual(["cafe"]);
        });

        describe("building the companion from existing rows", () => {
            const placesSchema = (index?: { field: string; precision?: number }): SchemaLike => {
                return {
                    tables: {
                        places: {
                            geoIndexes: index ? [{ ...index, name: "by_location" }] : undefined,
                            indexes: [],
                            shape: { location: { kind: "geoPoint" }, name: { kind: "string" }, warehouse: { kind: "geoPoint" } },
                        },
                    },
                };
            };

            const namesNear = async (writer: DatabaseWriterLike, table: string, point: { lat: number; lng: number }): Promise<unknown[]> => {
                const rows = await writer
                    .query(table)
                    .withGeoIndex("by_location", (q) => q.near(point, 1000))
                    .collect();

                return rows.map((row) => row["name"]);
            };

            const companionRows = (table: string): Record<string, unknown>[] =>
                harness.raw(`SELECT "__id__" AS id, "__geohash__" AS hash FROM "${table}__geo_by_location" ORDER BY "__id__"`);

            it("finds rows written before the index was declared, from a read alone", async () => {
                expect.assertions(3);

                await setupWriter(placesSchema()).insert("places", { location: TIMES_SQUARE, name: "cafe" });

                await expect(namesNear(setupWriter(placesSchema({ field: "location" })), "places", TIMES_SQUARE)).resolves.toStrictEqual(["cafe"]);

                const reader = setupWriter(placesSchema({ field: "location", precision: 7 }));
                const scored = await reader
                    .query("places")
                    .withGeoIndex("by_location", (q) => q.near(TIMES_SQUARE, 1000))
                    .collectWithScores();

                expect(scored.map((entry) => entry.document["name"])).toStrictEqual(["cafe"]);
                expect(companionRows("places").map((row) => String(row["hash"]).length)).toStrictEqual([7]);
            });

            it("builds the companion before the first write, so the earlier rows are not left out", async () => {
                expect.assertions(1);

                await setupWriter(placesSchema()).insert("places", { _id: "old", location: TIMES_SQUARE, name: "old" }, { allowExplicitId: true });
                await setupWriter(placesSchema({ field: "location" })).insert(
                    "places",
                    { _id: "new", location: TIMES_SQUARE, name: "new" },
                    { allowExplicitId: true },
                );

                expect(companionRows("places").map((row) => row["id"])).toStrictEqual(["new", "old"]);
            });

            it("rehashes every row when the precision changes, across insert chunks", async () => {
                expect.assertions(2);

                const total = 60;

                await setupWriter(placesSchema({ field: "location" })).insertMany!(
                    "places",
                    Array.from({ length: total }, () => {
                        return { location: TIMES_SQUARE, name: "cafe" };
                    }),
                );

                const found = await namesNear(setupWriter(placesSchema({ field: "location", precision: 5 })), "places", TIMES_SQUARE);

                expect(found).toHaveLength(total);
                expect(companionRows("places").filter((row) => String(row["hash"]).length === 5)).toHaveLength(total);
            });

            it("re-points the companion when the indexed field changes", async () => {
                expect.assertions(2);

                await setupWriter(placesSchema({ field: "location" })).insert("places", { location: TIMES_SQUARE, name: "cafe", warehouse: LOS_ANGELES });

                const writer = setupWriter(placesSchema({ field: "warehouse" }));

                await expect(namesNear(writer, "places", LOS_ANGELES)).resolves.toStrictEqual(["cafe"]);
                await expect(namesNear(writer, "places", TIMES_SQUARE)).resolves.toStrictEqual([]);
            });

            it("leaves soft-deleted rows out of a rebuild, and restore() adds them back", async () => {
                expect.assertions(4);

                const before = setupWriter(softGeoSchema);

                await before.insert("spots", { _id: "gone", location: TIMES_SQUARE, name: "gone" }, { allowExplicitId: true });
                await before.insert("spots", { _id: "live", location: TIMES_SQUARE, name: "live" }, { allowExplicitId: true });
                await before.delete("spots", "gone");
                clearCompanionSignatures(harness.sql);
                harness.raw(`DELETE FROM "spots__geo_by_location"`);

                const writer = setupWriter(softGeoSchema);

                await expect(namesNear(writer, "spots", TIMES_SQUARE)).resolves.toStrictEqual(["live"]);

                expect(companionRows("spots").map((row) => row["id"])).toStrictEqual(["live"]);

                await writer.restore!("spots", "gone");

                await expect(namesNear(writer, "spots", TIMES_SQUARE)).resolves.toHaveLength(2);

                expect(companionRows("spots").map((row) => row["id"])).toStrictEqual(["gone", "live"]);
            });

            it("keeps a row inserted already soft-deleted out of the companion, as a rebuild does", async () => {
                expect.assertions(1);

                await setupWriter(softGeoSchema).insert(
                    "spots",
                    { _creationTime: 1, _id: "imported", deletedAt: 5, location: TIMES_SQUARE, name: "imported" },
                    { allowExplicitId: true },
                );

                expect(companionRows("spots")).toStrictEqual([]);
            });

            it("rebuilds once per definition, not once per open", async () => {
                expect.assertions(3);

                const schema = placesSchema({ field: "location" });

                await setupWriter(placesSchema()).insert("places", { location: TIMES_SQUARE, name: "cafe" });

                /** Rebuilds (whole-companion wipes) one fresh ctx-db runs for a read and a write. */
                const rebuildsOnOpen = async (): Promise<number> => {
                    const statements: string[] = [];
                    const spied: SqlHarness["sql"] = {
                        ...harness.sql,
                        exec: (query: string, ...bindings: unknown[]) => {
                            statements.push(query);

                            return harness.sql.exec(query, ...bindings);
                        },
                    };

                    runShardMigrations(harness.sql, schema);

                    const writer = createShardContextDatabase({ clock: () => 1_700_000_000_000, schema, sql: spied });

                    await namesNear(writer, "places", TIMES_SQUARE);
                    await writer.insert("places", { location: BROOKLYN, name: "later" });

                    return statements.filter((query) => query.includes(`DELETE FROM "places__geo_by_location"`) && !query.includes("WHERE")).length;
                };

                await expect(rebuildsOnOpen()).resolves.toBe(1);
                await expect(rebuildsOnOpen()).resolves.toBe(0);

                expect(companionRows("places")).toHaveLength(3);
            });

            it("rebuilds after a spell undeclared, when nothing maintained the companion", async () => {
                expect.assertions(1);

                const schema = placesSchema({ field: "location" });

                await setupWriter(schema).insert("places", { _id: "a", location: TIMES_SQUARE, name: "a" }, { allowExplicitId: true });
                await setupWriter(placesSchema()).insert("places", { _id: "b", location: TIMES_SQUARE, name: "b" }, { allowExplicitId: true });

                await expect(namesNear(setupWriter(schema), "places", TIMES_SQUARE)).resolves.toHaveLength(2);
            });
        });

        it("answers .near() and .within() narrower than a coarse index's stored hash", async () => {
            expect.assertions(2);

            const writer = setupWriter({
                tables: { places: { ...geoSchema.tables["places"]!, geoIndexes: [{ field: "location", name: "by_location", precision: 5 }] } },
            });

            await writer.insert("places", { location: TIMES_SQUARE, name: "times-square" });
            await writer.insert("places", { location: BROOKLYN, name: "brooklyn" });

            const near = await writer
                .query("places")
                .withGeoIndex("by_location", (q) => q.near(TIMES_SQUARE, 500))
                .collect();
            const within = await writer
                .query("places")
                .withGeoIndex("by_location", (q) => q.within({ ne: { lat: 40.76, lng: -73.98 }, sw: { lat: 40.756, lng: -73.99 } }))
                .collect();

            expect(near.map((document) => document["name"])).toStrictEqual(["times-square"]);
            expect(within.map((document) => document["name"])).toStrictEqual(["times-square"]);
        });

        describe("collectWithScores", () => {
            it("pairs each .near() result with its distance, nearest-first", async () => {
                expect.assertions(3);

                const writer = setupWriter();

                await writer.insert("places", { location: BROOKLYN, name: "brooklyn" });
                await writer.insert("places", { location: TIMES_SQUARE, name: "times-square" });
                await writer.insert("places", { location: NEWARK, name: "newark" });

                const results = await writer
                    .query("places")
                    .withGeoIndex("by_location", (q) => q.near(TIMES_SQUARE, 20_000))
                    .collectWithScores();

                expect(results.map((entry) => entry.document["name"])).toStrictEqual(["times-square", "brooklyn", "newark"]);
                // Times Square is (approximately) the query point, so it comes back
                // very close to 0 meters and strictly nearer than Brooklyn.
                expect(results[0]?.distanceMeters).toBeLessThan(1000);
                expect(results[0]?.distanceMeters).toBeLessThan(results[1]?.distanceMeters ?? 0);
            });

            it("surfaces null distanceMeters for .within() box matches", async () => {
                expect.assertions(2);

                const writer = setupWriter();

                await writer.insert("places", { location: TIMES_SQUARE, name: "times-square" });
                await writer.insert("places", { location: BROOKLYN, name: "brooklyn" });

                const results = await writer
                    .query("places")
                    .withGeoIndex("by_location", (q) => q.within({ ne: { lat: 40.9, lng: -73.7 }, sw: { lat: 40.5, lng: -74.3 } }))
                    .collectWithScores();

                expect(results).toHaveLength(2);
                // A box match has no point-distance metric — null documents "not
                // applicable" rather than the misleading "exactly here" of a 0.
                expect(results.every((entry) => entry.distanceMeters === null)).toBe(true);
            });

            it("returns the same documents .collect() would, unchanged", async () => {
                expect.assertions(1);

                const writer = setupWriter();

                await writer.insert("places", { location: BROOKLYN, name: "brooklyn" });
                await writer.insert("places", { location: TIMES_SQUARE, name: "times-square" });

                const bare = await writer
                    .query("places")
                    .withGeoIndex("by_location", (q) => q.near(TIMES_SQUARE, 20_000))
                    .collect();
                const scored = await writer
                    .query("places")
                    .withGeoIndex("by_location", (q) => q.near(TIMES_SQUARE, 20_000))
                    .collectWithScores();

                expect(scored.map((entry) => entry.document)).toStrictEqual(bare);
            });

            it("throws when called without a staged .withSearchIndex()/.withGeoIndex()", async () => {
                expect.assertions(1);

                const writer = setupWriter();

                await expect(writer.query("places").collectWithScores()).rejects.toThrow(
                    /collectWithScores\(\) requires a staged \.withSearchIndex\(\.\.\.\) or \.withGeoIndex\(\.\.\.\)/u,
                );
            });

            // Same composition guarantee as the search-side test in
            // `ctx-db.search.test.ts`: RLS pushes its row policy down as a
            // `.filter()` on this exact reader object (see
            // `packages/server/src/rls/middleware.ts`'s `query()`), so
            // `.collectWithScores()` must respect it exactly like `.collect()` does.
            it("respects a .filter() staged before it, same as .collect()", async () => {
                expect.assertions(1);

                const writer = setupWriter();

                await writer.insert("places", { location: BROOKLYN, name: "brooklyn" });
                await writer.insert("places", { location: TIMES_SQUARE, name: "times-square" });

                const kept = await writer
                    .query("places")
                    .withGeoIndex("by_location", (q) => q.near(TIMES_SQUARE, 20_000))
                    .filter((document) => document["name"] === "brooklyn")
                    .collectWithScores();

                expect(kept.map((entry) => entry.document["name"])).toStrictEqual(["brooklyn"]);
            });
        });

        // Input validation: a malformed query is rejected up front (BAD_REQUEST)
        // instead of silently paying for a scan that can only ever return [].
        // The builder throws synchronously — the throw happens while `withGeoIndex`
        // runs the `build` callback, before any query executes.
        describe("input validation", () => {
            it("rejects .within() with transposed lat corners", () => {
                expect.assertions(1);

                const writer = setupWriter();

                expect(() =>
                    writer.query("places").withGeoIndex("by_location", (q) => q.within({ ne: { lat: 5, lng: -73 }, sw: { lat: 10, lng: -74 } })),
                ).toThrow(/transposed/u);
            });

            it("rejects a .within() box crossing the antimeridian", async () => {
                expect.assertions(2);

                const writer = setupWriter();

                // A row that would fall inside the intended (wrap-around) box, so a
                // silent [] would be indistinguishable from "no data here".
                await writer.insert("places", { location: { lat: 40, lng: 179 }, name: "near-dateline" });

                expect(() =>
                    writer.query("places").withGeoIndex("by_location", (q) => q.within({ ne: { lat: 41, lng: -170 }, sw: { lat: 39, lng: 170 } })),
                ).toThrow(/antimeridian/u);

                // The row genuinely exists and is inside the intended box — proof
                // the rejected shape was not simply "no data here".
                const found = await writer
                    .query("places")
                    .withGeoIndex("by_location", (q) => q.within({ ne: { lat: 41, lng: 180 }, sw: { lat: 39, lng: 170 } }))
                    .collect();

                expect(found.map((document) => document["name"])).toStrictEqual(["near-dateline"]);
            });

            it.each([
                ["negative", -5],
                ["NaN", Number.NaN],
                ["zero", 0],
                ["Infinity", Number.POSITIVE_INFINITY],
            ])("rejects .near() with a %s radius", (_label, radiusMeters) => {
                expect.assertions(1);

                const writer = setupWriter();

                expect(() => writer.query("places").withGeoIndex("by_location", (q) => q.near(TIMES_SQUARE, radiusMeters))).toThrow(
                    /radiusMeters must be a finite number > 0/u,
                );
            });

            it("rejects a .near() point with an out-of-range or non-finite lat/lng", () => {
                expect.assertions(3);

                const writer = setupWriter();

                expect(() => writer.query("places").withGeoIndex("by_location", (q) => q.near({ lat: 91, lng: 0 }, 1000))).toThrow(
                    /finite lat in \[-90, 90\]/u,
                );
                expect(() => writer.query("places").withGeoIndex("by_location", (q) => q.near({ lat: 0, lng: 200 }, 1000))).toThrow(
                    /finite lat in \[-90, 90\]/u,
                );
                expect(() => writer.query("places").withGeoIndex("by_location", (q) => q.near({ lat: Number.NaN, lng: 0 }, 1000))).toThrow(
                    /finite lat in \[-90, 90\]/u,
                );
            });

            it("rejects a .within() box with an out-of-range corner", () => {
                expect.assertions(2);

                const writer = setupWriter();

                expect(() =>
                    writer.query("places").withGeoIndex("by_location", (q) => q.within({ ne: { lat: 91, lng: -73 }, sw: { lat: 40, lng: -74 } })),
                ).toThrow(/finite lat in \[-90, 90\]/u);
                expect(() =>
                    writer.query("places").withGeoIndex("by_location", (q) => q.within({ ne: { lat: 41, lng: 200 }, sw: { lat: 40, lng: -74 } })),
                ).toThrow(/finite lat in \[-90, 90\]/u);
            });

            it("does not reject well-formed inputs (no regression)", async () => {
                expect.assertions(2);

                const writer = setupWriter();

                await writer.insert("places", { location: TIMES_SQUARE, name: "times-square" });

                // A degenerate point box (sw === ne) over a row at exactly those
                // coordinates still matches — inclusive edges are unaffected.
                const pointBox = await writer
                    .query("places")
                    .withGeoIndex("by_location", (q) => q.within({ ne: TIMES_SQUARE, sw: TIMES_SQUARE }))
                    .collect();

                expect(pointBox.map((document) => document["name"])).toStrictEqual(["times-square"]);

                // A box touching +180 exactly is accepted (not treated as crossing).
                const touchingAntimeridian = await writer
                    .query("places")
                    .withGeoIndex("by_location", (q) => q.within({ ne: { lat: 41, lng: 180 }, sw: { lat: 40, lng: 170 } }))
                    .collect();

                expect(touchingAntimeridian).toStrictEqual([]);
            });
        });
    });
};

export default runGeoScenarios;
