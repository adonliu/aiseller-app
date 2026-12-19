// Isolated Electron entry point for existing workspace UI tests. Excluded from packaging.
const fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os"),
  crypto = require("node:crypto");
const home = process.env.AISELLER_TEST_HOME;
if (!home?.startsWith(path.join(os.tmpdir(), "aiseller-")))
  throw Error("Expected temporary test home");
const user = { id: "fixture", email: "ui@example.test" };
const origin = "http://localhost:3000";
process.env.AISELLER_SITE_URL = origin;
fs.writeFileSync(
  path.join(home, "legacy-account"),
  crypto
    .createHash("sha256")
    .update(origin + "|" + user.id)
    .digest("hex"),
);
require("../desktop/account.cjs").account = () => ({
  authenticate: async () => user,
  profile: () => user,
  active: () => true,
});
const realFetch = globalThis.fetch;
globalThis.fetch = (url, ...args) =>
  url === origin + "/api/desktop/news"
    ? Promise.resolve(Response.json({ items: [], version: null }))
    : realFetch(url, ...args);
require("../desktop/main.cjs");
