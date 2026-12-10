import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { chmod, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { instructions } from "./providers.mjs";
import { readJSON } from "./wire.mjs";
const mode = process.env.KASTIN_PROVIDER,
  socket = process.env.KASTIN_WORKER_SOCKET;
if (!["codex", "claude"].includes(mode) || !socket)
  throw Error("Choose a CLI worker and private Unix socket");
process.umask(0o077);
const args =
  mode === "codex"
    ? [
        "exec",
        "--ephemeral",
        "--ignore-user-config",
        "--ignore-rules",
        "--skip-git-repo-check",
        "--sandbox",
        "read-only",
        "--disable",
        "shell_tool",
        "--disable",
        "multi_agent",
        "-c",
        'web_search="disabled"',
        "-",
      ]
    : [
        "-p",
        "--tools",
        "",
        "--strict-mcp-config",
        "--mcp-config",
        '{"mcpServers":{}}',
        "--setting-sources",
        "",
        "--disable-slash-commands",
        "--no-session-persistence",
      ];
let busy = false;
const server = createServer(async (req, res) => {
  if (req.method !== "POST" || req.url !== "/classify" || busy) {
    res.writeHead(503).end();
    return;
  }
  busy = true;
  let dir;
  try {
    const b = await readJSON(req);
    if (
      b.mode !== mode ||
      typeof b.question !== "string" ||
      b.question.length > 400 ||
      !Array.isArray(b.titles) ||
      b.titles.length > 32 ||
      b.titles.some((t) => typeof t !== "string" || t.length > 120)
    )
      throw Error();
    dir = await mkdtemp(join(tmpdir(), "kastin-worker-"));
    const output = await new Promise((ok, fail) => {
      const child = spawn(mode, args, {
        cwd: dir,
        stdio: ["pipe", "pipe", "ignore"],
        timeout: 20000,
        killSignal: "SIGKILL",
        env: {
          PATH: process.env.PATH,
          HOME: process.env.HOME,
          ...(process.env.CODEX_HOME
            ? { CODEX_HOME: process.env.CODEX_HOME }
            : {}),
          ...(process.env.ANTHROPIC_API_KEY
            ? { ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY }
            : {}),
        },
      });
      let out = "";
      child.on("error", fail);
      child.stdin.on("error", fail);
      child.stdout.on("data", (s) => {
        out += s;
        if (out.length > 4096) child.kill("SIGKILL");
      });
      child.on("close", (n) => (n === 0 ? ok(out.trim()) : fail(Error())));
      child.stdin.end(
        instructions(b.titles) +
          "\nVisitor question (JSON string): " +
          JSON.stringify(b.question),
      );
    });
    if (!/^(?:-1|0|[1-9]\d?)$/.test(output)) throw Error();
    res.end(output);
  } catch {
    res.writeHead(503).end();
  } finally {
    if (dir) await rm(dir, { recursive: true, force: true });
    busy = false;
  }
});
server.listen(socket, () => void chmod(socket, 0o600));
