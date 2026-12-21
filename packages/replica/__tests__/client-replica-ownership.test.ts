import { describe, expect, it } from "vitest";

import { connect, fileOf, hostFor, LIST, loggedStore } from "./_helpers/client-replica-fixtures";

describe("clientReplica a frame that changes who owns a table but not its rows", () => {
    it("tells a follower that an empty result now exists, where it read none before", async () => {
        expect.assertions(4);

        const { store } = loggedStore();
        const follower = connect(store, hostFor({ isWriter: () => false }));

        follower.register("k", LIST);
        await follower.whenReady();
        follower.confirmed("k", [{ id: "1" }]);

        // The claims were retired: the follower's table is emptied and no longer anyone's, so a read finds no result.
        follower.identityRetired();

        expect(follower.rows("k", LIST)).toBeUndefined();

        let told = 0;

        follower.subscribe(() => {
            told += 1;
        });

        // The server's next confirmed result is empty: the sink has no row to change, so only the claim moves.
        follower.confirmed("k", []);

        expect(follower.rows("k", LIST)).toStrictEqual([]);
        expect(told).toBeGreaterThan(0);
        expect(follower.query("SELECT id FROM fn_todos_list")).toStrictEqual([]);

        await follower.close();
    });

    it("persists the claim of an empty result, so a reload still knows whose the table was", async () => {
        expect.assertions(2);

        const { log, store } = loggedStore();
        const writer = connect(store, hostFor());

        writer.register("k", LIST);
        await writer.whenReady();
        await writer.flush();

        const written = (): number => log.filter((entry) => entry === `write ${fileOf("subj:a")}`).length;
        const before = written();

        writer.confirmed("k", []);
        await writer.flush();

        // The rows did not change, but the file did: the owner record is in it.
        expect(written()).toBeGreaterThan(before);

        await writer.close();

        const reloaded = connect(store, hostFor());

        reloaded.register("k", LIST);
        await reloaded.whenReady();

        expect(reloaded.query("SELECT value FROM __lunora_mirror_meta WHERE key LIKE 'owner:%'")).toStrictEqual([{ value: "k" }]);

        await reloaded.close();
    });
});
