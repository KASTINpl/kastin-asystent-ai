import { canEdit, canShare, roleNames } from "./roles.js";
import { readProfile, sharing } from "./sharing.js";
import { baseProfile } from "./profile.js";
import { editor, el, button, field, select } from "./settings-editor.js";
import { readPublic, formatAnswer } from "./answers.js";
const $ = (s) => document.querySelector(s),
  view = $("#view"),
  picker = $("#project");
const accounts = ["admin", "alex", "sam", "tara"];
let actor = "admin";
const access = (r) =>
  actor === "admin"
    ? "admin"
    : r?.owner === actor
      ? "owner"
      : r?.members.get(actor);
let projects,
  records,
  current,
  page,
  serial = 0;
const dayCounts = [12, 19, 14, 24, 17, 28, 21];
const samples = {
  studio: [
    [
      "Pottery workshops",
      "Which classes do you offer?",
      "Hand-building classes, wheel workshops and open studio sessions.",
    ],
    [
      "Saturday booking",
      "Which Saturday class starts at 10:00?",
      "Wheel basics starts at 10:00.",
    ],
  ],
  workshop: [
    [
      "Opening hours",
      "When can I visit?",
      "Tuesday to Saturday, 09:00 to 17:00.",
    ],
    [
      "Repair estimate",
      "Can you estimate a repair?",
      "An operator needs to check the repair.",
    ],
  ],
  garden: [
    [
      "Plant care",
      "Do you run potting classes?",
      "Plant care and potting classes.",
    ],
  ],
};
const sections = [
  "Cost dashboard",
  "Conversations",
  "Cases",
  "Project settings",
  "Public sources",
  "Project access",
  "Users and projects",
  "Installation",
];
function heading(kicker, title, description) {
  const x = el("div");
  x.className = "section-heading";
  x.append(el("small", kicker), el("h2", title), el("p", description));
  view.append(x);
}
function card(...nodes) {
  const c = el("div");
  c.className = "card";
  c.append(...nodes);
  return c;
}
let previewReady;
window.addEventListener("message", (e) => {
  if (e.origin === location.origin && e.data?.type === "widget-ready")
    previewReady?.(e.source);
});
function activate(which) {
  previewReady = null;
  const rec = records[current],
    role = access(rec),
    p = rec && projects[rec.source];
  page = !rec
    ? "Users and projects"
    : (which === "Installation" && actor !== "admin") ||
        (which === "Project access" && !canShare(role))
      ? "Project settings"
      : which;
  serial++;
  view.replaceChildren();
  for (const b of $("#tabs").children) {
    b.hidden =
      (b.textContent === "Installation" && actor !== "admin") ||
      (b.textContent === "Project access" && !canShare(role)) ||
      (!rec && b.textContent !== "Users and projects");
    b.setAttribute("aria-pressed", String(b.textContent === page));
  }
  $("#role").textContent = rec
    ? "Current access: " + roleNames[role] + " · Owner: " + rec.owner
    : "No accessible projects. Create your first project below.";
  picker.value = current || "";
  if (page === "Cost dashboard") {
    heading(
      "01 / OVERVIEW",
      "Cost dashboard",
      "Seven fictional days of model usage for " +
        rec.name +
        ". The public widget runs locally and incurs no model charges.",
    );
    const counts = dayCounts.map((n) => n * rec.factor),
      requests = counts.reduce((a, b) => a + b),
      tokens = requests * 240,
      spend = tokens * 0.000002;
    const metrics = el("div");
    metrics.className = "metrics";
    for (const [label, val] of [
      ["Model requests", requests],
      ["Total tokens", tokens.toLocaleString("en-US")],
      ["Estimated cost", "€" + spend.toFixed(2)],
    ])
      metrics.append(card(el("small", label), el("strong", val)));
    view.append(metrics);
    const chart = card(el("h3", "Model requests by day"));
    chart.classList.add("bars");
    counts.forEach((v, i) => {
      const b = el("meter");
      b.min = 0;
      b.max = Math.max(1, ...counts);
      b.value = v;
      b.setAttribute("aria-label", "Day " + (i + 1));
      const row = el("div");
      row.append(el("small", "Day " + (i + 1)), b, el("strong", v));
      chart.append(row);
    });
    view.append(
      chart,
      el(
        "small",
        "Illustrative rate: €2 per million tokens, with 240 tokens per request.",
      ),
    );
  } else if (page === "Conversations") {
    heading(
      "02 / INBOX",
      "Conversations",
      "Example threads for " +
        rec.name +
        ". Messages entered in the widget never appear here.",
    );
    if (!rec.threads.length) {
      view.append(
        card(el("p", "No example conversations for this new project.")),
      );
      return;
    }
    const detail = el("article");
    detail.className = "card";
    const list = el("div");
    list.className = "pills";
    const show = (i) => {
      const [title, q, a] = rec.threads[i];
      detail.replaceChildren(
        el("small", "FICTIONAL THREAD"),
        el("h3", title),
        el("p", q),
        el("blockquote", a),
      );
    };
    rec.threads.forEach(([title], i) =>
      list.append(button(title, () => show(i))),
    );
    view.append(list, detail);
    show(0);
  } else if (page === "Cases") {
    heading(
      "03 / FOLLOW-UP",
      "Cases",
      "Try the workflow with a fictional request. Status changes last for this demo session.",
    );
    if (!rec.caseTitle) {
      view.append(card(el("p", "No cases for this new project.")));
      return;
    }
    const c = card(
      el("small", "CASE 001 · " + rec.name),
      el("h3", rec.caseTitle),
      el(
        "p",
        "A visitor asked for a callback. No contact details are included.",
      ),
    );
    const s = select(["Open", "In progress", "Resolved"]);
    s.value = rec.status;
    s.disabled = !canEdit(role);
    s.onchange = () => (rec.status = s.value);
    c.append(field("Case status", s));
    view.append(c);
  } else if (page === "Project settings") {
    heading(
      "04 / PROJECT",
      "Project settings",
      "Generate a local illustrated avatar, choose a voice and preview the email your project would send. No email leaves the demo.",
    );
    const frame = el("iframe");
    frame.title = "Project widget preview";
    frame.src = "/widget.html?site=" + rec.source;
    const apply = () =>
      frame.contentWindow?.postMessage(
        { type: "profile", profile: rec.profile, projectName: rec.name },
        location.origin,
      );
    previewReady = (source) => {
      if (source === frame.contentWindow) apply();
    };
    if (canEdit(role))
      editor(view, rec.profile, (v) => {
        rec.profile = v;
        apply();
      });
    else readProfile(view, rec.profile);
    view.append(el("h3", "Widget preview"), frame);
  } else if (page === "Public sources") {
    heading(
      "05 / CATALOG",
      "Public sources",
      "These operations and page sections come from the same compiled catalog as the widget. Inspect the result of a real read.",
    );
    const token = serial;
    for (const t of p.topics) {
      const c = card(
        el("small", t.answer ? "PAGE SECTION" : "APPROVED GET"),
        el("h3", t.title),
        el("code", t.source),
        el(
          "p",
          t.fields
            ? "Visible fields · " + t.fields.join(", ")
            : "Approved paragraph",
        ),
      );
      const out = el("pre");
      c.append(
        button("Read " + t.title, async () => {
          try {
            const result = formatAnswer(
              t,
              t.answer ? null : await readPublic(t.source),
            );
            if (token === serial) out.textContent = result;
          } catch {
            out.textContent = "This source is unavailable.";
          }
        }),
        out,
      );
      view.append(c);
    }
  } else if (page === "Project access") {
    heading(
      "TEAM / PERMISSIONS",
      "Project access",
      "Try giving tara read and write, switch to Tara, then switch back to change or remove access. Fictional account IDs: alex, sam and tara.",
    );
    sharing(view, {
      load: async () =>
        Array.from(rec.members, ([user, role]) => ({ user, role })),
      change: (id, grant) => {
        if (
          !canShare(access(rec)) ||
          !accounts.includes(id) ||
          id === rec.owner ||
          id === "admin"
        )
          throw Error(
            "Choose an existing collaborator other than the owner or administrator.",
          );
        if (grant) rec.members.set(id, grant);
        else rec.members.delete(id);
      },
    });
  } else if (page === "Users and projects") {
    heading(
      "06 / DIRECTORY",
      "Users and projects",
      "Each fictional project has an owner and independent settings. Create an example to explore the split.",
    );
    if (actor === "admin")
      view.append(
        card(
          el("h3", "Account directory"),
          el("p", "Administrator · admin / Users · alex, sam, tara"),
        ),
      );
    for (const v of Object.values(records).filter((r) => access(r)))
      view.append(
        card(
          el("strong", v.name),
          el(
            "small",
            "Owner · " + v.owner + " / Source · " + projects[v.source].name,
          ),
        ),
      );
    const newName = el("input"),
      source = select(Object.keys(projects));
    newName.maxLength = 60;
    const info = el("p");
    info.setAttribute("role", "status");
    view.append(
      field("New project name", newName),
      el("p", "New projects belong to " + actor + "."),
      field("Source catalog", source),
      button("Create demo project", () => {
        if (!newName.value.trim()) {
          info.textContent = "Enter a project name.";
          return;
        }
        const id = "demo-" + (Object.keys(records).length + 1);
        records[id] = record(source.value, newName.value.trim(), actor);
        records[id].factor = 0;
        records[id].threads = [];
        records[id].caseTitle = null;
        updatePicker();
        current = id;
        activate("Project settings");
      }),
      info,
    );
  } else {
    heading(
      "07 / ADMIN ONLY",
      "Installation settings",
      "The administrator connects one provider for the installation. Every project inherits it. Project owners cannot add provider keys.",
    );
    view.append(
      card(
        el("small", "PUBLIC DEMO"),
        el("h3", "Local answers"),
        el("p", "No external model or account is connected here."),
      ),
      card(
        el("small", "SELF-HOSTED OPTIONS"),
        el("h3", "OpenAI, Codex or Claude Code"),
        el(
          "p",
          "An administrator configures credentials on the server. Widgets and project settings never receive them.",
        ),
      ),
    );
  }
}
function record(source, name, owner) {
  return {
    source,
    name,
    owner,
    members: new Map(),
    factor: source === "studio" ? 2 : 1,
    profile: baseProfile(),
    status: "Open",
    threads: samples[source] || [
      [
        "Public question",
        "How does this work?",
        "Answers come from public sources.",
      ],
    ],
    caseTitle:
      source === "studio"
        ? "Move a workshop booking"
        : "Review a visitor request",
  };
}
function updatePicker() {
  picker.replaceChildren();
  for (const [id, r] of Object.entries(records))
    if (access(r)) picker.add(new Option(r.name, id));
  if (!Array.from(picker.options).some((o) => o.value === current))
    current = picker.options[0]?.value;
  picker.disabled = !picker.options.length;
}
$("#actor").onchange = () => {
  actor = $("#actor").value;
  updatePicker();
  activate(page);
};
picker.onchange = () => {
  current = picker.value;
  activate(page);
};
for (const name of sections)
  $("#tabs").append(button(name, () => activate(name)));
$("#login button").disabled = false;
$("#login").onsubmit = async (e) => {
  e.preventDefault();
  const valid =
    $("#login-id").value === "demo" && $("#login-password").value === "demo";
  e.target.reset();
  $("#error").textContent = valid ? "" : "Use demo for both fields.";
  if (!valid) return;
  try {
    projects = await readPublic("/projects.json");
    records = Object.fromEntries(
      Object.values(projects).map((p) => [
        p.id,
        record(p.id, p.name, p.id === "workshop" ? "sam" : "alex"),
      ]),
    );
    records.studio?.members.set("tara", "viewer");
    records.studio?.members.set("sam", "editor");
    actor = "admin";
    $("#actor").value = actor;
    current = "studio";
    updatePicker();
    $("#gate").hidden = true;
    $("#desk").hidden = false;
    activate("Cost dashboard");
    $("#tabs button").focus();
  } catch {
    $("#error").textContent = "The demo catalog could not be loaded.";
  }
};
$("#leave").onclick = () => {
  serial++;
  previewReady = null;
  records = null;
  view.replaceChildren();
  picker.replaceChildren();
  $("#desk").hidden = true;
  $("#gate").hidden = false;
  $("#login-id").focus();
};
