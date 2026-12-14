import { installationStore } from "../backend/store.ts";
const [id, role, ...extra] = process.argv.slice(2);
if (!id || !["admin", "user"].includes(role) || extra.length)
  throw Error("Usage: npm run user:role -- <existing-account-id> admin|user");
process.umask(0o077);
const store = await installationStore();
try {
  await store.setAdmin(id, role === "admin");
  console.log("Account role updated.");
} finally {
  await store.close();
}
