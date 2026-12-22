/**
 * What a `.global({ database })` name is, written once because the schema builder, codegen, the engine and the CLI
 * all have to agree on it: a name one of them accepts and another refuses is a table that has no database.
 */

/** The database a `.global()` table lives in when it names none. It cannot be spelled as a name. */
const DEFAULT_GLOBAL_DATABASE = "default";

const GLOBAL_DATABASE_NAME = /^[a-z][a-z0-9_]{0,31}$/u;

/** The rule, worded for an error message. */
const GLOBAL_DATABASE_NAME_RULE: string = `starts with a lowercase letter, then lowercase letters, digits or "_", at most 32 characters; "${DEFAULT_GLOBAL_DATABASE}" is the unnamed database and cannot be spelled`;

/** Is `name` one a table may give to `.global({ database })`? */
const isGlobalDatabaseName = (name: string): boolean => GLOBAL_DATABASE_NAME.test(name) && name !== DEFAULT_GLOBAL_DATABASE;

export { DEFAULT_GLOBAL_DATABASE, GLOBAL_DATABASE_NAME_RULE, isGlobalDatabaseName };
