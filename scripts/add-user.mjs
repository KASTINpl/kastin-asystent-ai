import { openStore } from "../service/store.mjs";
import { defaultDB } from "../service/server.mjs";
process.umask(0o077);
const db = openStore(defaultDB());
try {
  console.log(db.addUser(process.argv[2] || ""));
} finally {
  db.db.close();
}
