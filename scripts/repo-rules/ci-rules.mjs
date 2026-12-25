/** Rules for the CI configuration. */

const FILTERS = ".github/file-filters.yml";

/** The globs of each filter in `file-filters.yml`, which only ever uses `- "glob"` lists under a top-level name. */
const readFilters = (text) => {
    const filters = new Map();
    let current;

    for (const line of text.split("\n")) {
        const name = /^([A-Za-z_][\w-]*):/u.exec(line)?.[1];

        if (name) {
            current = [];
            filters.set(name, current);
        } else {
            const glob = /^\s+-\s+"([^"]+)"/u.exec(line)?.[1];

            if (glob) {
                current?.push(glob);
            }
        }
    }

    return filters;
};

/** The path filter's own dialect: `**` crosses folders, `*` does not, and a leading dot is an ordinary character. */
const globToRegExp = (glob) => {
    const source = glob
        .replaceAll(/[.+^$()|\\]/gu, String.raw`\$&`)
        .replaceAll(/\{([^}]+)\}/gu, (_match, alternatives) => `(?:${alternatives.split(",").join("|")})`)
        .replaceAll("**/", "\u0000")
        .replaceAll("**", "\u0001")
        .replaceAll("*", "[^/]*")
        .replaceAll("\u0000", "(?:.*/)?")
        .replaceAll("\u0001", ".*");

    return new RegExp(`^${source}$`, "u");
};

/** The files a command line reads: `scripts/x.mjs` itself, and the `package.json` that defines every root script it runs. */
const filesOfCommand = (command, scripts, seen = new Set()) => {
    const files = new Set();

    for (const [, name] of command.matchAll(/\bpnpm(?:\s+run)?\s+([\w:.-]+)/gu)) {
        if (scripts[name] !== undefined && !seen.has(name)) {
            seen.add(name);
            files.add("package.json");

            for (const file of filesOfCommand(scripts[name], scripts, seen)) {
                files.add(file);
            }
        }
    }

    for (const [, file] of command.matchAll(/(?:^|[\s"'=(])(?:\.\/)?((?:scripts|tools)\/[\w./-]+\.(?:[cm]?js|ts|sh))/gu)) {
        files.add(file);
    }

    return files;
};

/** A comment line says nothing about what a job runs; blank it, so the line numbers stay. */
const withoutComments = (text) => text.replaceAll(/^[ \t]*#.*$/gmu, "");

/** `[name, line, body]` for each job a workflow declares. */
const jobsOf = (source) => {
    const text = withoutComments(source);
    const heads = [...text.matchAll(/^ {4}"?([\w-]+)"?:[ \t]*$/gmu)];

    return heads.map((head, index) => [head[1], text.slice(0, head.index).split("\n").length, text.slice(head.index, heads[index + 1]?.index ?? text.length)]);
};

export const ciFilterOmitsCheckerInput = {
    id: "ci-filter-omits-checker-input",
    message: "",
    tree: (tree, report) => {
        const filters = readFilters(tree.read(FILTERS));
        let scripts = {};

        try {
            scripts = JSON.parse(tree.read("package.json") || "{}").scripts ?? {};
        } catch {
            // A manifest that does not parse fails every other check long before this one.
        }

        // Every workflow that reads the filter file: a new one is held to the rule without being listed here.
        for (const workflow of tree.files.filter((path) => /^\.github\/workflows\/[^/]+\.ya?ml$/u.test(path) && tree.read(path).includes("file-filters.yml"))) {
            for (const [job, line, body] of jobsOf(tree.read(workflow))) {
                const [header, ...steps] = body.split(/^ {8}"?steps"?:/mu);
                const gates = [...header.matchAll(/outputs\.(\w+) == 'true'/gu)].map(([, name]) => name).filter((name) => filters.has(name));

                if (gates.length === 0) {
                    continue;
                }

                const commands = [...steps.join("\n").matchAll(/"?run"?:\s*(?:"([^"\n]*)"|\|\n((?: {16,}.*\n?)+))/gu)].map(
                    ([, quoted, block]) => quoted ?? block,
                );
                const inputs = new Set([workflow, FILTERS]);

                for (const command of commands) {
                    for (const file of filesOfCommand(command, scripts)) {
                        inputs.add(file);
                    }
                }

                for (const file of inputs) {
                    if (!gates.some((gate) => filters.get(gate).some((glob) => globToRegExp(glob).test(file)))) {
                        report(
                            workflow,
                            line,
                            `The \`${job}\` job runs only when ${gates.map((gate) => `\`${gate}\``).join(" or ")} matches, but ${FILTERS} does not list \`${file}\`. A change to only that file skips the job, and its required check stays green.`,
                        );
                    }
                }
            }
        }
    },
};
