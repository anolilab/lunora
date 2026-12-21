import { aroundEach } from "vitest";

import runAlertIssueScenarios from "../_scenarios/alert-issues";
import { createWorkerdExec, FRESH_DO_TIMEOUT, inFreshDurableObject } from "./_helpers/do-sqlite";

aroundEach(inFreshDurableObject, FRESH_DO_TIMEOUT);
runAlertIssueScenarios(createWorkerdExec);
