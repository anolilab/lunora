import { describe, expect, it } from "vitest";

import { createWorkflowContext } from "../src/create-workflow-context";
import { fakeBinding } from "./workflow-doubles";

describe("createWorkflowContext", () => {
    it("resolves declared workflows by their export key off env (a non-Cloudflare host)", async () => {
        expect.assertions(2);

        const binding = fakeBinding();
        const env = { OrderPipelineWorkflow: binding };

        const workflows = createWorkflowContext(env, [{ className: "OrderPipelineWorkflow", exportName: "orderPipeline" }]);

        const created = await workflows.get("orderPipeline").create({ params: { orderId: "o1" } });

        expect(created.id).toBe("inst-1");
        expect(binding.create).toHaveBeenCalledWith({ params: { orderId: "o1" } });
    });

    it("resolves off the invoking context's ctx.exports, where Cloudflare exposes exported workflows", async () => {
        expect.assertions(1);

        const exported = fakeBinding();
        const workflows = createWorkflowContext({}, [{ className: "OrderPipelineWorkflow", exportName: "orderPipeline" }], { OrderPipelineWorkflow: exported });

        await workflows.get("orderPipeline").create({ params: {} });

        expect(exported.create).toHaveBeenCalledTimes(1);
    });

    it("prefers an explicit env binding over a ctx.exports stub under the same class name (celld, Node)", async () => {
        expect.assertions(2);

        const bound = fakeBinding();
        const stub = fakeBinding();
        const workflows = createWorkflowContext({ OrderPipelineWorkflow: bound }, [{ className: "OrderPipelineWorkflow", exportName: "orderPipeline" }], {
            OrderPipelineWorkflow: stub,
        });

        await workflows.get("orderPipeline").create({ params: {} });

        expect(bound.create).toHaveBeenCalledTimes(1);
        expect(stub.create).not.toHaveBeenCalled();
    });

    it("resolves a workflow declared under the export name __proto__", async () => {
        expect.assertions(1);

        const workflows = createWorkflowContext({ ProtoWorkflow: fakeBinding() }, [{ className: "ProtoWorkflow", exportName: "__proto__" }]);

        await expect(workflows.get("__proto__").create()).resolves.toHaveProperty("id", "inst-1");
    });

    it("skips specs whose workflow is missing from exports and env, erroring lazily on use", () => {
        expect.assertions(1);

        const workflows = createWorkflowContext({}, [{ className: "EtlWorkflow", exportName: "etl" }]);

        expect(() => workflows.get("etl")).toThrow(/no workflows are declared/);
    });

    it("ignores env values that are not Workflow bindings", () => {
        expect.assertions(1);

        const env = { EtlWorkflow: { create: 123 } };

        const workflows = createWorkflowContext(env, [{ className: "EtlWorkflow", exportName: "etl" }]);

        expect(() => workflows.get("etl")).toThrow(/no workflows are declared/);
    });
});
