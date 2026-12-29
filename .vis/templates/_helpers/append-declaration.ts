/**
 * The contents of the declarations file at `path` with `body` appended. Exports are
 * order-independent, so a plain append is enough. Throws if one of `exportNames` is taken.
 */
import { readFileSync } from "node:fs";

export const appendDeclaration = (path: string, exportNames: ReadonlyArray<string>, kind: string, body: string): string => {
    const original = readFileSync(path, "utf8");

    for (const name of exportNames) {
        if (new RegExp(String.raw`\bexport\s+const\s+${name}\b`, "u").test(original)) {
            throw new Error(`${kind} "${name}" already exists in ${path} — pick a different name.`);
        }
    }

    const separator = original.endsWith("\n") ? "\n" : "\n\n";

    return `${original}${separator}${body}`;
};
