import { spawn, spawnSync } from "node:child_process";
import {
  closeSync,
  mkdirSync,
  openSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
} from "node:fs";
import { basename, join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

// Keeps one managed development server. The shared binary runs from Taskfile.yml.
const [mode, action = "start"] = process.argv.slice(2);
if (mode !== "dev" || !["start", "stop"].includes(action))
  throw new Error("Usage: node scripts/local-server.mjs dev [start|stop]");
const repo = realpathSync(".");
const port = process.env.PORT || "4312";
if (!/^\d{1,5}$/.test(port) || Number(port) < 1 || Number(port) > 65535)
  throw new Error("Invalid Literalo port");
const runtime = join(repo, ".literalo-run");
const bun = join(repo, "node_modules", ".bin", "bun");
const entry = join(repo, "server.ts");
const origin = "http://localhost:" + port;

function inspect(command, args) {
  const result = spawnSync(command, args, { encoding: "utf8" });
  if (result.error) throw result.error;
  return result.stdout.trim();
}
function listener() {
  const pids = [
    ...new Set(
      inspect("lsof", ["-tiTCP:" + port, "-sTCP:LISTEN"])
        .split(/\s+/)
        .filter(Boolean),
    ),
  ];
  if (pids.length > 1) throw new Error("Multiple listeners own port " + port);
  return pids.length ? Number(pids[0]) : null;
}
function owns(pid) {
  const command = inspect("ps", ["-p", String(pid), "-o", "command="]);
  const paths = inspect("lsof", [
    "-a",
    "-p",
    String(pid),
    "-d",
    "cwd",
    "-Fn",
  ]).split("\n");
  return (
    paths.includes("n" + repo) &&
    /(?:^|\/|\s)bun(?:\.exe)?\s+/.test(command) &&
    (command.endsWith(" " + entry) || command.endsWith(" " + basename(entry)))
  );
}
function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}
async function stop() {
  const pid = listener();
  if (pid && !owns(pid))
    throw new Error("Port " + port + " belongs to an unrelated process");
  if (!pid) return;
  process.kill(pid, "SIGTERM");
  for (let i = 0; i < 60 && alive(pid); i++) await delay(100);
  if (alive(pid)) throw new Error("Literalo process " + pid + " did not exit");
}

mkdirSync(runtime, { recursive: true, mode: 0o700 });
const lock = join(runtime, "switch-" + port);
try {
  mkdirSync(lock, { mode: 0o700 });
} catch (error) {
  if (error.code === "EEXIST")
    throw new Error(
      "A Literalo switch is already in progress. If interrupted, remove " +
        lock,
    );
  throw error;
}
try {
  if (action === "stop") {
    await stop();
  } else {
    await stop();
    const log = join(lock, "startup.log");
    const fd = openSync(log, "wx", 0o600);
    let child;
    try {
      child = spawn(bun, [entry], {
        cwd: repo,
        detached: true,
        stdio: ["ignore", fd, fd],
        env: { ...process.env, PORT: port },
      });
    } finally {
      closeSync(fd);
    }
    let failure;
    child.on("error", (error) => {
      failure = error;
    });
    child.unref();
    const logPath = join(runtime, "server-" + port + ".log");
    renameSync(log, logPath);
    let started = false;
    try {
      for (let i = 0; i < 100; i++) {
        if (failure || child.exitCode !== null || child.signalCode !== null)
          break;
        const url = readFileSync(logPath, "utf8")
          .split(/\r?\n/)
          .find(
            (line) =>
              line === origin + "/" || line.startsWith(origin + "/#setup="),
          );
        if (url && listener() === child.pid) {
          console.log(url);
          console.log("MCP server: " + origin + "/mcp");
          started = true;
          break;
        }
        await delay(100);
      }
    } finally {
      if (!started && child.exitCode === null && child.signalCode === null)
        child.kill();
    }
    if (!started)
      throw Error("Literalo failed to start. See " + logPath, {
        cause: failure,
      });
  }
} finally {
  rmSync(lock, { recursive: true, force: true });
}
