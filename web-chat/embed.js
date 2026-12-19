(() => {
  const script = document.currentScript;
  const url = new URL("widget.html", script.src);
  url.searchParams.set("site", script.dataset.site || "workshop");
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = "Open chat";
  button.style.cssText =
    "position:fixed;bottom:1rem;right:1rem;z-index:10000;background:#183c32;color:white;padding:1rem 1.4rem;border:0;border-radius:2rem;font:bold 1rem system-ui;cursor:pointer";
  const dialog = document.createElement("dialog");
  dialog.setAttribute("aria-label", "Website chat");
  dialog.style.cssText =
    "padding:0;border:0;border-radius:1rem;width:min(26rem,95vw);max-width:95vw;max-height:96dvh;background:#193e35";
  const close = document.createElement("button");
  close.type = "button";
  close.textContent = "Close chat";
  close.style.cssText =
    "display:block;margin-left:auto;font:600 .9rem system-ui;padding:.65rem 1rem;cursor:pointer;background:transparent;color:white;border:0;text-decoration:underline;text-underline-offset:.2em;outline-offset:-4px";
  const frame = document.createElement("iframe");
  frame.allow = "display-capture";
  frame.title = "Website chat";
  frame.referrerPolicy = "no-referrer";
  frame.style.cssText =
    "display:block;width:100%;height:min(34rem,calc(96dvh - 2.75rem));border:0;border-radius:0";
  dialog.append(close, frame);
  const mount = () => document.body.append(button, dialog);
  if (document.body) mount();
  else document.addEventListener("DOMContentLoaded", mount, { once: true });
  button.addEventListener("click", () => {
    if (!frame.hasAttribute("src")) frame.src = url.href;
    dialog.showModal();
  });
  close.addEventListener("click", () => dialog.close());
})();
