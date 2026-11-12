// One-command local setup: `npm run setup`. Safe to re-run.
import { execSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const run = (cmd) => execSync(cmd, { stdio: "inherit" });
const fail = (msg) => {
  console.error(`\n✖ ${msg}`);
  process.exit(1);
};

const major = Number(process.versions.node.split(".")[0]);
if (major !== 22) fail(`Node 22 required (found ${process.versions.node}). See .nvmrc.`);

syncEnvFile();

try {
  execSync("docker info", { stdio: "ignore" });
} catch {
  fail("Docker is not responding. Start Docker Desktop, then run `npm run setup` again.");
}

run("npm install");
run("docker compose up -d --wait db mail storage");
run("npx prisma migrate deploy");
run("npx prisma db seed");

console.log("\n✔ Ready. Run `npm run dev` and open http://localhost:3000");

/** Creates .env, adds keys missing from it, and replaces the placeholder auth secret. */
function syncEnvFile() {
  const example = readFileSync(".env.example", "utf8");
  let env = existsSync(".env") ? readFileSync(".env", "utf8") : "";

  for (const line of example.split(/\r?\n/)) {
    const key = line.match(/^([A-Z0-9_]+)=/)?.[1];
    if (key && !new RegExp(`^${key}=`, "m").test(env)) {
      env += `${env && !env.endsWith("\n") ? "\n" : ""}${line}\n`;
      console.log(`✔ .env: added ${key}`);
    }
  }

  if (env.includes("change-me-change-me")) {
    const secret = randomBytes(32).toString("base64");
    env = env.replace(/^BETTER_AUTH_SECRET=.*$/m, `BETTER_AUTH_SECRET="${secret}"`);
    console.log("✔ .env: generated BETTER_AUTH_SECRET");
  }

  writeFileSync(".env", env);
}
