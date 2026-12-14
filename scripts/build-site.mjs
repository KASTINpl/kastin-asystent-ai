import {
  copyFile,
  mkdir,
  writeFile,
  rm,
  readFile,
  lstat,
} from "node:fs/promises";
import { dirname } from "node:path";
import { compileProject } from "../core/projects.mjs";
import { publicRoutes, selectRecords } from "../core/sources.mjs";

const catalog = {};
for (const id of ["garden", "studio", "workshop"]) {
  const config = JSON.parse(
    await readFile("demo/projects/" + id + ".json", "utf8"),
  );
  if (config.id !== id) throw Error("Unexpected sample project");
  catalog[id] = await compileProject(config);
}
const samples = publicRoutes(catalog);
async function build(root, demo) {
  await rm(root, { recursive: true, force: true });
  await mkdir(root, { recursive: true });
  const files = {
    core: ["answers.js", "profile.js", "roles.js", "style.css"],
    dashboard: [
      "panel.js",
      "settings-editor.js",
      "sharing.js",
      ...(demo ? [] : ["manage.html", "workspace.js"]),
    ],
    "web-chat": [
      "widget.html",
      "widget.js",
      "embed.js",
      "drawing.js",
      "sample-studio.png",
      ...(demo ? [] : ["chat-adapter.js"]),
    ],
    demo: demo
      ? [
          "studio.html",
          "index.html",
          "home.js",
          "panel.html",
          "workspace.js",
          "chat-adapter.js",
          "runtime.json",
        ]
      : [],
  };
  for (const [dir, names] of Object.entries(files)) {
    for (const file of names) {
      const path = dir + "/" + file;
      if (!(await lstat(path)).isFile())
        throw Error("Expected a regular asset");
      await copyFile(path, root + "/" + file);
    }
  }
  if (!demo) {
    const studio = await readFile("demo/studio.html", "utf8");
    await writeFile(
      root + "/studio.html",
      studio.replace(
        'href="/panel.html">Demo panel',
        'href="/manage.html">Workspace',
      ),
    );
  }
  for (const [path, rule] of samples) {
    await mkdir(dirname(root + path), { recursive: true });
    await writeFile(
      root + path,
      JSON.stringify(
        selectRecords(rule, JSON.parse(await readFile("demo" + path, "utf8"))),
      ),
    );
  }
  await writeFile(root + "/projects.json", JSON.stringify(catalog));
}
await build("dist", true);
if (!process.argv.includes("--demo-only"))
  await build("build/self-host", false);
