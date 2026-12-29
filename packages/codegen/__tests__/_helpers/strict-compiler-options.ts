import { ModuleKind, ModuleResolutionKind, ScriptTarget } from "ts-morph";

/** The strict settings a generated project is type-checked with. */
const strictCompilerOptions = {
    module: ModuleKind.ESNext,
    moduleResolution: ModuleResolutionKind.Bundler,
    noEmit: true,
    skipLibCheck: true,
    strict: true,
    target: ScriptTarget.ES2022,
};

export default strictCompilerOptions;
