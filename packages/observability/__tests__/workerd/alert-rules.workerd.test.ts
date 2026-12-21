import { aroundEach } from "vitest";

import runAlertRulesScenarios from "../_scenarios/alert-rules";
import { createWorkerdExec, FRESH_DO_TIMEOUT, inFreshDurableObject } from "./_helpers/do-sqlite";

aroundEach(inFreshDurableObject, FRESH_DO_TIMEOUT);
runAlertRulesScenarios(createWorkerdExec);
