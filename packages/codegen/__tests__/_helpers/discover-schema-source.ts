import { Project } from "ts-morph";

import discoverSchema from "../../src/discover/schema";
import type { SchemaIR } from "../../src/ir";

/** Run schema discovery over an in-memory `lunora/schema.ts`. */
const discoverSchemaSource = (source: string): SchemaIR => {
    const project = new Project({ skipAddingFilesFromTsConfig: true, useInMemoryFileSystem: true });
    const schemaPath = "/virtual/lunora/schema.ts";

    project.createSourceFile(schemaPath, source);

    return discoverSchema(project, schemaPath);
};

export default discoverSchemaSource;
