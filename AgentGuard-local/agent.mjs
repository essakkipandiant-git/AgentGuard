import { AgentGuard } from "./sdk.mjs";
import { propose } from "./web/planner.js";
import { modelName, plan, summarize } from "./model.mjs";
const guard = new AgentGuard();
const [mode, ...args] = process.argv.slice(2);
if (mode === "result") console.log(await guard.result(args[0]));
else {
  const prompt = [mode, ...args].join(" ") || "Show support tickets";
  const proposal = modelName() ? await plan(prompt) : propose(prompt);
  console.log("Proposed sandbox action:", proposal);
  const result = await guard.execute(proposal);
  console.log(result);
  if (
    modelName() &&
    result.executed &&
    ["tickets.read", "documents.read"].includes(result.input.tool)
  )
    console.log(await summarize(result));
}
