/**
 * Vitest setup file for a run that must execute on a named runtime: `LUNORA_TEST_RUNTIME=bun`.
 *
 * Vitest starts its workers through `process.execPath`, and a `bun` that honours a bin's Node shebang hands the whole run to
 * Node. Such a run would pass and prove nothing about Bun, so every worker checks where it is.
 */
const expected = process.env.LUNORA_TEST_RUNTIME;
const actual = process.versions.bun === undefined ? "node" : "bun";

if (expected !== actual) {
    throw new Error(`LUNORA_TEST_RUNTIME asks for ${String(expected)}, and this test worker runs on ${actual} (${process.execPath})`);
}
