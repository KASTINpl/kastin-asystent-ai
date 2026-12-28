(() => {
  const script = document.currentScript;
  const url = new URL("widget.html", script.src);
  url.searchParams.set("site", script.dataset.site || "workshop");
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = "Open chat";
  button.setAttribute("aria-haspopup", "dialog");
  button.style.cssText =
    "position:fixed;bottom:1rem;right:1rem;z-index:10000;background:#183c32;color:white;padding:1rem 1.4rem;border:0;border-radius:2rem;font:bold 1rem system-ui;cursor:pointer";
  const dialog = document.createElement("dialog");
  dialog.setAttribute("aria-label", "Website chat");
  dialog.style.cssText =
    "position:fixed;inset:auto;margin:0;padding:0;border:0;max-width:none;max-height:none;overflow:hidden;background:#193e35";
  const controls = document.createElement("div");
  controls.style.cssText =
    "display:flex;justify-content:flex-end;align-items:center";
  function control(label) {
    const el = document.createElement("button");
    el.type = "button";
    el.textContent = label;
    el.style.cssText =
      "min-height:44px;min-width:44px;border:0;font:600 14px system-ui;padding:6px 12px;cursor:pointer;background:transparent;color:white;text-decoration:underline;text-underline-offset:3px;outline-offset:-4px";
    controls.append(el);
    return el;
  }
  const expand = control("Full screen");
  const close = control("Close chat");
  const frame = document.createElement("iframe");
  frame.allow = "display-capture";
  frame.title = "Website chat";
  frame.referrerPolicy = "no-referrer";
  frame.style.cssText =
    "display:block;width:100%;height:100%;min-height:0;min-width:0;border:0;border-radius:0";
  const layout = document.createElement("div");
  layout.style.cssText = "display:grid;width:100%;height:100%";
  layout.append(controls, frame);
  dialog.append(layout);
  const mount = () => document.body.append(button, dialog);
  if (document.body) mount();
  else document.addEventListener("DOMContentLoaded", mount, { once: true });

  const viewport = window.visualViewport;
  let expanded = false;
  let restingHeight = innerHeight;
  let previousWidth = innerWidth;
  let pending = 0;
  let settle;
  function fit() {
    if (!dialog.open) return;
    const visual = viewport?.scale === 1 ? viewport : null;
    const width = window.innerWidth;
    // Some mobile browsers temporarily report zero space during rotation.
    const height =
      visual?.height > 0 ? Math.min(innerHeight, visual.height) : innerHeight;
    // A keyboard may resize the layout viewport too. Keep the tablet's mode.
    if (width !== previousWidth || document.activeElement !== frame) {
      previousWidth = width;
      restingHeight = innerHeight;
    }
    const phone = width <= 600 || (width <= 960 && restingHeight <= 500);
    const full = expanded || phone || height <= 220;
    const w = full ? width : Math.min(width - 24, 416);
    const h = full || height <= 420 ? height : Math.min(height - 24, 640);
    const side = h <= 220 && w >= 320;
    expand.hidden = phone || side;
    expand.style.display = expand.hidden ? "none" : "block";
    expand.textContent = expanded ? "Restore chat" : "Full screen";
    close.textContent = side ? "×" : "Close chat";
    close.style.fontSize = side ? "24px" : "14px";
    close.style.textDecoration = side ? "none" : "underline";
    close.setAttribute("aria-label", "Close chat");
    Object.assign(dialog.style, {
      width: w + "px",
      height: h + "px",
      left: (width - w) / 2 + "px",
      top: (height - h) / 2 + Math.max(0, visual?.offsetTop || 0) + "px",
      borderRadius: full ? "0" : "16px",
    });
    Object.assign(layout.style, {
      gridTemplateColumns: side ? "44px minmax(0, 1fr)" : "minmax(0, 1fr)",
      gridTemplateRows: side ? "100%" : "44px minmax(0, 1fr)",
    });
  }
  function schedule() {
    if (!dialog.open) return;
    if (!pending)
      pending = requestAnimationFrame(() => {
        pending = 0;
        fit();
      });
    // Safari can finish shifting the visual viewport after its final event.
    clearTimeout(settle);
    settle = setTimeout(fit, 350);
  }
  button.addEventListener("click", () => {
    if (!frame.hasAttribute("src")) frame.src = url.href;
    restingHeight = innerHeight;
    dialog.showModal();
    fit();
    window.addEventListener("resize", schedule);
    viewport?.addEventListener("resize", schedule);
    viewport?.addEventListener("scroll", schedule);
  });
  expand.onclick = () => {
    expanded = !expanded;
    fit();
  };
  close.onclick = () => dialog.close();
  dialog.addEventListener("close", () => {
    window.removeEventListener("resize", schedule);
    viewport?.removeEventListener("resize", schedule);
    viewport?.removeEventListener("scroll", schedule);
    cancelAnimationFrame(pending);
    pending = 0;
    clearTimeout(settle);
    button.focus({ preventScroll: true });
  });
})();
