/**
 * Placeholder `database_id` written for an auto-provisioned `DB` binding. It is
 * intentionally not a valid id so a deploy can't silently target the wrong
 * database; reconciliation warns the user to replace it (see the D1 warning in
 * `reconcileWranglerBindings`).
 *
 * Kept apart from `reconcile-bindings` so a module that only needs the string
 * (`celld-config`, reached from `@lunora/config/cli` through the driver
 * registry) does not pull codegen and ts-morph into every CLI start.
 */
const D1_PLACEHOLDER_ID = "<replace-with-d1-create-id>";

/**
 * The placeholder reconcile writes for one D1 binding. `DB` keeps the plain one; every other binding carries its own name,
 * because wrangler keys a local D1 database by its `database_id`: two bindings sharing a placeholder would be served from
 * one SQLite file in `lunora dev`, and each database would find the other's tables and system tables in it.
 */
const NAMED_D1_PLACEHOLDER = /^<replace-with-d1-create-id-\w+>$/u;

const d1PlaceholderId = (binding: string): string => (binding === "DB" ? D1_PLACEHOLDER_ID : `<replace-with-d1-create-id-${binding}>`);

/** Is this `database_id` one of the placeholders {@link d1PlaceholderId} writes, for any binding? */
const isD1ReconcilePlaceholderId = (databaseId: string): boolean => databaseId === D1_PLACEHOLDER_ID || NAMED_D1_PLACEHOLDER.test(databaseId);

/**
 * The `id` reconcile writes on a Hyperdrive binding it adds, and the one the `hyperdrive`
 * registry item ships: wrangler requires a string, and `lunora dev` serves the binding from an
 * embedded Postgres whatever it is. `lunora deploy` swaps in a real id.
 */
const HYPERDRIVE_PLACEHOLDER_ID = "<replace-with-hyperdrive-create-id>";

export { D1_PLACEHOLDER_ID, d1PlaceholderId, HYPERDRIVE_PLACEHOLDER_ID, isD1ReconcilePlaceholderId };
