import { describe, expect, it } from "vitest";

import { createNodeShardHost } from "../src/node-shard-host";

/**
 * Plan 267 §4/§5 (S4): `transaction` runs raw `BEGIN`/`COMMIT`/`ROLLBACK`
 * against a single shared connection. Two overlapping `transaction()` calls
 * used to race that connection directly — the second `BEGIN` while the first
 * was still open either threw `cannot start a transaction within a
 * transaction` or, worse, silently interleaved commits/rollbacks.
 *
 * The first fix gave `transaction` a private serialization lane of its own,
 * which closed the `transaction`-vs-`transaction` pair and left the **cross**
 * pair — `runSerialized` against `transaction` — unsynchronized. That is what
 * the second half of this file covers, plus the two compositions the engine
 * actually issues, which a shared lane has to keep working. Every cross-pair
 * test here fails on the two-lane host, one of them by deadlocking, so each
 * carries an explicit timeout: a deadlock has to surface as a red test rather
 * than a suite that never finishes.
 */
describe("createNodeShardHost transaction concurrency", () => {
    const createGate = (): { open: () => void; wait: Promise<void> } => {
        let open = (): void => {};
        const wait = new Promise<void>((resolve) => {
            open = resolve;
        });

        return { open, wait };
    };

    /**
     * Let every microtask chain already in flight run to quiescence. The host is
     * synchronous SQLite behind promise lanes, so one macrotask turn is enough to
     * know whether a started `transaction()` has opened its `BEGIN` or is queued
     * behind a lane; it waits on no duration.
     */
    const settle = (): Promise<void> =>
        new Promise((resolve) => {
            setImmediate(resolve);
        });

    /**
     * Record the transaction-control statements the host issues on the
     * connection.
     *
     * `Object.defineProperty` rather than an assignment because
     * better-sqlite3's `exec` lives on the prototype and the point is to shadow
     * it for this one connection, without ESLint reading it as a mutated
     * parameter.
     */
    const watchTransactionKeywords = (database: { exec: (source: string) => unknown }): string[] => {
        const keywords: string[] = [];
        const original = database.exec.bind(database);

        Object.defineProperty(database, "exec", {
            configurable: true,
            value: (source: string) => {
                if (source === "BEGIN" || source === "COMMIT" || source === "ROLLBACK") {
                    keywords.push(source);
                }

                return original(source);
            },
            writable: true,
        });

        return keywords;
    };

    /** Whether a `BEGIN` was ever issued while another was still open. */
    const nestsBegin = (keywords: ReadonlyArray<string>): boolean => {
        let depth = 0;

        for (const keyword of keywords) {
            if (keyword === "BEGIN") {
                depth += 1;

                if (depth > 1) {
                    return true;
                }
            } else {
                depth -= 1;
            }
        }

        return false;
    };

    it("serializes two overlapping bare transaction() calls instead of corrupting each other's commits", async () => {
        expect.assertions(1);

        const { dispose, host } = createNodeShardHost();

        try {
            host.sql.exec("CREATE TABLE rows_ (id TEXT PRIMARY KEY)");

            const gate = createGate();
            const entered = Promise.withResolvers<undefined>();
            const first = host.transaction(async () => {
                host.sql.exec("INSERT INTO rows_ (id) VALUES ('A')");
                entered.resolve(undefined);

                await gate.wait;

                host.sql.exec("INSERT INTO rows_ (id) VALUES ('B')");
            });

            // Started without awaiting `first` — this is the overlap that
            // corrupts an un-serialized raw BEGIN/COMMIT.
            const second = host.transaction(async () => {
                host.sql.exec("INSERT INTO rows_ (id) VALUES ('C')");
            });

            // `first` runs its callback after an await: opened before it is held there, the gate
            // would let it through and the two would never overlap.
            await entered.promise;
            gate.open();

            await Promise.all([first, second]);

            const rows = host.sql.exec<{ id: string }>("SELECT id FROM rows_ ORDER BY id").toArray();

            expect(rows.map((row) => row.id)).toStrictEqual(["A", "B", "C"]);
        } finally {
            dispose();
        }
    });

    it("rolls back only the throwing transaction's own writes, leaving earlier committed rows intact", async () => {
        expect.assertions(2);

        const { dispose, host } = createNodeShardHost();

        try {
            host.sql.exec("CREATE TABLE rows_ (id TEXT PRIMARY KEY)");

            await host.transaction(async () => {
                host.sql.exec("INSERT INTO rows_ (id) VALUES ('A')");
            });

            await expect(
                host.transaction(async () => {
                    host.sql.exec("INSERT INTO rows_ (id) VALUES ('D')");

                    throw new Error("boom");
                }),
            ).rejects.toThrow("boom");

            const rows = host.sql.exec<{ id: string }>("SELECT id FROM rows_ ORDER BY id").toArray();

            expect(rows.map((row) => row.id)).toStrictEqual(["A"]);
        } finally {
            dispose();
        }
    });

    it("keeps a serialized boundary whole when a bare transaction() opens across its await", async () => {
        expect.assertions(2);

        const { dispose, host } = createNodeShardHost();

        try {
            host.sql.exec("CREATE TABLE rows_ (id TEXT PRIMARY KEY)");

            // The shape a `blockConcurrencyWhile` span takes on this host: two
            // writes with real work between them. On the two-lane host the
            // second write lands after an unrelated `BEGIN` has opened on the
            // other lane, so `assertOwnTurn` refuses it and the whole boundary
            // rejects — with the FIRST write already committed. A caller that
            // retries the rejection then re-applies it.
            const resume = createGate();
            const entered = createGate();
            const serialized = host.runSerialized(async () => {
                host.sql.exec("INSERT INTO rows_ (id) VALUES ('first')");
                entered.open();

                await resume.wait;

                host.sql.exec("INSERT INTO rows_ (id) VALUES ('second')");

                return "whole";
            });

            // Started WITHOUT awaiting the boundary, and holding its `BEGIN`
            // open PAST the point where the boundary resumes — the overlap the
            // second lane permitted.
            await entered.wait;

            const hold = createGate();
            const committed = host.transaction(async () => {
                host.sql.exec("INSERT INTO rows_ (id) VALUES ('txn')");

                await hold.wait;
            });

            // The transaction has either opened its BEGIN already or is queued behind the boundary.
            await settle();
            resume.open();
            await settle();
            hold.open();

            await expect(serialized).resolves.toBe("whole");

            await committed;

            expect(
                host.sql
                    .exec<{ id: string }>("SELECT id FROM rows_ ORDER BY id")
                    .toArray()
                    .map((row) => row.id),
            ).toStrictEqual(["first", "second", "txn"]);
        } finally {
            dispose();
        }
    }, 5000);

    it("keeps a serialized boundary's write out of a concurrent transaction's rollback", async () => {
        expect.assertions(3);

        const { database, dispose, host } = createNodeShardHost();

        try {
            const keywords = watchTransactionKeywords(database);

            host.sql.exec("CREATE TABLE rows_ (id TEXT PRIMARY KEY)");

            let release = (): void => {};

            const held = new Promise<void>((resolve) => {
                release = resolve;
            });

            // A bare `transaction()` holding its `BEGIN` open across an await —
            // the shape an alarm or a `storage.transaction` bridge takes while
            // a socket frame drives a boundary of its own, which nothing on a
            // Node process serializes against it.
            // repo-rule-disable-next-line test-accepts-any-rejection -- the transaction body throws `boom` itself, so a rollback is the only rejection it can see
            const outcome = host
                .transaction(async () => {
                    host.sql.exec("INSERT INTO rows_ (id) VALUES ('A')");

                    await held;

                    throw new Error("boom");
                })
                .then(
                    () => "committed",
                    () => "rolled-back",
                );

            const serialized = host.runSerialized(async () => {
                host.sql.exec("INSERT INTO rows_ (id) VALUES ('B')");
            });

            // The boundary is queued (or, on a two-lane host, already refused) before the transaction ends.
            await settle();

            release();

            await expect(outcome).resolves.toBe("rolled-back");

            await serialized;

            // On the two-lane host this row never existed: the write was
            // refused inside the foreign `BEGIN` and the boundary rejected.
            expect(
                host.sql
                    .exec<{ id: string }>("SELECT id FROM rows_ ORDER BY id")
                    .toArray()
                    .map((row) => row.id),
            ).toStrictEqual(["B"]);
            expect(nestsBegin(keywords)).toBe(false);
        } finally {
            dispose();
        }
    }, 5000);

    it("runs the engine's runSerialized(() => transaction(work)) composition in place", async () => {
        expect.assertions(2);

        const { dispose, host } = createNodeShardHost();

        try {
            // `ShardRunner.runInTransaction` verbatim. A shared lane that was
            // not re-entrant would deadlock here, which is the reason this host
            // grew a second lane in the first place.
            const result = await host.runSerialized(async () =>
                host.transaction(async () => {
                    host.sql.exec("CREATE TABLE rows_ (id TEXT PRIMARY KEY)");
                    host.sql.exec("INSERT INTO rows_ (id) VALUES ('A')");

                    return "done";
                }),
            );

            expect(result).toBe("done");
            expect(
                host.sql
                    .exec<{ id: string }>("SELECT id FROM rows_")
                    .toArray()
                    .map((row) => row.id),
            ).toStrictEqual(["A"]);
        } finally {
            dispose();
        }
    }, 5000);

    it("runs ShardDO's nested runSerialized span in place instead of deadlocking", async () => {
        expect.assertions(2);

        const { dispose, host } = createNodeShardHost();

        try {
            // Both compositions the engine stacks on a mutation carrying an
            // `x-lunora-mutation-id` header: `ShardDO.fetch` widens the dispatch
            // into a `runSerialized` span, and `ShardRunner.runInTransaction`
            // inside it is itself `runSerialized(() => transaction(work))`.
            //
            // The two-lane host hangs here forever — the inner `runSerialized`
            // waits on a `tail` that only settles when the outer closure
            // awaiting it resolves — and because nothing resets that `tail`, the
            // wedge outlives the request.
            const result = await host.runSerialized(async () =>
                host.runSerialized(async () =>
                    host.transaction(async () => {
                        host.sql.exec("CREATE TABLE rows_ (id TEXT PRIMARY KEY)");
                        host.sql.exec("INSERT INTO rows_ (id) VALUES ('A')");

                        return "done";
                    }),
                ),
            );

            expect(result).toBe("done");

            // The lock has to be released by the nesting too, or the next
            // boundary on this shard never runs.
            await expect(host.runSerialized(async () => "after")).resolves.toBe("after");
        } finally {
            dispose();
        }
    }, 5000);

    it("never nests a raw BEGIN when a second top-level transaction overlaps the first", async () => {
        expect.assertions(2);

        const { database, dispose, host } = createNodeShardHost();

        try {
            const keywords = watchTransactionKeywords(database);

            host.sql.exec("CREATE TABLE rows_ (id TEXT PRIMARY KEY)");

            // A re-entrancy check that only asked whether the lock is HELD —
            // a boolean rather than an `AsyncLocalStorage` store — would admit
            // this second bare `transaction()` in place and nest its `BEGIN`.
            // better-sqlite3 raises "cannot start a transaction within a
            // transaction", and on the branch where it does not, the first
            // call's `COMMIT` publishes the second's rows. A store scoped to a
            // single call's own await chain is what tells the two cases apart.
            const gate = createGate();
            const entered = Promise.withResolvers<undefined>();
            const overlapping = Promise.all([
                host.transaction(async () => {
                    host.sql.exec("INSERT INTO rows_ (id) VALUES ('A')");
                    entered.resolve(undefined);

                    await gate.wait;

                    host.sql.exec("INSERT INTO rows_ (id) VALUES ('B')");
                }),
                host.transaction(async () => {
                    host.sql.exec("INSERT INTO rows_ (id) VALUES ('C')");
                }),
                host.runSerialized(async () => {
                    host.sql.exec("INSERT INTO rows_ (id) VALUES ('D')");
                }),
            ]);

            // Held open inside the first transaction before the gate opens, so the other two overlap it.
            await entered.promise;
            gate.open();
            await overlapping;

            expect(nestsBegin(keywords)).toBe(false);
            expect(
                host.sql
                    .exec<{ id: string }>("SELECT id FROM rows_ ORDER BY id")
                    .toArray()
                    .map((row) => row.id),
            ).toStrictEqual(["A", "B", "C", "D"]);
        } finally {
            dispose();
        }
    }, 5000);

    describe("runShared", () => {
        const shared = <T>(host: ReturnType<typeof createNodeShardHost>["host"], function_: () => Promise<T>): Promise<T> => {
            if (host.runShared === undefined) {
                throw new Error("this host has no runShared");
            }

            return host.runShared(function_);
        };

        const ids = (host: ReturnType<typeof createNodeShardHost>["host"]): string[] =>
            host.sql
                .exec<{ id: string }>("SELECT id FROM rows_ ORDER BY id")
                .toArray()
                .map((row) => row.id);

        it("holds a read until an open transaction commits, then shows it the committed row", async () => {
            expect.assertions(2);

            const { dispose, host } = createNodeShardHost();

            try {
                host.sql.exec("CREATE TABLE rows_ (id TEXT PRIMARY KEY)");

                const began = createGate();
                const hold = createGate();
                const committed = host.transaction(async () => {
                    host.sql.exec("INSERT INTO rows_ (id) VALUES ('A')");
                    began.open();

                    await hold.wait;
                });

                await began.wait;

                let entered = false;
                const read = shared(host, async () => {
                    entered = true;

                    return ids(host);
                });

                await settle();

                expect(entered).toBe(false);

                hold.open();
                await committed;

                await expect(read).resolves.toStrictEqual(["A"]);
            } finally {
                dispose();
            }
        }, 5000);

        it("lets two reads run at once", async () => {
            expect.assertions(1);

            const { dispose, host } = createNodeShardHost();

            try {
                const firstIn = createGate();
                const secondIn = createGate();
                const release = createGate();
                // Each read waits for the other to have entered: serialized reads never both get in, and time out.
                const reads = Promise.all([
                    shared(host, async () => {
                        firstIn.open();
                        await secondIn.wait;
                        await release.wait;

                        return "first";
                    }),
                    shared(host, async () => {
                        secondIn.open();
                        await firstIn.wait;
                        await release.wait;

                        return "second";
                    }),
                ]);

                await Promise.all([firstIn.wait, secondIn.wait]);
                release.open();

                await expect(reads).resolves.toStrictEqual(["first", "second"]);
            } finally {
                dispose();
            }
        }, 5000);

        it("begins a transaction only once the running read has settled", async () => {
            expect.assertions(2);

            const { database, dispose, host } = createNodeShardHost();

            try {
                const keywords = watchTransactionKeywords(database);

                host.sql.exec("CREATE TABLE rows_ (id TEXT PRIMARY KEY)");

                const entered = createGate();
                const release = createGate();
                const read = shared(host, async () => {
                    entered.open();
                    await release.wait;
                });

                await entered.wait;

                const written = host.transaction(async () => {
                    host.sql.exec("INSERT INTO rows_ (id) VALUES ('A')");
                });

                await settle();

                expect(keywords).toStrictEqual([]);

                release.open();
                await Promise.all([read, written]);

                expect(keywords).toStrictEqual(["BEGIN", "COMMIT"]);
            } finally {
                dispose();
            }
        }, 5000);

        it("queues a new read behind a writer that is waiting on a running read", async () => {
            expect.assertions(2);

            const { dispose, host } = createNodeShardHost();

            try {
                const order: string[] = [];
                const entered = createGate();
                const release = createGate();
                const first = shared(host, async () => {
                    entered.open();
                    await release.wait;
                    order.push("first read");
                });

                await entered.wait;

                const writer = host.transaction(async () => {
                    order.push("writer");
                });
                const second = shared(host, async () => {
                    order.push("second read");
                });

                await settle();

                expect(order).toStrictEqual([]);

                release.open();
                await Promise.all([first, writer, second]);

                expect(order).toStrictEqual(["first read", "writer", "second read"]);
            } finally {
                dispose();
            }
        }, 5000);

        it("runs a read inside a transaction's own chain in place, where it sees the uncommitted row", async () => {
            expect.assertions(1);

            const { dispose, host } = createNodeShardHost();

            try {
                host.sql.exec("CREATE TABLE rows_ (id TEXT PRIMARY KEY)");

                const seen = await host.transaction(async () => {
                    host.sql.exec("INSERT INTO rows_ (id) VALUES ('A')");

                    return shared(host, async () => ids(host));
                });

                expect(seen).toStrictEqual(["A"]);
            } finally {
                dispose();
            }
        }, 5000);

        it("upgrades a read to the writer lock once it is the only reader, and refuses a second upgrader", async () => {
            expect.assertions(4);

            const { dispose, host } = createNodeShardHost();

            try {
                const order: string[] = [];
                const othersIn = createGate();
                const releaseOther = createGate();
                const upgrade = createGate();
                const secondUpgrade = createGate();
                const other = shared(host, async () => {
                    othersIn.open();
                    await releaseOther.wait;
                    order.push("other read");
                });
                const upgrader = shared(host, async () => {
                    await upgrade.wait;

                    return host.runSerialized(async () => {
                        order.push("upgraded");

                        return "up";
                    });
                });
                const refused = shared(host, async () => {
                    await secondUpgrade.wait;

                    return host.runSerialized(async () => "never");
                });

                await othersIn.wait;
                upgrade.open();
                await settle();

                expect(order).toStrictEqual([]);

                secondUpgrade.open();

                await expect(refused).rejects.toMatchObject({ code: "SHARD_UNAVAILABLE" });

                releaseOther.open();

                await expect(upgrader).resolves.toBe("up");

                await other;

                expect(order).toStrictEqual(["other read", "upgraded"]);
            } finally {
                dispose();
            }
        }, 5000);

        it("releases the lock when a read rejects, and rejects with the very error it threw", async () => {
            expect.assertions(2);

            const { dispose, host } = createNodeShardHost();

            try {
                const failure = new Error("read failed");
                const release = createGate();
                const read = shared(host, async () => {
                    await release.wait;

                    throw failure;
                });
                const written = host.transaction(async () => "written");

                release.open();

                await expect(read).rejects.toBe(failure);
                await expect(written).resolves.toBe("written");
            } finally {
                dispose();
            }
        }, 5000);

        it("does not orphan an upgrade whose read returned before it was admitted", async () => {
            expect.assertions(2);

            const { dispose, host } = createNodeShardHost();

            try {
                const firstIn = createGate();
                const releaseFirst = createGate();
                let first: Promise<string> | undefined;
                let second: Promise<string> | undefined;

                // Neither serialized operation is awaited, so the read returns while the first holds the writer lock and
                // the second is still waiting to upgrade a holder that has left.
                await shared(host, async () => {
                    first = host.runSerialized(async () => {
                        firstIn.open();
                        await releaseFirst.wait;

                        return "first";
                    });
                    second = host.runSerialized(async () => "second");
                });

                await firstIn.wait;
                releaseFirst.open();

                await expect(Promise.all([first, second])).resolves.toStrictEqual(["first", "second"]);
                await expect(host.transaction(async () => "after")).resolves.toBe("after");
            } finally {
                dispose();
            }
        }, 5000);

        it("still refuses SQL issued outside runShared while a transaction is open", async () => {
            expect.assertions(1);

            const { dispose, host } = createNodeShardHost();

            try {
                host.sql.exec("CREATE TABLE rows_ (id TEXT PRIMARY KEY)");

                const began = createGate();
                const hold = createGate();
                const committed = host.transaction(async () => {
                    began.open();
                    await hold.wait;
                });

                await began.wait;

                expect(() => host.sql.exec("SELECT id FROM rows_")).toThrow(expect.objectContaining({ code: "SHARD_UNAVAILABLE" }));

                hold.open();
                await committed;
            } finally {
                dispose();
            }
        }, 5000);
    });
});
