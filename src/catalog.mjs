import { readFile } from "node:fs/promises";
import { parseSpec, readSpecText } from "./openapi.ts";

const [file] = process.argv.slice(2);
if (!file) {
  console.error("Usage: npm run catalog -- <local-schema-file>");
  process.exitCode = 1;
} else {
  try {
    const source = await readFile(file, "utf8");
    const catalog = parseSpec(readSpecText(source));
    for (const endpoint of catalog.endpoints) console.log(endpoint.key);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
