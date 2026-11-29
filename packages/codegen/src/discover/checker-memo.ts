import type { Node, ts } from "ts-morph";

/**
 * `compute`, answered once per node for as long as the node's program lives.
 *
 * The answers read symbols across files, and an edit to any file builds a new program and checker while the
 * unchanged files keep their nodes. So the cache is keyed on the checker first: a node is only reused within the
 * program that answered it, and a dropped program frees its answers.
 */
const memoPerChecker = <N extends Node, V>(compute: (node: N) => V): ((node: N) => V) => {
    // Boxed, so a cached `undefined` answer is told apart from a miss.
    const byChecker = new WeakMap<ts.TypeChecker, WeakMap<ts.Node, { value: V }>>();

    return (node) => {
        const checker = node.getProject().getTypeChecker().compilerObject;
        let byNode = byChecker.get(checker);

        if (byNode === undefined) {
            byNode = new WeakMap();
            byChecker.set(checker, byNode);
        }

        const cached = byNode.get(node.compilerNode);

        if (cached !== undefined) {
            return cached.value;
        }

        const value = compute(node);

        byNode.set(node.compilerNode, { value });

        return value;
    };
};

export default memoPerChecker;
