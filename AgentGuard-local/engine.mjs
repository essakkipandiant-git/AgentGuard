import { randomUUID } from "node:crypto";
export const id = () => randomUUID();
export function check(value, message = "Invalid request", status = 400) {
  if (!value) throw Object.assign(new Error(message), { status });
}
export function label(v, max = 70) {
  check(
    typeof v === "string" &&
      v.trim() &&
      v.length <= max &&
      !/[\x00-\x1f]/.test(v),
    "Enter a valid value (max " + max + " characters)"
  );
  return v.trim();
}
export const tools = [
  "tickets.read",
  "documents.read",
  "mail.send",
  "payments.create",
  "customers.export",
];
export function policy(p) {
  const rules = {};
  for (const t of tools) {
    const effect = p.rules?.[t];
    check(
      ["allow", "deny", "review"].includes(effect),
      "Every tool needs a rule"
    );
    rules[t] = effect;
  }
  check(
    Number.isSafeInteger(p.limit) && p.limit >= 0 && p.limit <= 10000000,
    "Invalid payment limit"
  );
  return { name: label(p.name), rules, limit: p.limit };
}
export function workspace(name, demo) {
  const base = {
    id: id(),
    name: "Support essentials",
    version: 1,
    limit: 10000,
    rules: Object.fromEntries(
      tools.map((t, i) => [t, ["allow", "allow", "review", "deny", "deny"][i]])
    ),
  };
  const finance = {
    ...base,
    id: id(),
    name: "Finance controls",
    rules: { ...base.rules, "payments.create": "allow" },
  };
  return {
    name,
    demo,
    policies: [base, finance],
    agents: ["Support Assistant", "Finance Copilot", "Research Assistant"].map(
      (name, i) => ({
        name,
        id: id(),
        policy: i === 1 ? finance.id : base.id,
        active: true,
      })
    ),
    requests: [],
    events: [],
    outbox: [],
    ledger: [],
    documents: {
      "handbook.md":
        "Support handbook • Respond to open cases within one working day. Escalate billing questions to Finance.",
      "invoices.md":
        "Demo Vendor • INV-1402 • ₹25,000 outstanding. Next review on Friday.",
    },
    tickets: [
      { id: 102, subject: "Account setup", status: "Open" },
      { id: 103, subject: "Billing address", status: "Open" },
      { id: 104, subject: "Delivery update", status: "Resolved" },
    ],
  };
}
export function log(w, actor, event, detail, request = null) {
  w.events.unshift({
    id: id(),
    time: Date.now(),
    actor,
    event,
    detail,
    request,
  });
}
export function normalize(input) {
  check(input && typeof input === "object");
  const tool = label(input.tool);
  const r = { tool };
  if (tool === "payments.create") {
    check(
      Number.isSafeInteger(input.amount) &&
        input.amount > 0 &&
        input.amount <= 10000000,
      "Enter a positive whole rupee amount up to 10,000,000"
    );
    r.amount = input.amount;
    r.target = label(input.target);
  } else if (tool === "mail.send") {
    r.target = label(input.target, 150).toLowerCase();
    check(
      /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(r.target),
      "Enter a recipient email"
    );
    r.body = label(input.body, 500);
  } else if (tool === "documents.read") r.target = label(input.target);
  return r;
}
export function evaluate(w, a, x) {
  const p = w.policies.find(p => p.id === a?.policy);
  const deny = reason => ({ decision: "blocked", reason, risk: "high" });
  if (!a?.active) return deny("Agent is suspended or unknown");
  if (!p || !tools.includes(x.tool)) return deny("No matching permission");
  const rule = p.rules[x.tool];
  if (!["allow", "review"].includes(rule)) return deny("Denied by " + p.name);
  if (x.tool === "documents.read" && !Object.hasOwn(w.documents, x.target))
    return deny("Document outside the shared library");
  if (x.tool === "mail.send" && !x.target.endsWith("@example.test"))
    return deny("Recipient outside example.test sandbox");
  const limit = x.tool === "payments.create" && x.amount > p.limit;
  if (limit || rule === "review")
    return {
      decision: "pending",
      reason: limit
        ? "Amount exceeds ₹" + p.limit.toLocaleString("en-IN") + " limit"
        : "Human review required by " + p.name,
      risk: limit ? "high" : "medium",
    };
  return {
    decision: "allowed",
    reason: "Permitted by " + p.name,
    risk: ["customers.export", "payments.create", "mail.send"].includes(x.tool)
      ? "medium"
      : "low",
  };
}
function execute(w, r) {
  const x = r.input;
  switch (x.tool) {
    case "tickets.read":
      r.output = w.tickets;
      break;
    case "documents.read":
      r.output = w.documents[x.target];
      break;
    case "customers.export":
      r.output = "customer_id,name\n1,Demo Customer\n2,Example Customer";
      break;
    case "payments.create":
      w.ledger.unshift({ id: r.id, time: Date.now(), ...x });
      r.output = "Posted to sandbox ledger";
      break;
    case "mail.send":
      w.outbox.unshift({ id: r.id, time: Date.now(), ...x });
      r.output = "Delivered to sandbox outbox";
      break;
    default:
      check(false, "Unknown tool");
  }
  r.executed = true;
}
export function submit(w, a, input, actor, key) {
  check(a, "Agent not found", 404);
  const x = normalize(input);
  if (key) {
    label(key, 100);
    const previous = w.requests.find(r => r.agent === a.id && r.key === key);
    if (previous) {
      check(
        JSON.stringify(previous.input) === JSON.stringify(x),
        "Request key already used",
        409
      );
      return previous;
    }
  }
  const p = w.policies.find(p => p.id === a.policy);
  const start = performance.now(),
    verdict = evaluate(w, a, x);
  const r = {
    id: id(),
    time: Date.now(),
    agent: a.id,
    name: a.name,
    input: x,
    actor,
    key,
    policy: p?.name,
    version: p?.version,
    policyId: p?.id,
    executed: false,
    ...verdict,
    ms: performance.now() - start,
  };
  if (r.decision === "allowed") execute(w, r);
  if (r.decision === "pending") r.expires = r.time + 15 * 60000;
  w.requests.unshift(r);
  log(w, actor, r.decision, a.name + " · " + x.tool + " · " + r.reason, r.id);
  return r;
}
export function expire(w, now = Date.now()) {
  let changed = false;
  for (const r of w.requests)
    if (r.decision === "pending" && now >= r.expires) {
      r.decision = "expired";
      log(w, "System", "expired", r.name + " · " + r.input.tool, r.id);
      changed = true;
    }
  return changed;
}
export function review(w, r, actor, approve, note) {
  check(
    r?.decision === "pending" && r.expires > Date.now(),
    "Request is no longer pending",
    409
  );
  check(typeof approve === "boolean");
  check(
    w.demo || actor !== r.actor,
    "Ask a different reviewer to decide this request",
    403
  );
  const a = w.agents.find(a => a.id === r.agent),
    p = w.policies.find(p => p.id === a?.policy);
  r.note = label(note, 250);
  r.reviewer = actor;
  r.reviewed = Date.now();
  if (!approve) r.decision = "rejected";
  else if (
    !p ||
    p.id !== r.policyId ||
    p.version !== r.version ||
    evaluate(w, a, r.input).decision !== "pending"
  ) {
    r.decision = "cancelled";
    r.note = "Authorization changed. Submit a new request.";
  } else {
    execute(w, r);
    r.decision = "approved";
  }
  log(
    w,
    actor,
    r.decision,
    r.name + " · " + r.input.tool + " · " + r.note,
    r.id
  );
  return r;
}
export function seed(w) {
  for (const [i, tool] of [
    [0, 0],
    [2, 1],
    [1, 3],
    [0, 4],
    [0, 2],
    [2, 0],
    [1, 3],
  ]) {
    submit(
      w,
      w.agents[i],
      {
        tool: tools[tool],
        amount: w.ledger.length ? 25000 : 2500,
        target:
          tool === 2
            ? "help@example.test"
            : tool === 1
              ? "handbook.md"
              : "Demo Vendor",
        body: "Your support case is ready for review.",
      },
      "Demo runner"
    );
  }
}
