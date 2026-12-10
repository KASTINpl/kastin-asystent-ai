import { canEdit, canShare, roleNames } from "./roles.js";
import { readProfile, sharing } from "./sharing.js";
import { editor, field, el, button, select } from "./settings-editor.js";
const root = document.querySelector("#owner"),
  status = document.querySelector("#status"),
  login = document.querySelector("#owner-login");
let token = "",
  enabled = false;
try {
  const r = await fetch("/runtime.json", { credentials: "omit" });
  enabled = r.ok && (await r.json()).mode === "self-host";
  login.hidden = !enabled;
} catch {}
async function api(url, method = "GET", body) {
  const r = await fetch(url, {
    method,
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!r.ok) {
    const v = await r.json().catch(() => ({}));
    throw Error(v.error || "Check your account and project access.");
  }
  return r.json();
}
async function render() {
  const session = token,
    data = await api("/service/projects");
  if (token !== session) return;
  login.hidden = true;
  root.replaceChildren();
  root.append(
    button("Sign out", () => {
      token = "";
      root.replaceChildren();
      login.hidden = false;
      status.textContent = "";
    }),
  );
  root.append(
    el(
      "p",
      "Signed in as " +
        data.account.id +
        (data.account.admin ? " · Administrator" : ""),
    ),
    el(
      "h2",
      data.account.admin ? "All projects" : "My projects and shared projects",
    ),
  );
  root.append(
    button("Refresh access", () =>
      render().catch((e) => (status.textContent = e.message)),
    ),
  );
  if (data.account.admin) {
    const accounts = el("details");
    accounts.append(el("summary", "Account directory"));
    root.append(accounts);
    const list = el("ul");
    accounts.append(list);
    accounts.ontoggle = async () => {
      if (!accounts.open) return;
      try {
        const result = await api("/service/accounts");
        list.replaceChildren(
          ...result.accounts.map((a) =>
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
  if (!data.projects.length)
    root.append(
      el(
        "p",
        "No projects yet. Create one below or ask an owner to share one with your account ID.",
      ),
    );
  for (const p of data.projects) {
    const d = el("details"),
      s = el("summary", p.name + " · " + p.id + " · " + roleNames[p.access]);
    d.append(s);
    d.append(el("p", "Owner · " + p.owner));
    if (canEdit(p.access))
      editor(d, p.profile, (v) => api("/service/projects/" + p.id, "PUT", v));
    else readProfile(d, p.profile);
    if (canShare(p.access)) {
      const team = el("details");
      team.append(el("summary", "Manage project access"));
      d.append(team);
      const url = "/service/projects/" + p.id + "/members";
      let mounted = false;
      team.ontoggle = () => {
        if (team.open && !mounted) {
          mounted = true;
          sharing(team, {
            load: async () => (await api(url)).members,
            change: (id, role) =>
              api(
                url + "/" + encodeURIComponent(id),
                role ? "PUT" : "DELETE",
                role ? { role } : undefined,
              ),
          });
        }
      };
    }
    const a = el("a", "Open project widget");
    a.href = "/widget.html?site=" + encodeURIComponent(p.id);
    d.append(a);
    root.append(d);
  }
  const id = el("input"),
    name = el("input"),
    source = select(data.sources);
  root.append(
    el("h2", "New project"),
    field("Project ID", id),
    field("Project name", name),
    field("Approved source catalog", source),
    button("Create project", async () => {
      try {
        await api("/service/projects", "POST", {
          id: id.value,
          name: name.value,
          source: source.value,
        });
        await render();
      } catch (e) {
        status.textContent = e.message;
      }
    }),
  );
  root.append(
    el("h2", "Model usage"),
    el(
      "p",
      "Daily totals for projects you can access. CLI workers report call counts only.",
    ),
  );
  for (const u of data.usage)
    root.append(
      el(
        "p",
        [
          u.day,
          u.project,
          u.calls + " calls",
          u.input + " input tokens",
          u.output + " output tokens",
        ].join(" · "),
      ),
    );
}
login.onsubmit = async (e) => {
  e.preventDefault();
  if (!enabled) return;
  token = document.querySelector("#token").value;
  login.reset();
  try {
    await render();
    status.textContent = "";
  } catch (err) {
    token = "";
    status.textContent = err.message;
  }
};
