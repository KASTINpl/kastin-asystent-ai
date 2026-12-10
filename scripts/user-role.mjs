import { openStore } from "../service/store.mjs";
import { defaultDB } from "../service/server.mjs";
const [id, role, ...extra] = process.argv.slice(2);
if (!id || !["admin", "user"].includes(role) || extra.length)
  throw Error("Usage: npm run user:role -- <existing-account-id> admin|user");
process.umask(0o077);
const store = openStore(defaultDB());
try {
  store.setAdmin(id, role === "admin");
  console.log("Account role updated.");
} finally {
  store.db.close();
}
