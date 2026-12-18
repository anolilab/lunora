import type { KindedValidator } from "./effective-kind";
import { validatorAcceptsNull } from "./accepts-null";

/**
 * Does `validator`'s column get `NOT NULL` when a `.global()` table is provisioned? The one rule behind both the DDL
 * (`@lunora/sql-store`) and the check that an auth table's extra column can be left out of better-auth's inserts
 * (`@lunora/auth`): provisioning writes no SQL `DEFAULT`, so a Lunora `.default(...)` does not change the answer.
 *
 * Zero-dependency like the other `shared/` helpers; the bundler inlines it into each package.
 */
const requiresNotNull = (validator: KindedValidator & { readonly _meta?: { readonly column?: { readonly notNull?: boolean } } }): boolean =>
    validator._meta?.column?.notNull === true && validator.kind !== "optional" && !validatorAcceptsNull(validator);

export { requiresNotNull };
