import {
  baseProfile,
  profile,
  template,
  styleAnswer,
  avatar,
  tones,
  personas,
} from "./profile.js";
export function el(tag, text) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  return node;
}
export function button(text, run) {
  const b = el("button", text);
  b.type = "button";
  b.onclick = run;
  return b;
}
export function field(label, control) {
  const l = el("label", label);
  l.append(control);
  return l;
}
export function select(values) {
  const s = el("select");
  for (const v of values) s.add(new Option(v, v));
  return s;
}
export function editor(root, value, onSave) {
  const form = el("form");
  form.className = "editor card";
  const name = el("input"),
    persona = select(personas),
    tone = select(tones),
    lead = el("input"),
    subject = el("input"),
    body = el("textarea");
  let seed = value.seed;
  lead.maxLength = 100;
  lead.value = value.lead || "";
  name.maxLength = 60;
  subject.maxLength = 120;
  body.maxLength = 1500;
  body.rows = 4;
  name.value = value.name;
  persona.value = value.persona;
  tone.value = value.tone;
  subject.value = value.subject;
  body.value = value.body;
  const canvas = el("canvas");
  canvas.width = canvas.height = 80;
  canvas.className = "avatar";
  canvas.setAttribute("aria-label", "Generated project avatar");
  canvas.setAttribute("role", "img");
  const sample = el("blockquote"),
    mail = el("pre"),
    status = el("p");
  status.setAttribute("role", "status");
  const get = () => ({
    name: name.value,
    persona: persona.value,
    tone: tone.value,
    lead: lead.value,
    subject: subject.value,
    body: body.value,
    seed,
  });
  function preview() {
    const p = get(),
      answer = styleAnswer(p, "Wheel basics starts at 10:00.");
    avatar(canvas, p);
    sample.textContent =
      p.name + " · " + p.persona + " · " + p.tone + "\n" + answer;
    const vars = { name: p.name, topic: "Saturday classes", answer };
    mail.textContent =
      template(p.subject, vars) + "\n\n" + template(p.body, vars);
  }
  const controls = el("div");
  controls.className = "controls";
  controls.append(
    button("Generate avatar", () => {
      seed = crypto.getRandomValues(new Uint16Array(1))[0];
      preview();
    }),
    button("Generate reply style", () => {
      const options = {
        Concise: ["In brief:", "Quick answer:"],
        Friendly: ["Happy to help!", "Here is what I found for you."],
        Formal: [
          "Our published information states:",
          "Please see the following details.",
        ],
      };
      const variants = options[tone.value];
      lead.value =
        variants[(variants.indexOf(lead.value) + 1) % variants.length];
      preview();
      status.textContent = "A new reply opening is ready to preview.";
    }),
  );
  form.append(
    el("h3", "Assistant profile"),
    canvas,
    field("Assistant name", name),
    field("Persona", persona),
    field("Reply style", tone),
    field("Reply opening", lead),
    controls,
    sample,
    el("h3", "Email template"),
    el("small", "Available fields: {{topic}}, {{answer}} and {{name}}."),
    field("Email subject", subject),
    field("Email body", body),
    el("strong", "Email preview"),
    mail,
  );
  const save = el("button", "Apply project settings");
  save.type = "submit";
  form.append(save, status);
  form.oninput = preview;
  form.onsubmit = async (e) => {
    e.preventDefault();
    save.disabled = true;
    try {
      await onSave(profile(get()));
      status.textContent = "Project settings applied.";
    } catch (err) {
      status.textContent = err.message || "Settings could not be applied.";
    } finally {
      save.disabled = false;
    }
  };
  root.append(form);
  preview();
}
