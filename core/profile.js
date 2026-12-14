export const tones = ["Concise", "Friendly", "Formal"];
export const personas = ["Neutral", "Woman", "Man"];
export const baseProfile = () => ({
  name: "Studio guide",
  tone: "Concise",
  persona: "Neutral",
  seed: 1,
  lead: "",
  subject: "Re: {{topic}}",
  body: "Hello,\n\n{{answer}}\n\n{{name}}",
});
export function profile(input) {
  const keys = Object.keys(baseProfile());
  if (!input || Object.keys(input).some((k) => !keys.includes(k)))
    throw Error("Unknown project setting");
  const p = { ...baseProfile(), ...input };
  if (
    typeof p.name !== "string" ||
    !p.name.trim() ||
    p.name.length > 60 ||
    !tones.includes(p.tone) ||
    !personas.includes(p.persona) ||
    !Number.isInteger(p.seed) ||
    p.seed < 0 ||
    p.seed > 65535
  )
    throw Error("Invalid assistant profile");
  if (
    typeof p.lead !== "string" ||
    p.lead.length > 100 ||
    /[\r\n]/.test(p.lead)
  )
    throw Error("Invalid reply opening");
  for (const [k, max] of [
    ["subject", 120],
    ["body", 1500],
  ]) {
    if (
      typeof p[k] !== "string" ||
      !p[k].trim() ||
      p[k].length > max ||
      (k === "subject" && /[\r\n]/.test(p[k])) ||
      [...p[k].matchAll(/{{(.*?)}}/gs)].some(
        (m) => !["name", "topic", "answer"].includes(m[1]),
      )
    )
      throw Error("Use the listed template fields");
  }
  if (!p.body.includes("{{answer}}") || p.subject.includes("{{answer}}"))
    throw Error("Keep the answer in the email body");
  return p;
}
export function template(text, vars) {
  return text.replace(/{{(name|topic|answer)}}/g, (_, k) =>
    String(vars[k] ?? ""),
  );
}
export function styleAnswer(p, text) {
  return (
    (p.lead
      ? p.lead + " "
      : p.tone === "Friendly"
        ? "Happy to help! "
        : p.tone === "Formal"
          ? "According to our published information, "
          : "") + text
  );
}
export function avatar(canvas, p) {
  const c = canvas.getContext("2d"),
    n = p.seed,
    colors = ["#426558", "#754938", "#565383", "#305d75", "#774461"];
  const circle = (x, y, r, color) => {
    c.fillStyle = color;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
  };
  c.clearRect(0, 0, 80, 80);
  c.fillStyle = ["#f1e7d2", "#e4eacf", "#d5e7ee"][n % 3];
  c.fillRect(0, 0, 80, 80);
  const hair = ["#302c29", "#694835", "#55433d", "#92715a"][
      Math.floor(n / 3) % 4
    ],
    skin = ["#d9aa86", "#a57250", "#ebc4a4", "#885c47"][Math.floor(n / 7) % 4];
  circle(40, 78, 27, colors[n % 5]);
  circle(40, 34, 22, hair);
  circle(40, 38, 18, skin);
  circle(33, 38, 1.8, "#352c27");
  circle(47, 38, 1.8, "#352c27");
  c.strokeStyle = "#69483c";
  c.lineWidth = 2;
  c.beginPath();
  c.arc(40, 45, 5, 0, Math.PI);
  c.stroke();
  circle(28, 21, 8, hair);
  if (n % 2) circle(49, 20, 7, hair);
}
