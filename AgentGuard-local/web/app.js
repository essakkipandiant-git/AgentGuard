import { propose } from "./planner.js";
const $ = s => document.querySelector(s),
  root = $("#root"),
  modal = $("#modal");
const esc = x =>
  String(x ?? "").replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";");
const icon = name =>
  '<i aria-hidden="true" style="--icon:url(/icons/' + name + '.svg)"></i>';
const logo =
  '<a class="logo" href="/"><img src="/logo.webp" alt="" width="34" height="34"><div>AgentGuard<small>CONTROL PLANE</small></div></a>';
const btn = (action, text, ic = "", cls = "", id = "") =>
  '<button type="button" class="' +
  cls +
  '" data-act="' +
  action +
  '" data-id="' +
  esc(id) +
  '">' +
  (ic ? icon(ic) : "") +
  text +
  "</button>";
const link = (path, title, cls = "") =>
  '<a class="button ' + cls + '" href="' + path + '">' + title + "</a>";
const tag = (d, t = d) =>
  '<span class="tag ' + esc(d) + '">' + esc(t) + "</span>";
const json = x => "<pre>" + esc(JSON.stringify(x, null, 2)) + "</pre>";
const dt = t =>
  new Date(t).toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
const field = (title, name, value = "", type = "text", extra = "required") =>
  "<label>" +
  title +
  '<input name="' +
  name +
  '" type="' +
  type +
  '" value="' +
  esc(value) +
  '" ' +
  extra +
  "></label>";
const select = (title, name, options, selected) =>
  "<label>" +
  title +
  '<select name="' +
  name +
  '">' +
  options
    .map(
      ([v, t]) =>
        '<option value="' +
        esc(v) +
        '" ' +
        (v === selected ? "selected" : "") +
        ">" +
        esc(t) +
        "</option>"
    )
    .join("") +
  "</select></label>";
const form = (name, content, submit) =>
  '<form id="' +
  name +
  '">' +
  content +
  '<p class="error" role="alert"></p><button class="primary">' +
  submit +
  icon("arrow-right") +
  "</button></form>";
const empty = t => '<div class="empty">' + icon("inbox") + t + "</div>";
const demo = btn(
  "demo",
  "Try live demo " + icon("arrow-up-right"),
  "",
  "primary"
);
const actions = [
  "tickets.read",
  "documents.read",
  "mail.send",
  "payments.create",
  "customers.export",
];
const options = actions.map(t => [t, t]);
const title = (t, b = "", right = "") =>
  '<div class="flex heading"><div><h1>' +
  t +
  "</h1><p>" +
  b +
  "</p></div>" +
  right +
  "</div>";
const panel = (name, body, right = "") =>
  '<section><div class="flex sectionhead"><h3>' +
  name +
  "</h3>" +
  right +
  "</div>" +
  body +
  "</section>";
let w,
  page,
  toastTimer,
  filter = "",
  query = "",
  offset = 0,
  selection = {},
  revision = "",
  dirty = false;
function notify(t) {
  clearTimeout(toastTimer);
  $("#toast").textContent = t;
  toastTimer = setTimeout(() => ($("#toast").textContent = ""), 3500);
}
async function api(path, data = {}) {
  const res = await fetch("/api/" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  const result = await res.json();
  if (!res.ok) {
    if (res.status === 401 && location.pathname === "/app")
      location.replace("/login");
    throw Error(result.error);
  }
  return result;
}
function popup(name, body) {
  modal.innerHTML =
    '<div class="flex"><h2>' +
    esc(name) +
    "</h2>" +
    btn("close", "Close", "x", "close") +
    "</div>" +
    body;
  modal.showModal();
  modal.scrollTop = 0;
}
const nav =
  '<nav class="public">' +
  logo +
  '<div class="row"><a href="/#platform">Platform</a><a href="/docs">Developers</a><a href="https://github.com/essakkipandiant-git/AgentGuard">GitHub ' +
  icon("arrow-up-right") +
  '</a></div><div class="row"><a href="/login">Sign in</a>' +
  link("/register", "Get started", "white") +
  "</div></nav>";
function docs() {
  root.innerHTML =
    nav +
    '<main class="docs"><small>DEVELOPER GUIDE &nbsp; / &nbsp; HTTP API</small>' +
    title(
      "Connect an agent",
      "Use a server-side agent key to run a tool through the gateway."
    ) +
    "<section><h2>1. Issue a key</h2><p>Open Agents and issue a key. Copy it once into your server environment as AGENTGUARD_KEY. Rotating it invalidates the old key. Demo keys expire with their workspace.</p>" +
    link("/app#agents", "Open agents " + icon("arrow-right")) +
    '<h2>2. Submit an action</h2><p>Send JSON with a unique request key. Reuse that same key only when retrying the same action.</p><pre>const response = await fetch("' +
    esc(location.origin) +
    '/api/execute", {\n  method: "POST",\n  headers: {\n    "Content-Type": "application/json",\n    Authorization: "Bearer " + process.env.AGENTGUARD_KEY\n  },\n  body: JSON.stringify({\n    key: crypto.randomUUID(),\n    input: { tool: "tickets.read" }\n  })\n})\nconst result = await response.json()\nif (!response.ok) throw Error(result.error)\nconsole.log(result.id, result.decision, result.output)</pre><h2>3. Check the result</h2><p>POST /api/result with the same headers and {"id":"request UUID"}. Check executed before consuming output. Pending requests expire in 15 minutes. A registered user cannot review their own request. A separate reviewer or an agent key lets you test that workflow.</p><h2>Sandbox tools</h2>' +
    examples.map(x => json(x)).join("") +
    "<p>Amounts are whole INR. Only handbook.md and invoices.md are shared. Outgoing messages stay in the example.test outbox and payments stay in a local ledger. No external transfers take place.</p><h2>Try it locally</h2><p>Ask Qwen to Read support tickets and choose Run read-only agent for a permission-checked summary. Use Propose action for Pay 25000 to Demo Vendor. Without model weights the offline classifier can still propose actions. Inspect the proposal before submission. Tool permissions always apply.</p>" +
    demo +
    "</section></main>";
}
const examples = [
  { tool: actions[0] },
  { tool: actions[1], target: "handbook.md" },
  {
    tool: actions[2],
    target: "support@example.test",
    body: "Your ticket has been received.",
  },
  { tool: actions[3], amount: 25000, target: "Demo Vendor" },
  { tool: actions[4] },
];
const pages = {
  overview: ["layout-dashboard", "Overview"],
  playground: ["terminal", "Playground"],
  agents: ["bot", "Agents"],
  policies: ["shield-check", "Policies"],
  approvals: ["inbox", "Approvals"],
  audit: ["scroll-text", "Audit log"],
  tools: ["database", "Sandbox tools"],
  team: ["users", "Team"],
};
const pending = () => w.requests.filter(r => r.decision === "pending");
const owner = () => w.role === "owner";
const person = s => (s?.endsWith("@guest.invalid") ? "Demo owner" : s);

const prettyTool = t =>
  ({
    "tickets.read": "Read support tickets",
    "documents.read": "Read document",
    "mail.send": "Send email",
    "payments.create": "Create payment",
    "customers.export": "Export customers",
  })[t] || t;
const remotePending = () =>
  w.remote?.filter(
    r =>
      r.status === "pending" &&
      (!r.expires_at || Date.parse(r.expires_at) > Date.now())
  ) || [];
const pendingCount = () => pending().length + remotePending().length;
const toolIcon = t =>
  icon(
    {
      "tickets.read": "inbox",
      "documents.read": "files",
      "mail.send": "mail",
      "payments.create": "wallet",
      "customers.export": "database",
    }[t] || "activity"
  );
const modeLabel = () =>
  w.demo
    ? "Demo workspace"
    : w.cloud
      ? "Supabase workspace"
      : "Local workspace";
const iconButton = (act, name, ic) =>
  '<button class="iconbutton" type="button" data-act="' +
  act +
  '" title="' +
  name +
  '" aria-label="' +
  name +
  '">' +
  icon(ic) +
  "</button>";
let collapsed = false,
  period = "all",
  lastSeen = Date.now();
function shell() {
  page = Object.hasOwn(pages, location.hash.slice(1))
    ? location.hash.slice(1)
    : "overview";
  document.title = pages[page][1] + " · AgentGuard";
  const initials = person(w.email).slice(0, 1).toUpperCase();
  root.innerHTML =
    '<div class="shell ' +
    (collapsed ? "collapsed" : "") +
    '"><aside id="rail"><div class="flex brandrow">' +
    logo +
    iconButton("menu", "Close sidebar", "panel-left") +
    "</div>" +
    '<a class="newrun" href="#playground">' +
    icon("square-pen") +
    "New request</a>" +
    Object.entries(pages)
      .map(
        ([key, [i, t]]) =>
          (key === "overview"
            ? "<small>Workspace</small>"
            : key === "audit"
              ? "<small>Operations</small>"
              : "") +
          '<a class="navitem ' +
          (key === page ? "active" : "") +
          '" ' +
          (key === page ? 'aria-current="page"' : "") +
          ' href="#' +
          key +
          '">' +
          icon(i) +
          t +
          (key === "approvals" && pendingCount()
            ? "<b>" + pendingCount() + "</b>"
            : "") +
          "</a>"
      )
      .join("") +
    '<div class="footnav"><a href="/docs" class="navitem">' +
    icon("book-open") +
    "Developer guide</a>" +
    btn("trust", "Data & permissions", "shield", "navitem") +
    '<div class="profile"><span>' +
    esc(initials) +
    "</span><div><b>" +
    esc(person(w.email)) +
    "</b><small>" +
    esc(w.role) +
    "</small></div>" +
    iconButton("logout", "Sign out", "log-out") +
    '</div></div></aside><button aria-label="Close navigation" class="shade" data-act="menu"></button>' +
    '<div class="content"><div class="top flex"><div class="row">' +
    iconButton("menu", "Toggle sidebar", "panel-left") +
    '<button class="origin" data-act="trust">' +
    icon(w.cloud ? "server" : "shield-check") +
    esc(w.name) +
    icon("chevron-down") +
    '</button></div><div class="row"><button id="live" data-act="sync" title="Refresh data">' +
    icon("refresh-cw") +
    " <span>Updated now</span></button>" +
    (w.demo
      ? link("/register", "Create account", "compact")
      : iconButton("trust", "Data & permissions", "circle-help")) +
    '</div></div><main id="view" class="' +
    page +
    '"></main></div></div>';
  render();
}
function syncLabel(text, failed = false) {
  const el = $("#live");
  if (!el) return;
  el.classList.toggle("failed", failed);
  el.querySelector("span").textContent = text;
  el.title = text + " · Last received " + dt(lastSeen) + ". Click to refresh.";
}
function trust() {
  popup(
    "Data & permissions",
    "<h3>" +
      esc(modeLabel()) +
      "</h3><p>" +
      (w.demo
        ? "This demo contains sample data and lasts up to two hours. You can review your own demo requests."
        : w.cloud
          ? "Supabase manages your identity, agents, permissions and reviews. Audit events and tool results stay on this server."
          : "Your account, requests and results are stored in SQLite on this server.") +
      "</p><h3>Tool access</h3><p>Email and payments stay in the sandbox. Only approved or allowed actions execute. Workspace members can inspect request details and results.</p><h3>AI processing</h3><p>" +
      esc(w.model || "Offline classifier") +
      " · " +
      (w.model?.includes("· local")
        ? "Inference runs on this machine."
        : w.model
          ? "The configured model server receives prompts and authorized read results."
          : "Proposals use the built-in classifier.") +
      " Check generated summaries against the source records. Never enter credentials or personal information.</p><h3>Last successful refresh</h3><p>" +
      dt(lastSeen) +
      "</p>" +
      link("#audit", "Open audit log", "primary") +
      " " +
      btn("health", "Check Supabase", "server") +
      '<p id="health" role="status"></p>'
  );
}
const rows = rs =>
  rs.length
    ? '<div class="scroll"><table><thead><tr><th>Action</th><th>Agent</th><th>Decision</th><th>Requested</th><th></th></tr></thead><tbody>' +
      rs
        .map(
          r =>
            '<tr><td><span class="toolname">' +
            toolIcon(r.input.tool) +
            esc(prettyTool(r.input.tool)) +
            "</span></td><td>" +
            esc(r.name) +
            "</td><td>" +
            tag(r.decision) +
            "</td><td>" +
            dt(r.time) +
            "</td><td>" +
            btn("detail", "Inspect", "chevron-right", "compact inspect", r.id) +
            "</td></tr>"
        )
        .join("") +
      "</tbody></table></div>"
    : empty("No requests in this period");
function overview() {
  const since = Date.now() - Number(period) * 86400000;
  const data = w.requests.filter(r => period === "all" || r.time >= since);
  const counts = [
    data.length,
    data.filter(r => r.executed).length,
    data.filter(r => r.decision === "pending").length,
    data.filter(r => ["blocked", "rejected"].includes(r.decision)).length,
  ];
  const stats = ["Total requests", "Executed", "Pending", "Denied"]
    .map(
      (t, i) =>
        '<div class="stat s' +
        i +
        '"><div class="row">' +
        icon(["activity", "circle-check", "clock-3", "ban"][i]) +
        t +
        "</div><strong>" +
        counts[i] +
        "</strong></div>"
    )
    .join("");
  const queue = pending()
    .slice(0, 3)
    .map(r =>
      btn(
        "detail",
        "<div><b>" +
          esc(prettyTool(r.input.tool)) +
          (r.input.amount
            ? " · ₹" + r.input.amount.toLocaleString("en-IN")
            : "") +
          "</b><p>" +
          esc(r.name) +
          " · " +
          esc(r.reason) +
          '</p></div><span class="due">Expires ' +
          new Date(r.expires).toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          }) +
          "</span>" +
          icon("chevron-right"),
        "clock-3",
        "review",
        r.id
      )
    )
    .join("");
  return (
    title(
      "Overview",
      w.demo
        ? "Sample data · Two-hour sandbox"
        : "Gateway activity for " + esc(w.name),
      link("#playground", icon("plus") + "New request", "primary")
    ) +
    '<div class="summary"><div class="flex"><h3>Request activity</h3>' +
    select(
      "",
      "period",
      [
        ["all", "All time"],
        ["1", "Last 24 hours"],
        ["7", "Last 7 days"],
        ["30", "Last 30 days"],
      ],
      period
    ).replace("<select", '<select aria-label="Activity period"') +
    '</div><div class="stats">' +
    stats +
    "</div></div>" +
    panel(
      'Needs review <span class="counter">' + pendingCount() + "</span>",
      (queue ||
        (!remotePending().length
          ? '<p class="clear">' +
            icon("circle-check") +
            " No pending reviews</p>"
          : "")) +
        (remotePending().length
          ? link(
              "#approvals",
              remotePending().length + " pending in Supabase →"
            )
          : ""),
      '<a href="#approvals">All approvals ' + icon("arrow-right") + "</a>"
    ) +
    panel(
      "Recent requests",
      rows(data.slice(0, 6)),
      '<a href="#audit">Audit log ' + icon("arrow-right") + "</a>"
    )
  );
}

function agents() {
  return (
    title(
      "Agents",
      "Manage identities, policies and access keys.",
      owner() ? btn("agent", "Register agent", "plus", "primary") : ""
    ) +
    '<div class="cards">' +
    w.agents
      .map(
        a =>
          '<section><div class="flex"><div class="avatar">' +
          icon("bot") +
          "</div>" +
          tag(
            a.active ? "active" : "blocked",
            a.active ? "Active" : "Suspended"
          ) +
          "</div><h2>" +
          esc(a.name) +
          "</h2><p>" +
          esc(
            w.policies.find(p => p.id === a.policy)?.name ||
              "No single policy · access blocked"
          ) +
          "</p><p>" +
          w.requests.filter(r => r.agent === a.id).length +
          " requests · " +
          (w.keys.includes(a.id) ? "Key issued" : "No API key") +
          "</p>" +
          (owner()
            ? '<div class="row wrap">' +
              btn("agent", "Edit", "settings-2", "", a.id) +
              btn("toggle", a.active ? "Suspend" : "Resume", "", "", a.id) +
              btn("key", "API key", "key-round", "", a.id) +
              "</div>"
            : "") +
          "</section>"
      )
      .join("") +
    "</div>"
  );
}
function policies() {
  return (
    title(
      "Policies",
      "Every tool requires an explicit rule. Unknown tools are blocked.",
      owner() ? btn("policy", "New policy", "plus", "primary") : ""
    ) +
    '<div class="cards">' +
    w.policies
      .map(p =>
        panel(
          esc(p.name),
          actions
            .map(
              t =>
                '<div class="rule flex"><code>' +
                t +
                "</code>" +
                tag(p.rules[t]) +
                "</div>"
            )
            .join("") +
            "<p>Review above ₹" +
            p.limit.toLocaleString("en-IN") +
            " · " +
            w.agents.filter(a => a.policy === p.id).length +
            " assigned</p>" +
            (owner() && p.editable !== false
              ? '<div class="row">' +
                btn("policy", "Edit policy", "settings-2", "", p.id) +
                btn("delete", "Delete", "", "", p.id) +
                "</div>"
              : ""),
          "<small>" +
            (p.disabled
              ? "Disabled · "
              : p.editable === false
                ? "Legacy · "
                : "") +
            "V" +
            p.version +
            "</small>"
        )
      )
      .join("") +
    "</div>"
  );
}
function approvals() {
  return (
    title(
      "Approvals",
      "Review exact inputs before execution. Pending actions expire after 15 minutes."
    ) +
    panel("Awaiting review", rows(pending())) +
    (w.remote?.length
      ? panel(
          "Supabase requests",
          w.remote
            .map(
              r =>
                '<div class="rule flex"><div>' +
                esc(r.action) +
                " · " +
                esc(r.resource) +
                "<p>" +
                dt(Date.parse(r.requested_at)) +
                "</p></div>" +
                tag(r.status) +
                btn("remote", "Inspect", "", "compact", r.id) +
                "</div>"
            )
            .join("")
        )
      : "") +
    panel(
      "Review history",
      rows(w.requests.filter(r => r.expires && r.decision !== "pending"))
    )
  );
}
function toolPage() {
  return (
    title(
      "Sandbox tools",
      "Each tool operates on isolated workspace data. No money or email leaves the server."
    ) +
    '<div class="cards">' +
    [
      ["Payment ledger", w.ledger],
      ["Mail outbox", w.outbox],
      ["Shared documents", w.documents],
      ["Support tickets", w.tickets],
    ]
      .map(([t, x]) =>
        panel(t, x.length === 0 ? empty("No deliveries yet") : json(x))
      )
      .join("") +
    "</div>"
  );
}
function team() {
  return (
    title(
      "Team",
      "Owners manage access. Operators submit requests. Reviewers decide. Viewers can inspect all workspace data."
    ) +
    panel(
      "Members",
      w.members
        .map(
          m =>
            '<div class="rule flex"><div>' +
            esc(person(m.email)) +
            " · " +
            esc(m.role) +
            "</div>" +
            (!w.cloud && owner() && m.role !== "owner"
              ? btn("remove", "Remove", "", "", m.email)
              : "") +
            "</div>"
        )
        .join("") +
        (w.cloud
          ? "<p>Membership is managed in your Supabase workspace. Agent keys last for the issuing session.</p>"
          : w.demo
            ? "<p>Register a workspace to invite team members. Demo owners may review their own test actions.</p>"
            : owner()
              ? form(
                  "invite",
                  select(
                    "Invite role",
                    "role",
                    ["viewer", "reviewer", "operator"].map(t => [t, t])
                  ),
                  "Generate one-time code"
                )
              : "")
    )
  );
}

function audit() {
  return (
    title(
      "Audit log",
      "Search requests, reviews and administrative changes.",
      btn("csv", "Export CSV", "download")
    ) +
    panel(
      "Events",
      '<div class="filters"><input aria-label="Search events" id="search" placeholder="Search agents, actions or IDs" value="' +
        esc(query) +
        '">' +
        select(
          "Event",
          "filter",
          [
            ["", "All events"],
            ...[...new Set(w.events.map(e => e.event))].map(t => [t, t]),
          ],
          filter
        ) +
        '</div><div id="events"></div>'
    )
  );
}
function filtered() {
  return w.events.filter(
    e =>
      (!filter || e.event === filter) &&
      JSON.stringify(e).toLowerCase().includes(query.toLowerCase())
  );
}
function events() {
  const data = filtered(),
    list = data.slice(offset, offset + 12);
  $("#events").innerHTML =
    list
      .map(
        e =>
          '<div class="event">' +
          tag(e.event) +
          "<div>" +
          esc(e.detail) +
          "<p>" +
          dt(e.time) +
          " · " +
          esc(person(e.actor)) +
          "</p></div>" +
          (e.request
            ? btn("detail", "Inspect", "", "compact", e.request)
            : "") +
          "</div>"
      )
      .join("") || empty("No matching events");
  $("#events").innerHTML +=
    '<div class="flex pagination">' +
    data.length +
    (data.length === 1 ? " event" : " events") +
    '<div class="row">' +
    (offset ? btn("prev", "Previous") : "") +
    (offset + 12 < data.length ? btn("next", "Next") : "") +
    "</div></div>";
}
function csv() {
  const lines = [
    ["Time (UTC)", "Actor", "Event", "Detail", "Request ID"],
    ...filtered().map(e => [
      new Date(e.time).toISOString(),
      e.actor,
      e.event,
      e.detail,
      e.request,
    ]),
  ];
  const data = lines
    .map(row =>
      row
        .map(
          v =>
            '"' +
            String(v ?? "")
              .replace(/^\s*[=+@-]/, "'$&")
              .replaceAll('"', '""') +
            '"'
        )
        .join(",")
    )
    .join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([data], { type: "text/csv" }));
  a.download = "agentguard-audit.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
function inputs(x) {
  if (x.tool === actions[1]) return field("Document", "target", x.target);
  if (x.tool === actions[2])
    return (
      field("Recipient", "target", x.target, "email") +
      field("Message", "body", x.body)
    );
  if (x.tool === actions[3])
    return (
      field("Vendor", "target", x.target) +
      field(
        "Amount (INR)",
        "amount",
        x.amount,
        "number",
        'required min="1" step="1"'
      )
    );
  return "<p>This tool takes no additional arguments.</p>";
}

const suggestions = [
  ["inbox", "Read support tickets"],
  ["files", "Read the handbook"],
  ["wallet", "Pay 25000 to Demo Vendor"],
  ["database", "Export customers"],
];
function play() {
  if (!w.agents.length)
    return title(
      "Playground",
      "Register an agent with an active policy first.",
      link("#agents", "Open agents", "primary")
    );
  const x = selection.input || examples[0],
    canRun = ["owner", "operator"].includes(w.role),
    chosen = selection.agent || (w.agents[1] || w.agents[0]).id;
  const picker = select(
    "",
    "agent",
    w.agents.map(a => [a.id, a.name + (a.active ? "" : " (suspended)")]),
    chosen
  ).replace("<select", '<select aria-label="Agent" form="execute"');
  const manual = form(
    "execute",
    select("Tool", "tool", options, x.tool) +
      '<div id="args">' +
      inputs(x) +
      "</div>" +
      btn("preview", "Preview decision", "shield-check"),
    canRun ? "Run action" : "Preview only"
  );
  const ask =
    '<form id="plan" class="composer"><textarea aria-label="Agent request" name="prompt" rows="2" placeholder="Ask the agent to read or propose an action…" maxlength="500" required></textarea><div class="composeActions"><button type="button" data-act="trust" class="model">' +
    icon("sparkles") +
    esc(w.model || "Offline classifier") +
    '</button><div class="row">' +
    (w.model
      ? '<button type="submit" value="run-agent" class="primary" title="Run read-only agent">' +
        icon("arrow-up") +
        "Run read-only</button>"
      : "") +
    '<button type="submit" value="plan" class="propose">Propose action</button></div></div><p class="error" role="alert"></p></form>';
  return (
    '<div class="assistant"><div class="flex playtop"><div class="row">' +
    icon("bot") +
    picker +
    "</div>" +
    btn("clear", "New request", "square-pen", "plain") +
    "</div>" +
    '<div class="intro">' +
    icon("shield-check") +
    "<h1>What should the agent do?</h1><p>Reads follow your policy. Review proposed changes before running them.</p></div>" +
    (canRun
      ? ask +
        '<div class="suggestions">' +
        suggestions.map(([ic, t], i) => btn("suggest", t, ic, "", i)).join("") +
        "</div>"
      : "") +
    '<div id="output" aria-live="polite">' +
    (selection.result ? result(selection.result) : "") +
    "</div>" +
    '<details class="editor" ' +
    ((selection.input && !selection.result) || !canRun ? "open" : "") +
    "><summary>" +
    icon("settings-2") +
    (selection.input && !selection.result
      ? "Review proposed action"
      : "Manual tool request") +
    icon("chevron-down") +
    "</summary>" +
    manual +
    "</details>" +
    '<div class="privacy">' +
    icon("shield") +
    " Sandbox only · No real payments or email delivery. " +
    btn("trust", "Data & permissions", "", "plain") +
    "</div></div>" +
    panel(
      "Recent requests",
      rows(w.requests.slice(0, 5)),
      '<a href="#audit">Audit log →</a>'
    )
  );
}
function result(r) {
  return (
    (selection.prompt
      ? '<div class="bubble">' + esc(selection.prompt) + "</div>"
      : "") +
    '<article class="answer"><div class="flex"><b class="toolname">' +
    toolIcon(r.input?.tool) +
    esc(prettyTool(r.input?.tool) || "Policy preview") +
    "</b>" +
    tag(r.decision) +
    "</div>" +
    "<p>" +
    esc(r.reason) +
    "</p>" +
    (r.id
      ? "<p>" +
        esc(r.policy || "Unassigned") +
        (r.version ? " v" + r.version : "") +
        " · " +
        (r.executed ? "Executed in sandbox" : "Not executed") +
        "</p>" +
        (r.summary
          ? '<h3>AI summary</h3><p class="modelanswer">' +
            esc(r.summary) +
            "</p>"
          : "") +
        "<details " +
        (r.summary ? "" : "open") +
        "><summary>" +
        (r.executed ? "Source records and request" : "Request details") +
        "</summary>" +
        json(r.input) +
        (r.executed ? json(r.output) : "") +
        "</details>" +
        btn("detail", "View request", "arrow-up-right", "compact", r.id)
      : "<p>Preview only. No action executed.</p>") +
    "</article>"
  );
}

function detail(id) {
  const r = w.requests.find(r => r.id === id);
  if (!r) return;
  const can =
    r.decision === "pending" && ["reviewer", "owner"].includes(w.role);
  popup(
    r.name,
    tag(r.decision) +
      "<p>" +
      esc(r.reason) +
      "</p><small>REQUEST · " +
      esc(r.id) +
      "</small>" +
      json(r.input) +
      "<p>" +
      esc(r.policy || "Unassigned") +
      " v" +
      (r.version || "—") +
      " · " +
      dt(r.time) +
      "<br>Requested by " +
      esc(person(r.actor)) +
      "<br>Policy evaluation " +
      r.ms.toFixed(3) +
      " ms · " +
      (r.executed ? "Executed" : "Not executed") +
      "</p>" +
      (r.executed ? json(r.output) : "") +
      (r.reviewer
        ? "<p>Reviewed by " +
          esc(person(r.reviewer)) +
          " · " +
          dt(r.reviewed) +
          "<br>" +
          esc(r.note) +
          "</p>"
        : "") +
      (r.decision === "pending" ? "<p>Expires " + dt(r.expires) + "</p>" : "") +
      (can
        ? (r.actor === w.email || (w.cloud && r.requester === w.uid)) && !w.demo
          ? "<p>Another reviewer must decide this request.</p>"
          : form(
              "review",
              hidden("id", id) +
                select("Decision", "decision", [
                  ["rejected", "Reject"],
                  ["approved", "Approve and execute"],
                ]) +
                field("Reason", "note"),
              "Confirm decision"
            )
        : "")
  );
}
const hidden = (name, v) =>
  '<input type="hidden" name="' + name + '" value="' + esc(v) + '">';
function editPolicy(p) {
  popup(
    p ? "Edit policy" : "New policy",
    form(
      "policy",
      hidden("id", p?.id) +
        hidden("version", p?.version) +
        field("Name", "name", p?.name) +
        actions
          .map(t =>
            select(
              t,
              t,
              [
                ["deny", "Deny"],
                ["review", "Require approval"],
                ["allow", "Allow"],
              ],
              p?.rules[t]
            )
          )
          .join("") +
        field(
          "Review payments above (INR)",
          "limit",
          p?.limit ?? 10000,
          "number",
          'min="0" required'
        ) +
        "<p>Deny takes priority. Publishing cancels affected pending requests.</p>",
      "Publish policy"
    )
  );
}
function secret(value) {
  popup(
    "Copy this value now",
    '<p>Shown once. Store it privately.</p><pre id="secret">' +
      esc(value) +
      "</pre>" +
      btn("copy", "Copy", "copy")
  );
}
function render() {
  $("#view").innerHTML = {
    overview,
    agents,
    policies,
    approvals,
    audit,
    tools: toolPage,
    team,
    playground: play,
  }[page]();
  if (page === "audit") events();
}
async function refresh(force = false) {
  const state = await api("state");
  lastSeen = Date.now();
  const rev =
    (state.events[0]?.id || "empty") +
    (state.revision || "") +
    (state.model || "");
  if (!force && revision === rev) {
    syncLabel("Updated now");
    return;
  }
  if (
    !force &&
    (modal.open ||
      ["INPUT", "SELECT", "TEXTAREA"].includes(
        document.activeElement.tagName
      ) ||
      dirty)
  ) {
    syncLabel("Updates available");
    return;
  }
  w = state;
  revision = rev;
  if (selection.result?.id && !selection.result.summary)
    selection.result = w.requests.find(r => r.id === selection.result.id);
  shell();
}
function payload() {
  const { agent, ...input } = Object.fromEntries(new FormData($("#execute")));
  if (input.amount) input.amount = Number(input.amount);
  return { agent, input };
}
async function action(act, id) {
  const a = w?.agents.find(a => a.id === id);
  switch (act) {
    case "menu":
      if (matchMedia("(max-width:800px)").matches)
        return $("aside").classList.toggle("open");
      collapsed = !collapsed;
      return $(".shell").classList.toggle("collapsed", collapsed);
    case "trust":
      return trust();
    case "health": {
      const el = $("#health");
      el.textContent = "Checking Supabase Auth…";
      el.textContent = (await api("cloud-status")).message;
      return;
    }
    case "sync":
      if (dirty && !confirm("Refresh and discard your unfinished request?"))
        return;
      dirty = false;
      return refresh(true);
    case "clear":
      selection = { agent: $("[name=agent]").value };
      dirty = false;
      render();
      $("#plan textarea")?.focus();
      return;
    case "suggest": {
      const prompt = $("#plan textarea");
      prompt.value = suggestions[id][1];
      dirty = true;
      prompt.focus();
      return;
    }
    case "demo":
      await api("demo");
      return location.assign("/app");
    case "logout":
      await api("logout");
      return location.assign("/");
    case "close":
      return modal.close();
    case "copy":
      await navigator.clipboard.writeText($("#secret").textContent);
      return notify("Copied");
    case "csv":
      return csv();
    case "prev":
      offset -= 12;
      return events();
    case "next":
      offset += 12;
      return events();
    case "detail":
      return detail(id);
    case "remote": {
      const r = w.remote.find(item => item.id === id);
      return popup(
        "Supabase request",
        json(r) +
          (r.status === "pending" &&
          r.requested_by !== w.uid &&
          ["owner", "reviewer"].includes(w.role)
            ? form(
                "review-cloud",
                hidden("id", id) +
                  select("Decision", "decision", [
                    ["denied", "Deny"],
                    ["approved", "Approve"],
                  ]) +
                  field("Reason", "note"),
                "Record decision in Supabase"
              )
            : "")
      );
    }
    case "preview":
      const preview = payload();
      $("#output").innerHTML = result({
        ...(await api("preview", preview)),
        input: preview.input,
      });
      $("#output").scrollIntoView({ block: "nearest" });
      return;
    case "agent":
      if (!w.policies.length)
        return notify("Create a policy first under Policies.");
      return popup(
        a ? "Edit agent" : "Register agent",
        form(
          "agent",
          hidden("agent", id) +
            field("Agent name", "name", a?.name) +
            select(
              "Policy",
              "policy",
              w.policies.map(p => [p.id, p.name]),
              a?.policy
            ),
          "Save agent"
        )
      );
    case "policy":
      return editPolicy(w.policies.find(p => p.id === id));
    case "key":
      return popup(
        "Key for " + a.name,
        '<p>Issuing a new key revokes the previous key immediately.</p><div class="row">' +
          btn("issue", "Issue key", "key-round", "primary", id) +
          (w.keys.includes(id) ? btn("revoke", "Revoke", "", "", id) : "") +
          "</div>"
      );
    case "issue":
    case "revoke": {
      const r = await api("key", { agent: id, revoke: act === "revoke" });
      modal.close();
      await refresh(true);
      return r.key ? secret(r.key) : notify("Key revoked");
    }
    case "toggle":
    case "delete":
    case "remove": {
      const msg =
        act === "toggle"
          ? a.active
            ? "Suspend this agent and cancel pending requests?"
            : "Resume this agent?"
          : act === "remove"
            ? "Remove access for " + id + "?"
            : "Delete this unassigned policy?";
      if (!confirm(msg)) return;
      await api(act, { agent: id, id, email: id });
      await refresh(true);
      return notify("Workspace updated");
    }
  }
}
document.addEventListener("click", async e => {
  const b = e.target.closest("[data-act]");
  if (e.target.closest(".newrun")) {
    selection = {};
    dirty = false;
    if (page === "playground") render();
  }
  if (e.target.closest(".navitem,.newrun")) $("aside").classList.remove("open");
  if (!b) return;
  b.disabled = true;
  try {
    await action(b.dataset.act, b.dataset.id);
  } catch (err) {
    if (modal.open) {
      const p = document.createElement("p");
      p.className = "error";
      p.textContent = err.message;
      modal.append(p);
    } else notify(err.message);
  } finally {
    b.disabled = false;
  }
});
document.addEventListener("input", e => {
  if (e.target.id === "search") {
    query = e.target.value;
    offset = 0;
    events();
  }
  if (e.target.closest("#execute,#plan")) dirty = true;
  if (e.target.closest("#execute")) $("#output").replaceChildren();
});
document.addEventListener("keydown", e => {
  if (e.key === "Escape") $("aside")?.classList.remove("open");
  if (
    e.target.matches("#plan textarea") &&
    e.key === "Enter" &&
    !e.shiftKey &&
    !e.isComposing
  ) {
    e.preventDefault();
    const b = $("#plan button[type=submit]");
    if (!b.disabled) $("#plan").requestSubmit(b);
  }
});
document.addEventListener("change", e => {
  if (e.target.name === "period") {
    period = e.target.value;
    render();
  }
  if (e.target.name === "agent" && page === "playground" && !modal.open) {
    selection = { agent: e.target.value };
    dirty = true;
    $("#output").replaceChildren();
  }
  if (e.target.name === "filter") {
    filter = e.target.value;
    offset = 0;
    events();
  }
  if (e.target.name === "tool")
    $("#args").innerHTML = inputs(
      examples.find(x => x.tool === e.target.value)
    );
});
document.addEventListener("submit", async e => {
  e.preventDefault();
  const f = e.target,
    op = f.getAttribute("id"),
    b = Object.fromEntries(new FormData(f)),
    submit = e.submitter || f.querySelector(".primary");
  if (submit.disabled) return;
  submit.disabled = true;
  const original = submit.innerHTML;
  f.querySelector(".error").textContent = "";
  try {
    if (op === "plan") {
      submit.textContent = "Running model…";
      const agent = payload().agent;
      dirty = true;
      f.querySelectorAll("button").forEach(button => (button.disabled = true));
      if (submit.value === "run-agent") {
        const result = await api("run-agent", {
          ...b,
          agent,
          key: crypto.randomUUID(),
        });
        selection = { agent, input: result.input, result, prompt: b.prompt };
        dirty = false;
        await refresh(true);
        $("#output")?.scrollIntoView({ block: "nearest" });
        return;
      }
    }
    if (op === "policy") {
      b.rules = Object.fromEntries(actions.map(t => [t, b[t]]));
      b.version = Number(b.version);
      b.limit = Number(b.limit);
    }
    if (op === "review") b.approve = b.decision === "approved";
    if (op === "execute") {
      selection = { ...payload(), prompt: selection.prompt };
      const test = !["operator", "owner"].includes(w.role);
      selection.result = await api(test ? "preview" : "execute", {
        ...selection,
        key: crypto.randomUUID(),
      });
      dirty = false;
      await refresh(true);
      $("#output").scrollIntoView({ block: "nearest" });
      return;
    }
    const r = op === "plan" && !w.model ? propose(b.prompt) : await api(op, b);
    if (op === "plan") {
      if (!actions.includes(r.tool)) throw Error("Unsupported tool proposal");
      selection = { agent: payload().agent, input: r, prompt: b.prompt };
      dirty = true;
      render();
      $(".editor")?.scrollIntoView({ block: "nearest" });
      return notify("Review the proposal before running it");
    }
    if (["register", "login"].includes(op)) return location.assign("/app");
    modal.close();
    await refresh(true);
    if (r.code) return secret(r.code);
    notify(op === "review" ? "Request " + r.decision : "Saved");
  } catch (err) {
    f.querySelector(".error").textContent = err.message;
  } finally {
    if (op === "plan")
      f.querySelectorAll("button").forEach(button => (button.disabled = false));
    submit.innerHTML = original;
    submit.disabled = false;
  }
});
addEventListener("hashchange", () => {
  if (w) {
    dirty = false;
    offset = 0;
    modal.close();
    shell();
    refresh().catch(e => notify(e.message));
    scrollTo(0, 0);
  }
});
switch (location.pathname) {
  case "/app":
    try {
      await refresh(true);
      setInterval(() => {
        if (!document.hidden)
          refresh().catch(() => {
            syncLabel("Offline · stale data", true);
          });
      }, 4000);
    } catch (e) {
      root.innerHTML =
        '<main class="auth">' +
        logo +
        "<section><h2>Workspace unavailable</h2><p>" +
        esc(e.message) +
        "</p>" +
        link("/app", "Retry", "primary") +
        " " +
        link("/login", "Sign in") +
        "</section></main>";
    }
    break;
  case "/docs":
    docs();
    break;
  default:
    location.replace("/");
}
