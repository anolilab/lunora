const SHELL_PLAIN = /^[\w@%+=:,./-]+$/u;

/** One shell word: plain text as it is, anything else single-quoted so the shell passes it through as a single argument. */
const shellWord = (value: string): string => (SHELL_PLAIN.test(value) ? value : `'${value.replaceAll("'", String.raw`'\''`)}'`);

export default shellWord;
