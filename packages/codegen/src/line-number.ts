import type { Node, ts } from "ts-morph";

/** The offsets of every `\n` in a file, ascending, found once per parse of it. */
const NEWLINES = new WeakMap<ts.SourceFile, number[]>();

const newlinesOf = (file: ts.SourceFile): number[] => {
    let offsets = NEWLINES.get(file);

    if (offsets === undefined) {
        offsets = [];

        for (let index = file.text.indexOf("\n"); index !== -1; index = file.text.indexOf("\n", index + 1)) {
            offsets.push(index);
        }

        NEWLINES.set(file, offsets);
    }

    return offsets;
};

/**
 * The 1-based line of `position`: one more than the `\n`s before it.
 *
 * That is ts-morph's numbering, kept so every reported line stays the same. It differs from TypeScript's own
 * line map, which also starts a line at a lone `\r` or a U+2028. ts-morph counts by scanning the file from the
 * start on every call, which made line lookups a measurable part of a codegen run on large files.
 */
const lineAt = (file: ts.SourceFile, position: number): number => {
    const offsets = newlinesOf(file);
    let low = 0;
    let high = offsets.length;

    while (low < high) {
        // eslint-disable-next-line no-bitwise -- integer midpoint of two array indices
        const middle = (low + high) >>> 1;

        if ((offsets[middle] ?? Number.POSITIVE_INFINITY) < position) {
            low = middle + 1;
        } else {
            high = middle;
        }
    }

    return low + 1;
};

/** `node.getStartLineNumber()`: the line of the node's first token, leading comments and JSDoc excluded. */
const startLineOf = (node: Node): number => {
    const file = node.compilerNode.getSourceFile();

    return lineAt(file, node.compilerNode.getStart(file));
};

/** `node.getEndLineNumber()`: the line the node ends on. */
const endLineOf = (node: Node): number => lineAt(node.compilerNode.getSourceFile(), node.compilerNode.end);

export { endLineOf, startLineOf };
