/**
 * Callback ref that focuses the node on attach. Not `autoFocus`: `jsx-a11y/no-autofocus` warns about focus the user did
 * not ask for, and every input using this is rendered because they just clicked. Module scope keeps its identity
 * stable, so React does not re-run it on every render.
 */
const focusOnMount = (node: HTMLInputElement | null): void => {
    node?.focus();
};

export default focusOnMount;
