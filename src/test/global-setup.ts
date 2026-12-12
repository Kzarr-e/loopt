// Creates a fresh, empty test database (prisma/test.db) before the tests run.
import { execSync } from "node:child_process";
import { rmSync } from "node:fs";

export default function setup() {
  for (const f of ["prisma/test.db", "prisma/test.db-journal"]) rmSync(f, { force: true });
  execSync("node ./node_modules/prisma/build/index.js db push --skip-generate", {
    env: { ...process.env, DATABASE_URL: "file:./test.db" },
    stdio: "pipe",
  });
}
