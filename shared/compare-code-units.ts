/**
 * Orders two strings by UTF-16 code unit, the order `<` and `>` give. Generated files and manifests sort with it instead of
 * `localeCompare`, whose result depends on the machine's locale and ICU version, so the same input writes the same bytes
 * on every machine.
 *
 * Like `shared/fnv1a.ts`, it is not a package: keep it zero-dependency (relative imports only) or bundler inlining breaks.
 */
export const compareCodeUnits = (left: string, right: string): number => {
    if (left === right) {
        return 0;
    }

    return left < right ? -1 : 1;
};
