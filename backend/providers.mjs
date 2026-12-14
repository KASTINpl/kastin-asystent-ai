import http from "node:http";
export function instructions(titles) {
  return (
    "Select the single topic that answers the visitor. Return its zero-based integer index alone, or -1 if unknown. Topics: " +
    JSON.stringify(titles)
  );
}
export function indexFrom(text, titles) {
  if (typeof text !== "string" || !/^(?:-1|0|[1-9]\d?)$/.test(text.trim()))
    return null;
  return titles[Number(text.trim())] ?? null;
}
function unixRequest(socketPath, body) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        socketPath,
        path: "/classify",
        method: "POST",
        signal: AbortSignal.timeout(25000),
        headers: { "content-type": "application/json" },
      },
      (r) => {
        let text = "";
        r.setEncoding("utf8");
        r.on("data", (s) => {
          text += s;
          if (text.length > 512) r.destroy(Error("Provider output too large"));
        });
        r.on("error", reject);
        r.on("end", () =>
          r.statusCode === 200
            ? resolve(text)
            : reject(Error("Provider unavailable")),
        );
      },
    );
    req.on("error", reject);
    req.end(JSON.stringify(body));
  });
}
export function provider(env = process.env, call = fetch) {
  const mode = env.KASTIN_PROVIDER || "offline";
  if (mode === "offline") return null;
  if (mode === "openai" && (!env.OPENAI_API_KEY || !env.KASTIN_MODEL))
    throw Error("Set installation credentials and model");
  if (
    !["openai", "codex", "claude"].includes(mode) ||
    (mode !== "openai" && !env.KASTIN_WORKER_SOCKET)
  )
    throw Error("Invalid installation provider settings");
  return async (question, titles) => {
    if (mode !== "openai")
      return {
        title: indexFrom(
          await unixRequest(env.KASTIN_WORKER_SOCKET, {
            mode,
            question,
            titles,
          }),
          titles,
        ),
        input: 0,
        output: 0,
      };
    const r = await call("https://api.openai.com/v1/responses", {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(20000),
      headers: {
        Authorization: "Bearer " + env.OPENAI_API_KEY,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: env.KASTIN_MODEL,
        store: false,
        instructions: instructions(titles),
        input: question,
        max_output_tokens: 128,
      }),
    });
    if (!r.ok) throw Error("Provider unavailable");
    const v = await r.json();
    const text = v.output
      ?.flatMap((i) => i.content || [])
      .filter((i) => i.type === "output_text")
      .map((i) => i.text)
      .join("");
    const count = (x) => (Number.isSafeInteger(x) && x >= 0 ? x : 0);
    return {
      title: indexFrom(text, titles),
      input: count(v.usage?.input_tokens),
      output: count(v.usage?.output_tokens),
    };
  };
}
