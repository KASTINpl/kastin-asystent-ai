import { installationStore } from "../backend/store.ts";
process.umask(0o077);
const db = await installationStore();
try {
  console.log(await db.addUser(process.argv[2] || ""));
} finally {
  await db.close();
}
