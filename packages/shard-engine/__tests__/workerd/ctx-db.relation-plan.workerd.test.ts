import { aroundEach } from "vitest";

import runRelationPlanScenarios from "../_scenarios/ctx-db.relation-plan";
import { createWorkerdExec, FRESH_DO_TIMEOUT, inFreshDurableObject } from "./_helpers/do-sqlite";

aroundEach(inFreshDurableObject, FRESH_DO_TIMEOUT);
runRelationPlanScenarios(createWorkerdExec);
