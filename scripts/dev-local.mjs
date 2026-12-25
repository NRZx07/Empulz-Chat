#!/usr/bin/env node
/* global console, fetch, process, URL */
/* eslint-disable no-console */
import { spawn, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { parseEnv } from "node:util";

const ROOT_DIR = path.resolve(import.meta.dirname, "..");
const EXAMPLE_PATH = path.join(ROOT_DIR, ".env.example");
const LOCAL_ENV_PATH = path.join(ROOT_DIR, ".env.local");

const API_DIR = path.join(ROOT_DIR, "backend", "api");
const WEB_DIR = path.join(ROOT_DIR, "frontend");
const TSX_CLI = path.join(API_DIR, "node_modules", "tsx", "dist", "cli.mjs");
const VITE_CLI = path.join(WEB_DIR, "node_modules", "vite", "bin", "vite.js");

const DEFAULT_WEB_PORT = 5173;
const IS_WINDOWS = process.platform === "win32";
const DOCKER_START_TIMEOUT_MS = 5 * 60_000;

// Away from the usual ports, so an installed PostgreSQL or Redis can't clash with the containers,
// and below 49152, where Windows reserves changing blocks of ports for itself.
const LOCAL_PORTS = {
  POSTGRES_PORT: 15433,
  VALKEY_PORT: 16380,
  MAILPIT_SMTP_PORT: 11025,
  MAILPIT_UI_PORT: 18025,
};

// Own project name, so this never reuses the containers or data of another Empulz Chat copy.
const COMPOSE_PROJECT = "empulz-chat-devlocal";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);

/** Changes one container port, together with the local URLs that point to it. */
function setPort(content, name, port) {
  const current = new RegExp(`^${name}=(\\d+)`, "m").exec(content)?.[1];
  if (!current) return `${content}\n${name}=${port}\n`;
  return content
    .replace(new RegExp(`^${name}=\\d+`, "m"), `${name}=${port}`)
    .replace(
      new RegExp(`(?:localhost|127\\.0\\.0\\.1):${current}(?!\\d)`, "g"),
      `127.0.0.1:${port}`,
    );
}

/** Resolves to null when the port can be used, otherwise to the system error code. */
function portError(port) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once("error", (err) => resolve(err.code));
    server.listen({ port, host: "127.0.0.1" }, () => server.close(() => resolve(null)));
  });
}

/** Moves container ports that Windows has reserved. A port in use is left alone: it's ours. */
async function avoidReservedPorts() {
  let content = fs.readFileSync(LOCAL_ENV_PATH, "utf8");
  for (const name of Object.keys(LOCAL_PORTS)) {
    const current = Number(parseEnv(content)[name]);
    if ((await portError(current)) !== "EACCES") continue;
    let next = LOCAL_PORTS[name];
    while ((await portError(next)) !== null) next += 100;
    console.log(`Port ${current} is reserved by Windows, using ${next} instead.`);
    content = setPort(content, name, next);
  }
  fs.writeFileSync(LOCAL_ENV_PATH, content, { mode: 0o600 });
}

function ensureLocalEnvFile() {
  if (fs.existsSync(LOCAL_ENV_PATH)) {
    return;
  }
  if (!fs.existsSync(EXAMPLE_PATH)) {
    throw new Error(".env.example not found; cannot generate .env.local");
  }

  let content = fs.readFileSync(EXAMPLE_PATH, "utf8");
  const replacements = new Map([
    ["JWT_ACCESS_SECRET", crypto.randomBytes(32).toString("base64")],
    ["JWT_REFRESH_SECRET", crypto.randomBytes(32).toString("base64")],
    ["APP_ENCRYPTION_KEY", crypto.randomBytes(32).toString("base64")],
    ["AUTO_VERIFY_EMAIL", "true"],
    ["MAILPIT_HOST", "127.0.0.1"],
    ["STORAGE_DRIVER", "local"],
  ]);

  for (const [key, val] of replacements) {
    const lineRegex = new RegExp(`^#?\\s*${key}=.*$`, "m");
    if (lineRegex.test(content)) {
      content = content.replace(lineRegex, `${key}=${val}`);
    } else {
      content += `\n${key}=${val}\n`;
    }
  }

  for (const [name, port] of Object.entries(LOCAL_PORTS)) {
    content = setPort(content, name, port);
  }

  fs.writeFileSync(LOCAL_ENV_PATH, content, { mode: 0o600 });
  console.log("Generated .env.local from .env.example with fresh local-only secrets.");
}

function assertUrlIsLocal(name, rawUrl) {
  if (!rawUrl) {
    throw new Error(`Refusing to start: ${name} is missing in .env.local`);
  }
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error(`Refusing to start: ${name} is not a valid URL`);
  }
  if (!LOCAL_HOSTS.has(parsed.hostname)) {
    throw new Error(
      `Refusing to start: ${name} host "${parsed.hostname}" is not local (must be localhost, 127.0.0.1, or ::1).`,
    );
  }
}

function assertAllLocal(envMap) {
  assertUrlIsLocal("DATABASE_URL", envMap.DATABASE_URL);
  assertUrlIsLocal("DATABASE_MIGRATION_URL", envMap.DATABASE_MIGRATION_URL);
  assertUrlIsLocal("VALKEY_URL", envMap.VALKEY_URL);
  const smtpHost = envMap.MAILPIT_HOST || "127.0.0.1";
  if (!LOCAL_HOSTS.has(smtpHost)) {
    throw new Error(
      `Refusing to start: MAILPIT_HOST "${smtpHost}" is not local (must be localhost, 127.0.0.1, or ::1).`,
    );
  }
}

// System locations Docker and cmd.exe need on Windows. None of these hold app config.
const WINDOWS_SYSTEM_VARS = [
  "APPDATA",
  "ComSpec",
  "HOMEDRIVE",
  "HOMEPATH",
  "LOCALAPPDATA",
  "PATHEXT",
  "ProgramData",
  "ProgramFiles",
  "SystemDrive",
  "SystemRoot",
  "TEMP",
  "TMP",
  "USERPROFILE",
];

function buildSanitizedEnv(envMap) {
  const systemEnv = { PATH: process.env.PATH ?? "" };
  if (IS_WINDOWS) {
    for (const name of WINDOWS_SYSTEM_VARS) {
      if (process.env[name]) systemEnv[name] = process.env[name];
    }
  } else {
    systemEnv.HOME = process.env.HOME ?? "";
    systemEnv.TMPDIR = process.env.TMPDIR ?? "/tmp";
  }
  return { ...systemEnv, EMPULZ_SKIP_DOTENV: "1", ...envMap };
}

function runSyncOrThrow(cmd, args, env, cwd = ROOT_DIR) {
  const res = spawnSync(cmd, args, { cwd, env, stdio: "inherit" });
  if (res.error) {
    throw new Error(`Could not run ${cmd}: ${res.error.message}`);
  }
  if (res.status !== 0) {
    throw new Error(`Command failed (${res.status}): ${cmd} ${args.join(" ")}`);
  }
}

/** Runs an API script with Node directly, so a global pnpm is not required. */
function runApiScript(file, env) {
  runSyncOrThrow(process.execPath, [TSX_CLI, path.join(API_DIR, file)], env, API_DIR);
}

function isDockerReady(env) {
  const res = spawnSync("docker", ["info"], { env, stdio: "ignore", timeout: 20_000 });
  if (res.error?.code === "ENOENT") {
    throw new Error("Docker was not found. Install Docker Desktop, then run this again.");
  }
  return res.status === 0;
}

async function ensureDockerRunning(env) {
  if (isDockerReady(env)) return;

  // Docker Desktop installs either for all users or just for the current one.
  const desktopApp = [
    path.join(process.env.ProgramFiles ?? "", "Docker", "Docker", "Docker Desktop.exe"),
    path.join(process.env.LOCALAPPDATA ?? "", "Programs", "DockerDesktop", "Docker Desktop.exe"),
  ].find((file) => fs.existsSync(file));
  if (IS_WINDOWS && desktopApp) {
    console.log("Opening Docker Desktop. This can take a few minutes...");
    spawn(desktopApp, [], { detached: true, stdio: "ignore" }).unref();
    const deadline = Date.now() + DOCKER_START_TIMEOUT_MS;
    while (Date.now() < deadline) {
      await sleep(3000);
      if (isDockerReady(env)) return;
    }
  }
  throw new Error("Docker is not running. Open Docker Desktop, wait for it, then run this again.");
}

function isPortOpen(port, host) {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host });
    const finish = (open) => {
      socket.destroy();
      resolve(open);
    };
    socket.setTimeout(1000, () => finish(false));
    socket.once("connect", () => finish(true));
    socket.once("error", () => finish(false));
  });
}

/** Returns the port itself, or the next usable one when Windows has reserved it. */
async function pickAppPort(label, wanted) {
  await assertPortFree(wanted);
  if ((await portError(wanted)) !== "EACCES") return wanted;
  let port = wanted + 100;
  while ((await portError(port)) !== null) port += 100;
  console.log(`Port ${wanted} is reserved by Windows, using ${port} for the ${label} instead.`);
  return port;
}

async function assertPortFree(port) {
  if ((await isPortOpen(port, "127.0.0.1")) || (await isPortOpen(port, "::1"))) {
    throw new Error(
      `Port ${port} is already in use. Close the other terminal or app using it, then run this again.`,
    );
  }
}

async function waitForUrl(url) {
  for (let attempt = 0; attempt < 120; attempt += 1) {
    try {
      if ((await fetch(url)).ok) return true;
    } catch {
      // Not up yet
    }
    await sleep(500);
  }
  return false;
}

async function announceWhenReady(apiPort, webPort) {
  const webUrl = `http://localhost:${webPort}/`;
  const ready =
    (await waitForUrl(`http://127.0.0.1:${apiPort}/health/livez`)) &&
    (await waitForUrl(`http://127.0.0.1:${webPort}/`));
  if (!ready) {
    console.error("The app did not become ready. Check the errors above.");
    return;
  }
  console.log(`\nReady: ${webUrl}  (keep this window open while you use the app)\n`);
  if (IS_WINDOWS && process.argv.includes("--open")) {
    spawn("explorer.exe", [webUrl], { detached: true, stdio: "ignore" }).unref();
  }
}

async function main() {
  if (!fs.existsSync(TSX_CLI) || !fs.existsSync(VITE_CLI)) {
    throw new Error("Packages are not installed yet. Run `pnpm install` first.");
  }
  ensureLocalEnvFile();
  await avoidReservedPorts();
  const parsed = parseEnv(fs.readFileSync(LOCAL_ENV_PATH, "utf8"));
  assertAllLocal(parsed);

  const isolatedEnv = buildSanitizedEnv(parsed);
  await ensureDockerRunning(isolatedEnv);

  console.log("Local guard passed (Postgres, Valkey, SMTP all local). Starting Docker Compose...");
  runSyncOrThrow(
    "docker",
    [
      "compose",
      "--project-name",
      COMPOSE_PROJECT,
      "--env-file",
      LOCAL_ENV_PATH,
      "up",
      "-d",
      "--wait",
      "postgres",
      "valkey",
      "mailpit",
    ],
    isolatedEnv,
  );

  console.log("Running local database migrations and demo seeds...");
  runApiScript("src/db/migrate.ts", isolatedEnv);
  runApiScript("src/db/demo-seed.ts", isolatedEnv);

  // Checked last, because starting Docker can change which ports Windows reserves.
  const apiPort = await pickAppPort("API", Number(parsed.PORT ?? 4000));
  const webPort = await pickAppPort("website", DEFAULT_WEB_PORT);
  const appEnv = {
    ...isolatedEnv,
    PORT: String(apiPort),
    WEB_ORIGIN: `http://localhost:${webPort}`,
    DEV_API_URL: `http://127.0.0.1:${apiPort}`,
  };

  console.log(
    `Starting local API (http://localhost:${apiPort}) and Web (http://localhost:${webPort})...`,
  );
  const children = [
    spawn(process.execPath, [TSX_CLI, "watch", path.join(API_DIR, "src/server.ts")], {
      cwd: API_DIR,
      env: appEnv,
      stdio: "inherit",
    }),
    spawn(process.execPath, [VITE_CLI, "--host", "127.0.0.1", "--port", String(webPort)], {
      cwd: WEB_DIR,
      env: appEnv,
      stdio: "inherit",
    }),
  ];

  let stopping = false;
  const stopAll = (signal) => {
    stopping = true;
    for (const child of children) child.kill(signal);
  };
  process.on("SIGINT", () => stopAll("SIGINT"));
  process.on("SIGTERM", () => stopAll("SIGTERM"));

  let running = children.length;
  for (const child of children) {
    child.on("exit", (code) => {
      if (!stopping) {
        process.exitCode = code ?? 1;
        stopAll("SIGTERM");
      }
      running -= 1;
      if (running === 0) process.exit();
    });
  }

  await announceWhenReady(apiPort, webPort);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
