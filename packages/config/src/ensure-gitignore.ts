import { accessSync, appendFileSync, constants, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** Split a `.gitignore` on either line ending, so a CRLF file's patterns still match. */
const GITIGNORE_LINE = /\r?\n/u;

/**
 * Make sure the `.gitignore` in `directory` covers every pattern in `patterns`,
 * appending only the ones it lacks. A no-op once they are all present, so a
 * second call changes nothing.
 *
 * ORDER IS LOAD-BEARING: git is last-match-wins, so a negation only works while
 * it sits below every pattern that would otherwise catch its file. An appended
 * pattern lands BELOW whatever the file already had, so when anything is
 * appended every negation in `patterns` is re-stated after the additions.
 *
 * The lines are appended, never written over the file: an edit landing between
 * this read and the write survives. Two such calls racing can append the block
 * twice, which git reads the same as once.
 * @param directory The directory whose `.gitignore` is ensured; the patterns are relative to it.
 * @param patterns The `.gitignore` lines the directory must carry.
 * @param options Options for the call.
 * @param options.dryRun Append nothing, but still throw when the patterns could not be appended.
 * @returns The patterns appended (on a dry run, the ones it lacks), empty when the file already covered them all.
 */
const ensureGitignoreEntries = (directory: string, patterns: ReadonlyArray<string>, options: { dryRun?: boolean } = {}): string[] => {
    const gitignorePath = join(directory, ".gitignore");
    const existing = existsSync(gitignorePath) ? readFileSync(gitignorePath, "utf8") : "";
    const lines = existing.split(GITIGNORE_LINE).map((line) => line.trim());
    // A positive pattern only counts once it sits below every negation that is
    // not one of `patterns`' own: a later `!…` can re-include what it ignores.
    // Any foreign negation counts, whether or not its glob reaches `patterns`: telling
    // that apart needs gitignore glob matching, so an unrelated one only costs the
    // patterns a one-time re-append below it, after which they sit last and are stable.
    const lastForeignNegation = lines.findLastIndex((line) => line.startsWith("!") && !patterns.includes(line));
    const missing = patterns.filter((pattern) => {
        const at = lines.lastIndexOf(pattern);

        return at === -1 || (!pattern.startsWith("!") && at < lastForeignNegation);
    });

    if (missing.length === 0) {
        return [];
    }

    if (options.dryRun === true) {
        accessSync(existsSync(gitignorePath) ? gitignorePath : directory, constants.W_OK);

        return missing;
    }

    const additions = missing.some((pattern) => !pattern.startsWith("!"))
        ? [...missing.filter((pattern) => !pattern.startsWith("!")), ...patterns.filter((pattern) => pattern.startsWith("!"))]
        : missing;
    const prefix = existing.length > 0 && !existing.endsWith("\n") ? "\n" : "";

    appendFileSync(gitignorePath, `${prefix}\n# Lunora — local secrets and dev state, never commit\n${additions.join("\n")}\n`, "utf8");

    return missing;
};

export default ensureGitignoreEntries;
