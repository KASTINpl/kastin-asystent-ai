import { pickPublicFields } from "./public-fields.mjs";
const site =
  new URLSearchParams(location.search).get("site") === "studio"
    ? "studio"
    : "workshop";
const path = "/api/" + site + ".json";
const key = "GET " + path;
const schema = {
  endpoints: [
    { key, method: "get", fields: ["name", "hours", "location", "services"] },
  ],
};
const topics = [
  {
    title: "Opening hours",
    field: "hours",
    match: /\b(hours?|open|closes?|when)\b/i,
  },
  {
    title: "Services",
    field: "services",
    match: /\b(offer|services?|classes|repairs?|workshops?)\b/i,
  },
  {
    title: "Location",
    field: "location",
    match: /\b(location|address|where|find)\b/i,
  },
];
const form = document.querySelector("#ask");
const input = document.querySelector("#question");
const thread = document.querySelector("#thread");
function message(text, role, source = false) {
  const item = document.createElement("div");
  item.className = "msg " + role;
  item.textContent = text;
  if (source) {
    const link = document.createElement("a");
    link.href = path;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = "Source · " + key + " ↗";
    item.append(link);
  }
  thread.append(item);
  thread.scrollTop = thread.scrollHeight;
}
let facts;
async function load() {
  const result = await fetch(path, {
    credentials: "omit",
    referrerPolicy: "no-referrer",
  });
  if (!result.ok) throw new Error("Data unavailable");
  facts = pickPublicFields(
    schema,
    key,
    schema.endpoints[0].fields,
    await result.json(),
  );
  document.querySelector("#business").textContent = facts.name;
  message(
    "Welcome to " + facts.name + ". What would you like to know?",
    "reply",
  );
  for (const topic of topics) {
    const button = document.createElement("button");
    button.textContent = topic.title;
    button.addEventListener("click", () => answer(topic.title));
    document.querySelector("#choices").append(button);
  }
  form.querySelector("button").disabled = false;
}
function answer(text) {
  const topic = topics.find((item) => item.match.test(text));
  message(text, "visitor");
  if (topic) message(facts[topic.field] + ".", "reply", true);
  else
    message(
      "The public API covers opening hours, services and location. Please choose one of those topics.",
      "reply",
    );
}
form.addEventListener("submit", (event) => {
  event.preventDefault();
  const question = input.value.trim();
  if (facts && question) answer(question);
  input.value = "";
  input.focus();
});
load().catch(() =>
  message("Public data is unavailable. Reload to try again.", "reply"),
);
