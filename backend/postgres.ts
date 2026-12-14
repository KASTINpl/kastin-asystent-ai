import knex from "knex";
import { postgres } from "./database.ts";

export async function connectPostgres(env: NodeJS.ProcessEnv) {
  const input = env.DATABASE_URL;
  if (!input || !URL.canParse(input))
    throw Error("Set a valid PostgreSQL DATABASE_URL");
  const url = new URL(input);
  if (
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    !url.hostname ||
    !url.username ||
    !url.password ||
    url.pathname.length < 2 ||
    url.search ||
    url.hash
  )
    throw Error(
      "Set DATABASE_URL to a dedicated PostgreSQL database without query options",
    );
  const client = knex({
    client: "pg",
    connection: {
      host: url.hostname.replace(/^\[|\]$/g, ""),
      port: Number(url.port || 5432),
      user: decodeURIComponent(url.username),
      password: decodeURIComponent(url.password),
      database: decodeURIComponent(url.pathname.slice(1)),
      ssl: env.DATABASE_TLS === "off" ? false : { rejectUnauthorized: true },
    },
    pool: { min: 0, max: 8 },
  });
  try {
    return await postgres(client, () => client.destroy());
  } catch (error) {
    await client.destroy();
    throw error;
  }
}
