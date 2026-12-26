import { defineMigration } from "@lunora/server";

/** One migration per database: a `.global()` table's rows are rewritten from the default shard, in the database that holds them. */
export const shoutBoards = defineMigration({
    id: "shout-boards",
    table: "boards",
    up: (document) => ({ ...document, name: String(document["name"]).toUpperCase() }),
});

export const tagAudit = defineMigration({
    id: "tag-audit",
    table: "audit_log",
    up: (document) => ({ ...document, action: `migrated:${String(document["action"])}` }),
});
