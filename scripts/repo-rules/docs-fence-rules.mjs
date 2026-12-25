/** Rules for the Markdown and MDX pages. */

// A closing fence is the same character, at least as long as the opener, and carries no text after it. An opener may follow a list marker.
const FENCE = /^(\s*)(?:(?:[-*+]|\d+[.)])\s+)?(`{3,}|~{3,})(.*)$/u;
const LIST_ITEM = /^\s*(?:[-*+]|\d+[.)])\s/u;

export const unclosedCodeFence = {
    check: (file) => {
        let open;
        let offset = 0;
        let inList = false;

        for (const line of file.text.split("\n")) {
            const [, indent = "", marker = "", rest = ""] = FENCE.exec(line) ?? [];

            // Four spaces make indented code at the top level, so only a list can hold a fence that deep.
            inList = LIST_ITEM.test(line) || (inList && (line.trim() === "" || /^\s/u.test(line)));

            const isFence = marker !== "" && (indent.length < 4 || inList);

            if (open === undefined) {
                // A backtick fence's info string cannot hold a backtick, so "```ts```" on one line is inline code.
                if (isFence && !(marker[0] === "`" && rest.includes("`"))) {
                    open = { at: offset, length: marker.length, marker: marker[0] };
                }
            } else if (isFence && marker[0] === open.marker && marker.length >= open.length && rest.trim() === "") {
                open = undefined;
            }

            offset += line.length + 1;
        }

        if (open !== undefined) {
            file.report(open.at);
        }
    },
    files: (path) => /\.mdx?$/u.test(path),
    id: "unclosed-code-fence",
    message: "This code fence is never closed, so the rest of the page renders as code. Close it with the same character and at least as many of them.",
};
