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
    "padding:.5rem;border:1px solid #799588;border-radius:1rem;width:min(26rem,90vw);background:white";
  const close = document.createElement("button");
  close.type = "button";
  close.textContent = "Close chat";
  close.style.cssText = "font:inherit;padding:.5rem;cursor:pointer";
  const frame = document.createElement("iframe");
  frame.allow = "display-capture";
  frame.title = "Website chat";
  frame.referrerPolicy = "no-referrer";
  frame.style.cssText =
    "display:block;width:100%;height:min(32rem,72dvh);border:0";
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
