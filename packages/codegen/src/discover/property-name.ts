import { Node } from "ts-morph";

/**
 * The runtime key a property-name node spells. ts-morph's `getName()` returns SOURCE TEXT (quotes included)
 * while the runtime sees the unquoted key, so literals yield their value, a computed `["key"]` its literal,
 * an identifier its text, and any other computed name (`[KEY]`, `[0]`) `undefined`.
 */
const staticPropertyName = (nameNode: Node): string | undefined => {
    if (Node.isStringLiteral(nameNode) || Node.isNoSubstitutionTemplateLiteral(nameNode) || Node.isNumericLiteral(nameNode)) {
        return nameNode.getLiteralText();
    }

    if (Node.isComputedPropertyName(nameNode)) {
        const expression = nameNode.getExpression();

        return Node.isStringLiteral(expression) || Node.isNoSubstitutionTemplateLiteral(expression) ? expression.getLiteralText() : undefined;
    }

    return nameNode.getText();
};

/** The key {@link staticPropertyName} reads, falling back to the source text of a computed name it cannot resolve. */
const propertyNameText = (nameNode: Node): string => staticPropertyName(nameNode) ?? nameNode.getText();

/** The runtime key of an object-literal member (or any named declaration) — see {@link propertyNameText}. */
const propertyKeyName = (member: { getNameNode: () => Node }): string => propertyNameText(member.getNameNode());

export { propertyKeyName, propertyNameText, staticPropertyName };
