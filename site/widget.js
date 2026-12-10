import { pickTopic, formatAnswer, readPublic } from "./answers.js";
import { baseProfile, profile, styleAnswer, avatar } from "./profile.js";
import { setupDrawing } from "./drawing.js";
const $ = (s) => document.querySelector(s),
  requested = new URLSearchParams(location.search).get("site") || "workshop";
const thread = $("#thread");
let assistant = baseProfile(),
  project,
  runtime,
  cache = new Map(),
  busy = false;
function message(text, role, source) {
  const el = document.createElement("div");
  el.className = "msg " + role;
  el.textContent = text;
  if (source) {
    const a = document.createElement("a");
    a.href = source;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.textContent = "Source · " + source;
    el.append(a);
  }
  if (thread.children.length >= 60) thread.firstElementChild.remove();
  thread.append(el);
  thread.scrollTop = thread.scrollHeight;
  return el;
}
function paint() {
  avatar($("#portrait"), assistant);
  $("#byline").textContent =
    assistant.name + " · " + assistant.tone + " · " + assistant.persona;
}
window.addEventListener("message", (e) => {
  if (
    e.origin !== location.origin ||
    e.source !== parent ||
    e.data?.type !== "profile"
  )
    return;
  try {
    assistant = profile(e.data.profile);
    if (
      project &&
      typeof e.data.projectName === "string" &&
      e.data.projectName.trim() &&
      e.data.projectName.length <= 60
    ) {
      $("#business").textContent = e.data.projectName;
      const greeting = thread.querySelector("[data-welcome]");
      if (greeting)
        greeting.textContent =
          "Welcome to " + e.data.projectName + ". What would you like to know?";
    }
    paint();
  } catch {}
});
async function answer(text, chosen) {
  if (busy) return;
  message(text, "visitor");
  busy = true;
  $("#ask button").disabled = true;
  try {
    let topic = chosen || pickTopic(project, text);
    if (!chosen && runtime.model && $("#use-model").checked) {
      const r = await fetch("/service/classify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ project: requested, question: text }),
        signal: AbortSignal.timeout(32000),
      });
      if (!r.ok) throw Error();
      const v = await r.json();
      topic = project.topics.find((t) => t.title === v.title);
    }
    if (!topic) {
      message(
        "Please choose one of the topics below. I could not match this question to a public source.",
        "reply",
      );
      return;
    }
    if (!topic.answer && !cache.has(topic.source))
      cache.set(topic.source, await readPublic(topic.source));
    message(
      styleAnswer(assistant, formatAnswer(topic, cache.get(topic.source))),
      "reply",
      topic.source,
    );
  } catch {
    message(
      "The source or model is unavailable. Try a suggested question again.",
      "reply",
    );
  } finally {
    busy = false;
    $("#ask button").disabled = false;
  }
}
async function load() {
  const mode = await readPublic("/runtime.json");
  runtime = mode;
  if (mode.mode === "self-host") {
    project = await readPublic(
      "/service/widget/" + encodeURIComponent(requested),
    );
  } else {
    const projects = await readPublic("/projects.json");
    if (!Object.hasOwn(projects, requested)) throw Error();
    project = projects[requested];
  }
  assistant = profile(project.profile || {});
  paint();
  $("#business").textContent = project.name;
  $("#consent").hidden = !mode.model;
  message(
    "Welcome to " + project.name + ". What would you like to know?",
    "reply",
  ).dataset.welcome = "";
  for (const source of new Set(
    project.topics.filter((t) => !t.answer).map((t) => t.source),
  )) {
    try {
      cache.set(source, await readPublic(source));
    } catch {}
  }
  for (const topic of project.topics) {
    const b = document.createElement("button");
    b.textContent = topic.title;
    b.onclick = () => answer(topic.title, topic);
    $("#choices").append(b);
  }
  $("#ask button").disabled = false;
  if (parent !== window)
    parent.postMessage({ type: "widget-ready" }, location.origin);
}
$("#ask").onsubmit = (e) => {
  e.preventDefault();
  const input = $("#question"),
    text = input.value.trim();
  if (project && text && !busy) {
    input.value = "";
    void answer(text);
  }
};
setupDrawing((canvas) => {
  const box = message("Annotated image · local attachment", "visitor");
  box.append(canvas);
  thread.scrollTop = thread.scrollHeight;
});
load().catch(() =>
  message(
    "This project is unavailable. Check the project name and reload.",
    "reply",
  ),
);
