import { connectChat } from "./chat-adapter.js";
import { formatAnswer, readPublic } from "./answers.js";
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
  thread.scrollTop = el.offsetTop;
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
  $("#send").disabled = true;
  try {
    const topic =
      chosen || (await runtime.classify(text, $("#use-model").checked));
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
    $("#send").disabled = false;
  }
}
async function load() {
  runtime = await connectChat(requested);
  project = runtime.project;
  assistant = profile(project.profile || {});
  paint();
  $("#business").textContent = project.name;
  $("#consent").hidden = !runtime.model;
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
  if (runtime.suggestions?.length) {
    const example = document.createElement("button");
    let index = 0;
    example.className = "example";
    example.textContent = "Try a sample question";
    example.onclick = () => {
      const text = runtime.suggestions[index++ % runtime.suggestions.length];
      void answer(text);
    };
    $("#choices").append(example);
  }
  $("#send").disabled = false;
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
