import type { Knex } from "knex";
import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { resolve, dirname } from "node:path";

type Params = Record<string, string | number>;
export type Query = <Row = unknown>(
  sql: string,
  params?: Params,
) => Promise<Row[]>;
type Task<T> = (query: Query) => Promise<T>;
export interface Database {
  run<T>(task: Task<T>, write?: boolean): Promise<T>;
  close(): void | Promise<void>;
}

const schema = `
  CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, digest TEXT NOT NULL UNIQUE);
  CREATE TABLE IF NOT EXISTS projects(id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES users(id), source TEXT NOT NULL, name TEXT NOT NULL, profile TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS usage(day TEXT NOT NULL, project TEXT NOT NULL, calls INTEGER DEFAULT 0, input BIGINT DEFAULT 0, output BIGINT DEFAULT 0, PRIMARY KEY(day,project));
  CREATE TABLE IF NOT EXISTS admins("user" TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE);
  CREATE TABLE IF NOT EXISTS members(project TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE, "user" TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, role TEXT NOT NULL CHECK(role IN ('viewer','editor')), PRIMARY KEY(project,"user"));
  CREATE INDEX IF NOT EXISTS members_by_user ON members("user",project);
  CREATE INDEX IF NOT EXISTS projects_by_owner ON projects(owner);
  CREATE TABLE IF NOT EXISTS mail_receipts(id TEXT PRIMARY KEY, state TEXT NOT NULL);`;

export function sqlite(file: string): Database {
  if (file !== ":memory:")
    mkdirSync(dirname(file), { mode: 0o700, recursive: true });
  const db = new DatabaseSync(file, { timeout: 5000 });
  db.exec("PRAGMA foreign_keys=ON;" + schema);
  const query: Query = async <Row>(sql: string, params: Params = {}) =>
    db.prepare(sql).all(params) as Row[];
  // One connection must finish its transaction before another request can use it.
  let pending: Promise<unknown> = Promise.resolve();
  function run<T>(fn: Task<T>, write = false) {
    const result = pending.then(async () => {
      if (!write) return fn(query);
      db.exec("BEGIN IMMEDIATE");
      try {
        const value = await fn(query);
        db.exec("COMMIT");
        return value;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    });
    pending = result.catch(() => {});
    return result;
  }
  return { run, close: () => db.close() };
}

export async function postgres(
  knex: Knex,
  close: () => Promise<void>,
): Promise<Database> {
  const run = <T>(fn: Task<T>, write = false) =>
    knex.transaction(async (trx) => {
      await trx.raw("SET LOCAL search_path TO kastin");
      // Serialize short writes across API and worker processes, including daily reservations.
      if (write) await trx.raw("SELECT pg_advisory_xact_lock(186044123)");
      return fn(async (sql, params) => (await trx.raw(sql, params ?? {})).rows);
    });
  await run(async (query) => {
    await query("CREATE SCHEMA IF NOT EXISTS kastin");
    await query(schema);
  }, true);
  return { run, close };
}

export async function connect(env = process.env): Promise<Database> {
  if (env.KASTIN_DATABASE === "postgres") {
    const { connectPostgres } = await import("./postgres.ts");
    return connectPostgres(env);
  }
  if (env.KASTIN_DATABASE && env.KASTIN_DATABASE !== "sqlite")
    throw Error("Unknown database driver");
  return sqlite(
    env.KASTIN_DB || resolve(homedir(), ".kastin-assistant", "settings.sqlite"),
  );
}
