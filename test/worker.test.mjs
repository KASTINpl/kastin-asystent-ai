import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, writeFile, chmod, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { provider } from "../service/providers.mjs";
for (const mode of ["claude", "codex"])
  test(
    mode +
      " worker accepts questions on a private socket and limits the reply to a topic",
    async () => {
      const dir = await mkdtemp(join(tmpdir(), "kw-")),
        socket = join(dir, "w.sock"),
        bin = join(dir, mode);
      const env = {
        PATH: dir + ":" + process.env.PATH,
        HOME: dir,
        KASTIN_PROVIDER: mode,
        KASTIN_WORKER_SOCKET: socket,
      };
      const fixture =
        '#!/usr/bin/env node\nvoid (async()=>{let text="";for await(const s of process.stdin)text+=s;const args=process.argv.slice(2);const safe=' +
        (mode === "claude"
          ? 'args.includes("--no-session-persistence") && args.includes("--tools")'
          : 'args.includes("--ephemeral") && args.includes("read-only")') +
        ';process.stdout.write(safe && text.includes("Visitor question") ? "1" : "missing");})();';
      await writeFile(bin, fixture);
      await chmod(bin, 0o700);
      const child = spawn(process.execPath, [resolve("service/worker.mjs")], {
          env,
          stdio: "ignore",
        }),
        exit = once(child, "exit");
      try {
        for (let i = 0; i < 100; i++) {
          if (await stat(socket).catch(() => null)) break;
          await delay(20);
        }
        assert.deepEqual(await provider(env)("How much?", ["Hours", "Price"]), {
          title: "Price",
          input: 0,
          output: 0,
        });
      } finally {
        child.kill();
        await exit;
        await rm(dir, { recursive: true, force: true });
      }
    },
  );
