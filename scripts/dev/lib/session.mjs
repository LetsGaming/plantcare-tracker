import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { createServer } from "node:net";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));

export const repoRoot = path.resolve(here, "..", "..", "..");

export const API_PATH = "/api/v2";

/** Password of every seeded account. */
export const DEV_PASSWORD = "DevPass123!";

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export const parseArgs = (argv) => {
  const out = { id: "default", seed: true, loggedout: false, user: "grower" };
  const valueAt = (i) => {
    const value = argv[i];
    if (value === undefined || value.startsWith("--")) throw new Error(`${argv[i - 1]} needs a value`);
    return value;
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--id") out.id = valueAt(++i);
    else if (arg === "--user") out.user = valueAt(++i);
    else if (arg === "--no-seed") out.seed = false;
    else if (arg === "--loggedout") out.loggedout = true;
  }
  if (!/^[\w-]+$/.test(out.id)) throw new Error(`Invalid --id "${out.id}" (letters, digits, - and _)`);
  return out;
};

export const sessionPaths = (id) => {
  const dataDir = path.join(repoRoot, "data", `agent-${id}`);
  const logDir = path.join(repoRoot, "logs", `agent-${id}`);
  return { dataDir, logDir, sessionFile: path.join(dataDir, "dev-session.json") };
};

export const readSession = (id) => JSON.parse(fs.readFileSync(sessionPaths(id).sessionFile, "utf8"));

/** Logs a seeded account in through the API and returns its access token. */
export const devLogin = async (apiBase, username) => {
  const res = await fetch(`${apiBase}/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username, password: DEV_PASSWORD }),
  });
  if (!res.ok) throw new Error(`Login as ${username} answered ${res.status}`);
  const body = await res.json();
  return (body.data ?? body).accessToken;
};

export const getFreePort = () =>
  new Promise((resolve, reject) => {
    const server = createServer();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });

export const waitForHttp = async (url, timeoutMs) => {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.status < 500) return true;
    } catch {
      // not listening yet
    }
    await sleep(300);
  }
  return false;
};

/** Runs a node script detached with output going to a log file, so it outlives this script.
 *  Node is spawned directly (no shell), so the recorded pid is the server itself. */
export const spawnBackground = (script, args, { cwd, env, logFile, sessionId }) => {
  const fd = fs.openSync(logFile, "a");
  const child = spawn(process.execPath, [sessionMarker(sessionId), script, ...args], {
    cwd,
    env,
    stdio: ["ignore", fd, fd],
    detached: true,
  });
  child.unref();
  return child;
};

/** A Node flag without effect that names the session in the command line of its processes. */
export const sessionMarker = (id) => `--conditions=plantcare-dev-${id}`;

/** Null when no process has the pid or its command line cannot be read. */
const commandLineOf = (pid) => {
  const run = (file, args) => execFileSync(file, args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  try {
    if (process.platform === "win32") {
      const query = `(Get-CimInstance Win32_Process -Filter 'ProcessId=${Number(pid)}').CommandLine`;
      return run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", query]).trim() || null;
    }
    if (process.platform === "linux") return fs.readFileSync(`/proc/${Number(pid)}/cmdline`, "utf8").replaceAll("\0", " ");
    return run("ps", ["-p", String(Number(pid)), "-o", "command="]).trim() || null;
  } catch {
    return null;
  }
};

/** A pid can be reused by an unrelated process once the session's own one has ended. */
const belongsTo = (commandLine, id) => new RegExp(`${sessionMarker(id)}(?![\\w-])`).test(commandLine ?? "");

export const isSessionRunning = (id) => {
  if (!fs.existsSync(sessionPaths(id).sessionFile)) return false;
  const { backendPid, clientPid } = readSession(id);
  return [backendPid, clientPid].some((pid) => pid && belongsTo(commandLineOf(pid), id));
};

export const killSessionProcess = (pid, id, label, log) => {
  if (!pid) return;
  if (!belongsTo(commandLineOf(pid), id)) {
    log(`${label} (pid ${pid}) is not running for this session, left alone`);
    return;
  }
  try {
    if (process.platform === "win32") {
      execFileSync("taskkill", ["/PID", String(pid), "/T", "/F"], { stdio: "ignore" });
    } else {
      process.kill(pid, "SIGTERM");
    }
    log(`stopped ${label} (pid ${pid})`);
  } catch {
    log(`${label} (pid ${pid}) was already stopped`);
  }
};
