// One-command setup: creates .env.local (with a random AUTH_SECRET) if missing,
// creates the database tables and fills them with demo data.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { execSync } from "node:child_process";

if (!existsSync(".env.local")) {
  const secret = randomBytes(32).toString("base64");
  const text = readFileSync(".env.example", "utf8").replace('AUTH_SECRET=""', `AUTH_SECRET="${secret}"`);
  writeFileSync(".env.local", text);
  console.log("✔ Created .env.local with a fresh AUTH_SECRET");
} else {
  console.log("✔ .env.local already exists (left untouched)");
}
const run = (cmd) => execSync(cmd, { stdio: "inherit" });
run("node --env-file=.env.local ./node_modules/prisma/build/index.js db push --skip-generate");
run("node --env-file=.env.local ./node_modules/prisma/build/index.js generate");
run("npx tsx --env-file=.env.local prisma/seed.ts");
console.log("\n✔ All set. Start the app with:  npm run dev  → http://localhost:3000");
