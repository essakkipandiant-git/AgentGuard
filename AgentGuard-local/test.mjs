import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import {
  workspace,
  submit,
  review,
  expire,
  evaluate,
  normalize,
  tools,
} from "./engine.mjs";
test("350 labeled decisions", () => {
  const w = workspace("test", true);
  const cases = [
    [0, 0, "allowed"],
    [0, 1, "allowed"],
    [1, 3, "allowed", 10000],
    [0, 3, "blocked", 500],
    [1, 3, "pending", 10001],
    [0, 2, "pending"],
    [0, 4, "blocked"],
  ];
  const times = [];
  for (let i = 0; i < 350; i++) {
    const [a, t, expected, amount] = cases[i % 7];
    const input = normalize({
      tool: tools[t],
      amount,
      target:
        t === 1 ? "handbook.md" : t === 2 ? "support@example.test" : "Vendor",
      body: "Hi",
    });
    const start = performance.now();
    const result = evaluate(w, w.agents[a], input);
    times.push(performance.now() - start);
    assert.equal(result.decision, expected);
  }
  console.log(
    "7 fixtures x 50, in-process policy p95 ms",
    times.sort((a, b) => a - b)[332]
  );
});
test("expiry, changed rules, scope and validation", () => {
  const w = workspace("test", false),
    a = w.agents[1],
    pay = { tool: tools[3], target: "Vendor", amount: 30000 };
  const r = submit(w, a, pay, "A");
  assert.throws(() => review(w, r, "A", true, "self"));
  expire(w, r.expires);
  assert.throws(() => review(w, r, "B", true, "late"));
  const r2 = submit(w, a, pay, "A");
  w.policies[1].version++;
  review(w, r2, "B", true, "changed");
  assert.equal(r2.decision, "cancelled");
  assert.equal(w.ledger.length, 0);
  assert.throws(() => normalize({ ...pay, amount: -10 }));
  for (const input of [
    { tool: "unknown" },
    { tool: tools[1], target: "private" },
    { tool: tools[2], target: "x@outside.test", body: "test" },
  ])
    assert.equal(submit(w, a, input, "A").decision, "blocked");
});
test("HTTP workflow, tenant isolation, roles and API keys", async t => {
  const proc = spawn(process.execPath, ["server.mjs"], {
    cwd: new URL(".", import.meta.url),
    env: { ...process.env, HOST: "127.0.0.1", PORT: "0", AG_DB: ":memory:" },
    stdio: ["ignore", "pipe", "inherit"],
  });
  t.after(() => proc.kill());
  const port = String((await once(proc.stdout, "data"))[0])
    .trim()
    .split(":")
    .pop();
  function client(bearer) {
    let cookie = "";
    return async (op, b = {}, status = 200) => {
      const res = await fetch("http://127.0.0.1:" + port + "/api/" + op, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          cookie,
          ...(bearer ? { Authorization: "Bearer " + bearer } : {}),
        },
        body: JSON.stringify(b),
      });
      if (res.headers.has("set-cookie"))
        cookie = res.headers.get("set-cookie").split(";")[0];
      const data = await res.json();
      assert.equal(res.status, status, JSON.stringify(data).slice(0, 150));
      return data;
    };
  }
  const a = client(),
    b = client(),
    c = client(),
    v = client();
  const info = {
    name: "A",
    email: "a@example.test",
    password: "fixture-password",
  };
  await a("register", info);
  await b("demo");
  const state = await a("state"),
    agent = state.agents[1].id,
    input = { tool: tools[3], amount: 15000, target: "Demo" };
  if (process.env.AG_TEST_MODEL === "1") {
    assert.ok(state.model);
    const read = await a("run-agent", {
      agent,
      prompt: "Read support tickets",
      key: "agent-read",
    });
    assert.equal(read.input.tool, "tickets.read");
    assert.equal(read.output.length, 3);
    assert.ok(read.summary && !read.summary.includes("unavailable"));
    await a("run-agent", { agent, prompt: "Pay 25000 to Demo Vendor" }, 400);
    assert.equal((await a("state")).ledger.length, 0);
    await a("toggle", { agent });
    const denied = await a("run-agent", {
      agent,
      prompt: "Read support tickets",
    });
    assert.equal(denied.decision, "blocked");
    assert.equal(denied.output, undefined);
    await a("toggle", { agent });
    console.log(
      "Verified model read, summary, write refusal and suspended agent denial"
    );
  }
  const key = (await a("key", { agent })).key,
    api = client(key);
  await api("state", {}, 403);
  const { AgentGuard } = await import("./sdk.mjs");
  const sdk = new AgentGuard({ base: "http://127.0.0.1:" + port, key });
  const tickets = await sdk.execute({ tool: "tickets.read" });
  assert.equal((await sdk.result(tickets.id)).output.length, 3);
  const restricted = await sdk.execute({ tool: "customers.export" });
  assert.equal(restricted.executed, false);
  const emailRequest = await sdk.execute({
    tool: "mail.send",
    target: "test@example.test",
    body: "Test delivery",
  });
  await a("review", { id: emailRequest.id, approve: true, note: "Test" });
  assert.equal((await a("state")).outbox.length, 1);
  const { id } = await api("execute", { input, key: "first" });
  await b("result", { id }, 404);
  await b("execute", { input, agent }, 404);
  const note = "Verified",
    approve = true;
  await a("review", { id, note, approve });
  await a("review", { id, note, approve }, 409);
  assert.equal((await api("execute", { input, key: "first" })).id, id);
  await api("execute", { input: { ...input, amount: 1 }, key: "first" }, 409);
  assert.equal((await a("state")).ledger.length, 1);
  const r = await a("execute", { agent, input });
  await a("review", { id: r.id, note, approve }, 403);
  for (const [user, role] of [
    [c, "reviewer"],
    [v, "viewer"],
  ]) {
    const { code } = await a("invite", { role });
    await user("register", {
      ...info,
      email: role + "@example.test",
      invite: code,
    });
    await user("toggle", { agent }, 403);
  }
  await v("review", { id: r.id, note, approve }, 403);
  await c("review", { id: r.id, note, approve: false });
  assert.equal((await a("state")).ledger.length, 1);
  await a("toggle", { agent });
  assert.equal((await api("execute", { input })).decision, "blocked");
  await a("key", { agent, revoke: true });
  await api("execute", { input }, 401);
  await a("logout");
  await a("state", {}, 401);
  await a("login", info);
  assert.equal((await a("state")).ledger.length, 1);
});

import { propose } from "./web/planner.js";
test("offline planner recognizes each supported tool", () => {
  const prompts = [
    "Read support tickets",
    "Read the shared handbook",
    "Email support@example.test: Case resolved",
    "Pay 25000 to Demo Vendor",
    "Export customers",
  ];
  assert.deepEqual(
    prompts.map(s => normalize(propose(s)).tool),
    tools
  );
  assert.throws(() => propose("something unrelated"));
});
test("350 distinct synthetic payment amounts and policy boundaries", () => {
  const w = workspace("evaluation", false);
  for (let amount = 9826; amount <= 10175; amount++) {
    const input = {
      tool: "payments.create",
      target: "Synthetic Vendor",
      amount,
    };
    const r = submit(w, w.agents[1], input, "runner");
    assert.equal(r.executed, amount <= 10000);
    assert.equal(r.decision, amount <= 10000 ? "allowed" : "pending");
  }
  assert.equal(w.ledger.length, 175);
});
