export async function readJSON(req) {
  if (req.headers["content-type"]?.split(";")[0] !== "application/json")
    throw Error("Expected JSON");
  const chunks = [];
  let n = 0;
  for await (const b of req) {
    n += b.length;
    if (n > 8192) throw Error("Too large");
    chunks.push(b);
  }
  const v = JSON.parse(Buffer.concat(chunks).toString());
  if (!v || typeof v !== "object" || Array.isArray(v))
    throw Error("Invalid JSON");
  return v;
}
