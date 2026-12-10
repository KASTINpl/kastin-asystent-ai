import { readFile } from "node:fs/promises";
import { parseSpec, readSpecText } from "./openapi.ts";

const [file, option, ...extra] = process.argv.slice(2);
if (!file || (option && option !== "--read-only") || extra.length) {
  console.error("Usage: npm run catalog -- <local-schema-file> [--read-only]");
  process.exitCode = 1;
} else {
  try {
    const source = await readFile(file, "utf8");
    const catalog = parseSpec(readSpecText(source), option === "--read-only");
    for (const endpoint of catalog.endpoints) console.log(endpoint.key);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
