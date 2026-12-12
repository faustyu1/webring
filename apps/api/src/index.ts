import { config } from "./config";
import { db } from "./db";
import { createApp } from "./app";
import { startHealthChecker } from "./services/health";

const app = createApp(db);

startHealthChecker(db);

console.log(`Webring API listening on http://localhost:${config.port}`);

export default {
  port: config.port,
  fetch: app.fetch,
};
