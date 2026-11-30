/**
 * The accepted `lunora sdk generate --lang` values, sorted — for help text and
 * error messages. A literal rather than `Object.keys(SDK_TARGETS)` so the CLI
 * can print its help without evaluating every generator; a test holds it equal
 * to the registry's keys.
 */
const SDK_LANGUAGES: ReadonlyArray<string> = ["dart", "go", "java", "kotlin", "python", "ruby", "rust", "swift"];

export default SDK_LANGUAGES;
