import { aroundEach } from "vitest";

import runAlertsScenarios from "../_scenarios/alerts";
import { createWorkerdExec, FRESH_DO_TIMEOUT, inFreshDurableObject } from "./_helpers/do-sqlite";

aroundEach(inFreshDurableObject, FRESH_DO_TIMEOUT);
runAlertsScenarios(createWorkerdExec);
