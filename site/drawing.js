export function setupDrawing(attach) {
  const $ = (s) => document.querySelector(s),
    d = $("#sketch"),
    canvas = $("#paper"),
    ctx = canvas.getContext("2d");
  let drawing = false,
    version = 0,
    original,
    hasBase = false,
    ink = false;
  function base(image) {
    const ratio = image
      ? Math.min(
          1,
          800 / (image.videoWidth || image.width),
          540 / (image.videoHeight || image.height),
        )
      : 1;
    canvas.width = image
      ? Math.max(1, Math.round((image.videoWidth || image.width) * ratio))
      : 640;
    canvas.height = image
      ? Math.max(1, Math.round((image.videoHeight || image.height) * ratio))
      : 320;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (image) ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    original = ctx.getImageData(0, 0, canvas.width, canvas.height);
    hasBase = ink = Boolean(image);
  }
  function point(e) {
    const r = canvas.getBoundingClientRect();
    return [
      ((e.clientX - r.left) * canvas.width) / r.width,
      ((e.clientY - r.top) * canvas.height) / r.height,
    ];
  }
  canvas.onpointerdown = (e) => {
    canvas.setPointerCapture(e.pointerId);
    drawing = true;
    ink = true;
    ctx.lineWidth = 4;
    ctx.lineCap = "round";
    ctx.strokeStyle = "#b23726";
    ctx.beginPath();
    const [x, y] = point(e);
    ctx.moveTo(x - 0.1, y);
    ctx.lineTo(x, y);
    ctx.stroke();
  };
  canvas.onpointermove = (e) => {
    if (drawing) {
      ctx.lineTo(...point(e));
      ctx.stroke();
    }
  };
  canvas.onpointerup =
    canvas.onpointercancel =
    canvas.onlostpointercapture =
      () => {
        drawing = false;
      };
  $("#draw").onclick = () => {
    base();
    $("#sketch-status").textContent = "";
    d.showModal();
  };
  $("#sample").onclick = async () => {
    const v = ++version;
    try {
      const img = new Image();
      img.src = "/sample-studio.png";
      await img.decode();
      if (d.open && version === v) base(img);
    } catch {
      $("#sketch-status").textContent = "Sample could not be loaded.";
    }
  };
  $("#capture").onclick = async () => {
    const v = ++version;
    let stream;
    const video = document.createElement("video");
    try {
      if (!navigator.mediaDevices?.getDisplayMedia) throw Error();
      stream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: false,
      });
      if (!d.open || v !== version) return;
      video.srcObject = stream;
      video.muted = true;
      await video.play();
      if (d.open && v === version) base(video);
    } catch {
      if (d.open)
        $("#sketch-status").textContent =
          "Capture unavailable or cancelled. Try the sample screenshot or draw on the blank canvas.";
    } finally {
      stream?.getTracks().forEach((t) => t.stop());
      video.srcObject = null;
    }
  };
  $("#undo-ink").onclick = () => {
    if (original) ctx.putImageData(original, 0, 0);
    ink = hasBase;
  };
  $("#mark").onclick = () => {
    ink = true;
    ctx.strokeStyle = "#b23726";
    ctx.lineWidth = 4;
    ctx.strokeRect(
      canvas.width * 0.22,
      canvas.height * 0.27,
      canvas.width * 0.56,
      canvas.height * 0.44,
    );
  };
  $("#attach").onclick = () => {
    if (!ink) {
      $("#sketch-status").textContent =
        "Add a mark or choose a screenshot first.";
      return;
    }
    const copy = document.createElement("canvas");
    copy.width = canvas.width;
    copy.height = canvas.height;
    copy.setAttribute("role", "img");
    copy.setAttribute("aria-label", "Locally annotated screenshot or drawing");
    copy.getContext("2d").drawImage(canvas, 0, 0);
    attach(copy);
    d.close();
  };
  $("#discard").onclick = () => d.close();
  d.onclose = () => {
    version++;
    drawing = false;
    original = null;
    canvas.width = 1;
    canvas.height = 1;
  };
}
