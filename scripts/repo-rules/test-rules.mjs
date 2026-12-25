/** Rules for test files: what a test leaves behind when it fails halfway. */
import { calleeName, chain, isCall, isFunction } from "./ast.mjs";
import { walk } from "./engine.mjs";
import { isTest } from "./general-rules.mjs";

const CLEANUP_CALL = /^(?:after|afterAll|afterEach|beforeEach|onTestFinished)$/u;

const inCleanup = (parents) =>
    parents.some(
        (parent, index) =>
            (isCall(parent) && CLEANUP_CALL.test(calleeName(parent) ?? "")) ||
            (parent.type === "TryStatement" && parent.finalizer && parents[index + 1] === parent.finalizer),
    );

const TEST_CALL = /^(?:it|test)$/u;
// A helper module that sets things up is not a test: its callers decide when to undo it.
const HAS_TESTS = /(?:^|[^\w.])(?:it|test)(?:\.\w+)*\s*\(/u;

/** The `it(…)` or `test(…)` call whose callback directly encloses a node, as opposed to a hook or a helper function. */
const testCallbackOf = (parents) => {
    const index = parents.findLastIndex((parent) => isFunction(parent));
    const holder = parents[index - 1];

    return isCall(holder) && TEST_CALL.test(holder.callee.name ?? holder.callee.object?.name ?? "") ? holder : undefined;
};

// The last line of a test runs only when nothing before it threw; a hook, a helper or a `finally` always runs.
const undoesAfterFailure = (parents) => inCleanup(parents) || !testCallbackOf(parents);

/** The fake clock of `vi.useFakeTimers()` stays on for the next test of the file unless a hook puts the real one back. */
export const fakeTimersNotRestored = {
    check: (file) => {
        let first;
        let restored = false;

        walk(file.program, (node, parents) => {
            if (!isCall(node)) {
                return;
            }

            const name = chain(node.callee);

            if (name === "vi.useFakeTimers") {
                first ??= node;
            } else if (name === "vi.useRealTimers" && undoesAfterFailure(parents)) {
                restored = true;
            }
        });

        if (first && !restored && HAS_TESTS.test(file.text) && !/restoreMocks|vi\.setConfig/u.test(file.text)) {
            file.report(first);
        }
    },
    files: isTest,
    id: "fake-timers-not-restored",
    message:
        "`vi.useFakeTimers()` is never undone in a hook, so a failing test leaves the fake clock on for the tests after it. Call `vi.useRealTimers()` in `afterEach` or `onTestFinished`.",
};

const REMOVAL = /^(?:rimraf|rm|rmSync|rmdir|rmdirSync)$/u;
const REMOVAL_HELPER = /^(?:cleanup|dispose|remove|delete)\w*(?:Director|Dir|Fixture|Temp|Workdir)/iu;

/** A directory a test makes with `mkdtemp` and removes on its last line stays on disk when an assertion before it fails. */
export const tempDirectoryNotRemoved = {
    check: (file) => {
        let first;
        let removed = false;

        walk(file.program, (node, parents) => {
            if (node.type === "Identifier" && REMOVAL_HELPER.test(node.name)) {
                removed = true;
            }

            if (!isCall(node)) {
                return;
            }

            const name = calleeName(node) ?? "";

            if (/^mkdtemp(?:Sync)?$/u.test(name)) {
                first ??= node;
            } else if (REMOVAL.test(name) && undoesAfterFailure(parents)) {
                removed = true;
            }
        });

        if (first && !removed && HAS_TESTS.test(file.text)) {
            file.report(first);
        }
    },
    files: isTest,
    id: "temp-directory-not-removed",
    message: "This test makes a temporary directory and nothing removes it when the test fails. Remove it in `afterEach`, `onTestFinished` or a `finally`.",
};
