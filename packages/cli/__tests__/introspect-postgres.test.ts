import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { readDatabase } from "../src/commands/introspect/read-database";

/** The reader's catalog queries against a real Postgres: a fake executor cannot tell a wrong join from a right one. */
describe("readDatabase against Postgres", () => {
    let database: PGlite;

    beforeAll(async () => {
        database = await PGlite.create();

        await database.exec(`
            CREATE SCHEMA auth;
            CREATE TABLE auth.users (id uuid PRIMARY KEY);
            CREATE TABLE public.users (id int PRIMARY KEY);
            CREATE TABLE public.teams (region text, number int, PRIMARY KEY (region, number));
            CREATE TABLE public.profiles (
                id int PRIMARY KEY,
                user_id uuid REFERENCES auth.users (id),
                owner_id int CONSTRAINT shared_name REFERENCES public.users (id)
            );
            CREATE TABLE public.members (
                id int PRIMARY KEY,
                team_number int,
                team_region text,
                CONSTRAINT shared_name FOREIGN KEY (team_number, team_region) REFERENCES public.teams (number, region)
            );
        `);
    });

    afterAll(async () => {
        await database.close();
    });

    const referencesOf = async (table: string): Promise<Record<string, unknown>> => {
        const { tables } = await readDatabase(
            async (sql, parameters) => {
                const { rows } = await database.query<Record<string, unknown>>(sql, [...parameters]);

                return rows;
            },
            "postgres",
            "public",
        );
        const columns = tables.find((entry) => entry.name === table)?.columns ?? [];

        return Object.fromEntries(columns.filter((column) => column.references !== undefined).map((column) => [column.name, column.references]));
    };

    it("leaves out a foreign key into another schema, even when a local table has the same name", async () => {
        expect.assertions(1);

        await expect(referencesOf("profiles")).resolves.toStrictEqual({ owner_id: { column: "id", table: "users" } });
    });

    it("pairs each column of a composite key with its own, under a constraint name another table also uses", async () => {
        expect.assertions(1);

        await expect(referencesOf("members")).resolves.toStrictEqual({
            team_number: { column: "number", table: "teams" },
            team_region: { column: "region", table: "teams" },
        });
    });
});
