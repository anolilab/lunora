import type { ObjectLiteralExpression, SpreadAssignment, Symbol as TsSymbol, Type } from "ts-morph";
import { Node } from "ts-morph";

import { diagnosticAt } from "../diagnostics";
import { propertyKeyName } from "./ast";

/** Every property a type can carry: `T | undefined` reads as `T`, a union as all of its members' keys. */
const typeProperties = (type: Type): TsSymbol[] => {
    const nonNullable = type.getNonNullableType();
    const members = nonNullable.isUnion() ? nonNullable.getUnionTypes() : [nonNullable];

    return members.flatMap((member) => member.getApparentType().getProperties());
};

const typePropertyNames = (type: Type): string[] => typeProperties(type).map((symbol) => symbol.getName());

/** A class method or accessor lives on the prototype, which an object spread does not copy. */
const isPrototypeMember = (symbol: TsSymbol): boolean => {
    const declarations = symbol.getDeclarations();

    return (
        declarations.length > 0 &&
        declarations.every(
            (declaration) =>
                (Node.isMethodDeclaration(declaration) || Node.isGetAccessorDeclaration(declaration) || Node.isSetAccessorDeclaration(declaration)) &&
                (Node.isClassDeclaration(declaration.getParent()) || Node.isClassExpression(declaration.getParent())),
        )
    );
};

/** Which of `settings` a spread may set, read off its type; `any` and `unknown` rule none out. */
const settingsInSpread = (spread: SpreadAssignment, settings: ReadonlyArray<string>): string[] => {
    const type = spread.getExpression().getType();

    if (type.isAny() || type.isUnknown()) {
        return [...settings];
    }

    const names = new Set(
        typeProperties(type)
            .filter((symbol) => !isPrototypeMember(symbol))
            .map((symbol) => symbol.getName()),
    );

    return settings.filter((setting) => names.has(setting));
};

/**
 * Throw when a spread in `options` may set one of `settings`, which codegen would otherwise drop.
 * A setting written out after the spread wins at runtime too, so the spread hides nothing there.
 */
const assertNoSettingInSpread = (options: ObjectLiteralExpression, settings: ReadonlyArray<string>, what: string): void => {
    const properties = options.getProperties();

    for (const [index, property] of properties.entries()) {
        if (!Node.isSpreadAssignment(property)) {
            continue;
        }

        const later = new Set(properties.slice(index + 1).flatMap((member) => (Node.isSpreadAssignment(member) ? [] : [propertyKeyName(member)])));
        const hidden = settingsInSpread(property, settings).filter((setting) => !later.has(setting));

        if (hidden.length > 0) {
            throw diagnosticAt(
                property,
                `${what}: this spread can set ${hidden.map((setting) => `\`${setting}\``).join(", ")}, which codegen must read statically — write each of them inline, after the spread`,
            );
        }
    }
};

/**
 * Throw when `options` carries one of `settings` in a form the readers skip (a shorthand, a method, an accessor or a
 * spread), so a declared setting is never deployed as if it were absent. `path` prefixes a nested block's settings.
 */
const assertInlineSettings = (options: ObjectLiteralExpression, settings: ReadonlyArray<string>, what: string, path = ""): void => {
    for (const property of options.getProperties()) {
        if (Node.isSpreadAssignment(property) || Node.isPropertyAssignment(property)) {
            continue;
        }

        const key = propertyKeyName(property);

        if (settings.includes(key)) {
            throw diagnosticAt(property, `${what}: write \`${path}${key}\` inline as \`${key}: <literal>\` — codegen reads it statically`);
        }
    }

    assertNoSettingInSpread(options, settings, what);
};

export { assertInlineSettings, assertNoSettingInSpread, settingsInSpread, typePropertyNames };
