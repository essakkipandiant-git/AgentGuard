import { createServer } from "node:http";
import {
  configured,
  cloudLogin,
  cloudAction,
  cloudIdentity,
  cloudHealth,
} from "./cloud.mjs";
import { modelName, plan, summarize } from "./model.mjs";
import { DatabaseSync } from "node:sqlite";
import { randomBytes, createHash, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { readFileSync, existsSync } from "node:fs";
import {
  check,
  label,
  workspace,
  log,
  normalize,
  policy,
  submit,
  review,
  expire,
  seed,
  id,
  tools,
  evaluate,
} from "./engine.mjs";
const env = process.env,
  db = new DatabaseSync(env.AG_DB || new URL("guard.sqlite", import.meta.url));
db.exec(`PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS spaces(id TEXT PRIMARY KEY,data TEXT);
CREATE TABLE IF NOT EXISTS users(email TEXT PRIMARY KEY,password TEXT,wid TEXT,role TEXT);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,email TEXT,expires INTEGER);
CREATE TABLE IF NOT EXISTS keys(token TEXT PRIMARY KEY,wid TEXT,agent TEXT UNIQUE);
CREATE TABLE IF NOT EXISTS invites(token TEXT PRIMARY KEY,wid TEXT,role TEXT,expires INTEGER);`);
const run = (sql, ...args) => db.prepare(sql).run(...args),
  one = (sql, ...args) => db.prepare(sql).get(...args);
const token = () => randomBytes(32).toString("hex"),
  hash = s => createHash("sha256").update(s).digest("hex");
const pack = JSON.stringify,
  day = 86400000;
function atomic(fn) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
const attempts = new Map();
function limit(ip, max) {
  const now = Date.now(),
    old = (attempts.get(ip) || []).filter(t => now - t < 60000);
  check(old.length < max, "Too many requests. Try again in one minute.", 429);
  attempts.set(ip, [...old, now]);
}
function clean() {
  run("DELETE FROM sessions WHERE expires<=?", Date.now());
  run("DELETE FROM invites WHERE expires<=?", Date.now());
  for (const { wid, email } of db
    .prepare(
      "SELECT * FROM users WHERE password='' AND email NOT IN (SELECT email FROM sessions)"
    )
    .all()) {
    run("DELETE FROM users WHERE email=?", email);
    run("DELETE FROM spaces WHERE id=?", wid);
    run("DELETE FROM keys WHERE wid=?", wid);
  }
}
setInterval(() => {
  clean();
  attempts.clear();
}, 3600000).unref();
async function auth(path, b, res) {
  const demo = path === "demo",
    email = demo ? id() + "@guest.invalid" : label(b.email, 160).toLowerCase();
  check(
    /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) &&
      (demo || !email.endsWith("@guest.invalid")),
    "Enter a valid email"
  );
  let password = "";
  if (!demo) {
    check(
      typeof b.password === "string" &&
        b.password.length >= 10 &&
        b.password.length <= 256,
      "Use 10–256 password characters"
    );
    const stored = one(
      "SELECT password FROM users WHERE email=?",
      email
    )?.password;
    const salt = path === "login" && stored ? stored.split(".")[0] : token();
    password =
      salt +
      "." +
      (await promisify(scrypt)(b.password, salt, 64)).toString("hex");
    if (path === "login")
      check(
        stored && timingSafeEqual(Buffer.from(password), Buffer.from(stored)),
        "Invalid login",
        401
      );
  }
  return atomic(() => {
    clean();
    if (path !== "login") {
      check(
        !one("SELECT email FROM users WHERE email=?", email),
        "Account already registered",
        409
      );
      let wid = id(),
        role = "owner";
      if (!demo && b.invite) {
        const invite = one(
          "SELECT * FROM invites WHERE token=?",
          hash(label(b.invite))
        );
        check(invite, "Invalid or expired invitation");
        wid = invite.wid;
        role = invite.role;
        run("DELETE FROM invites WHERE token=?", invite.token);
      } else {
        const w = workspace(demo ? "Demo workspace" : label(b.name), demo);
        if (demo) seed(w);
        run("INSERT INTO spaces VALUES (?,?)", wid, pack(w));
      }
      run("INSERT INTO users VALUES (?,?,?,?)", email, password, wid, role);
    }
    const s = token(),
      ttl = demo ? 7200 : 86400;
    run(
      "INSERT INTO sessions VALUES (?,?,?)",
      hash(s),
      email,
      Date.now() + ttl * 1000
    );
    res.setHeader(
      "Set-Cookie",
      "ag=" +
        s +
        "; HttpOnly; SameSite=Strict; Path=/; Max-Age=" +
        ttl +
        (env.SECURE_COOKIE === "1" ? "; Secure" : "")
    );
    return { ok: true };
  });
}
function user(req) {
  const bearer = req.headers.authorization?.match(/^Bearer (ag_[a-f0-9]{64})$/);
  const s = hash(
    req.headers.cookie?.match(/(?:^|; *)ag=([a-f0-9]{64})/)?.[1] || ""
  );
  const u = bearer
    ? one("SELECT * FROM keys WHERE token=?", hash(bearer[1]))
    : one(
        "SELECT users.* FROM sessions JOIN users USING(email) WHERE token=? AND expires>?",
        s,
        Date.now()
      );
  check(u, "Please sign in again", 401);
  if (bearer)
    check(
      one(
        "SELECT 1 FROM users LEFT JOIN sessions USING(email) WHERE wid=? AND (password<>? OR expires>?)",
        u.wid,
        "",
        Date.now()
      ),
      "Expired workspace",
      401
    );
  return { ...u, s };
}
function action(req, res, path, b) {
  const { wid, email, role, agent, s } = user(req);
  const w = JSON.parse(one("SELECT data FROM spaces WHERE id=?", wid).data);
  const save = () => run("UPDATE spaces SET data=? WHERE id=?", pack(w), wid);
  if (expire(w)) save();
  const actor = email || "agent:" + agent;
  if (agent)
    check(["execute", "result"].includes(path), "Agent scope only", 403);
  const admin = role === "owner",
    canReview = admin || role === "reviewer";
  const a = w.agents.find(a => a.id === (agent || b.agent));
  const r = w.requests.find(r => r.id === b.id);
  let result = { ok: true };
  switch (path) {
    case "state":
      return {
        ...w,
        email,
        role,
        model: modelName(),
        keys: db
          .prepare("SELECT agent FROM keys WHERE wid=?")
          .all(wid)
          .map(k => k.agent),
        members: db
          .prepare("SELECT email,role FROM users WHERE wid=?")
          .all(wid),
      };
    case "logout":
      run("DELETE FROM sessions WHERE token=?", s);
      res.setHeader(
        "Set-Cookie",
        "ag=; Max-Age=0; Path=/; HttpOnly; SameSite=Strict"
      );
      return result;
    case "result":
      check(r && (!agent || agent === r.agent), "Not found", 404);
      return r;
    case "execute":
      check(
        agent || admin || role === "operator",
        "Operator access required",
        403
      );
      result = submit(w, a, b.input, actor, b.key);
      break;
    case "preview":
      return evaluate(w, a, normalize(b.input));
    case "review":
      check(canReview, "Reviewer access required", 403);
      result = review(w, r, actor, b.approve, b.note);
      break;
    default: {
      check(admin, "Owner access required", 403);
      switch (path) {
        case "invite": {
          check(
            !w.demo && ["reviewer", "operator", "viewer"].includes(b.role),
            "Select a role in a registered workspace"
          );
          const code = token();
          run(
            "INSERT INTO invites VALUES (?,?,?,?)",
            hash(code),
            wid,
            b.role,
            Date.now() + day
          );
          result = { code };
          log(w, actor, "invited", b.role);
          break;
        }
        case "remove": {
          check(
            !w.demo &&
              b.email !== email &&
              one(
                "SELECT email FROM users WHERE email=? AND wid=?",
                b.email,
                wid
              ),
            "Unknown member"
          );
          const own = id();
          run(
            "INSERT INTO spaces VALUES (?,?)",
            own,
            pack(workspace("Personal workspace", false))
          );
          run(
            "UPDATE users SET wid=?,role='owner' WHERE email=?",
            own,
            b.email
          );
          run("DELETE FROM sessions WHERE email=?", b.email);
          log(w, actor, "removed", b.email);
          break;
        }
        case "key": {
          check(a, "Select an agent");
          run("DELETE FROM keys WHERE agent=?", a.id);
          if (!b.revoke) {
            const key = "ag_" + token();
            run("INSERT INTO keys VALUES (?,?,?)", hash(key), wid, a.id);
            result = { key };
          }
          log(w, actor, b.revoke ? "revoked key" : "issued key", a.name);
          break;
        }
        case "agent": {
          check(
            w.policies.some(p => p.id === b.policy),
            "Select a policy"
          );
          check(!b.agent || a, "Unknown agent");
          const name = label(b.name);
          check(
            !w.agents.some(
              item =>
                item !== a && item.name.toLowerCase() === name.toLowerCase()
            ),
            "Choose a unique name"
          );
          const item = a || { id: id(), active: true };
          if (a && a.policy !== b.policy) cancel(w, a, actor);
          Object.assign(item, { name, policy: b.policy });
          if (!a) w.agents.push(item);
          log(w, actor, a ? "updated agent" : "registered agent", name);
          break;
        }
        case "toggle":
          check(a, "Select an agent");
          a.active = !a.active;
          if (!a.active) cancel(w, a, actor);
          log(w, actor, a.active ? "resumed" : "suspended", a.name);
          break;
        case "policy": {
          const p = w.policies.find(p => p.id === b.id),
            data = policy(b);
          check(!b.id || p, "Unknown policy");
          check(
            !w.policies.some(
              item =>
                item !== p &&
                item.name.toLowerCase() === data.name.toLowerCase()
            ),
            "Choose a unique policy name"
          );
          if (p) {
            check(
              p.version === b.version,
              "Policy changed. Refresh and retry.",
              409
            );
            Object.assign(p, data, { version: p.version + 1 });
            for (const a of w.agents.filter(a => a.policy === p.id))
              cancel(w, a, actor);
          } else w.policies.push({ ...data, id: id(), version: 1 });
          log(
            w,
            actor,
            "published policy",
            data.name + " v" + (p?.version || 1)
          );
          break;
        }
        case "delete":
          check(
            w.policies.some(p => p.id === b.id) &&
              !w.agents.some(a => a.policy === b.id),
            "Reassign agents before deleting"
          );
          w.policies = w.policies.filter(p => p.id !== b.id);
          log(w, actor, "deleted policy", b.id);
          break;
        default:
          check(false, "Unknown endpoint", 404);
      }
    }
  }
  check(pack(w).length < 16000000, "Workspace capacity reached", 413);
  save();
  return result;
}
function cancel(w, a, actor) {
  for (const r of w.requests.filter(
    r => r.agent === a.id && r.decision === "pending"
  )) {
    r.decision = "cancelled";
    log(w, actor, "cancelled", "Agent or policy changed", r.id);
  }
}
const server = createServer(async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; style-src 'self' 'unsafe-inline' https://db.onlinewebfonts.com https://cdnjs.cloudflare.com; font-src 'self' https://db.onlinewebfonts.com https://cdnjs.cloudflare.com data:; media-src 'self' https://d8j0ntlcm91z4.cloudfront.net; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'"
  );
  const path = req.url.split("?")[0];
  try {
    if (!path.startsWith("/api/")) {
      const file = ["/", "/login", "/register"].includes(path)
        ? "/home.html"
        : ["/app", "/docs"].includes(path)
          ? "/index.html"
          : path;
      check(
        /^\/(icons\/)?[\w-]+\.(html|js|css|woff2|svg|txt|webp)$/.test(file),
        "Not found",
        404
      );
      const url = new URL("./web" + file, import.meta.url);
      check(existsSync(url), "Not found", 404);
      res.setHeader(
        "Content-Type",
        {
          html: "text/html",
          js: "text/javascript",
          css: "text/css",
          woff2: "font/woff2",
          webp: "image/webp",
          svg: "image/svg+xml",
          txt: "text/plain",
        }[file.split(".").pop()]
      );
      return res.end(readFileSync(url));
    }
    res.setHeader("Content-Type", "application/json");
    const op = path.slice(5);
    check(
      req.method === "POST" &&
        req.headers["content-type"]?.split(";")[0] === "application/json",
      "JSON POST required",
      405
    );
    if (req.headers.origin)
      check(
        req.headers.origin ===
          (env.PUBLIC_ORIGIN || "http://" + req.headers.host),
        "Invalid origin",
        403
      );
    const authRoute = ["login", "register", "demo"].includes(op);
    limit(req.socket.remoteAddress + authRoute, authRoute ? 20 : 600);
    let raw = "";
    req.setEncoding("utf8");
    for await (const chunk of req) {
      raw += chunk;
      check(raw.length < 16000, "Payload too large", 413);
    }
    let b;
    try {
      b = JSON.parse(raw);
    } catch {
      check(false, "Invalid JSON");
    }
    check(b && typeof b === "object");
    const identity = authRoute ? null : cloudIdentity(req);
    const dispatch = (name, input) =>
      identity
        ? cloudAction(identity, res, name, input, db, modelName())
        : atomic(() => action(req, res, name, input));
    let result;
    if (op === "config") result = { supabase: configured, model: modelName() };
    else if (op === "cloud-status") result = await cloudHealth();
    else if (authRoute)
      result =
        b.cloud && op !== "demo"
          ? await cloudLogin(op, b, res)
          : await auth(op, b, res);
    else if (["plan", "run-agent", "summarize"].includes(op)) {
      const state = await dispatch("state", {});
      check(
        ["owner", "operator"].includes(state.role),
        "Operator access required",
        403
      );
      limit(state.email, 12);
      if (op === "summarize")
        result = {
          summary: await summarize(state.requests.find(r => r.id === b.id)),
        };
      else {
        const input = await plan(b.prompt);
        if (op === "plan") result = input;
        else {
          check(
            ["tickets.read", "documents.read"].includes(input.tool),
            "Use Propose action to review this operation first."
          );
          const record = await dispatch("execute", {
            input,
            agent: b.agent,
            key: b.key,
          });
          result = { ...record, model: modelName() };
          if (record.executed) {
            try {
              result.summary = await summarize(record);
            } catch {
              result.summary = "Read completed. Summary unavailable.";
            }
          }
        }
      }
    } else result = await dispatch(op, b);
    res.end(pack(result));
  } catch (e) {
    if (!e.status) console.error(e);
    res.statusCode = e.status || 500;
    res.end(pack({ error: e.status ? e.message : "Server error" }));
  }
});
server.listen(Number(env.PORT || 4781), env.HOST || "127.0.0.1", () =>
  console.log("AgentGuard http://localhost:" + server.address().port)
);
