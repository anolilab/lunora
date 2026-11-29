import { ts } from "ts-morph";

const PREFIX = "type T = ";

// Code-unit order, not `localeCompare`: generated output must not depend on the machine's locale.
const compareCodeUnits = (left: string, right: string): number => {
    if (left === right) {
        return 0;
    }

    return left < right ? -1 : 1;
};

const hasParseError = (node: ts.Node): boolean => {
    // eslint-disable-next-line no-bitwise -- NodeFlags is a bit set
    if ((node.flags & ts.NodeFlags.ThisNodeHasError) !== 0) {
        return true;
    }

    return ts.forEachChild(node, (child) => (hasParseError(child) ? true : undefined)) === true;
};

/**
 * `node`'s text with every union inside it reordered. Splices by position rather
 * than re-printing, so separators, spacing and everything that is not a union
 * member come back byte for byte.
 */
const canonicalNodeText = (node: ts.Node, source: ts.SourceFile): string => {
    const { text } = source;
    const slots: { end: number; start: number; text: string }[] = [];

    if (ts.isUnionTypeNode(node)) {
        const members = node.types.map((member) => {
            return { end: member.end, start: member.getStart(source), text: canonicalNodeText(member, source) };
        });
        const sorted = members.map((member) => member.text).toSorted(compareCodeUnits);

        members.forEach((member, index) => slots.push({ ...member, text: sorted[index] ?? member.text }));
    } else {
        ts.forEachChild(node, (child) => {
            slots.push({ end: child.end, start: child.getStart(source), text: canonicalNodeText(child, source) });
        });
    }

    let cursor = node.getStart(source);
    let out = "";

    for (const slot of slots) {
        out += text.slice(cursor, slot.start) + slot.text;
        cursor = slot.end;
    }

    return out + text.slice(cursor, node.end);
};

/**
 * Rendered type text with every union's members in one canonical order.
 *
 * The checker prints a union's members by internal type id, which follows the
 * order a checker happened to create them in, and every edit builds a new
 * checker. Rendered as-is, `"logs" | "metric"` comes back `"metric" | "logs"`
 * on the next pass, the inference fixpoint in `run-codegen` sees a changed
 * `api.ts`, and re-infers for nothing. Every path that writes a checker-rendered
 * type into generated output goes through here for that reason.
 *
 * Only union members move: intersections, tuples, object members and parameters
 * keep their order, since there the order means something or is the author's.
 * Text that does not parse as a type is returned unchanged.
 */
const canonicalTypeText = (rendered: string): string => {
    if (!rendered.includes("|")) {
        return rendered;
    }

    const source = ts.createSourceFile("canonical-type.ts", `${PREFIX}${rendered};`, ts.ScriptTarget.Latest, false, ts.ScriptKind.TS);
    const [statement] = source.statements;

    if (
        source.statements.length !== 1 ||
        statement === undefined ||
        !ts.isTypeAliasDeclaration(statement) ||
        statement.type.getStart(source) !== PREFIX.length ||
        statement.type.end !== PREFIX.length + rendered.length ||
        hasParseError(source)
    ) {
        return rendered;
    }

    return canonicalNodeText(statement.type, source);
};

export { canonicalTypeText, compareCodeUnits };
