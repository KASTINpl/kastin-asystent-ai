const examples = [
  [
    "Northline Cycles",
    "Opening hours",
    "Chat",
    "When can I visit?",
    "Tuesday to Saturday, 09:00 to 17:00.",
    "workshop",
  ],
  [
    "Clay House Studio",
    "Pottery workshops",
    "Chat",
    "Which classes do you offer?",
    "Hand-building classes, wheel workshops and open studio sessions.",
    "studio",
  ],
  [
    "Northline Cycles",
    "Repair estimate",
    "Email preview",
    "Can you estimate a repair?",
    "This needs an operator. The example contains no incoming or outgoing mail.",
    "workshop",
  ],
];
const gate = document.querySelector("#gate");
const desk = document.querySelector("#desk");
const records = document.querySelector("#records");
const detail = document.querySelector("#detail");
function select(index) {
  const [business, subject, channel, question, reply, site] = examples[index];
  detail.replaceChildren();
  for (const [tag, text] of [
    ["small", channel + " · fictional thread"],
    ["h2", subject],
    ["h3", business],
    ["p", question],
    ["blockquote", reply],
  ]) {
    const el = document.createElement(tag);
    el.textContent = text;
    detail.append(el);
  }
  const link = document.createElement("a");
  link.href = "/api/" + site + ".json";
  link.textContent = "Inspect the public data ↗";
  detail.append(link);
  Array.from(records.children).forEach((el, i) =>
    el.setAttribute("aria-pressed", String(i === index)),
  );
}
examples.forEach(([business, subject], i) => {
  const button = document.createElement("button");
  button.textContent = business + " · " + subject;
  button.addEventListener("click", () => select(i));
  records.append(button);
});
document.querySelector("#login button").disabled = false;
document.querySelector("#login").addEventListener("submit", (event) => {
  event.preventDefault();
  const password = document.querySelector("#login-password");
  const valid =
    document.querySelector("#login-id").value === "demo" &&
    password.value === "demo";
  event.target.reset();
  document.querySelector("#error").textContent = valid
    ? ""
    : "Use demo for both fields.";
  if (!valid) return;
  gate.hidden = true;
  desk.hidden = false;
  select(0);
  records.firstElementChild.focus();
});
document.querySelector("#leave").addEventListener("click", () => {
  desk.hidden = true;
  gate.hidden = false;
  document.querySelector("#login-id").focus();
});
