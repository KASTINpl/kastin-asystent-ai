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
  if (!r.ok)
    throw Error("Check your token, project ID and service configuration.");
  return r.json();
}
async function render() {
  const data = await api("/service/projects");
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
  for (const p of data.projects) {
    const d = el("details"),
      s = el("summary", p.name + " · " + p.id);
    d.append(s);
    editor(d, p.profile, (v) => api("/service/projects/" + p.id, "PUT", v));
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
      "Daily totals for your projects. CLI workers report call counts only.",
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
