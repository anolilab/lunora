import { readFileSync, writeFileSync } from "node:fs";

/** Replace each `[from, to]` in the file at `path`. Throws when one is not there: the template changed under the script. */
export const editFile = (path, replacements) => {
    let text = readFileSync(path, "utf8");

    for (const [from, to] of replacements) {
        const edited = text.replace(from, to);

        if (edited === text) {
            throw new Error(`${path} has nothing matching ${from}; the template changed, so update the smoke script that edits it`);
        }

        text = edited;
    }

    writeFileSync(path, text);
};
