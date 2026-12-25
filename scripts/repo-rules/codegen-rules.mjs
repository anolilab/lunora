/** Rules for the code that reads a project's source with ts-morph: codegen, the config editor and the CLI patchers. */
import { isCall, memberName, unwrap } from "./ast.mjs";
import { isSource } from "./general-rules.mjs";

// `Type#getProperty` and `Symbol` lookups take a type's member name, which has no quotes to miss.
const TYPE_RECEIVER = /type|symbol|apparent|awaited|getReturn/iu;

export const quotedKeyBlindLookup = {
    enter: (node, _parents, file) => {
        const callee = isCall(node) ? unwrap(node.callee) : undefined;

        if (!["getProperty", "getPropertyOrThrow"].includes(memberName(callee) ?? "") || TYPE_RECEIVER.test(file.textOf(callee.object))) {
            return;
        }

        file.report(node);
    },
    files: (path) => isSource(path) && /^packages\/(?:cli|codegen|config)\/src\//u.test(path) && !/\/discover\/(?:ast|property-name)\.ts$/u.test(path),
    id: "quoted-key-blind-lookup",
    message:
        'ts-morph\'s `getProperty(name)` compares source text, so it misses a member written `"name": …`. Look the member up by the key the program sees: codegen has `findObjectProperty` (discover/ast.ts), elsewhere compare `getProperties()` by their unquoted key.',
    needs: "getProperty",
};
