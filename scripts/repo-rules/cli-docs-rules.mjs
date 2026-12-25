/** Rules that compare the pages of the repository with the command line they describe. */
import { property, stringValue, unwrap } from "./ast.mjs";
import { parseProgram, walk } from "./engine.mjs";

const COMMAND_FILE = /^packages\/cli\/src\/.+\.ts$/u;
// Flags every command takes without defining them.
const BUILT_IN = new Set(["help", "quiet", "silent", "verbose", "version"]);

/** The flag name an option object sets: its own `name`, else the one of the shared option it spreads. */
const optionName = (node, shared) => {
    const object = unwrap(node);

    if (object?.type !== "ObjectExpression") {
        return undefined;
    }

    const own = stringValue(property(object, "name")?.value);

    if (own !== undefined) {
        return own;
    }

    const spread = object.properties.find((entry) => entry.type === "SpreadElement" && unwrap(entry.argument)?.type === "Identifier");

    return spread === undefined ? undefined : shared.get(unwrap(spread.argument).name);
};

/** The options of every command object (`{ name, loader, options }`) in the CLI sources; `undefined` for one this reader cannot read in full. */
const readCommands = (tree) => {
    const programs = tree.files.filter((path) => COMMAND_FILE.test(path)).map((path) => parseProgram(path, tree.read(path)).program);
    const shared = new Map();

    // Shared option constants (`OUTPUT_FORMAT_OPTION`): a top-level `const X = { name: "format", ... }`.
    for (const program of programs) {
        for (const statement of program.body) {
            const declaration = statement.type === "ExportNamedDeclaration" ? statement.declaration : statement;

            for (const declarator of declaration?.type === "VariableDeclaration" ? declaration.declarations : []) {
                const name = declarator.id.type === "Identifier" ? optionName(declarator.init, shared) : undefined;

                if (name !== undefined) {
                    shared.set(declarator.id.name, name);
                }
            }
        }
    }

    const commands = new Map();

    for (const program of programs) {
        walk(program, (node) => {
            const name = node.type === "ObjectExpression" ? stringValue(property(node, "name")?.value) : undefined;

            if (name === undefined || !property(node, "loader")) {
                return;
            }

            const list = unwrap(property(node, "options")?.value);
            const names =
                list?.type === "ArrayExpression"
                    ? list.elements.map((element) => (element?.type === "Identifier" ? shared.get(element.name) : optionName(element, shared)))
                    : [];
            // `options: SHARED` or a call can hold any flag, as can one element this reader cannot resolve: leave the command out rather than guess.
            const readable = (list === undefined || list.type === "ArrayExpression") && names.every((entry) => entry !== undefined);

            commands.set(name, readable ? new Set(names) : undefined);
        });
    }

    return commands;
};

export const docFlagNotInCommand = {
    id: "doc-flag-not-in-command",
    message: "",
    tree: (tree, report) => {
        const commands = readCommands(tree);

        for (const path of tree.files.filter((file) => /\.mdx?$/u.test(file) && !/(?:^|\/)CHANGELOG\.md$|^plans\//u.test(file))) {
            tree.read(path)
                .split("\n")
                .forEach((line, index) => {
                    // A flag belongs to the command up to the next pipe, `&&`, `;`, comment or closing backtick.
                    const [, command, rest = ""] = /\blunora\s+([a-z][\w-]*)((?:\s[^`|&;#]*)?)/u.exec(line) ?? [];
                    const defined = command === undefined ? undefined : commands.get(command);

                    for (const [, flag] of defined === undefined ? [] : rest.matchAll(/(?<![\w-])--([a-z][\w-]*)/gu)) {
                        if (!BUILT_IN.has(flag) && !defined.has(flag) && !defined.has(flag.replace(/^no-/u, ""))) {
                            report(
                                path,
                                index + 1,
                                `\`lunora ${command}\` has no --${flag} flag, so a reader who copies this gets an unknown-option error. Use a flag the command defines.`,
                            );
                        }
                    }
                });
        }
    },
};
