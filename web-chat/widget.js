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

// Keep the first visible message even if all messages briefly fit on screen.
// A null anchor follows the end. Browser clamping during resize is not a user scroll.
let anchor = null;
let layout;
function followEnd() {
  anchor = null;
  thread.scrollTop = thread.scrollHeight;
}
thread.addEventListener("scroll", () => {
  if (
    !layout ||
    layout.width !== thread.clientWidth ||
    layout.height !== thread.clientHeight ||
    layout.top === thread.scrollTop
  )
    return;
  layout.top = thread.scrollTop;
  if (thread.scrollHeight - layout.top - layout.height <= 2) {
    anchor = null;
    return;
  }
  const top = thread.getBoundingClientRect().top;
  for (const node of thread.children) {
    const rect = node.getBoundingClientRect();
    if (rect.height && rect.bottom > top) {
      anchor = {
        node,
        fraction: Math.max(0, top - rect.top) / rect.height,
        gap: Math.max(0, rect.top - top),
      };
      break;
    }
  }
});
new ResizeObserver(() => {
  const { clientWidth: width, clientHeight: height } = thread;
  if (!height) return;
  if (anchor?.node.isConnected) {
    const rect = anchor.node.getBoundingClientRect();
    thread.scrollTop +=
      rect.top -
      thread.getBoundingClientRect().top +
      rect.height * anchor.fraction -
      anchor.gap;
  } else followEnd();
  layout = { width, height, top: thread.scrollTop };
}).observe(thread);

// In an embed the host already sizes the iframe to the space above the keyboard.
if (window === parent && window.visualViewport) {
  const viewport = window.visualViewport;
  const chat = document.body;
  // A fixed body inside an iframe can prevent the host from scrolling to a focused question.
  chat.classList.add("standalone");
  function fit() {
    if (viewport.scale !== 1 || viewport.height <= 0) {
      chat.style.height = "";
      chat.style.top = "";
      return;
    }
    chat.style.height = viewport.height + "px";
    chat.style.top = Math.max(0, viewport.offsetTop) + "px";
  }
  viewport.addEventListener("resize", fit);
  viewport.addEventListener("scroll", fit);
  fit();
}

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
  // Start a long reply at its first line, even above a landscape keyboard.
  if (
    role === "reply" &&
    thread.clientHeight &&
    el.offsetHeight > thread.clientHeight
  ) {
    anchor = { node: el, fraction: 0, gap: 0 };
    thread.scrollTop = el.offsetTop;
  } else followEnd();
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
const input = $("#question");
let revision = 0;
input.addEventListener("input", () => revision++);
function setBusy(value) {
  busy = value;
  $("#send").disabled = value || !project;
  for (const button of document.querySelectorAll("#choices button, .retry"))
    button.disabled = value;
}
function retry(box, action) {
  const button = document.createElement("button");
  button.className = "retry";
  button.textContent = "Try again";
  button.onclick = action;
  box.append(button);
  followEnd();
}
let pending;
async function answer(text, chosen, typed = false) {
  if (busy) return;
  const same = pending && pending.text === text && pending.chosen === chosen;
  const restoring =
    same &&
    pending.restored &&
    pending.revision === revision &&
    input.value === pending.draft;
  const draft = typed || restoring ? input.value : "";
  const submittedAt = revision;
  if (typed || restoring) input.value = "";
  if (same) pending.box.remove();
  else {
    pending?.box.querySelector(".retry")?.remove();
    message(text, "visitor");
  }
  pending = null;
  setBusy(true);
  let topic;
  try {
    topic = chosen || (await runtime.classify(text, $("#use-model").checked));
    if (!topic) {
      message(
        runtime.questions
          ? "This demo only answers the questions listed below. Tap one or type it as shown."
          : "Please choose one of the topics below. I could not match this question to a public source.",
        "reply",
      );
      return;
    }
    const data = topic.answer
      ? undefined
      : (cache.get(topic.source) ?? (await readPublic(topic.source)));
    const reply = formatAnswer(topic, data);
    if (!topic.answer) cache.set(topic.source, data);
    message(styleAnswer(assistant, reply), "reply", topic.source);
  } catch {
    // Restore only the draft we submitted. Do not overwrite edits made while waiting.
    if (topic) cache.delete(topic.source);
    const restore = Boolean(draft) && revision === submittedAt && !input.value;
    if (restore) input.value = draft;
    const box = message(
      runtime.questions
        ? "The demo data is unavailable."
        : "The source or model is unavailable.",
      "reply",
    );
    pending = {
      text,
      chosen,
      box,
      draft,
      restored: restore,
      revision: submittedAt,
    };
    retry(box, () => answer(text, chosen));
  } finally {
    setBusy(false);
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
  const sources = new Set(
    project.topics.filter((t) => !t.answer).map((t) => t.source),
  );
  await Promise.allSettled(
    [...sources].map(async (source) => {
      cache.set(source, await readPublic(source));
    }),
  );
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
  if (parent !== window)
    parent.postMessage({ type: "widget-ready" }, location.origin);
}
$("#ask").onsubmit = (e) => {
  e.preventDefault();
  const text = input.value.trim();
  if (project && text && !busy) {
    void answer(text, undefined, true);
  }
};
setupDrawing((canvas) => {
  const box = message("Annotated image · local attachment", "visitor");
  box.append(canvas);
  followEnd();
});
async function start() {
  setBusy(true);
  try {
    await load();
  } catch {
    const box = message(
      "This project is unavailable. Check the project name or connection.",
      "reply",
    );
    retry(box, () => {
      box.remove();
      void start();
    });
  } finally {
    setBusy(false);
  }
}
void start();
