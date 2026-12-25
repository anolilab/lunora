/** Rules for React components: what a screen reader announces. */
import { isSource } from "./general-rules.mjs";

const SKIPPED = /(?:^|\/)(?:stories|storybook)\/|\.stories\.tsx$|(?:^|\/)(?:docs|examples|templates)\//u;

const attribute = (opening, name) => opening.attributes.find((entry) => entry.type === "JSXAttribute" && entry.name.name === name);

const stringOf = (entry) => {
    const value = entry?.value?.type === "JSXExpressionContainer" ? entry.value.expression : entry?.value;

    return value?.type === "Literal" ? value.value : undefined;
};

/** `role="alert"` is announced when it is inserted; `status` and `aria-live` regions are only announced when their text changes. */
const isQuietRegion = (opening) => stringOf(attribute(opening, "role")) === "status" || attribute(opening, "aria-live") !== undefined;

/** `{cond && <p role="status">…</p>}` and `{cond ? <p role="status">…</p> : null}`: the element is new together with its message. */
const appearsWithMessage = (node, parents) => {
    const parent = parents.at(-1);

    if (parents.at(-2)?.type !== "JSXExpressionContainer") {
        return false;
    }

    if (parent.type === "LogicalExpression") {
        return parent.operator === "&&" && parent.right === node;
    }

    if (parent.type !== "ConditionalExpression") {
        return false;
    }

    const other = parent.consequent === node ? parent.alternate : parent.consequent;

    return other.type === "Literal" && other.value === null;
};

export const liveRegionMountedWithMessage = {
    enter: (node, parents, file) => {
        if (node.type === "JSXElement" && isQuietRegion(node.openingElement) && appearsWithMessage(node, parents)) {
            file.report(node.openingElement);
        }
    },
    files: (path) => path.endsWith(".tsx") && isSource(path) && !SKIPPED.test(path),
    id: "live-region-mounted-with-message",
    message:
        'A status region that appears together with its message is not announced. Keep the element mounted and put the message inside it: `<p role="status">{cond ? text : null}</p>`.',
};
