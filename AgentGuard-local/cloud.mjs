import { randomBytes, createHash } from "node:crypto";
import { existsSync } from "node:fs";
for (const filename of [".env.local", ".env", "../.env.local", "../.env"]) {
  const file = new URL(filename, import.meta.url);
  if (existsSync(file)) process.loadEnvFile(file);
}
import {
  check,
  label,
  policy,
  tools,
  workspace,
  expire,
  submit,
  evaluate,
  review,
  log,
} from "./engine.mjs";
const sha = value => createHash("sha256").update(value).digest("hex");
const secret = () => randomBytes(32).toString("hex");
const sessions = new Map(),
  keys = new Map(),
  locks = new Map();
const env = process.env;
const url = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
const publicKey =
  env.SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_PUBLISHABLE_KEY;
export const configured = Boolean(url && publicKey);
let lastCheck = 0,
  health;
function publicConfig() {
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(url)) return false;
  if (publicKey?.startsWith("sb_publishable_")) return true;
  try {
    const payload = JSON.parse(
      Buffer.from(publicKey.split(".")[1], "base64url")
    );
    return (
      payload.role === "anon" &&
      payload.ref === new URL(url).hostname.split(".")[0]
    );
  } catch {
    return false;
  }
}
export async function cloudHealth() {
  if (!configured)
    return { available: false, message: "Supabase is not configured." };
  if (health && Date.now() - lastCheck < 15000) return health;
  lastCheck = Date.now();
  health = (async () => {
    if (!publicConfig())
      return {
        available: false,
        message: "Check the project URL and publishable key.",
      };
    try {
      const res = await fetch(new URL("/auth/v1/settings", url), {
        headers: { apikey: publicKey },
        redirect: "error",
        signal: AbortSignal.timeout(6500),
      });
      if (!res.ok)
        return {
          available: false,
          message:
            "Supabase Auth returned HTTP " +
            res.status +
            ". Check the project and public key.",
        };
      const settings = await res.json();
      if (typeof settings?.external !== "object" || !settings.external)
        return { available: false, message: "Unexpected Auth response." };
      if (settings.external.email === false)
        return {
          available: false,
          message: "Supabase Auth is reachable but email sign-in is disabled.",
        };
      return {
        available: true,
        message:
          "Supabase Auth is reachable. Sign in to access workspace data.",
      };
    } catch (e) {
      return {
        available: false,
        message:
          e.cause?.code === "ENOTFOUND"
            ? "The configured Supabase project address does not resolve."
            : "Supabase Auth is unreachable. Retry in a moment.",
      };
    }
  })();
  return health;
}
const scope = "supabase:" + sha(url || "").slice(0, 16) + ":";
const cookie = (res, v, ttl) =>
  res.setHeader(
    "Set-Cookie",
    "ag=" +
      v +
      "; HttpOnly; SameSite=Strict; Path=/; Max-Age=" +
      ttl +
      (env.SECURE_COOKIE === "1" ? "; Secure" : "")
  );
const roles = new Map([
  ["owner", "owner"],
  ["admin", "owner"],
  ["security", "reviewer"],
  ["developer", "operator"],
  ["member", "operator"],
  ["viewer", "viewer"],
]);
async function data(query) {
  const { data, error, status } = await query;
  if (error)
    check(
      false,
      error.message || "Supabase request failed",
      status === 401 ? 401 : 400
    );
  return data;
}
export async function cloudLogin(op, b, res) {
  check(configured, "Supabase is not configured", 503);
  check(publicConfig(), "Use a hosted project URL and its public key");
  const { createClient } = await import("@supabase/supabase-js");
  const client = createClient(url, publicKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
  const email = label(b.email, 160),
    password = b.password;
  check(typeof password === "string" && password.length <= 256);
  const signup = op === "register";
  const result = signup
    ? await client.auth.signUp({
        email,
        password,
        options: { data: { company: label(b.name) } },
      })
    : await client.auth.signInWithPassword({ email, password });
  check(
    !result.error,
    result.error?.name === "AuthRetryableFetchError"
      ? "Supabase is unreachable. Check your project status or switch to local sign-in."
      : result.error?.message || "Authentication failed",
    400
  );
  if (!result.data.session) return { confirmation: true };
  const uid = result.data.user.id;
  const membership = await data(
    client
      .from("workspace_members")
      .select("workspace_id,role")
      .eq("user_id", uid)
      .order("created_at")
      .limit(1)
      .maybeSingle()
  );
  check(
    membership,
    "No workspace membership found. Check the Supabase provisioning trigger.",
    403
  );
  const token = "sb_" + secret();
  sessions.set(sha(token), {
    client,
    uid,
    email: result.data.user.email,
    wid: membership.workspace_id,
    expires: Date.now() + 86400000,
  });
  cookie(res, token, 86400);
  return { ok: true };
}
function revoke(s) {
  sessions.delete(s);
  for (const [k, v] of keys) if (v.s === s) keys.delete(k);
}
setInterval(() => {
  for (const [s, v] of sessions) if (v.expires < Date.now()) revoke(s);
}, 300000).unref();
export function cloudIdentity(req) {
  const bearer = req.headers.authorization;
  const session = req.headers.cookie?.match(
    /(?:^|; *)ag=(sb_[a-f0-9]{64})/
  )?.[1];
  if (bearer) {
    const m = bearer.match(/^Bearer (ag_sup_[a-f0-9]{64})$/);
    if (!m) return;
    const key = keys.get(sha(m[1]));
    check(key, "Cloud key revoked or expired", 401);
    return key;
  }
  if (session) return { s: sha(session) };
}
export function mapPolicy(p) {
  let rules = Object.fromEntries(tools.map(t => [t, "deny"])),
    limit = 0;
  const editable = p.rules?.gateway === 1;
  if (p.status === "active" && editable) {
    const validated = policy({ name: p.name, ...p.rules });
    rules = validated.rules;
    limit = validated.limit;
  } else if (p.status === "active" && Array.isArray(p.rules?.items)) {
    // Legacy conditions and resources cannot safely be translated into unconditional grants.
    const rows = p.rules.items;
    if (
      rows.every(
        r =>
          tools.includes(r.action) &&
          !r.resource &&
          !Object.keys(r.conditions || {}).length
      )
    ) {
      for (const t of tools) {
        const matches = rows.filter(r => r.action === t);
        if (matches.length && matches.every(r => r.effect === "allow"))
          rules[t] = matches.some(r => r.approval_required)
            ? "review"
            : "allow";
      }
    }
  }
  return {
    id: p.id,
    name: p.name,
    version: p.version,
    rules,
    limit,
    editable,
    disabled: p.status !== "active",
  };
}
export function mapAgents(agents, links) {
  return agents.map(a => {
    const ids = links.filter(l => l.agent_id === a.id).map(l => l.policy_id);
    return {
      id: a.id,
      name: a.name,
      active: a.status === "active",
      policy: ids.length === 1 ? ids[0] : null,
      multiple: ids.length > 1,
    };
  });
}
async function snapshot(c, wid, uid) {
  const inSpace = (t, fields) =>
    data(c.from(t).select(fields).eq("workspace_id", wid));
  const approvalQuery = () =>
    c
      .from("approval_requests")
      .select(
        "id,agent_id,action,resource,reason,risk_level,status,requested_at,expires_at,requested_by,reviewed_by,decision_reason,policy_id"
      )
      .eq("workspace_id", wid)
      .order("requested_at", { ascending: false });
  const [ws, people, agents, policies, links, recent, pending] =
    await Promise.all([
      data(c.from("workspaces").select("name").eq("id", wid).single()),
      inSpace("workspace_members", "role,user_id"),
      inSpace("agents", "id,name,status"),
      inSpace("policies", "id,name,rules,status,version"),
      inSpace("agent_policies", "agent_id,policy_id"),
      data(approvalQuery().limit(100)),
      data(approvalQuery().eq("status", "pending").limit(1000)),
    ]);
  const approvals = [
    ...new Map([...pending, ...recent].map(item => [item.id, item])).values(),
  ];
  const role = roles.get(people.find(m => m.user_id === uid)?.role);
  check(role, "Workspace access unavailable", 403);
  check(
    [people, agents, policies, links, pending].every(
      list => list.length < 1000
    ),
    "Workspace exceeds gateway loading limit",
    413
  );
  return {
    role,
    name: ws.name,
    people,
    agents: mapAgents(agents, links),
    policies: policies.map(mapPolicy),
    approvals,
  };
}
export async function cloudAction(
  { s, agent, credential },
  res,
  op,
  b,
  db,
  model
) {
  const session = sessions.get(s);
  check(
    session && session.expires > Date.now(),
    "Cloud session expired. Sign in again.",
    401
  );
  const { wid, client: c, email, uid } = session;
  if (agent) check(["execute", "result"].includes(op), "Agent scope only", 403);
  if (op === "logout") {
    revoke(s);
    cookie(res, "", 0);
    await c.auth.signOut({ scope: "local" });
    return { ok: true };
  }
  const previous = locks.get(wid) || Promise.resolve();
  let release;
  const next = new Promise(resolve => (release = resolve));
  locks.set(wid, next);
  await previous;
  try {
    const { data: verified, error } = await c.auth.getUser();
    check(!error && verified.user?.id === uid, "Cloud session invalid", 401);
    const snap = await snapshot(c, wid, uid);
    const { role } = snap,
      admin = role === "owner";
    if (agent)
      check(
        admin && keys.get(credential)?.s === s,
        "Agent key no longer valid",
        403
      );
    const key = scope + wid;
    const row = db.prepare("SELECT data FROM spaces WHERE id=?").get(key);
    const w = row ? JSON.parse(row.data) : workspace(snap.name, false);
    Object.assign(w, {
      name: snap.name,
      agents: snap.agents,
      policies: snap.policies,
    });
    const remote = snap.approvals.filter(
      x => !w.requests.some(r => r.remoteId === x.id)
    );
    for (const request of w.requests.filter(
      r => r.decision === "pending" && r.remoteId
    )) {
      const latest = snap.approvals.find(x => x.id === request.remoteId);
      if (latest && latest.status !== "pending") {
        request.decision =
          latest.status === "denied" ? "rejected" : latest.status;
        request.reviewer = latest.reviewed_by;
        request.note = latest.decision_reason;
        log(
          w,
          "Supabase",
          request.decision,
          "Reviewed externally · no local execution",
          request.id
        );
      }
    }
    const save = () =>
      db
        .prepare(
          "INSERT INTO spaces VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data"
        )
        .run(key, JSON.stringify(w));
    if (expire(w) || JSON.stringify(w) !== row?.data) save();
    const a = w.agents.find(a => a.id === (agent || b.agent)),
      r = w.requests.find(r => r.id === b.id);
    const rpc = (name, params) => data(c.rpc(name, params));
    const confirmReview = async (id, status, reason) => {
      const receipt = await rpc("review_approval", {
        p_approval_id: id,
        p_status: status,
        p_reason: reason,
      });
      check(
        receipt?.id === id &&
          receipt.status === status &&
          receipt.workspace_id === wid &&
          receipt.reviewed_by === uid,
        "Could not confirm the review. Refresh the queue.",
        409
      );
    };
    const actor = agent ? "agent:" + agent : email;
    if (op === "state")
      return {
        ...w,
        cloud: true,
        uid,
        remote,
        role,
        email,
        model,
        revision: sha(JSON.stringify(snap)),
        keys: [...keys.values()].filter(v => v.s === s).map(v => v.agent),
        members: snap.people.map(m => ({
          email: m.user_id === uid ? email : m.user_id,
          role: m.role,
        })),
      };
    if (op === "result") {
      check(r && (!agent || agent === r.agent), "Not found", 404);
      return r;
    }
    if (op === "preview") return evaluate(w, a, normalizeCloud(b.input));
    if (op === "review-cloud") {
      const item = remote.find(x => x.id === b.id);
      check(
        ["owner", "reviewer"].includes(role) &&
          item?.status === "pending" &&
          item.requested_by !== uid,
        "Not eligible to review this request",
        403
      );
      check(["approved", "denied"].includes(b.decision), "Choose an outcome");
      await confirmReview(item.id, b.decision, label(b.note, 250));
      log(w, email, b.decision, "Supabase approval · " + item.action);
      save();
      return { ok: true };
    }
    if (op === "review") {
      check(
        ["owner", "reviewer"].includes(role),
        "Reviewer access required",
        403
      );
      check(
        r?.remoteId && r.requester !== uid,
        "A different reviewer is required",
        403
      );
      // Execute only on a private copy until the remote single-use transition succeeds.
      review(w, r, actor, b.approve, b.note);
      await confirmReview(
        r.remoteId,
        r.decision === "approved" ? "approved" : "denied",
        r.note
      );
      save();
      return r;
    }
    if (op === "execute") {
      check(admin || role === "operator", "Operator access required", 403);
      const result = submit(w, a, b.input, actor, b.key);
      if (result.decision === "pending" && !result.remoteId) {
        const req = await rpc("create_approval_request", {
          p_agent_id: a.id,
          p_action: result.input.tool,
          p_resource: result.input.target || null,
          p_policy_id: result.policyId,
          p_risk_level: result.risk,
          p_reason: result.reason,
          p_expires_at: new Date(result.expires).toISOString(),
          p_metadata: { gateway_id: result.id, input: result.input },
        });
        check(
          req?.id &&
            req.workspace_id === wid &&
            req.agent_id === a.id &&
            req.requested_by === uid &&
            req.status === "pending" &&
            req.metadata?.gateway_id === result.id,
          "Supabase did not confirm the pending request",
          409
        );
        result.remoteId = req.id;
        result.requester = uid;
      }
      save();
      return result;
    }
    check(admin, "Owner access required", 403);
    let out = { ok: true };
    switch (op) {
      case "key": {
        check(a, "Select an agent");
        for (const [k, v] of keys) if (v.agent === a.id) keys.delete(k);
        if (!b.revoke) {
          const raw = "ag_sup_" + secret(),
            credential = sha(raw);
          keys.set(credential, { s, agent: a.id, credential });
          out = { key: raw };
        }
        break;
      }
      case "policy": {
        const p = policy(b),
          rules = { gateway: 1, rules: p.rules, limit: p.limit };
        if (b.id) {
          check(
            w.policies.find(p => p.id === b.id)?.editable,
            "Legacy policies are read only"
          );
          await data(
            c
              .from("policies")
              .update({ name: p.name, rules, version: b.version + 1 })
              .eq("workspace_id", wid)
              .eq("id", b.id)
              .eq("version", b.version)
              .select("id")
              .single()
          );
        } else
          await rpc("create_policy_with_rules", {
            p_name: p.name,
            p_description: "AgentGuard gateway",
            p_policy_type: "tool",
            p_status: "active",
            p_rules: rules,
          });
        break;
      }
      case "delete":
        check(
          w.policies.find(p => p.id === b.id)?.editable,
          "Legacy policies are read only"
        );
        await rpc("delete_policy_safely", { p_policy_id: b.id });
        break;
      case "toggle":
        check(a, "Select an agent");
        await data(
          c
            .from("agents")
            .update({ status: a.active ? "paused" : "active" })
            .eq("workspace_id", wid)
            .eq("id", a.id)
            .select("id")
            .single()
        );
        break;
      case "agent": {
        const name = label(b.name);
        check(
          w.policies.some(p => p.id === b.policy && !p.disabled),
          "Choose an active policy"
        );
        check(
          !b.agent || (a && !a.multiple),
          "Multiple assignments must be resolved in Supabase"
        );
        const record = a
          ? await data(
              c
                .from("agents")
                .update({ name })
                .eq("workspace_id", wid)
                .eq("id", a.id)
                .select("id")
                .single()
            )
          : await rpc("create_agent_with_slug", {
              p_workspace_id: wid,
              p_created_by: uid,
              p_name: name,
              p_agent_type: "Custom",
              p_provider: "Custom",
              p_environment: "Development",
            });
        if (a?.policy !== b.policy) {
          if (a?.policy)
            await data(
              c
                .from("agent_policies")
                .delete()
                .eq("agent_id", a.id)
                .eq("policy_id", a.policy)
                .eq("workspace_id", wid)
            );
          await rpc("assign_policy_to_agent", {
            p_agent_id: record.id,
            p_policy_id: b.policy,
          });
        }
        break;
      }
      default:
        check(false, "Unsupported cloud operation", 400);
    }
    log(w, email, op, b.name || a?.name || b.id);
    save();
    return out;
  } finally {
    release();
    if (locks.get(wid) === next) locks.delete(wid);
  }
}
import { normalize as normalizeCloud } from "./engine.mjs";
