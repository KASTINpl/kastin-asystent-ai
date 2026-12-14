import { app } from "../backend/server.ts";
import { openStore } from "../backend/store.ts";
const store = openStore(":memory:");
const server = app({ store, base: {} });
try {
  await server.ready();
  console.log(JSON.stringify(server.swagger(), null, 2));
} finally {
  await server.close();
  await store.close();
}
