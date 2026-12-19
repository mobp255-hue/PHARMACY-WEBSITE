import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync, chmodSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const required = [
  "GOOGLE_CLIENT_ID",
  "GOOGLE_CLIENT_SECRET",
  "SESSION_SECRET",
  "IMAGEKIT_PRIVATE_KEY",
];

// Support local deployment from an uncommitted .dev.vars file, while allowing
// Cloudflare Workers Builds to provide the same values as build-time secrets.
const values = { ...process.env };
const localVars = join(process.cwd(), ".dev.vars");
if (existsSync(localVars)) {
  for (const line of readFileSync(localVars, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!match || match[1] in values) continue;
    let value = match[2];
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    values[match[1]] = value;
  }
}

const missing = required.filter((key) => !values[key]);
if (missing.length) {
  console.error(`Deployment stopped. Missing secrets: ${missing.join(", ")}`);
  console.error("Set them in Cloudflare Workers Builds > Settings > Build > Build variables and secrets, or in your local .dev.vars file.");
  process.exit(1);
}

const dir = mkdtempSync(join(tmpdir(), "mudamburi-worker-secrets-"));
const secretsFile = join(dir, "secrets.json");
try {
  writeFileSync(
    secretsFile,
    JSON.stringify(Object.fromEntries(required.map((key) => [key, values[key]]))),
    { mode: 0o600 },
  );
  chmodSync(secretsFile, 0o600);

  const command = process.platform === "win32" ? "npx.cmd" : "npx";
  // The build step (npm run build) already generated Cloudflare Build Output.
  // Reuse it here instead of rebuilding during deployment.
  const result = spawnSync(command, ["cf", "deploy", "--prebuilt", "--secrets-file", secretsFile], {
    stdio: "inherit",
    shell: process.platform === "win32",
  });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
} finally {
  rmSync(dir, { recursive: true, force: true });
}
