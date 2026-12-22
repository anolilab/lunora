/**
 * A `Claude-Session:` trailer links a private agent session. A squash merge copies every
 * branch commit's message into the commit that lands, the old release tooling copied
 * bodies from there into each package's CHANGELOG.md, and over a thousand of those links
 * were published that way. Anchored to a line start, so prose that names the trailer
 * mid-sentence still passes. `.github/workflows/lint.yml` (commit-trailers) applies the
 * same check to a PR's commits, because this hook does not run server-side.
 */
const sessionTrailer = /^claude-session:/imu;

module.exports = {
    extends: ["@anolilab/commitlint-config"],
    // Merge commits are not Conventional Commits and have no place in the
    // type-enum. commitlint's defaultIgnores only skips the auto-generated
    // "Merge branch …" / "Merge pull request …" subjects; this also skips a
    // descriptive merge subject (e.g. "Merge: …" or "merge: …"), so a
    // `git merge` never needs --no-verify. Concatenated with the extended
    // config's ignores; a normal commit like "fix: merge configs" is
    // unaffected (it does not start with "merge").
    ignores: [(message) => /^merge\b/i.test(message.trimStart())],
    plugins: [
        {
            rules: {
                "no-session-trailer": ({ raw }) => [
                    !sessionTrailer.test(raw ?? ""),
                    "remove the Claude-Session trailer: it links a private session and the squash merge publishes it",
                ],
            },
        },
    ],
    rules: {
        "no-session-trailer": [2, "always"],
    },
};
