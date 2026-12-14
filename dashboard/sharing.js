import { button, el, field, select } from "./settings-editor.js";
import { roleNames } from "./roles.js";
export function readProfile(root, p) {
  const box = el("section");
  box.className = "card";
  box.append(
    el("small", "READ ONLY"),
    el("h3", p.name),
    el("p", [p.persona, p.tone, p.lead].filter(Boolean).join(" · ")),
    el("h4", "Email template"),
    el("pre", p.subject + "\n\n" + p.body),
  );
  root.append(box);
}
export function sharing(root, { load, change }) {
  const box = el("section");
  box.className = "card editor";
  box.append(
    el("h3", "Project access"),
    el(
      "p",
      "Enter an existing account ID. Read and write allows changes to project settings. Only the owner and administrators can change access.",
    ),
  );
  const target = el("input");
  target.maxLength = 40;
  target.autocomplete = "off";
  const choose = select(["viewer", "editor"]);
  for (const o of choose.options) o.textContent = roleNames[o.value];
  const status = el("p");
  status.setAttribute("role", "status");
  const list = el("div");
  async function render() {
    const members = await load();
    list.replaceChildren();
    if (!members.length) list.append(el("p", "No collaborators yet."));
    for (const m of members) {
      const row = el("div");
      row.className = "controls";
      row.append(
        el("strong", m.user + " · " + roleNames[m.role]),
        button("Change " + m.user, () => {
          target.value = m.user;
          choose.value = m.role;
          choose.focus();
        }),
        button("Remove " + m.user, () => save(m.user, null)),
      );
      list.append(row);
    }
  }
  let busy = false;
  async function save(id, role) {
    if (busy) return;
    busy = true;
    try {
      await change(id, role);
      await render();
      status.textContent = role
        ? "Access updated for " + id + "."
        : "Access removed for " + id + ".";
      target.value = "";
    } catch (e) {
      status.textContent = e.message;
    } finally {
      busy = false;
    }
  }
  const form = el("form");
  form.className = "editor";
  target.required = true;
  target.pattern = "[a-z][a-z0-9\\-]{0,39}";
  const submit = el("button", "Save access");
  form.append(
    field("Account ID", target),
    field("Access level", choose),
    submit,
  );
  form.onsubmit = (e) => {
    e.preventDefault();
    void save(target.value.trim(), choose.value);
  };
  box.append(list, form, status);
  root.append(box);
  render().catch((e) => (status.textContent = e.message));
}
