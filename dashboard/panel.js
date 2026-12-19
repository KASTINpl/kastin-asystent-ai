import { canEdit, canShare, roleNames } from "./roles.js";
import { readProfile, sharing } from "./sharing.js";
import { workspace } from "./workspace.js";
import { editor, el, button, field, select } from "./settings-editor.js";
import { readPublic, formatAnswer } from "./answers.js";
const $ = (s) => document.querySelector(s),
  view = $("#view"),
  picker = $("#project");
const demo = !!$("#actor");
let session,
  data,
  projects,
  records,
  current,
  page,
  serial = 0,
  request = 0;
const sections = [
  ...(demo ? ["Cost dashboard", "Conversations", "Cases"] : ["Model usage"]),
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
    role = rec?.access,
    p = rec && projects[rec.source];
  page = !rec
    ? "Users and projects"
    : (which === "Installation" && !data.account.admin) ||
        (which === "Project access" && !canShare(role))
      ? "Project settings"
      : which;
  serial++;
  view.replaceChildren();
  for (const b of $("#tabs").children) {
    b.hidden =
      (b.textContent === "Installation" && !data.account.admin) ||
      (b.textContent === "Project access" && !canShare(role)) ||
      (!rec && b.textContent !== "Users and projects");
    b.setAttribute("aria-pressed", String(b.textContent === page));
  }
  $("#role").textContent = rec
    ? "Current access: " + roleNames[role] + " · Owner: " + rec.owner
    : "No accessible projects. Create your first project below.";
  picker.value = current || "";
  if (page === "Model usage") {
    heading(
      "01 / OVERVIEW",
      "Model usage",
      "Daily totals for " + rec.name + ". CLI workers only report calls.",
    );
    const usage = data.usage.filter((u) => u.project === current);
    if (!usage.length)
      view.append(card(el("p", "No recent model calls for this project.")));
    for (const u of usage)
      view.append(
        card(
          el("strong", u.day),
          el(
            "p",
            [
              u.calls + " calls",
              u.input + " input tokens",
              u.output + " output tokens",
            ].join(" · "),
          ),
        ),
      );
  } else if (page === "Cost dashboard") {
    heading(
      "01 / OVERVIEW",
      "Cost dashboard",
      "Seven fictional days of model usage for " +
        rec.name +
        ". The public widget runs locally and incurs no model charges.",
    );
    const counts = rec.counts,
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
      for (const [index, item] of Array.from(list.children).entries())
        item.setAttribute("aria-pressed", String(index === i));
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
    s.onchange = () => {
      rec.status = s.value;
      session.setStatus(rec.id, s.value);
    };
    c.append(field("Case status", s));
    view.append(c);
  } else if (page === "Project settings") {
    heading(
      "04 / PROJECT",
      "Project settings",
      "Generate a local illustrated avatar, choose a voice and preview the email your project would send. The preview sends no email.",
    );
    const frame = el("iframe");
    frame.title = "Project widget preview";
    frame.src = "/widget.html?site=" + (demo ? rec.source : rec.id);
    const apply = () => {
      const { name, tone, persona, seed, lead } = rec.profile;
      frame.contentWindow?.postMessage(
        {
          type: "profile",
          profile: { name, tone, persona, seed, lead },
          projectName: rec.name,
        },
        location.origin,
      );
    };
    previewReady = (source) => {
      if (source === frame.contentWindow) apply();
    };
    if (canEdit(role))
      editor(view, rec.profile, async (v) => {
        await session.save(rec.id, v);
        if (!frame.isConnected) return;
        rec.profile = v;
        apply();
      });
    else readProfile(view, rec.profile);
    if (!demo) {
      const link = el("a", "Open project widget");
      link.href = frame.src;
      view.append(
        link,
        el("h3", "Embed on your website"),
        el(
          "pre",
          `<script defer src="${location.origin}/embed.js" data-site="${rec.id}"></script>`,
        ),
      );
    }
    view.append(el("h3", "Widget preview"), frame);
  } else if (page === "Public sources") {
    heading(
      "05 / CATALOG",
      "Public sources",
      "These operations and page sections come from the same compiled catalog as the widget. Inspect the result of a real read.",
    );
    const token = serial;
    if (!p) {
      view.append(el("p", "Source catalog unavailable."));
      return;
    }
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
      demo
        ? "Try giving tara read and write, switch to Tara, then switch back to change or remove access."
        : "Share this project with another account on this installation.",
    );
    sharing(view, session.team(rec.id));
  } else if (page === "Users and projects") {
    heading(
      "06 / DIRECTORY",
      "Users and projects",
      "Each project has an owner and independent settings.",
    );
    if (data.account.admin) {
      const accounts = el("details");
      accounts.append(el("summary", "Account directory"));
      const list = el("ul");
      accounts.append(list);
      view.append(accounts);
      accounts.ontoggle = async () => {
        if (!accounts.open) return;
        try {
          const result = await session.accounts();
          list.replaceChildren(
            ...result.map((a) =>
              el(
                "li",
                a.id +
                  " · " +
                  (a.admin ? "Administrator" : "User") +
                  " · Projects owned: " +
                  a.owned,
              ),
            ),
          );
        } catch (e) {
          list.textContent = e.message;
        }
      };
    }
    for (const v of data.projects)
      view.append(
        card(
          button(v.name + " · " + v.id + " · " + roleNames[v.access], () => {
            current = v.id;
            activate("Project settings");
          }),
          el(
            "small",
            "Owner · " +
              v.owner +
              " / Source · " +
              (projects[v.source]?.name || v.source),
          ),
        ),
      );
    const newName = el("input"),
      projectId = el("input"),
      source = select(data.sources),
      info = el("p");
    newName.maxLength = 60;
    projectId.maxLength = 40;
    info.setAttribute("role", "status");
    const form = card(el("h3", "New project"));
    form.classList.add("editor");
    if (!demo) form.append(field("Project ID", projectId));
    form.append(
      field(demo ? "New project name" : "Project name", newName),
      el("p", "New projects belong to " + data.account.id + "."),
      field("Approved source catalog", source),
      button(demo ? "Create demo project" : "Create project", async (e) => {
        const submit = e.currentTarget;
        const id = projectId.value.trim(),
          name = newName.value.trim();
        if (!name) {
          info.textContent = "Enter a project name.";
          return;
        }
        submit.disabled = true;
        try {
          const created = await session.create({
            id,
            name,
            source: source.value,
          });
          if (form.isConnected)
            await refresh("Project settings", demo ? created : id);
        } catch (e) {
          info.textContent = e.message;
        } finally {
          submit.disabled = false;
        }
      }),
      info,
    );
    view.append(form);
  } else {
    heading(
      "07 / ADMIN ONLY",
      "Installation settings",
      "The administrator connects one provider for the installation. Every project inherits it.",
    );
    if (demo)
      view.append(
        card(
          el("small", "PUBLIC DEMO"),
          el("h3", "Local answers"),
          el("p", "No external model or account is connected here."),
        ),
      );
    view.append(
      card(
        el("h3", "OpenAI, Codex or Claude Code"),
        el(
          "p",
          "An administrator configures credentials on the server. Widgets and project settings never receive them.",
        ),
      ),
    );
  }
}

async function refresh(which = page, id = current) {
  const version = ++request;
  const next = await session.list();
  if (version !== request) return;
  data = next;
  records = Object.fromEntries(data.projects.map((r) => [r.id, r]));
  picker.replaceChildren();
  for (const p of data.projects)
    picker.add(
      new Option(p.name + " · " + p.id + " · " + roleNames[p.access], p.id),
    );
  current = Object.hasOwn(records, id) ? id : picker.options[0]?.value;
  picker.disabled = !picker.options.length;
  if (!demo)
    $("#account").textContent =
      "Signed in as " +
      data.account.id +
      (data.account.admin ? " · Administrator" : "");
  activate(which);
}
if (demo)
  $("#actor").onchange = () => {
    session.switchAccount($("#actor").value);
    refresh();
  };
else
  $("#refresh").onclick = async () => {
    try {
      await refresh();
      $("#status").textContent = "";
    } catch (e) {
      $("#status").textContent = e.message;
    }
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
    !demo ||
    ($("#login-id").value === "demo" && $("#login-password").value === "demo");
  const token = demo ? null : $("#token").value;
  e.target.reset();
  $("#error").textContent = valid ? "" : "Use demo for both fields.";
  if (!valid) return;
  $("#login button").disabled = true;
  try {
    projects = await readPublic("/projects.json");
    session = workspace(demo ? projects : token);
    if (demo) $("#actor").value = "admin";
    await refresh(
      demo ? "Cost dashboard" : "Users and projects",
      demo ? "studio" : null,
    );
    $("#gate").hidden = true;
    $("#desk").hidden = false;
    $('#tabs button[aria-pressed="true"]').focus();
  } catch (e) {
    session = null;
    $("#error").textContent = demo
      ? "The demo catalog could not be loaded."
      : e.message;
  } finally {
    $("#login button").disabled = false;
  }
};
$("#leave").onclick = () => {
  request++;
  serial++;
  previewReady = null;
  session = data = records = current = null;
  view.replaceChildren();
  picker.replaceChildren();
  $("#role").textContent = "";
  if (!demo) {
    $("#account").textContent = "";
    $("#status").textContent = "";
  }
  $("#desk").hidden = true;
  $("#gate").hidden = false;
  $(demo ? "#login-id" : "#token").focus();
};
