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
function welcome(name) {
  return runtime.questions
    ? "Welcome to " +
        name +
        ". This demo has no AI. Tap or type a question from the list below."
    : "Welcome to " + name + ". What would you like to know?";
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
      if (greeting) greeting.textContent = welcome(e.data.projectName);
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
        runtime.questions
          ? "This demo only answers the questions listed below. Tap one or type it as shown."
          : "Please choose one of the topics below. I could not match this question to a public source.",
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
      runtime.questions
        ? "The demo data is unavailable. Please reload the page."
        : "The source or model is unavailable. Try a suggested question again.",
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
  message(welcome(project.name), "reply").dataset.welcome = "";
  for (const source of new Set(
    project.topics.filter((t) => !t.answer).map((t) => t.source),
  )) {
    try {
      cache.set(source, await readPublic(source));
    } catch {}
  }
  const choices = $("#choices");
  if (runtime.questions) {
    choices.classList.add("demo-questions");
    choices.setAttribute("aria-label", "Available demo questions");
    $("#question").placeholder = "Type a listed question";
  }
  for (const item of runtime.questions ?? project.topics) {
    const b = document.createElement("button");
    if (typeof item === "string") {
      b.textContent = item;
      b.onclick = () => answer(item);
    } else {
      b.textContent = item.title;
      b.onclick = () => answer(item.title, item);
    }
    choices.append(b);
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
