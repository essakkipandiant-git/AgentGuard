import { randomUUID } from "node:crypto";
export class AgentGuard {
  constructor({
    base = process.env.AGENTGUARD_URL || "http://127.0.0.1:4781",
    key = process.env.AGENTGUARD_KEY,
  } = {}) {
    if (!key) throw Error("Provide AGENTGUARD_KEY");
    this.base = base;
    this.key = key;
  }
  async request(endpoint, body) {
    const r = await fetch(new URL("/api/" + endpoint, this.base), {
      method: "POST",
      redirect: "error",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + this.key,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    });
    const result = await r.json();
    if (!r.ok) throw Error(result.error);
    return result;
  }
  execute(input, key = randomUUID()) {
    return this.request("execute", { input, key });
  }
  result(id) {
    return this.request("result", { id });
  }
}
