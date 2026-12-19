import type { Node as TsNode, ObjectLiteralExpression, Project } from "ts-morph";
import { Node } from "ts-morph";

import type { MaskIndexFieldsIR } from "../../ir";
import { listLunoraSourceFiles, lunoraRelativePath } from "../ast";
import { resolvesToImportedName } from "../callee";
import exportedProcedureChains from "../functions/exported-procedure-chains";
import { maskCallsInChain, memberName } from "./internal/mask-call";

type Declared = MaskIndexFieldsIR["declared"];

const isKind = (value: string): value is Declared[number]["kind"] => value === "geo" || value === "index" || value === "rank";

/**
 * `memberName` resolves a computed key to its bracketed source text, which would
 * read as a real table or index name and report an index as undeclared. A
 * computed key makes the whole map unreadable instead.
 */
const isComputed = (member: TsNode): boolean =>
    (Node.isPropertyAssignment(member) || Node.isMethodDeclaration(member) || Node.isGetAccessorDeclaration(member)) &&
    Node.isComputedPropertyName(member.getNameNode());

/** The nested object literal behind a plain `name: { … }` property, or `undefined` for anything else. */
const objectValue = (member: TsNode): ObjectLiteralExpression | undefined => {
    const initializer = Node.isPropertyAssignment(member) ? member.getInitializer() : undefined;

    return initializer && Node.isObjectLiteralExpression(initializer) ? initializer : undefined;
};

/**
 * The `(table, kind, name)` triples a hand-written `indexFields` map declares,
 * or `undefined` when any level is not a plain literal (a spread, a variable, a
 * computed key, an unknown kind): the whole map is then unreadable and the lint
 * stays silent instead of guessing which indexes it lists.
 */
const readDeclared = (map: ObjectLiteralExpression): Declared | undefined => {
    const declared: Declared[number][] = [];

    for (const tableMember of map.getProperties()) {
        const table = memberName(tableMember);
        const kinds = objectValue(tableMember);

        if (table === undefined || kinds === undefined || isComputed(tableMember)) {
            return undefined;
        }

        for (const kindMember of kinds.getProperties()) {
            const kind = memberName(kindMember);
            const names = objectValue(kindMember);

            if (kind === undefined || !isKind(kind) || names === undefined || isComputed(kindMember)) {
                return undefined;
            }

            for (const nameMember of names.getProperties()) {
                const name = memberName(nameMember);

                if (name === undefined || !Node.isPropertyAssignment(nameMember) || isComputed(nameMember)) {
                    return undefined;
                }

                declared.push({ kind, name, table });
            }
        }
    }

    return declared;
};

/** Classify the second argument of one `mask(policies, options)` call. */
const classifyOptions = (options: TsNode | undefined): Pick<MaskIndexFieldsIR, "declared" | "source"> => {
    if (options === undefined) {
        return { declared: [], source: "absent" };
    }

    if (!Node.isObjectLiteralExpression(options)) {
        return { declared: [], source: "unknown" };
    }

    // A spread or a computed key may carry `indexFields`, so a literal without the key is "absent" only when it has neither.
    if (options.getProperties().some((property) => Node.isSpreadAssignment(property) || isComputed(property))) {
        return { declared: [], source: "unknown" };
    }

    const property = options.getProperties().find((member) => memberName(member) === "indexFields");

    if (property === undefined) {
        return { declared: [], source: "absent" };
    }

    const initializer = Node.isPropertyAssignment(property) ? property.getInitializer() : undefined;

    if (initializer && Node.isCallExpression(initializer) && resolvesToImportedName(initializer.getExpression(), "indexFieldsFromSchema")) {
        return { declared: [], source: "schema" };
    }

    if (initializer && Node.isObjectLiteralExpression(initializer)) {
        const declared = readDeclared(initializer);

        return declared === undefined ? { declared: [], source: "unknown" } : { declared, source: "literal" };
    }

    return { declared: [], source: "unknown" };
};

/** The table keys of a `mask(policies)` object literal; a non-literal policy yields none. */
const policyTables = (policies: TsNode | undefined): string[] => {
    if (!policies || !Node.isObjectLiteralExpression(policies)) {
        return [];
    }

    return policies.getProperties().flatMap((member) => memberName(member) ?? []);
};

/**
 * Discover every `.use(mask(policies, options))` call in the project's
 * procedure builder chains, with the tables its policy masks and how its
 * `indexFields` option is supplied. Feeds the `mask_index_fields_undeclared`
 * advisor lint; shares the chain walk and mask-call matching with the other
 * mask discoverers.
 */
const discoverMaskIndexFields = (project: Project, lunoraDirectory: string): MaskIndexFieldsIR[] => {
    const rows: MaskIndexFieldsIR[] = [];

    for (const filePath of listLunoraSourceFiles(lunoraDirectory)) {
        const sourceFile = project.getSourceFile(filePath) ?? project.addSourceFileAtPath(filePath);
        const file = lunoraRelativePath(lunoraDirectory, filePath);

        for (const { name, receiver } of exportedProcedureChains(sourceFile)) {
            for (const maskCall of maskCallsInChain(receiver)) {
                const [policies, options] = maskCall.getArguments();

                rows.push({ ...classifyOptions(options), exportName: name, file, line: maskCall.getStartLineNumber(), tables: policyTables(policies) });
            }
        }
    }

    return rows;
};

export default discoverMaskIndexFields;
