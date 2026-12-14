document.querySelector("#try-chat").addEventListener("click", () => {
  document
    .querySelector("#preview")
    .contentDocument?.querySelector("#question")
    ?.focus({ preventScroll: true });
});
