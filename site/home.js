document.querySelector("#try-chat").addEventListener("click", () => {
  document
    .querySelector("#preview")
    .contentDocument?.querySelector("input")
    ?.focus({ preventScroll: true });
});
