import type { RowPredicate } from "../../src/reader-where-filter";

/**
 * The function `source` spells, character for character. A function written in a test is rewritten before the test runs, so
 * one whose source matters has to be made from text.
 */
const written = (source: string): RowPredicate =>
    // eslint-disable-next-line @typescript-eslint/no-implied-eval, sonarjs/code-eval -- the text is the test's own
    new Function("args", `return ${source};`)({ owner: "ada" }) as RowPredicate;

export default written;
