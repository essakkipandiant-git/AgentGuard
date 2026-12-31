import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { workspace } from "./engine.mjs";
process.env.SUPABASE_URL = "https://fixture.supabase.co";
process.env.SUPABASE_PUBLISHABLE_KEY = "sb_publishable_fixture";
const { mapPolicy, mapAgents, cloudLogin, cloudIdentity, cloudAction } =
  await import("./cloud.mjs");
test("Unsupported and conflicting grants never authorize a tool", () => {
  const p = {
    status: "active",
    rules: {
      items: [
        {
          action: "tickets.read",
          effect: "allow",
          conditions: { group: "admin" },
        },
      ],
    },
  };
  assert.equal(mapPolicy(p).rules["tickets.read"], "deny");
  p.rules.items = [
    { action: "tickets.read", effect: "allow" },
    { action: "tickets.read", effect: "deny" },
  ];
  assert.equal(mapPolicy(p).rules["tickets.read"], "deny");
  assert.equal(
    mapAgents(
      [{ id: "a" }],
      [
        { agent_id: "a", policy_id: "1" },
        { agent_id: "a", policy_id: "2" },
      ]
    )[0].policy,
    null
  );
});
test("Supabase client with mocked Auth and PostgREST connects, rechecks membership and routes approvals", async t => {
  const db = new DatabaseSync(":memory:");
  db.exec("CREATE TABLE spaces(id TEXT PRIMARY KEY,data TEXT)");
  t.after(() => db.close());
  const user = { email: "demo@example.test", id: "u1" };
  const policy = workspace("sample", false).policies[1];
  const requests = [];
  let reviewMode = "failed";
  const fixtures = {
    workspaces: { name: "Fixture" },
    workspace_members: [{ user_id: "u1", workspace_id: "w1", role: "owner" }],
    agents: [{ id: "a1", status: "active", name: "Agent" }],
    policies: [
      {
        id: "p1",
        version: 1,
        name: "Finance",
        rules: { gateway: 1, rules: policy.rules, limit: 10000 },
        status: "active",
      },
    ],
    agent_policies: [{ agent_id: "a1", policy_id: "p1" }],
    approval_requests: [],
  };
  t.mock.method(globalThis, "fetch", async (input, init) => {
    const url = new URL(input.url || input);
    assert.equal(url.host, "fixture.supabase.co");
    const route = url.pathname.split("/").pop();
    requests.push(route);
    if (route === "token")
      return Response.json({
        access_token: "sample-token",
        refresh_token: "fixture-refresh",
        expires_in: 3600,
        token_type: "bearer",
        user,
      });
    if (route === "user") return Response.json(user);
    if (route === "create_approval_request") {
      const params = JSON.parse(init.body);
      const row = {
        id: "r1",
        status: "pending",
        workspace_id: "w1",
        agent_id: "a1",
        requested_by: user.id,
        metadata: params.p_metadata,
      };
      fixtures.approval_requests.push(row);
      return Response.json(row);
    }
    if (route === "review_approval") {
      if (reviewMode === "failed")
        return Response.json({ message: "review failed" }, { status: 409 });
      return Response.json({
        id: reviewMode === "wrong" ? "other" : "r1",
        status: "approved",
        reviewed_by: user.id,
        workspace_id: "w1",
      });
    }
    assert.ok(Object.hasOwn(fixtures, route), route);
    return Response.json(fixtures[route]);
  });
  let cookie;
  const res = { setHeader: (_, v) => (cookie = v.split(";")[0]) };
  await cloudLogin(
    "login",
    { email: user.email, password: "synthetic-test" },
    res
  );
  const session = cloudIdentity({ headers: { cookie } });
  const call = (op, b = {}) => cloudAction(session, res, op, b, db, null);
  assert.equal((await call("state")).role, "owner");
  const request = await call("execute", {
    agent: "a1",
    input: { tool: "payments.create", amount: 15000, target: "Vendor" },
  });
  assert.equal(request.remoteId, "r1");
  assert.ok(requests.includes("create_approval_request"));
  await assert.rejects(
    call("review", { id: request.id, approve: true, note: "Self" })
  );
  user.id = "u2";
  user.email = "reviewer@example.test";
  fixtures.workspace_members = [
    { user_id: user.id, workspace_id: "w1", role: "security" },
  ];
  await cloudLogin(
    "login",
    { email: user.email, password: "synthetic-test" },
    res
  );
  const reviewer = cloudIdentity({ headers: { cookie } });
  const decide = () =>
    cloudAction(
      reviewer,
      res,
      "review",
      { id: request.id, approve: true, note: "Verified" },
      db,
      null
    );
  const current = () => cloudAction(reviewer, res, "state", {}, db, null);
  await assert.rejects(decide(), /review failed/);
  reviewMode = "wrong";
  await assert.rejects(decide(), /confirm the review/);
  assert.equal((await current()).ledger.length, 0);
  reviewMode = "success";
  assert.equal((await decide()).decision, "approved");
  await assert.rejects(decide(), /no longer pending/);
  assert.equal((await current()).ledger.length, 1);
  user.id = "u1";
  user.email = "demo@example.test";
  fixtures.workspace_members = [
    { user_id: user.id, workspace_id: "w1", role: "owner" },
  ];
  fixtures.agents[0].status = "paused";
  assert.equal(
    (await call("execute", { agent: "a1", input: { tool: "tickets.read" } }))
      .decision,
    "blocked"
  );
  fixtures.workspace_members = [];
  await assert.rejects(call("state"));
});
