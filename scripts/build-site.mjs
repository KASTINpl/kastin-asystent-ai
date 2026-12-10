import { cp, mkdir, writeFile, rm } from "node:fs/promises";
import { allProjects } from "../src/projects.mjs";
const projects = await allProjects();
await rm("dist", { recursive: true, force: true });
await mkdir("dist", { recursive: true });
await cp("site", "dist", { recursive: true });
await cp("src/public-fields.mjs", "dist/public-fields.mjs");
await writeFile("dist/projects.json", JSON.stringify(projects));
