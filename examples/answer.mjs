import { readFileSync } from "node:fs";
import { parseSpec, readSpecText } from "../src/openapi.ts";
import { pickPublicFields } from "../src/public-fields.mjs";

const schema = readFileSync(new URL("./workshop.json", import.meta.url), "utf8");
const catalog = parseSpec(readSpecText(schema), true);
const operation = "GET /opening-hours";
const sample = { opens: "09:00", closes: "17:00", fixtureId: "workshop-demo" };
const hours = pickPublicFields(catalog, operation, ["opens", "closes"], sample);
console.log(`The workshop is open from ${hours.opens} to ${hours.closes}. Source: ${operation}`);
