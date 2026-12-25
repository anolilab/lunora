/** Rules for the published packages and the repository scripts. */
import { chain, initializerOf, isCall, memberName, property, stringValue, unwrap } from "./ast.mjs";
import { isSource } from "./general-rules.mjs";

export const paymentWithoutIdempotencyKey = {
    enter: (node, _parents, file) => {
        if (!isCall(node) || !/^client(?:\.\w+)+\.(?:cancel|capture|confirm|create|refund|resume|update)\w*$/u.test(chain(node.callee) ?? "")) {
            return;
        }

        // The request options come after the parameters; a key inside the parameters is only data to Stripe.
        if (node.arguments.length < 2 || !property(node.arguments.at(-1), "idempotencyKey")) {
            file.report(node);
        }
    },
    files: (path) => path === "packages/payment/src/providers/stripe.ts",
    id: "payment-without-idempotency-key",
    message: "A retry of this call can charge twice. Pass { idempotencyKey } as its request options.",
};

export const localeSortInOutput = {
    enter: (node, _parents, file) => {
        if (isCall(node) && memberName(unwrap(node.callee)) === "localeCompare") {
            file.report(node);
        }
    },
    files: (path) => isSource(path) && /^(?:packages\/(?:codegen|config)\/src|scripts)\//u.test(path),
    id: "locale-sort-in-generated-output",
    message: "localeCompare depends on the machine's locale and ICU version, so generated files differ between machines. Compare with < and >.",
    needs: "localeCompare",
};

const isGuessable = (node, file) => {
    const value = node?.type === "Identifier" ? initializerOf(file.program, node.name) : node;

    if (value?.type !== "TemplateLiteral" && value?.type !== "BinaryExpression") {
        return false;
    }

    const text = file.textOf(value);

    return /\.tmp\b|\bpid\b/u.test(text) && !/crypto|Date\.now|hrtime|mkdtemp|nanoid|random|uuid/iu.test(text);
};

export const guessableTempFile = {
    enter: (node, _parents, file) => {
        const callee = isCall(node) ? unwrap(node.callee) : undefined;

        if (!/^writeFile(?:Sync)?$/u.test(callee?.name ?? memberName(callee) ?? "") || !isGuessable(node.arguments[0], file)) {
            return;
        }

        // Only the exclusive flags ("wx", "ax", "wx+") refuse a name that is already taken.
        if (!stringValue(property(node.arguments[2], "flag")?.value)?.includes("x")) {
            file.report(node);
        }
    },
    files: isSource,
    id: "guessable-temp-file",
    message: 'Another user can place a link at this name and have the write follow it. Use a random name with `flag: "wx"`, or mkdtemp.',
};

export const unwiredCheckScript = {
    id: "unwired-check-script",
    message: "",
    tree: (tree, report) => {
        const callers = tree.files.filter((path) => /(?:^|\/)(?:package|project)\.json$|^\.(?:github|vis)\/|^vis\.config\.ts$/u.test(path));

        for (const path of tree.files.filter((file) => /^scripts\/check-[^/]+\.[cm]?[jt]s$/u.test(file))) {
            if (!callers.some((caller) => tree.read(caller).includes(path.slice("scripts/".length)))) {
                report(path, 1, "No workflow, hook or package script runs this check, so it guards nothing. Add it to CI or delete it.");
            }
        }
    },
};
